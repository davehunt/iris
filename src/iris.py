import collections
import configparser
import json
import logging
import math
import random
import subprocess
import threading
import time
from pathlib import Path

import blinkt
import buttonshim
from pubnub.callbacks import SubscribeCallback
from pubnub.enums import PNStatusCategory, PNReconnectionPolicy
from pubnub.pnconfiguration import PNConfiguration
from pubnub.pubnub import PubNub

config = configparser.ConfigParser()
config.read("config.ini")

LOG_FORMAT = "%(asctime)s:%(levelname)s:%(message)s"


class RecentLogHandler(logging.Handler):
    """Keeps the latest log lines so the web diagnostics page can fetch them."""

    def __init__(self, capacity=200):
        super().__init__()
        self.lines = collections.deque(maxlen=capacity)

    def emit(self, record):
        self.lines.append(self.format(record))


recent_logs = RecentLogHandler()
recent_logs.setFormatter(logging.Formatter(LOG_FORMAT))
started_at = time.time()


def read_revision():
    """The Git commit this code is running, or None outside a checkout."""
    try:
        result = subprocess.run(
            ["git", "-C", str(Path(__file__).resolve().parent), "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return result.stdout.strip() or None if result.returncode == 0 else None


revision = read_revision()

logging.basicConfig(
    level=logging.INFO,
    format=LOG_FORMAT,
    handlers=[logging.FileHandler("iris.log"), logging.StreamHandler(), recent_logs],
)

buttonshim.set_pixel(0, 0, 0)
buttonshim.set_brightness(0.1)
button_was_held = False

# Blinkt's green LED is far stronger than a screen's, so authored colours such as orange
# look yellow-green on the device. Scale each channel at the very last step, leaving the
# stored and published pixel values as authored.
# config.ini sets the default; a gain saved from the diagnostics page overrides it.
CHANNELS = ("red", "green", "blue")
CALIBRATION_DEFAULT = [
    config.getfloat("calibration", channel, fallback=default)
    for channel, default in zip(CHANNELS, (1.0, 0.55, 0.5))
]
CALIBRATION = list(CALIBRATION_DEFAULT)
_show_pixels = blinkt.show


def show_calibrated():
    authored = [list(pixel) for pixel in blinkt.pixels]
    for pixel in blinkt.pixels:
        for channel, gain in enumerate(CALIBRATION):
            pixel[channel] = min(255, round(pixel[channel] * gain))
    try:
        _show_pixels()
    finally:
        for pixel, original in zip(blinkt.pixels, authored):
            pixel[:] = original


blinkt.show = show_calibrated
blinkt.clear()
blinkt.show()

device1 = config["device1"]["name"]
device2 = config["device2"]["name"]

pnconfig = PNConfiguration()
pnconfig.subscribe_key = config["pubnub"]["subscribe_key"]
pnconfig.publish_key = config["pubnub"]["publish_key"]
pnconfig.user_id = device1
pnconfig.reconnect_policy = PNReconnectionPolicy.EXPONENTIAL
pubnub = PubNub(pnconfig)


class PresetsManager:
    _path = "presets.json"
    defaults = [
        {"name": "🩷", "pixels": [[247, 0, 162, 0.1]] * 8},
        {"name": "🎉", "pixels": [[255, 0, 0, 0.1]] * 8},
        {"name": "🙂", "pixels": [[0, 150, 14, 0.1]] * 8},
        {
            "name": "🫂",
            "pixels": [
                [4, 50, 255, 0.1],
                [0, 150, 255, 0.3],
                [0, 252, 255, 0.2],
                [117, 213, 255, 0.1],
                [117, 213, 255, 0.1],
                [0, 252, 255, 0.2],
                [0, 150, 255, 0.3],
                [4, 50, 255, 0.1],
            ],
        },
        {
            "name": "🌈",
            "pixels": [
                [255, 0, 0, 0.1],
                [255, 38, 0, 0.1],
                [255, 146, 0, 0.1],
                [254, 251, 0, 0.1],
                [0, 249, 0, 0.1],
                [4, 50, 255, 0.1],
                [147, 32, 146, 0.1],
                [255, 64, 255, 0.1],
            ],
        },
        {
            "name": "🍰",
            "pixels": [
                [255, 0, 0, 0.1],
                [234, 234, 234, 0.1],
                [247, 206, 70, 0.1],
                [247, 206, 70, 0.1],
                [234, 234, 234, 0.1],
                [234, 234, 234, 0.1],
                [247, 206, 70, 0.1],
                [247, 206, 70, 0.1],
            ],
        },
    ]

    def __init__(self):
        try:
            with open(self._path, mode="r") as fp:
                self.custom = json.load(fp)["presets"]
        except (FileNotFoundError, KeyError, json.JSONDecodeError):
            self.custom = []
        self.calibration = None
        try:
            with open(self._path, mode="r") as fp:
                saved = json.load(fp).get("calibration")
            if isinstance(saved, dict):
                self.calibration = {c: _clamp(float(saved[c])) for c in CHANNELS}
        except (OSError, KeyError, TypeError, ValueError):
            pass

    @property
    def presets(self):
        return self.defaults + self.custom

    def add(self, name, pixels, description=None):
        # TODO catch exception when preset name is not unique
        preset = {"name": name, "pixels": pixels}
        if description:
            preset["description"] = description
        self.custom.append(preset)
        self.save()

    def rename(self, from_name, to_name, description=None):
        for p in self.custom:
            if p.get("name") == from_name:
                p["name"] = to_name
                if description is not None:
                    if description:
                        p["description"] = description
                    else:
                        p.pop("description", None)
        self.save()

    def remove(self, name):
        self.custom[:] = [p for p in self.custom if p.get("name") != name]
        self.save()

    def save(self):
        with open("presets.json", mode="w") as fp:
            data = {"presets": self.custom}
            if self.calibration:
                data["calibration"] = self.calibration
            json.dump(data, fp, indent=4)


@buttonshim.on_press(
    [
        buttonshim.BUTTON_A,
        buttonshim.BUTTON_B,
        buttonshim.BUTTON_C,
        buttonshim.BUTTON_D,
        buttonshim.BUTTON_E,
    ]
)
def handle_button_press(button, pressed):
    press_button(buttonshim.NAMES[button])


@buttonshim.on_release(buttonshim.BUTTON_E)
def handle_button_release(button, pressed):
    release_button(buttonshim.NAMES[button])


@buttonshim.on_hold(buttonshim.BUTTON_E, hold_time=2)
def handle_button_hold(button):
    global button_was_held
    button_was_held = True
    connect()


def release_button(button):
    if button == buttonshim.NAMES[buttonshim.BUTTON_E] and not button_was_held:
        clear()


def press_button(button):
    if button not in (
        buttonshim.NAMES[buttonshim.BUTTON_A],
        buttonshim.NAMES[buttonshim.BUTTON_E],
    ):
        stop_effect()
    if button == buttonshim.NAMES[buttonshim.BUTTON_A]:
        send_pixels(f"{device2}_control")
    elif button == buttonshim.NAMES[buttonshim.BUTTON_B]:
        set_pixels(random.choice(pm.presets)["pixels"])
    elif button == buttonshim.NAMES[buttonshim.BUTTON_C]:
        set_pixels(pm.presets[0]["pixels"])
    elif button == buttonshim.NAMES[buttonshim.BUTTON_D]:
        random_pixels()
    elif button == buttonshim.NAMES[buttonshim.BUTTON_E]:
        global button_was_held
        button_was_held = False
    elif button == "firefox":
        start_effect(run_firefox)
    elif button == "thanksgiving":
        start_effect(run_thanksgiving)
    elif button in CHRISTMAS_EFFECTS:
        start_effect(CHRISTMAS_EFFECTS[button])


effect_lock = threading.RLock()
effect_stop = threading.Event()
effect_thread = None
effect_clock = time.monotonic


def start_effect(target):
    """Run an interruptible effect in the background, replacing any current one."""
    global effect_stop, effect_thread
    with effect_lock:
        stop_effect()
        effect_stop = threading.Event()
        effect_thread = threading.Thread(
            target=target, args=(effect_stop,), name="iris-effect", daemon=True
        )
        effect_thread.start()


def stop_effect():
    with effect_lock:
        thread = effect_thread
        if thread is None or not thread.is_alive():
            return
        effect_stop.set()
        if thread is not threading.current_thread():
            thread.join(timeout=2)


def show_frame(pixels):
    for i, p in enumerate(pixels):
        blinkt.set_pixel(i, *p)
    blinkt.show()


def _clamp(value, low=0.0, high=1.0):
    return max(low, min(high, value))


def _mix(a, b, amount):
    return [a[i] + (b[i] - a[i]) * amount for i in range(4)]


class FirefoxOrbit:
    """A gold fox and flowing ember tail orbit a blue/violet globe."""

    duration = 30.0
    num_pixels = 8
    orbit_period = 6.0
    max_brightness = 0.3

    def frame(self, t):
        fade = _clamp(min(t, self.duration - t) / 1.5)
        head = t * self.num_pixels / self.orbit_period
        pixels = []
        for i in range(self.num_pixels):
            globe = (1 + math.sin(math.tau * i / self.num_pixels - t * 0.4)) / 2
            pixel = _mix([18, 35, 160, 0.06], [85, 24, 185, 0.08], globe)
            # Circular lobes wrap the tail smoothly from LED 7 back to LED 0.
            for offset, width, strength, colour in (
                (2.5, 1.6, 0.65, [240, 48, 12, 0.18]),
                (1.25, 0.95, 0.85, [255, 106, 16, 0.24]),
                (0, 0.65, 1.0, [255, 192, 52, 0.28]),
            ):
                angle = math.tau * (i - head + offset) / self.num_pixels
                lobe = math.exp(
                    (math.cos(angle) - 1) / (width * math.tau / self.num_pixels) ** 2
                )
                pixel = _mix(pixel, colour, lobe * strength)
            pixels.append(
                [round(c) for c in pixel[:3]]
                + [round(_clamp(pixel[3] * fade, 0, self.max_brightness), 3)]
            )
        return pixels

    def resting_frame(self):
        return [[0, 0, 0, 0.0] for _ in range(self.num_pixels)]


FIREFOX_FRAME_DELAY = 0.05
FIREFOX_PUBLISH_INTERVAL = 0.5


class ThanksgivingHarvest:
    """A slow sweep of autumn leaves over a warm harvest glow."""

    duration = 30.0
    colours = [
        [190, 38, 12, 0.16], [240, 85, 12, 0.19],
        [255, 170, 35, 0.22], [165, 72, 12, 0.15],
    ]

    def frame(self, t):
        fade = _clamp(t / 2)
        movement = _clamp((self.duration - t) / 3)
        pixels = []
        for i in range(8):
            phase = i / 2 - t * 0.35
            index = math.floor(phase)
            colour = _mix(self.colours[index % 4], self.colours[(index + 1) % 4],
                          phase - index)
            pixel = _mix(self.colours[i % 4], colour, movement)
            pixels.append([round(c) for c in pixel[:3]]
                          + [math.floor(pixel[3] * fade * 1000 + 0.5) / 1000])
        return pixels

    def resting_frame(self):
        return self.frame(self.duration)


THANKSGIVING_FRAME_DELAY = 0.05
THANKSGIVING_PUBLISH_INTERVAL = 0.5


def run_animation(stop_event, celebration, frame_delay, publish_interval):
    start = effect_clock()
    last_publish = None
    while (
        not stop_event.is_set()
        and (elapsed := effect_clock() - start) < celebration.duration
    ):
        show_frame(celebration.frame(elapsed))
        # Publishing every frame would flood PubNub; the web view samples it.
        if last_publish is None or elapsed - last_publish >= publish_interval:
            send_pixels()
            last_publish = elapsed
        if stop_event.wait(frame_delay):
            return
    if not stop_event.is_set():
        show_frame(celebration.resting_frame())
        send_pixels()


def run_firefox(stop_event, orbit=None):
    run_animation(
        stop_event, orbit or FirefoxOrbit(),
        FIREFOX_FRAME_DELAY, FIREFOX_PUBLISH_INTERVAL,
    )


def run_thanksgiving(stop_event, harvest=None):
    run_animation(
        stop_event, harvest or ThanksgivingHarvest(),
        THANKSGIVING_FRAME_DELAY, THANKSGIVING_PUBLISH_INTERVAL,
    )


BOOT_BRIGHTNESS = 0.1
BOOT_FRAME_DELAY = 0.04
BOOT_TIMEOUT = 30
BOOT_BLUE = (0, 60, 255)
BOOT_GREEN = (0, 255, 40)
BOOT_RED = (255, 0, 0)
# (colour, seconds per pulse, number of pulses) for each outcome.
BOOT_PULSES = {
    "connecting": (BOOT_BLUE, 1.2, None),
    "connected": (BOOT_GREEN, 0.5, 2),
    "failed": (BOOT_RED, 0.35, 3),
}
boot_state = "booting"


def report_boot(state):
    """Advance booting -> connecting -> connected/failed; later changes are ignored."""
    global boot_state
    if boot_state == "booting" or (boot_state == "connecting" and state != "connecting"):
        boot_state = state


def boot_pulse_frame(t, state="connecting"):
    """All LEDs breathe together in the state's colour; each pulse starts and ends dark."""
    colour, period, count = BOOT_PULSES[state]
    if count is not None and t >= period * count:
        level = 0
    else:
        level = (1 - math.cos(math.tau * t / period)) / 2
    return [[*colour, round(BOOT_BRIGHTNESS * level, 3)] for _ in range(8)]


def run_boot(stop_event):
    def play(state, start):
        _, period, count = BOOT_PULSES[state]
        while (elapsed := effect_clock() - start) < period * count:
            show_frame(boot_pulse_frame(elapsed, state))
            if stop_event.wait(BOOT_FRAME_DELAY):
                return False
        return True

    start = effect_clock()
    period = BOOT_PULSES["connecting"][1]
    while effect_clock() - start < BOOT_TIMEOUT:
        elapsed = effect_clock() - start
        # Finish the current blue pulse so it always ends dark before the outcome.
        if boot_state in ("connected", "failed") and elapsed >= period and elapsed % period < BOOT_FRAME_DELAY:
            break
        show_frame(boot_pulse_frame(elapsed))
        if stop_event.wait(BOOT_FRAME_DELAY):
            return
    state = boot_state if boot_state == "connected" else "failed"
    if play(state, effect_clock()):
        show_frame([[0, 0, 0, 0]] * 8)
        send_pixels()


def _hash(n):
    """Integer hash in [0, 1); mirrors hash() in effects.js so frames match exactly."""
    x = ((n & 0xFFFFFFFF) ^ 0x9E3779B9) * 0x85EBCA6B & 0xFFFFFFFF
    x ^= x >> 13
    x = x * 0xC2B2AE35 & 0xFFFFFFFF
    x ^= x >> 16
    return x / 4294967296


def _smooth(x):
    return x * x * (3 - 2 * x)


class ChristmasEffect:
    """Base for the Christmas effects: 60 seconds that fade in and out, then clear."""

    duration = 60.0
    max_brightness = 0.3
    # Shuffles run an effect from this far in, past its own fade-in.
    shuffle_offset = 5.0

    def fade(self, t):
        return _clamp(min(t, self.duration - t) / 1.5)

    def pixel(self, pixel, fade=1.0):
        return [round(c) for c in pixel[:3]] + [
            math.floor(_clamp(pixel[3] * fade, 0, self.max_brightness) * 1000 + 0.5) / 1000
        ]

    def frame(self, t):
        fade = self.fade(t)
        return [self.pixel(self.led(i, t), fade) for i in range(8)]

    def resting_frame(self):
        return [[0, 0, 0, 0.0] for _ in range(8)]


class CandyCane(ChristmasEffect):
    """Red and white stripes drifting slowly along the LEDs."""

    def led(self, i, t):
        phase = (i - t / 1.2) % 4
        white = _smooth(_clamp(abs(phase - 2) - 0.5))
        return _mix([255, 0, 0, 0.2], [255, 255, 255, 0.2], white)


class ChristmasTree(ChristmasEffect):
    """A green garland with twinkling baubles and a gold star on the last LED."""

    baubles = [[255, 20, 20], [255, 60, 150], [40, 90, 255], [150, 50, 255]]
    base = [0, 150, 25, 0.08]

    def led(self, i, t):
        if i == 7:
            return [255, 190, 40, 0.22 + 0.04 * math.sin(t * 1.5)]
        # LED 6 stays plain green so the star stands apart from the baubles.
        if i == 6:
            return self.base
        period = 3 + _hash(i) * 3
        cycle = math.floor(t / period)
        on = math.sin(math.pi * _clamp((t / period - cycle - 0.15) / 0.7)) ** 2
        if _hash(i * 31 + cycle + 100) > 0.35:
            colour = self.baubles[math.floor(_hash(i * 17 + cycle + 200) * 4)]
            return _mix(self.base, colour + [0.25], on)
        return self.base


class Snowfall(ChristmasEffect):
    """White flakes drifting over a dim cold-blue night."""

    flakes = [
        (_hash(k) * 8, 0.5 + _hash(k + 9) * 0.9, 0.15 + _hash(k + 4) * 0.15)
        for k in range(7)
    ]

    def led(self, i, t):
        pixel = [30, 70, 180, 0.04]
        for start, speed, brightness in self.flakes:
            distance = abs(i - (start + speed * t) % 8)
            distance = min(distance, 8 - distance)
            pixel = _mix(
                pixel, [235, 245, 255, brightness], math.exp(-distance * distance / 0.3)
            )
        return pixel


class FairyLights(ChristmasEffect):
    """Warm white lights, each breathing slowly out of phase."""

    def led(self, i, t):
        breath = (1 + math.sin(t * 0.9 + i * 2.1 + _hash(i) * 3)) / 2
        return _mix([255, 120, 20, 0.05], [255, 200, 90, 0.25], _smooth(breath))


class Wreath(ChristmasEffect):
    """A red and green wave rolling along the LEDs."""

    def led(self, i, t):
        wave = _smooth((1 + math.sin(t * 0.8 - i * 0.9)) / 2)
        return _mix([0, 200, 30, 0.2], [255, 0, 0, 0.22], wave)


def advent_day(now=None):
    """Dec 1-26 return the date; anything else counts as Christmas morning (25)."""
    now = now or time.localtime()
    return now.tm_mday if now.tm_mon == 12 and now.tm_mday <= 26 else 25


class AdventCandles(ChristmasEffect):
    """Eight candles, one more lit every 3 days; sparkling gold on Christmas morning."""

    def __init__(self, day=None):
        self.day = advent_day() if day is None else day

    duration = 60.0

    def fade(self, t):
        return _clamp(t / 1.5)

    def led(self, i, t):
        if self.day < 25:
            if i >= math.ceil(self.day / 3):
                return [90, 40, 120, 0.05]
            flicker = 0.85 + 0.15 * math.sin(t * 7 + i * 3) * math.sin(t * 3.1 + i)
            return [255, 140 + 40 * flicker, 30, 0.25 * flicker]
        dawn = _smooth(_clamp(t / 6))
        swell = (1 + math.sin(t * 0.5 - i * 0.6)) / 2
        pixel = _mix([255, 110, 15, 0.04], [255, 185, 60, 0.2], _smooth(swell) * 0.6 + 0.2)
        pixel = _mix([255, 110, 15, 0.03], pixel, dawn)
        period = 1.6 + _hash(i + 50) * 1.6
        cycle = math.floor(t / period)
        if _hash(i * 13 + cycle + 300) > 0.4:
            flash = math.exp(-((t / period - cycle - 0.2) ** 2) / 0.01) * dawn
            pixel = _mix(pixel, [255, 250, 235, 0.3], flash)
        return pixel

    def resting_frame(self):
        return self.frame(self.duration)


NEW_YEAR_COLOURS = [
    [255, 40, 60], [255, 170, 30], [60, 220, 120],
    [40, 150, 255], [190, 70, 255], [255, 255, 255],
]


class Fireworks(ChristmasEffect):
    """Bursts that flare white, then spread in a colour along the strip and fade."""

    period = 2.2
    colours = NEW_YEAR_COLOURS[:5]
    base = [10, 15, 40, 0.03]
    core_colour = [255, 255, 255, 0.3]
    centre = None  # a fixed launch point, or None for a random one each burst

    def led(self, i, t):
        cycle = math.floor(t / self.period)
        age = t - cycle * self.period
        centre = self.centre
        if centre is None:
            centre = 1.5 + _hash(cycle * 7 + 500) * 5
        colour = self.colours[math.floor(_hash(cycle * 11 + 600) * len(self.colours))]
        distance = abs(i - centre)
        ring = math.exp(-((distance - age * 4) ** 2) / 0.5) * _clamp(1 - age / 1.6)
        core = math.exp(-age * age / 0.01) * math.exp(-distance * distance / 1.5)
        pixel = _mix(self.base, colour + [0.28], _clamp(ring))
        return _mix(pixel, self.core_colour, core)


class Countdown(ChristmasEffect):
    """Ten seconds of LEDs going out one by one, then a golden midnight flash."""

    duration = 20.0

    def led(self, i, t):
        if t < 10:
            level = _clamp(((8 - i) * 1.25 - t) / 0.3)
            return _mix([20, 25, 60, 0.03], [190, 215, 255, 0.22], level)
        age = t - 10
        glow = [255, 175, 40, 0.06 + 0.2 * _clamp(1 - age / 8)]
        period = 0.9 + _hash(i + 700) * 0.8
        cycle = math.floor(age / period)
        if _hash(i * 13 + cycle + 800) > 0.5:
            spark = math.exp(-((age / period - cycle - 0.2) ** 2) / 0.01)
            glow = _mix(glow, [255, 255, 255, 0.3], spark)
        return _mix(glow, [255, 255, 255, 0.3], math.exp(-age * age / 0.4))


class Champagne(ChristmasEffect):
    """Pale gold bubbles rising through a warm amber glow."""

    bubbles = [
        (_hash(k + 900) * 8, 0.8 + _hash(k + 910) * 1.2, 0.12 + _hash(k + 920) * 0.15)
        for k in range(6)
    ]

    def led(self, i, t):
        swell = (1 + math.sin(t * 0.7 + i * 0.5)) / 2
        pixel = _mix([200, 110, 15, 0.04], [255, 170, 40, 0.1], swell)
        for k, (start, speed, brightness) in enumerate(self.bubbles):
            distance = abs(i - (start + speed * t) % 8)
            distance = min(distance, 8 - distance)
            shimmer = 0.7 + 0.3 * math.sin(t * 5 + k)
            pixel = _mix(
                pixel,
                [255, 240, 200, brightness * shimmer],
                math.exp(-distance * distance / 0.15),
            )
        return pixel


class Confetti(ChristmasEffect):
    """Quick multicolour flickers that pop and fade at different speeds."""

    def led(self, i, t):
        period = 0.4 + _hash(i + 1300) * 0.5
        cycle = math.floor(t / period)
        phase = t / period - cycle
        colour = NEW_YEAR_COLOURS[math.floor(_hash(i * 29 + cycle + 1400) * 6)]
        on = _clamp(phase / 0.1) * (1 - phase)
        return _mix([10, 10, 20, 0.03], colour + [0.25], on)


class DiyaLights(ChristmasEffect):
    """Eight diyas light one by one, then flicker gently and settle to a steady glow."""

    shuffle_offset = 0.0
    settle = 3.0
    colours = [
        [255, 110, 20], [255, 147, 41], [255, 183, 76], [255, 147, 41],
        [255, 147, 41], [255, 183, 76], [255, 147, 41], [255, 110, 20],
    ]

    def __init__(self, duration=60.0):
        self.duration = duration

    def led(self, i, t):
        lit = _clamp((t - i * 0.5) / 0.4)
        if lit == 0:
            return [0, 0, 0, 0.0]
        p1 = _hash(i * 4 + 1000) * 2 * math.pi
        p2 = _hash(i * 4 + 1001) * 2 * math.pi
        w1 = 1.3 + _hash(i * 4 + 1002) * 0.8
        w2 = 2.9 + _hash(i * 4 + 1003) * 1.4
        amplitude = _clamp((self.duration - t) / self.settle)
        wave = 0.3 * math.sin(w1 * t + p1) + 0.2 * math.sin(w2 * t + p2)
        level = 0.5 + wave * amplitude
        r, g, b = self.colours[i]
        return [r, g * (0.85 + 0.15 * level), b, (0.08 + 0.12 * level) * lit]

    def fade(self, t):
        return 1.0

    def resting_frame(self):
        return self.frame(self.duration)


class Rangoli(ChristmasEffect):
    """A symmetric magenta, turquoise, violet and gold ripple flowing out from the centre."""

    colours = [[255, 0, 144], [0, 206, 190], [148, 0, 211], [255, 183, 76]]

    def led(self, i, t):
        phase = abs(i - 3.5) - 1.5 * t
        index = math.floor(phase)
        frac = _clamp((phase - index - 0.7) / 0.3)
        a = self.colours[index % 4] + [0]
        b = self.colours[(index + 1) % 4] + [0]
        pixel = _mix(a, b, frac)
        pixel[3] = 0.15 + 0.03 * math.sin(4 * t + i)
        return pixel


class Bursts(Fireworks):
    """Fireworks in the Diwali palette, always launching from the centre with a gold flash."""

    colours = [[255, 0, 144], [0, 206, 190], [148, 0, 211], [0, 230, 90], [255, 183, 76]]
    base = [30, 10, 60, 0.04]
    core_colour = [255, 183, 76, 0.3]
    centre = 3.5


class Chase(ChristmasEffect):
    """A pink light chases round the strip trailing a soft glow, drifting towards red."""

    def led(self, i, t):
        head = t * 8 / 3
        behind = (head - i) % 8
        glow = math.exp(-behind / 1.6)
        drift = (1 + math.sin(t * 0.3)) / 2
        colour = _mix([247, 0, 162, 0.28], [235, 0, 40, 0.28], drift)
        return _mix([60, 0, 30, 0.03], colour, glow)


class Heartbeat(ChristmasEffect):
    """A lub-dub pulse that spreads out from the centre of the strip."""

    period = 1.4

    def led(self, i, t):
        tau = t % self.period - abs(i - 3.5) * 0.05
        pulse = math.exp(-((tau - 0.1) ** 2) / 0.006)
        pulse += 0.65 * math.exp(-((tau - 0.4) ** 2) / 0.01)
        return _mix([70, 0, 10, 0.04], [255, 10, 50, 0.3], _clamp(pulse))


class Candlelight(ChristmasEffect):
    """Rose-gold candle flames flickering independently."""

    def led(self, i, t):
        p1 = _hash(i * 4 + 1500) * 2 * math.pi
        p2 = _hash(i * 4 + 1501) * 2 * math.pi
        w1 = 1.5 + _hash(i * 4 + 1502)
        w2 = 3.1 + _hash(i * 4 + 1503) * 1.5
        level = 0.5 + 0.3 * math.sin(w1 * t + p1) + 0.2 * math.sin(w2 * t + p2)
        return [255, 40 + 50 * level, 50 + 20 * level, 0.06 + 0.16 * level]


class Sweethearts(ChristmasEffect):
    """Two lights, pink and red, drift together, merge in a warm glow, then part."""

    def led(self, i, t):
        apart = (1 + math.cos(2 * math.pi * t / 14)) / 2
        pink = 3.5 - 3 * apart
        red = 3.5 + 3 * apart
        pixel = [40, 0, 25, 0.03]
        pixel = _mix(pixel, [255, 60, 160, 0.25], math.exp(-((i - pink) ** 2) / 0.5))
        pixel = _mix(pixel, [255, 0, 40, 0.25], math.exp(-((i - red) ** 2) / 0.5))
        merge = _clamp(1 - apart * 4) * math.exp(-((i - 3.5) ** 2) / 3)
        return _mix(pixel, [255, 120, 170, 0.3], merge)


class Leaves(ChristmasEffect):
    """Autumn leaves drifting along the strip at different speeds."""

    colours = [[190, 38, 12], [240, 85, 12], [255, 170, 35], [165, 72, 12]]
    leaves = [
        (_hash(k + 2200) * 8, 0.4 + _hash(k + 2210) * 0.6,
         math.floor(_hash(k + 2220) * 4), 0.15 + _hash(k + 2230) * 0.1)
        for k in range(6)
    ]

    def led(self, i, t):
        pixel = [60, 25, 5, 0.04]
        for start, speed, colour, brightness in self.leaves:
            distance = abs(i - (start + speed * t) % 8)
            distance = min(distance, 8 - distance)
            pixel = _mix(
                pixel, self.colours[colour] + [brightness], math.exp(-distance * distance / 0.4)
            )
        return pixel


class Gratitude(ChristmasEffect):
    """One warm light for every few seconds, counting blessings until all eight glow."""

    shuffle_offset = 0.0

    def led(self, i, t):
        lit = _smooth(_clamp((t - 1 - i * 5) / 2))
        breath = (1 + math.sin(t * 0.8 + i * 0.9)) / 2
        return _mix([0, 0, 0, 0], [255, 170, 60, 0.12 + 0.06 * breath], lit)


class Rainbow(ChristmasEffect):
    """The full spectrum wrapped around the eight LEDs, turning slowly and breathing."""

    duration = 30.0

    def led(self, i, t):
        hue = ((t * 40 + i * 45) % 360) / 60
        x = 1 - abs(hue % 2 - 1)
        r, g, b = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]][math.floor(hue)]
        return [r * 255, g * 255, b * 255, 0.15 + 0.04 * math.sin(t * 1.5 - i * 0.4)]


