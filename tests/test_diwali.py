import configparser
import json
import logging
import runpy
import shutil
import subprocess
import sys
import threading
import unittest
from contextlib import ExitStack
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import patch

from pubnub.builders import SubscribeBuilder
from pubnub.endpoints.pubsub.publish import Publish

ROOT = Path(__file__).resolve().parents[1]


def read_config(config, filenames, encoding=None):
    config.read_dict(
        {
            "device1": {"name": "local-test"},
            "device2": {"name": "remote-test"},
            "pubnub": {"subscribe_key": "sub-c-test", "publish_key": "pub-c-test"},
        }
    )
    return []


class DiwaliEffectTests(unittest.TestCase):
    def setUp(self):
        native_modules = {
            "RPi": ModuleType("RPi"),
            "RPi.GPIO": ModuleType("RPi.GPIO"),
            "smbus": ModuleType("smbus"),
        }
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.dict(sys.modules, native_modules))
        import blinkt
        import buttonshim

        blinkt.set_brightness(0)
        stack.enter_context(patch.object(configparser.ConfigParser, "read", read_config))
        stack.enter_context(
            patch.object(logging, "FileHandler", return_value=logging.NullHandler())
        )
        stack.enter_context(patch.object(logging, "basicConfig"))
        stack.enter_context(patch.object(buttonshim, "setup"))
        stack.enter_context(patch.object(blinkt, "show"))
        stack.enter_context(patch.object(SubscribeBuilder, "execute"))
        self.publish = stack.enter_context(patch.object(Publish, "pn_async"))
        # run_path returns a copy, so use the live globals the functions see.
        self.app = runpy.run_path(str(ROOT / "src" / "iris.py"))["press_button"].__globals__
        stack.callback(self.app["pubnub"].stop)
        stack.callback(self.app["stop_effect"])
        self.callback = self.app["MySubscribeCallback"]()
        self.publish.reset_mock()

    def message(self, **message):
        self.callback.message(self.app["pubnub"], SimpleNamespace(message=message))

    def wait_until_running(self):
        thread = self.app["effect_thread"]
        self.assertIsNotNone(thread)
        self.assertTrue(thread.is_alive())
        return thread

    def effects(self):
        app = self.app
        return {
            "diya_lights": app["DiyaLights"](),
            "rangoli": app["Rangoli"](),
            "bursts": app["Bursts"](),
            "valentines": app["Chase"](),
            "heartbeat": app["Heartbeat"](),
            "candlelight": app["Candlelight"](),
            "sweethearts": app["Sweethearts"](),
            "leaves": app["Leaves"](),
            "gratitude": app["Gratitude"](),
            "turkey": app["Turkey"](),
            "black_friday": app["BlackFriday"](),
            "fireworks": app["Fireworks"](),
        }

    def shuffles(self):
        app = self.app
        return {
            "diwali_shuffle": app["DiwaliShuffle"](seed=1),
            "xmas_shuffle": app["ChristmasShuffle"](seed=1),
            "newyear_shuffle": app["NewYearShuffle"](seed=1),
            "valentines_shuffle": app["ValentinesShuffle"](seed=1),
            "thanksgiving_shuffle": app["ThanksgivingShuffle"](seed=1),
        }

    SHUFFLE_TIMES = [i * 0.05 for i in range(2401)] + [44.9, 1799.9, 3599.999, 3600]

    def test_shuffle_frames_are_bounded(self):
        for name, effect in self.shuffles().items():
            with self.subTest(name):
                self.assertEqual(effect.duration, 3600)
                for t in self.SHUFFLE_TIMES:
                    frame = effect.frame(t)
                    self.assertEqual(len(frame), 8)
                    for r, g, b, brightness in frame:
                        for channel in (r, g, b):
                            self.assertTrue(0 <= channel <= 255)
                        self.assertTrue(0 <= brightness <= effect.max_brightness)

    def test_frames_are_bounded_and_eight_pixels(self):
        for name, effect in self.effects().items():
            with self.subTest(name):
                t = 0.0
                while t <= effect.duration:
                    frame = effect.frame(t)
                    self.assertEqual(len(frame), 8)
                    for r, g, b, brightness in frame:
                        for channel in (r, g, b):
                            self.assertIsInstance(channel, int)
                            self.assertTrue(0 <= channel <= 255)
                        self.assertTrue(0 <= brightness <= effect.max_brightness)
                    t = round(t + self.app["CHRISTMAS_FRAME_DELAY"], 2)

    def test_diyas_light_one_by_one_in_warm_colours_and_stay_lit(self):
        effect = self.app["DiyaLights"]()
        lit = [sum(p[3] > 0 for p in effect.frame(t)) for t in (0.1, 1.1, 3.6)]
        self.assertEqual(lit, [1, 3, 8])
        previous = None
        t = 0.0
        while t <= effect.duration:
            frame = effect.frame(t)
            if previous:
                change = max(abs(a[3] - b[3]) for a, b in zip(frame, previous))
                self.assertLessEqual(change, 0.08, f"at {t}s")
            previous = frame
            t = round(t + 0.05, 2)
        for r, g, b, brightness in effect.frame(10):
            self.assertTrue(r >= g > b, (r, g, b))
            self.assertGreater(brightness, 0)
        self.assertEqual(effect.resting_frame(), effect.frame(effect.duration))
        self.assertEqual(len({p[3] for p in effect.resting_frame()}), 1)

    def test_rangoli_is_symmetric_and_moves_outward(self):
        effect = self.app["Rangoli"]()
        frame = effect.frame(20)
        self.assertEqual([p[:3] for p in frame], [p[:3] for p in frame[::-1]])
        colours = {tuple(c) for c in effect.colours}
        self.assertTrue(all(tuple(p[:3]) in colours for p in frame))
        later = effect.frame(20 + 1 / 1.5)
        self.assertEqual([p[:3] for p in later[0:3]], [p[:3] for p in frame[1:4]])
        self.assertEqual(effect.resting_frame(), [[0, 0, 0, 0.0]] * 8)

    def test_bursts_flare_outward_from_the_centre_over_a_dark_violet_base(self):
        effect = self.app["Bursts"]()
        quiet = effect.frame(1.9)
        self.assertEqual({tuple(p[:3]) for p in quiet}, {(30, 10, 60)})
        burst = effect.frame(2.2 + 0.2)
        self.assertEqual(burst, burst[::-1])
        self.assertGreater(burst[2][3], quiet[2][3])
        self.assertNotEqual(burst[2][:3], quiet[2][:3])
        self.assertEqual(effect.resting_frame(), [[0, 0, 0, 0.0]] * 8)

    def test_diwali_shuffle_cycles_the_presets_and_ends_on_diyas(self):
        for seed in range(20):
            shuffle = self.app["DiwaliShuffle"](seed)
            kinds = [type(e).__name__ for e in shuffle.sequence]
            self.assertEqual(kinds[0], "DiyaLights")
            self.assertEqual(kinds[-1], "DiyaLights")
            self.assertTrue(set(kinds[1:-1]) <= {"Rangoli", "Bursts"})
            self.assertTrue(all(a != b for a, b in zip(kinds[1:], kinds[2:-1])))
            self.assertEqual(shuffle.resting_frame(), shuffle.finale.resting_frame())
            self.assertEqual(len({p[3] for p in shuffle.resting_frame()}), 1)
        middles = {
            tuple(type(e).__name__ for e in self.app["DiwaliShuffle"](s).sequence[1:-1])
            for s in range(20)
        }
        self.assertGreater(len(middles), 1)

    def test_shuffles_crossfade_without_jumps(self):
        shuffle = self.app["NewYearShuffle"](seed=3)
        boundary = shuffle.segment - shuffle.blend
        before, during = shuffle.frame(boundary - 0.05), shuffle.frame(boundary)
        change = max(abs(a[3] - b[3]) for a, b in zip(before, during))
        self.assertLessEqual(change, 0.1)
        self.assertEqual(shuffle.frame(0)[0][3], 0)
        self.assertEqual(shuffle.resting_frame(), [[0, 0, 0, 0.0]] * 8)

    def test_bursts_share_the_fireworks_engine_with_a_distinct_look(self):
        bursts, fireworks = self.app["Bursts"](), self.app["Fireworks"]()
        self.assertIsInstance(bursts, type(fireworks))
        self.assertNotEqual(bursts.colours, fireworks.colours)

    def test_heartbeat_pulses_twice_per_beat(self):
        effect = self.app["Heartbeat"]()
        peaks = [effect.frame(14 + t)[3][3] for t in (0.1, 0.25, 0.4, 0.9)]
        self.assertGreater(peaks[0], peaks[1])
        self.assertGreater(peaks[2], peaks[1])
        self.assertGreater(peaks[0], peaks[3])

    def test_leds_get_calibrated_colours_but_pixels_stay_as_authored(self):
        shown = []
        self.app["_show_pixels"] = lambda: shown.append([list(p) for p in self.app["blinkt"].pixels])
        self.app["set_pixels"]([[255, 100, 200, 0.5]] * 8)
        red, green, blue = self.app["CALIBRATION"]
        self.assertEqual(shown[-1][0][:3], [255 * red, round(100 * green), 200 * blue])
        self.assertEqual(self.app["get_all_pixels"]()[0][:3], (255, 100, 200))

    def test_calibration_can_be_set_persisted_and_reset(self):
        default = list(self.app["CALIBRATION_DEFAULT"])
        saved = {}
        with patch.object(self.app["pm"], "save", lambda: saved.update(
                calibration=self.app["pm"].calibration)):
            self.message(command="setCalibration", red=1, green=0.5, blue=2)
            self.assertEqual(self.app["CALIBRATION"], [1.0, 0.5, 1.0])
            self.assertEqual(saved["calibration"], {"red": 1.0, "green": 0.5, "blue": 1.0})
            self.assertEqual(self.app["device_info"]()["calibration"]["green"], 0.5)
            self.message(command="setCalibration", reset=True)
        self.assertEqual(self.app["CALIBRATION"], default)
        self.assertIsNone(saved["calibration"])

    def test_press_button_runs_in_background_and_ends_on_lamps(self):
        times = iter(range(100))
        self.app["effect_clock"] = lambda: next(times) * 2.0
        self.message(command="pressButton", button="diya_lights")
        self.app["effect_thread"].join(timeout=5)
        self.assertFalse(self.app["effect_thread"].is_alive())
        resting = self.app["DiyaLights"]().resting_frame()
        expected = [tuple(p[:3]) for p in resting]
        self.assertEqual([p[:3] for p in self.app["get_all_pixels"]()], expected)
        # Frames 2s apart (29 within 60s) each publish, plus the resting state.
        self.assertEqual(self.publish.call_count, 30)

    def test_publishing_is_throttled_below_frame_rate(self):
        times = iter(range(10000))
        self.app["effect_clock"] = lambda: next(times) * 0.05
        self.app["CHRISTMAS_FRAME_DELAY"] = 0
        with patch.object(self.app["blinkt"], "show") as show:
            self.message(command="pressButton", button="diya_lights")
            self.app["effect_thread"].join(timeout=5)
        # 60s at 20 fps plus the resting frame are shown; ~2 per second are published.
        self.assertEqual(show.call_count, 1200)
        self.assertEqual(self.publish.call_count, 121)

    def test_power_off_interrupts_celebration(self):
        self.app["CHRISTMAS_FRAME_DELAY"] = 10
        self.message(command="pressButton", button="diya_lights")
        thread = self.wait_until_running()
        self.message(command="clearPixels")
        self.assertFalse(thread.is_alive())
        self.assertEqual(self.app["get_all_pixels"](), [(0, 0, 0, 0.0)] * 8)

    def test_set_pixels_and_other_buttons_interrupt_celebration(self):
        self.app["CHRISTMAS_FRAME_DELAY"] = 10
        self.message(command="pressButton", button="diya_lights")
        thread = self.wait_until_running()
        pixels = [[20, 40, 60, 0.1]] * 8
        self.message(command="setPixels", pixels=pixels)
        self.assertFalse(thread.is_alive())
        self.assertEqual(self.app["get_all_pixels"](), [(20, 40, 60, 0.097)] * 8)

        self.message(command="pressButton", button="diya_lights")
        thread = self.wait_until_running()
        self.message(command="pressButton", button="C")
        self.assertFalse(thread.is_alive())

    def test_retrigger_restarts_and_partner_send_keeps_running(self):
        self.app["CHRISTMAS_FRAME_DELAY"] = 10
        self.message(command="pressButton", button="diya_lights")
        first = self.wait_until_running()
        self.message(command="pressButton", button="diya_lights")
        second = self.wait_until_running()
        self.assertIsNot(first, second)
        self.assertFalse(first.is_alive())
        self.assertEqual(
            sum(t.name == "iris-effect" for t in threading.enumerate()), 1
        )
        self.message(command="pressButton", button="A")
        self.assertTrue(second.is_alive())


