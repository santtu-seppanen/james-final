"""Runs actuator.py against a simulated carriage: python3 server/actuator_test.py"""
import json
import os
import threading
import unittest

import actuator

HERE = os.path.dirname(os.path.abspath(__file__))


class FakeGpio:
    BCM, OUT, IN, PUD_UP, LOW, HIGH = "bcm", "out", "in", "up", 0, 1

    def __init__(self, config, at_mm, wrong_way=False, home_wire_ok=True):
        self.pins = config["pins"]
        self.per_mm = config["stepsPerMm"]
        self.length = config["travelMm"] + 10
        self.at = int(at_mm * self.per_mm)  # real steps from the HOME switch
        self.sign = -1 if wrong_way else 1
        self.home_wire_ok = home_wire_ok
        self.out = {}

    def setwarnings(self, _): pass
    def setmode(self, _): pass

    def setup(self, pin, mode, initial=None, pull_up_down=None):
        if mode == self.OUT:
            self.out[pin] = initial

    def output(self, pin, value):
        rising = pin == self.pins["step"] and value and not self.out[pin]
        self.out[pin] = value
        if rising and not self.out[self.pins["enable"]]:
            self.at += self.sign * (1 if self.out[self.pins["dir"]] else -1)

    def input(self, pin):
        if pin == self.pins["home"]:
            return int(self.at <= 0 or not self.home_wire_ok)
        return int(self.at >= self.length * self.per_mm)


def make(at_mm, end_switch=True, **kwargs):
    with open(os.path.join(HERE, "actuator_config.json")) as f:
        config = json.load(f)
    # A short, fast axis, so that the tests don't take minutes.
    config.update(stepsPerMm=5, travelMm=100, speedMmS=800, homeSpeedMmS=800, accelMmS2=20000)
    config["useEndSwitch"] = end_switch
    if end_switch:
        config["pins"]["end"] = 25
    gpio = FakeGpio(config, at_mm, **kwargs)
    return actuator.Actuator(gpio, config, threading.Event()), gpio


class ActuatorTest(unittest.TestCase):
    def test_homes_from_anywhere_and_moves(self):
        for start in (-0.4, 0, 37, 110):
            a, gpio = make(start)
            self.assertEqual(actuator.handle(a, "home"), "ok 5.00")
            self.assertEqual(gpio.at, 25)
            self.assertEqual(actuator.handle(a, "move 80"), "ok 80.00")
            self.assertEqual(gpio.at, 400)
            self.assertEqual(actuator.handle(a, "move 5"), "ok 5.00")
            self.assertEqual(gpio.at, 25)

    def test_motor_is_off_until_used_and_after_release(self):
        a, gpio = make(20)
        en = gpio.pins["enable"]
        self.assertEqual(gpio.out[en], gpio.HIGH)
        actuator.handle(a, "home")
        self.assertEqual(gpio.out[en], gpio.LOW)
        actuator.handle(a, "release")
        self.assertEqual(gpio.out[en], gpio.HIGH)
        self.assertEqual(actuator.handle(a, "move 10"), "error not homed")

    def test_wrong_direction_is_caught_by_the_end_switch(self):
        a, gpio = make(60, wrong_way=True)
        self.assertIn("invertDir", actuator.handle(a, "home"))
        self.assertEqual(gpio.out[gpio.pins["enable"]], gpio.HIGH)

    def test_works_without_an_end_switch(self):
        a, gpio = make(37, end_switch=False)
        self.assertEqual(actuator.handle(a, "home"), "ok 5.00")
        self.assertEqual(actuator.handle(a, "move 100"), "ok 100.00")
        self.assertEqual(gpio.at, 500)

    def test_broken_home_wire(self):
        a, _ = make(60, home_wire_ok=False)
        self.assertIn("does not release", actuator.handle(a, "home"))

    def test_refuses_bad_positions(self):
        a, _ = make(20)
        actuator.handle(a, "home")
        for bad in ("move 101", "move -1", "move nan", "move x", "jump"):
            self.assertTrue(actuator.handle(a, bad).startswith("error"), bad)

    def test_hitting_a_switch_mid_move_stops_and_forgets_home(self):
        a, gpio = make(20)
        actuator.handle(a, "home")
        gpio.at += 200  # slipped 40 mm
        self.assertIn("END switch hit", actuator.handle(a, "move 100"))
        self.assertFalse(a.homed)
        self.assertEqual(gpio.out[gpio.pins["enable"]], gpio.HIGH)

    def test_stop(self):
        a, _ = make(20)
        actuator.handle(a, "home")
        a.stop_event.set()
        self.assertEqual(actuator.handle(a, "move 50"), "error stopped")


if __name__ == "__main__":
    unittest.main()