WORDLE_WORDS = (
    "able acid aged also area army away baby back ball band bank base bath bear beat "
    "bell belt bird blue boat body bone book born both bowl calm came camp card care "
    "cast cave city clay club coal coat cold cook cool corn cost crew dark data date "
    "dawn dear deep desk dirt dish door down draw drop duck dust each earn east easy "
    "edge face fact fair fall farm fast fear feel fill film find fire fish five flag "
    "flat flow food foot form four free from fuel full game gift girl glad goal gold "
    "good grow hair half hall hand hard harm hate heat help herb hill hold home hope "
    "hour huge idea iron join jump keep kind king lake lamp land last late lead leaf "
    "left life lift lime line list live lock long look loud love luck made mail main "
    "make many mark meal mean milk mind mint moon more most move much name near neck "
    "news nice nine none nose note once only open pack page pain pair park part past "
    "path pick pink plan play pond pool poor port rain rate read real rest rice rich "
    "ride ring rise road rock roof room root rose sale salt sand seed seem sell ship "
    "shop show sick side sing size skin slow snow soft soil some song soon sort soul "
    "star stay step stop such sure swim take talk tall team tell tent test than that "
    "them then they thin this time tiny told tone tool town tree trip true tune turn "
    "twin unit upon used very view wait wake walk wall want warm wash wave weak wear "
    "week well west what when whom wide wife wild will wind wine wing wise wish with "
    "wood word work yard year your zero zone"
).split()