@unittest.skipUnless(shutil.which("node"), "Node.js is required for web tests")
class DiwaliWebTests(unittest.TestCase):
    def test_preview_frames_match_device_frames(self):
        setup = DiwaliEffectTests(methodName="test_frames_are_bounded_and_eight_pixels")
        setup.setUp()
        self.addCleanup(setup.doCleanups)
        times = [i * 0.05 for i in range(1201)] + [0.1, 11.99, 46.02, 59.999]
        shuffle_times = DiwaliEffectTests.SHUFFLE_TIMES
        script = """
const fs = require("fs"), vm = require("vm");
const context = { times: JSON.parse(process.argv[2]), long: JSON.parse(process.argv[3]) };
vm.createContext(context);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8"), context);
const run = (expr) => vm.runInContext(expr, context);
const out = {};
for (const [name, expr] of Object.entries({
  diya_lights: "diyaLights().frame", rangoli: "rangoliFrame", bursts: "burstsFrame",
  valentines: "chaseFrame", heartbeat: "heartbeatFrame", candlelight: "candlelightFrame",
  sweethearts: "sweetheartsFrame", leaves: "leavesFrame",
  gratitude: "gratitudeFrame", turkey: "turkeyFrame",
  black_friday: "blackFridayFrame", fireworks: "fireworksFrame"}))
  out[name] = run(`times.map(${expr})`);
for (const [name, expr] of Object.entries({
  diwali_shuffle: "diwaliShuffle(1)", xmas_shuffle: "christmasShuffle(1)",
  newyear_shuffle: "newYearShuffle(1)", valentines_shuffle: "valentinesShuffle(1)",
  thanksgiving_shuffle: "thanksgivingShuffle(1)"}))
  out[name] = run(`long.map(${expr})`);
process.stdout.write(JSON.stringify(out));
"""
        output = subprocess.run(
            ["node", "-e", script, str(ROOT / "src" / "effects.js"),
             json.dumps(times), json.dumps(shuffle_times)],
            check=True, capture_output=True, text=True,
        )
        browser = json.loads(output.stdout)
        for name, effect in setup.effects().items():
            self.assertEqual(browser[name], [effect.frame(t) for t in times], name)
        for name, effect in setup.shuffles().items():
            self.assertEqual(browser[name], [effect.frame(t) for t in shuffle_times], name)


if __name__ == "__main__":
    unittest.main()
