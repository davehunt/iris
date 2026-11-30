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

    def test_frames_are_bounded_and_eight_pixels(self):
        celebration = self.app["DiwaliCelebration"](seed=1)
        previous = None
        t = 0.0
        while t <= celebration.duration:
            frame = celebration.frame(t)
            self.assertEqual(len(frame), 8)
            for r, g, b, brightness in frame:
                for channel in (r, g, b):
                    self.assertIsInstance(channel, int)
                    self.assertTrue(0 <= channel <= 255)
                self.assertTrue(0 <= brightness <= celebration.max_brightness)
            if previous:
                # Gentle transitions: no harsh strobe between frames.
                change = max(abs(a[3] - b[3]) for a, b in zip(frame, previous))
                self.assertLessEqual(change, 0.08, f"at {t}s")
            previous = frame
            t = round(t + self.app["DIWALI_FRAME_DELAY"], 2)

    def test_diyas_light_one_by_one_in_warm_colours(self):
        celebration = self.app["DiwaliCelebration"](seed=1)
        lit = [sum(p[3] > 0 for p in celebration.frame(t)) for t in (0.1, 1.1, 3.6)]
        self.assertEqual(lit, [1, 3, 8])
        for r, g, b, brightness in celebration.frame(10):
            self.assertTrue(r >= g > b, (r, g, b))
            self.assertGreater(brightness, 0)

    def test_rangoli_is_symmetric_and_moves_outward(self):
        celebration = self.app["DiwaliCelebration"](seed=1)
        frame = celebration.frame(20)
        self.assertEqual([p[:3] for p in frame], [p[:3] for p in frame[::-1]])
        colours = {tuple(c) for c in celebration.rangoli_colours}
        self.assertTrue(all(tuple(p[:3]) in colours for p in frame))
        step = 1 / celebration.rangoli_speed
        later = celebration.frame(20 + step)
        self.assertEqual([p[:3] for p in later[0:3]], [p[:3] for p in frame[1:4]])
        self.assertEqual([p[:3] for p in later[5:8]], [p[:3] for p in frame[4:7]])

    def test_sparkles_burst_over_gold_and_settle_to_lamps(self):
        celebration = self.app["DiwaliCelebration"](seed=1)
        start, colour = celebration.bursts[1]
        base = celebration.frame(start - 0.1)
        self.assertEqual({tuple(p[:3]) for p in base}, {celebration.gold})
        burst = celebration.frame(start + 1 / celebration.burst_speed)
        self.assertNotEqual(burst[2][:3], list(celebration.gold))
        self.assertGreater(burst[2][3], base[2][3])
        self.assertEqual(burst[2], burst[5])
        resting = celebration.resting_frame()
        self.assertEqual(resting, celebration.frame(celebration.duration))
        self.assertEqual(len({p[3] for p in resting}), 1)

    def test_press_button_runs_in_background_and_ends_on_lamps(self):
        times = iter(range(100))
        self.app["effect_clock"] = lambda: next(times) * 2.0
        self.message(command="pressButton", button="diwali")
        self.app["effect_thread"].join(timeout=5)
        self.assertFalse(self.app["effect_thread"].is_alive())
        resting = self.app["DiwaliCelebration"]().resting_frame()
        expected = [tuple(p[:3]) for p in resting]
        self.assertEqual([p[:3] for p in self.app["get_all_pixels"]()], expected)
        # Frames 2s apart (29 within 60s) each publish, plus the resting state.
        self.assertEqual(self.publish.call_count, 30)

    def test_publishing_is_throttled_below_frame_rate(self):
        times = iter(range(10000))
        self.app["effect_clock"] = lambda: next(times) * 0.05
        self.app["DIWALI_FRAME_DELAY"] = 0
        with patch.object(self.app["blinkt"], "show") as show:
            self.message(command="pressButton", button="diwali")
            self.app["effect_thread"].join(timeout=5)
        # 60s at 20 fps plus the resting frame are shown; ~2 per second are published.
        self.assertEqual(show.call_count, 1200)
        self.assertEqual(self.publish.call_count, 121)

    def test_power_off_interrupts_celebration(self):
        self.app["DIWALI_FRAME_DELAY"] = 10
        self.message(command="pressButton", button="diwali")
        thread = self.wait_until_running()
        self.message(command="clearPixels")
        self.assertFalse(thread.is_alive())
        self.assertEqual(self.app["get_all_pixels"](), [(0, 0, 0, 0.0)] * 8)

    def test_set_pixels_and_other_buttons_interrupt_celebration(self):
        self.app["DIWALI_FRAME_DELAY"] = 10
        self.message(command="pressButton", button="diwali")
        thread = self.wait_until_running()
        pixels = [[20, 40, 60, 0.1]] * 8
        self.message(command="setPixels", pixels=pixels)
        self.assertFalse(thread.is_alive())
        self.assertEqual(self.app["get_all_pixels"](), [(20, 40, 60, 0.097)] * 8)

        self.message(command="pressButton", button="diwali")
        thread = self.wait_until_running()
        self.message(command="pressButton", button="C")
        self.assertFalse(thread.is_alive())

    def test_retrigger_restarts_and_partner_send_keeps_running(self):
        self.app["DIWALI_FRAME_DELAY"] = 10
        self.message(command="pressButton", button="diwali")
        first = self.wait_until_running()
        self.message(command="pressButton", button="diwali")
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
    def test_preview_frames_match_device_diwali_sequence(self):
        # Use identical flicker/burst parameters, not different language RNGs.
        celebration = DiwaliEffectTests(methodName="test_frames_are_bounded_and_eight_pixels")
        celebration.setUp()
        self.addCleanup(celebration.doCleanups)
        effect = celebration.app["DiwaliCelebration"](seed=1)
        times = [0, 0.1, 1.1, 3.6, 10, 16.5, 20, 23.5, 30.6, 32.5, 35.8, 58, 60]
        script = """
const fs = require("fs");
const vm = require("vm");
const parameters = JSON.parse(process.argv[2]);
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8"), context);
context.parameters = parameters;
const frames = vm.runInContext(`
const effect = new DiwaliPreview();
effect.flicker = parameters.flicker;
effect.bursts = parameters.bursts;
parameters.times.map(t => effect.frame(t));
`, context);
process.stdout.write(JSON.stringify(frames));
"""
        output = subprocess.run(
            ["node", "-e", script, str(ROOT / "src" / "effects.js"),
             json.dumps({"flicker": effect.flicker, "bursts": effect.bursts, "times": times})],
            check=True, capture_output=True, text=True,
        )
        self.assertEqual(json.loads(output.stdout), [effect.frame(t) for t in times])


if __name__ == "__main__":
    unittest.main()