def wordle_feedback(guess, answer):
    """Feedback for a guess (0 gray, 1 yellow, 2 green), counting repeated letters like Wordle."""
    row = [2 if guess[p] == answer[p] else 0 for p in range(4)]
    spare = collections.Counter(answer[p] for p in range(4) if row[p] != 2)
    for p in range(4):
        if row[p] == 0 and spare[guess[p]] > 0:
            row[p] = 1
            spare[guess[p]] -= 1
    return row


class Wordle(ChristmasEffect):
    """A real four-letter Wordle game played out across two-LED tiles, then a new word."""

    round_length = 2.2
    rounds = 6
    cycle_length = 17.0
    fade_length = 1.0
    # Empty and gray tiles are both off, then yellow and green.
    colours = [[0, 0, 0, 0], [0, 0, 0, 0], [255, 204, 0, 0.2], [0, 143, 0, 0.2]]
    solved = [255, 255, 200, 0.3]

    def __init__(self):
        self.games = {}
        self.logged = None

    def play(self, cycle):
        """The (guesses, feedback rows) of a hard-mode game: every guess fits all earlier feedback."""
        if cycle not in self.games:
            def roll(n):
                return _hash(cycle * 1000 + n)

            secret = WORDLE_WORDS[math.floor(roll(0) * len(WORDLE_WORDS))]
            guesses, rows = [], []
            while True:
                fits = [
                    w for w in WORDLE_WORDS
                    if w != secret
                    and all(wordle_feedback(g, w) == row for g, row in zip(guesses, rows))
                ]
                if len(guesses) == self.rounds - 1 or not fits:
                    guess = secret
                else:
                    guess = fits[math.floor(roll(100 + len(guesses)) * len(fits))]
                guesses.append(guess)
                rows.append(wordle_feedback(guess, secret))
                if guess == secret:
                    break
            self.games = {cycle: (guesses, rows)}
        return self.games[cycle]

    def game(self, cycle):
        return self.play(cycle)[1]

    def log_progress(self, cycle, r, guesses, rows):
        if self.logged == (cycle, r):
            return
        self.logged = (cycle, r)
        marks = "".join("⬛🟨🟩"[v] for v in rows[r])
        if r == len(guesses) - 1:
            logging.info(
                f"wordle: guess {r + 1}/{self.rounds} {guesses[r].upper()} {marks} "
                f"solved {guesses[r].upper()} in {r + 1}"
            )
        else:
            logging.info(f"wordle: guess {r + 1}/{self.rounds} {guesses[r].upper()} {marks}")

    def frame(self, t):
        cycle = math.floor(t / self.cycle_length)
        local = t - cycle * self.cycle_length
        guesses, rows = self.play(cycle)
        r = min(math.floor(local / self.round_length), len(rows) - 1)
        self.log_progress(cycle, r, guesses, rows)
        return super().frame(t)

    def led(self, i, t):
        cycle = math.floor(t / self.cycle_length)
        local = t - cycle * self.cycle_length
        rows = self.game(cycle)
        r = min(math.floor(local / self.round_length), len(rows) - 1)
        slot = i // 2
        before = rows[r - 1][slot] + 1 if r else 0
        after = rows[r][slot] + 1
        flip = _clamp((local - r * self.round_length - slot * 0.3) / 0.5)
        if before == after:
            pixel = self.colours[after]
        elif flip < 0.5:
            pixel = _mix(self.colours[before], self.colours[0], _smooth(flip * 2))
        else:
            pixel = _mix(self.colours[0], self.colours[after], _smooth(flip * 2 - 1))
        celebrate = local - ((len(rows) - 1) * self.round_length + 1.6)
        if celebrate > 0:
            glint = math.exp(-((i - (celebrate * 8) % 12 + 2) ** 2) / 1.2)
            burst = 0.5 * math.exp(-celebrate * 4)
            pixel = _mix(pixel, self.solved, max(glint * 0.8, burst))
        fade = _smooth(_clamp((local - (self.cycle_length - self.fade_length)) / self.fade_length))
        return _mix(pixel, self.colours[0], fade)


