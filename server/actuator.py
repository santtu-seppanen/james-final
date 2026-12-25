#!/usr/bin/env python3
"""Drives the linear actuator that carries the glass (PiBot TMC5160 STEP/DIR/EN).

Started by actuator.js, or by hand to calibrate (stop the james service first).
Reads one command per line on stdin and answers "ok <mm>" or "error <why>":

  home        find the HOME switch, call it 0 mm and park next to it
  move <mm>   go to a position, measured from the HOME switch
  release     let go of the motor (the next move needs a new "home")
  stop        stop at once; also works in the middle of a move

Works with the Pi's Python 3.7. Positions are only trusted after "home".
"""
import json
import math
import os
import queue
import signal
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PULSE_S = 0.000005
START_MM_S = 5.0
BACKOFF_MM = 30.0


def load_config():
    """The committed config, with the Pi's own calibration (data dir) on top."""
    with open(os.path.join(HERE, "actuator_config.json")) as f:
        config = json.load(f)
    data_dir = os.environ.get("JAMES_DATA_DIR")
    if data_dir:
        path = os.path.join(data_dir, "actuator_config.json")
        if os.path.exists(path):
            with open(path) as f:
                config.update(json.load(f))
    return config


class ActuatorError(Exception):
    pass


class Actuator:
    def __init__(self, gpio, config, stop_event):
        self.gpio = gpio
        self.c = config
        self.stop_event = stop_event
        self.steps_per_mm = float(config["stepsPerMm"])
        self.position = 0  # steps from the HOME switch
        self.homed = False
        pins = config["pins"]
        self.step_pin, self.dir_pin, self.en_pin = pins["step"], pins["dir"], pins["enable"]
        self.home_pin = pins["home"]
        self.end_pin = pins["end"] if config["useEndSwitch"] else None
        gpio.setwarnings(False)
        gpio.setmode(gpio.BCM)
        # EN is active low: high = motor off.
        gpio.setup(self.en_pin, gpio.OUT, initial=gpio.HIGH)
        gpio.setup(self.step_pin, gpio.OUT, initial=gpio.LOW)
        gpio.setup(self.dir_pin, gpio.OUT, initial=gpio.LOW)
        # Normally closed switches to ground: a pressed switch and a broken
        # wire both read high.
        gpio.setup(self.home_pin, gpio.IN, pull_up_down=gpio.PUD_UP)
        if self.end_pin is not None:
            gpio.setup(self.end_pin, gpio.IN, pull_up_down=gpio.PUD_UP)

    def mm(self):
        return self.position / self.steps_per_mm

    def _pressed(self, pin):
        # Three reads in a row, so a noise spike is not taken for a switch.
        return all(self.gpio.input(pin) for _ in range(3))

    def at_home(self):
        return self._pressed(self.home_pin)

    def at_end(self):
        return self.end_pin is not None and self._pressed(self.end_pin)

    def _run(self, steps, direction, speed, accel, until):
        """Step until `steps` are done or until() is true. Returns True for until()."""
        if steps <= 0:
            return until()
        gpio = self.gpio
        gpio.output(self.en_pin, gpio.LOW)
        gpio.output(self.dir_pin, (direction > 0) != bool(self.c["invertDir"]))
        time.sleep(0.002)
        top = speed * self.steps_per_mm
        start = min(START_MM_S * self.steps_per_mm, top)
        ramp = 2 * accel * self.steps_per_mm if accel else None
        due = time.perf_counter()
        ramp_from = 0
        for i in range(steps):
            if self.stop_event.is_set():
                self.homed = False
                raise ActuatorError("stopped")
            if until():
                return True
            gpio.output(self.step_pin, gpio.HIGH)
            pulse_end = time.perf_counter() + PULSE_S
            while time.perf_counter() < pulse_end:
                pass
            gpio.output(self.step_pin, gpio.LOW)
            self.position += direction
            rate = top
            if ramp:
                rate = min(top, math.sqrt(start * start + ramp * min(i - ramp_from, steps - 1 - i)))
            # After a hiccup never rush to catch up, and after a long one the
            # motor has stood still: speed up from the start again.
            now = time.perf_counter()
            if now - due > 0.005:
                ramp_from = i + 1
            due = max(due + 1.0 / rate, now + 0.7 / rate)
            while True:
                left = due - time.perf_counter()
                if left <= 0:
                    break
                if left > 0.002:
                    time.sleep(left - 0.001)
        return until()

    def _steps(self, mm):
        return int(round(mm * self.steps_per_mm))

    def home(self):
        self.homed = False
        speed = self.c["homeSpeedMmS"]

        def leave_switch():
            if not self._run(self._steps(BACKOFF_MM), 1, speed, None, lambda: not self.at_home()):
                raise ActuatorError("HOME switch does not release: check its wiring and the motor direction")

        if self.at_home():
            leave_switch()
        else:
            # Sitting on END at the start is fine; reaching it means that the
            # motor is turning the wrong way.
            left_end = [not self.at_end()]

            def seek():
                if self.at_home():
                    return True
                if self.at_end():
                    if left_end[0]:
                        raise ActuatorError("reached END while looking for HOME: change invertDir")
                else:
                    left_end[0] = True
                return False

            if not self._run(self._steps(self.c["travelMm"] * 1.15), -1, speed, None, seek):
                raise ActuatorError("HOME switch not found")
            leave_switch()
        # A second, slow touch gives a repeatable zero.
        self._run(self._steps(2), 1, speed / 4.0, None, lambda: False)
        if not self._run(self._steps(BACKOFF_MM), -1, speed / 4.0, None, self.at_home):
            raise ActuatorError("HOME switch not found again")
        self.position = 0
        self.homed = True
        self.move(self.c["parkMm"])

    def move(self, mm):
        if not self.homed:
            raise ActuatorError("not homed")
        if not (math.isfinite(mm) and 0 <= mm <= self.c["travelMm"]):
            raise ActuatorError("position out of range")
        delta = self._steps(mm) - self.position
        direction = 1 if delta > 0 else -1
        switch = self.at_end if direction > 0 else self.at_home
        hit = self._run(abs(delta), direction, self.c["speedMmS"], self.c["accelMmS2"], switch)
        if hit:
            self.homed = False
            raise ActuatorError(
                ("END" if direction > 0 else "HOME") + " switch hit at %.1f mm" % self.mm())

    def release(self):
        self.homed = False
        self.gpio.output(self.en_pin, self.gpio.HIGH)


