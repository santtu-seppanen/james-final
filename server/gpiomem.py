"""The few GPIO functions actuator.py needs, straight on the Pi 3's registers.

Named like RPi.GPIO's. The libraries that work on today's kernels take some
20 microseconds for each pin read or write, too slow for 3200 steps a second;
this takes one or two. For BCM283x only (Pi 1-3): later Pis set their pull
resistors in another way.
"""
import mmap
import os
import time

BCM, OUT, IN, LOW, HIGH, PUD_UP = "bcm", 1, 0, 0, 1, 2

_FSEL, _SET, _CLR, _LEV, _PUD, _PUDCLK = 0, 7, 10, 13, 37, 38  # 32-bit words
_reg = None


def setmode(_mode):
    global _reg
    if _reg is None:
        with open("/proc/device-tree/compatible") as f:
            model = f.read()
        if not any(chip in model for chip in ("bcm2835", "bcm2836", "bcm2837")):
            raise RuntimeError("gpiomem.py is for the Pi 1-3")
        fd = os.open("/dev/gpiomem", os.O_RDWR | os.O_SYNC)
        _reg = memoryview(mmap.mmap(fd, 4096)).cast("I")
        os.close(fd)


def setup(pin, direction, initial=None, pull_up_down=None):
    if initial is not None:
        output(pin, initial)  # the level first, so the pin never shows the wrong one
    shift = pin % 10 * 3
    word = _FSEL + pin // 10
    _reg[word] = _reg[word] & ~(7 << shift) & 0xFFFFFFFF | direction << shift
    if pull_up_down is not None:
        _reg[_PUD] = pull_up_down
        time.sleep(0.0001)
        _reg[_PUDCLK] = 1 << pin
        time.sleep(0.0001)
        _reg[_PUD] = 0
        _reg[_PUDCLK] = 0


def output(pin, value):
    _reg[_SET if value else _CLR] = 1 << pin


def input(pin):
    return _reg[_LEV] >> pin & 1