class SpellingBee(ChristmasEffect):
    """A honey-yellow ripple chasing along the hive with dark gaps, and a pangram sweep."""

    def led(self, i, t):
        wave = (1 + math.sin(t * 1.8 - i * 0.8)) / 2
        centre = 0.08 if i in (3, 4) else 0
        on = _smooth(_clamp((wave - 0.4) / 0.4))
        pixel = _mix([0, 0, 0, 0], [255, 204, 0, 0.2 + centre], on)
        sweep = math.exp(-((i - ((t % 10) * 4 - 2)) ** 2) / 0.8)
        return _mix(pixel, [255, 250, 200, 0.3], sweep)


class Connections(ChristmasEffect):
    """Four pairs of lights revealing their group colours in a different order each round."""

    cycle_length = 14.0
    neutral = [0, 0, 0, 0]
    colours = [[255, 204, 0], [0, 143, 0], [10, 37, 255], [121, 57, 155]]

    def led(self, i, t):
        cycle = math.floor(t / self.cycle_length)
        local = t - cycle * self.cycle_length
        group = i // 2
        order = sorted(range(4), key=lambda g: _hash(cycle * 4 + g + 400))
        slot = order.index(group)
        reveal = 1.5 + sum(1.5 + _hash(cycle * 4 + k + 450) * 1.5 for k in range(slot))
        on = _smooth(_clamp((local - reveal) / 0.6))
        pixel = _mix(self.neutral, self.colours[group] + [0.2], on)
        flash = 0.5 * math.exp(-((local - reveal - 0.2) ** 2) / 0.08)
        pixel = _mix(pixel, [255, 255, 255, 0.3], flash)
        return _mix(pixel, self.neutral, _smooth(_clamp((local - 12.5) / 1.5)))