def handle(actuator, line):
    parts = line.split()
    try:
        if parts == ["home"]:
            actuator.home()
        elif len(parts) == 2 and parts[0] == "move":
            actuator.move(float(parts[1]))
        elif parts == ["release"]:
            actuator.release()
        else:
            return "error unknown command"
    except ValueError:
        return "error not a number"
    except ActuatorError as e:
        actuator.release()
        return "error " + str(e)
    return "ok %.2f" % actuator.mm()


def main():
    try:
        import RPi.GPIO as gpio
    except Exception as e:  # not installed, or not a Pi
        print("error cannot use GPIO: %s" % str(e).replace("\n", " "), flush=True)
        return 1

    stop_event = threading.Event()
    commands = queue.Queue()
    actuator = Actuator(gpio, load_config(), stop_event)

    def quit_now(*_):
        stop_event.set()
        commands.put(None)

    signal.signal(signal.SIGTERM, quit_now)
    signal.signal(signal.SIGINT, quit_now)

    def read_commands():
        for line in sys.stdin:
            line = line.strip()
            if line == "stop":
                stop_event.set()
                commands.put("stop")
            elif line:
                commands.put(line)
        quit_now()  # the server went away

    threading.Thread(target=read_commands, daemon=True).start()
    try:
        while True:
            line = commands.get()
            if line is None:
                return 0
            if line == "stop":
                stop_event.clear()
                actuator.release()
                continue
            if stop_event.is_set():
                print("error stopped", flush=True)
                continue
            print(handle(actuator, line), flush=True)
    finally:
        # No gpio.cleanup(): that would let EN float and could turn the motor on.
        actuator.release()


if __name__ == "__main__":
    sys.exit(main())