class Mini(ChristmasEffect):
    """Black squares stay dark while a blue cursor fills in the rest, then gold when solved."""

    cycle_length = 18.0
    step = 1.3
    empty = [70, 70, 80, 0.05]
    filled = [235, 235, 240, 0.18]
    blue = [10, 37, 255, 0.25]
    black = [0, 0, 0, 0]

    def led(self, i, t):
        cycle = math.floor(t / self.cycle_length)
        local = t - cycle * self.cycle_length
        blacks = sorted(range(8), key=lambda n: _hash(cycle * 8 + n + 900))[:2]
        if i in blacks:
            return self.black
        whites = [n for n in range(8) if n not in blacks]
        k = whites.index(i)
        typed = 1 + (k + 1) * self.step
        pixel = _mix(self.empty, self.filled, _smooth(_clamp((local - typed) / 0.3)))
        cursor = _smooth(_clamp((local - 1 - k * self.step) / 0.2))
        pixel = _mix(pixel, self.blue, cursor * (1 - _smooth(_clamp((local - typed) / 0.2))))
        done = 1 + len(whites) * self.step
        gold = math.exp(-((local - done - i * 0.15 - 0.4) ** 2) / 0.15)
        pixel = _mix(pixel, [255, 200, 50, 0.3], gold)
        pixel = _mix(self.black, pixel, _smooth(_clamp(local / 0.8)))
        return _mix(pixel, self.black, _smooth(_clamp((local - 16.5) / 1.5)))


class Turkey(ChristmasEffect):
    """A turkey's tail fanning out from the centre in feather colours, then folding back."""

    feathers = [[190, 38, 12], [240, 85, 12], [255, 170, 35], [150, 70, 15]]

    def led(self, i, t):
        spread = (1 + math.sin(2 * math.pi * t / 9)) / 2
        d = abs(i - 3.5) / 3.5
        on = _clamp((0.25 + 0.75 * spread - d) / 0.2)
        colour = self.feathers[min(3, int(d * 4))]
        return _mix([40, 15, 5, 0.03], colour + [0.22], on)


class BlackFriday(ChristmasEffect):
    """Sale red with a white price-tag sweep and a soft doorbuster flash."""

    def led(self, i, t):
        phase = t % 3.0
        pos = phase / 1.2 * 10 - 1
        sweep = math.exp(-((i - pos) ** 2) / 0.8) if phase < 1.2 else 0.0
        flash = math.exp(-((phase - 2.2) ** 2) / 0.05)
        pixel = _mix([200, 0, 20, 0.1], [255, 255, 255, 0.28], sweep)
        return _mix(pixel, [255, 40, 40, 0.3], flash)


class Shuffle(ChristmasEffect):
    """Plays an event's effects in a random order, crossfading between each.

    Segments are picked at random (never repeating the previous one) from
    `effects`; `opening` and `finale` pin the first and last segment. A finale
    leaves the lights on, so the shuffle then ends steadily lit like a preset.
    It runs for an hour unless interrupted.
    """

    duration = 3600.0
    segment = 45.0
    blend = 3.0

    def __init__(self, effects, seed=None, opening=None, finale=None):
        if seed is None:
            seed = random.randrange(1 << 20)
        self.finale = finale
        count = int(self.duration // self.segment)
        self.sequence = [opening or effects[math.floor(_hash(seed) * len(effects))]]
        for k in range(1, count):
            options = [e for e in effects if e is not self.sequence[-1]]
            self.sequence.append(options[math.floor(_hash(seed + k) * len(options))])
        if finale is not None:
            self.sequence[-1] = finale

    def start(self, k):
        return max(0.0, k * self.segment - self.blend)

    def segment_frame(self, k, t):
        effect = self.sequence[k]
        return effect.frame(t - self.start(k) + effect.shuffle_offset)

    def fade(self, t):
        fade_out = 1.0 if self.finale else _clamp((self.duration - t) / 1.5)
        return min(_clamp(t / 1.5), fade_out)

    def frame(self, t):
        last = len(self.sequence) - 1
        k = min(math.floor(t / self.segment), last)
        pixels = self.segment_frame(k, t)
        blend_start = (k + 1) * self.segment - self.blend
        if k < last and t >= blend_start:
            amount = _smooth(_clamp((t - blend_start) / self.blend))
            pixels = [
                _mix(p, q, amount) for p, q in zip(pixels, self.segment_frame(k + 1, t))
            ]
        fade = self.fade(t)
        return [self.pixel(p, fade) for p in pixels]

    def resting_frame(self):
        if self.finale:
            return self.finale.resting_frame()
        return super().resting_frame()


class DiwaliShuffle(Shuffle):
    """Rangoli and bursts take turns between lit diyas, which also end the shuffle."""

    def __init__(self, seed=None):
        super().__init__(
            [Rangoli(), Bursts()], seed,
            opening=DiyaLights(self.segment), finale=DiyaLights(self.segment),
        )


class ChristmasShuffle(Shuffle):
    def __init__(self, seed=None):
        super().__init__([CandyCane(), ChristmasTree(), Snowfall(), FairyLights(), Wreath()], seed)


class NewYearShuffle(Shuffle):
    def __init__(self, seed=None):
        super().__init__([Fireworks(), Champagne(), Confetti()], seed)


class ValentinesShuffle(Shuffle):
    def __init__(self, seed=None):
        super().__init__([Chase(), Heartbeat(), Candlelight(), Sweethearts()], seed)


class ThanksgivingShuffle(Shuffle):
    def __init__(self, seed=None):
        super().__init__([Leaves(), Turkey(), BlackFriday(), Gratitude()], seed)


CHRISTMAS_FRAME_DELAY = 0.05
CHRISTMAS_PUBLISH_INTERVAL = 0.5


def run_christmas(stop_event, effect):
    run_animation(
        stop_event, effect, CHRISTMAS_FRAME_DELAY, CHRISTMAS_PUBLISH_INTERVAL
    )


def run_candy_cane(stop_event, effect=None):
    run_christmas(stop_event, effect or CandyCane())


def run_xmas_tree(stop_event, effect=None):
    run_christmas(stop_event, effect or ChristmasTree())


def run_snowfall(stop_event, effect=None):
    run_christmas(stop_event, effect or Snowfall())


def run_fairy_lights(stop_event, effect=None):
    run_christmas(stop_event, effect or FairyLights())


def run_wreath(stop_event, effect=None):
    run_christmas(stop_event, effect or Wreath())


def run_advent(stop_event, effect=None):
    run_christmas(stop_event, effect or AdventCandles())


def run_fireworks(stop_event, effect=None):
    run_christmas(stop_event, effect or Fireworks())


def run_countdown(stop_event, effect=None):
    run_christmas(stop_event, effect or Countdown())


def run_champagne(stop_event, effect=None):
    run_christmas(stop_event, effect or Champagne())


def run_confetti(stop_event, effect=None):
    run_christmas(stop_event, effect or Confetti())


def _runner(cls):
    def run(stop_event, effect=None):
        run_christmas(stop_event, effect or cls())

    return run


CHRISTMAS_EFFECTS = {
    "rainbow": _runner(Rainbow),
    "diya_lights": _runner(DiyaLights),
    "rangoli": _runner(Rangoli),
    "bursts": _runner(Bursts),
    "diwali_shuffle": _runner(DiwaliShuffle),
    "xmas_shuffle": _runner(ChristmasShuffle),
    "newyear_shuffle": _runner(NewYearShuffle),
    "valentines_shuffle": _runner(ValentinesShuffle),
    "thanksgiving_shuffle": _runner(ThanksgivingShuffle),
    "valentines": _runner(Chase),
    "heartbeat": _runner(Heartbeat),
    "candlelight": _runner(Candlelight),
    "sweethearts": _runner(Sweethearts),
    "leaves": _runner(Leaves),
    "gratitude": _runner(Gratitude),
    "wordle": _runner(Wordle),
    "spelling_bee": _runner(SpellingBee),
    "connections": _runner(Connections),
    "mini": _runner(Mini),
    "turkey": _runner(Turkey),
    "black_friday": _runner(BlackFriday),
    "candy_cane": run_candy_cane,
    "xmas_tree": run_xmas_tree,
    "snowfall": run_snowfall,
    "fairy_lights": run_fairy_lights,
    "wreath": run_wreath,
    "advent": run_advent,
    "fireworks": run_fireworks,
    "countdown": run_countdown,
    "champagne": run_champagne,
    "confetti": run_confetti,
}


def clear():
    stop_effect()
    blinkt.clear()
    blinkt.show()
    send_pixels()


def marquee(pattern, delay=0.1, duration=10):
    clear()
    pixels = [[0, 0, 0, 0]] * blinkt.NUM_PIXELS
    start_time = time.time()
    while time.time() - start_time < duration:
        pixels.append(next(pattern))
        pixels.pop(0)
        set_pixels(pixels)
        time.sleep(0.1)
    clear()


def beam(color):
    decay_factor = 1.5
    num_pixels = blinkt.NUM_PIXELS
    bright_pixel = -1
    direction = 1

    for _ in range((num_pixels * 4) - 3):
        for x in range(num_pixels):
            pixel = blinkt.get_pixel(x)
            blinkt.set_pixel(x, pixel[0] / decay_factor, 0, 0)
        bright_pixel += direction

        if bright_pixel >= num_pixels - 1:
            bright_pixel = num_pixels - 1
            direction = -abs(direction)
        if bright_pixel <= 0:
            bright_pixel = 0
            direction = abs(direction)

        blinkt.set_pixel(bright_pixel, *color)
        blinkt.show()
        send_pixels()
        time.sleep(0.05)
    clear()


def random_pixels():
    for i in range(blinkt.NUM_PIXELS):
        blinkt.set_pixel(
            i,
            random.randint(0, 255),
            random.randint(0, 255),
            random.randint(0, 255),
        )
    blinkt.show()
    send_pixels()


def random_blink():
    t_end = time.time() + 30
    while time.time() < t_end:
        random_pixels()
        time.sleep(0.05)
    clear()


def publish_message(message, channel=None):
    channel = channel or f"{pnconfig.user_id}_status"
    logging.info(f"publish: channel:{channel}, message:{message}")
    pubnub.publish().channel(channel).message(message).pn_async(my_publish_callback)


def send_presets():
    publish_message({"presets": pm.presets})


def device_info():
    return {
        "uptime": round(time.time() - started_at),
        "revision": revision,
        "calibration": dict(zip(CHANNELS, CALIBRATION)),
        "calibration_default": dict(zip(CHANNELS, CALIBRATION_DEFAULT)),
    }


def set_calibration(message):
    """Apply (and keep) per-channel LED gains, or go back to the config.ini defaults."""
    if message.get("reset"):
        pm.calibration = None
        CALIBRATION[:] = CALIBRATION_DEFAULT
    else:
        pm.calibration = {c: _clamp(float(message[c])) for c in CHANNELS}
        CALIBRATION[:] = [pm.calibration[c] for c in CHANNELS]
    pm.save()
    blinkt.show()
    send_info()


def send_info():
    publish_message({"info": device_info()})


def recent_log_lines(limit=100, line_chars=300, payload_chars=24000):
    """Newest log lines trimmed to fit a PubNub message (32 KiB), since some lines embed whole payloads."""
    lines = []
    total = 0
    for line in reversed(list(recent_logs.lines)[-limit:]):
        line = line if len(line) <= line_chars else line[:line_chars] + "…"
        total += len(line) + 4
        if total > payload_chars:
            break
        lines.append(line)
    return lines[::-1]


def send_logs():
    publish_message({"logs": recent_log_lines(), "info": device_info()})


def start_update():
    """Ask systemd to run the managed updater; it needs a sudoers rule (see docs)."""
    try:
        subprocess.run(
            ["sudo", "-n", "systemctl", "start", "--no-block", "iris-update.service"],
            check=True,
            capture_output=True,
            timeout=15,
        )
        status = "started"
    except (OSError, subprocess.SubprocessError) as error:
        logging.error(f"update failed to start: {error}")
        status = "unavailable"
    publish_message({"update": status})


def send_pixels(channel=None):
    pixels = [blinkt.get_pixel(i) for i in range(blinkt.NUM_PIXELS)]
    publish_message({"command": "setPixels", "pixels": pixels}, channel)


def set_pixels(pixels):
    for i, p in enumerate(pixels):
        blinkt.set_pixel(i, *p)
    blinkt.show()
    send_pixels()


def get_all_pixels():
    return [blinkt.get_pixel(i) for i in range(blinkt.NUM_PIXELS)]


def my_publish_callback(result, status):
    if status.is_error():
        logging.error(status.__dict__)
        logging.error(status.error_data.__dict__)
    else:
        logging.info(result.timetoken)


class MySubscribeCallback(SubscribeCallback):
    def presence(self, pubnub, event):
        action = event.event
        channel = event.channel
        userId = event.uuid
        timeToken = event.timetoken
        occupancy = event.occupancy
        state = event.user_metadata
        logging.info(
            f"presence: action:{action} channel:{channel} userId:{userId} timeToken:{timeToken} occupancy:{occupancy} state:{state}"
        )

    def status(self, pubnub, status):
        if status.category == PNStatusCategory.PNUnexpectedDisconnectCategory:
            logging.warn("Disconnected")
            buttonshim.set_pixel(255, 255, 0)
            report_boot("failed")
            time.sleep(5)
            connect()
        elif status.category == PNStatusCategory.PNConnectedCategory:
            logging.info("Connected")
            buttonshim.set_pixel(0, 255, 0)
            report_boot("connected")
            send_pixels()
            send_presets()
        elif status.category == PNStatusCategory.PNDecryptionErrorCategory:
            logging.error("Error")
            buttonshim.set_pixel(255, 0, 0)
            report_boot("failed")
            time.sleep(5)
            connect()

    def message(self, pubnub, message):
        logging.info(f"message: {message.message}")
        command = message.message["command"]
        if command == "setPixels":
            stop_effect()
            set_pixels(message.message["pixels"])
        elif command == "clearPixels":
            clear()
        elif command == "getPixels":
            send_pixels()
        elif command == "pressButton":
            # Remote presses emulate a full press and release.
            press_button(message.message["button"])
            release_button(message.message["button"])
        elif command == "getPresets":
            send_presets()
        elif command == "getLogs":
            send_logs()
        elif command == "getInfo":
            send_info()
        elif command == "setCalibration":
            set_calibration(message.message)
        elif command == "update":
            start_update()
        elif command == "savePreset":
            pm.add(
                message.message["name"],
                message.message["pixels"],
                message.message.get("description"),
            )
            send_presets()
        elif command == "renamePreset":
            pm.rename(
                message.message["fromName"],
                message.message["toName"],
                message.message.get("description"),
            )
            send_presets()
        elif command == "deletePreset":
            pm.remove(message.message["name"])
            send_presets()


def connect():
    channel = f"{pnconfig.user_id}_control"
    if channel not in pubnub.get_subscribed_channels():
        buttonshim.set_pixel(0, 0, 255)
        report_boot("connecting")
        pubnub.subscribe().channels(channel).with_presence().execute()


pm = PresetsManager()
if pm.calibration:
    CALIBRATION[:] = [pm.calibration[c] for c in CHANNELS]
pubnub.add_listener(MySubscribeCallback())
start_effect(run_boot)
connect()
