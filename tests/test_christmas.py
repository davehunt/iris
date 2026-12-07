import json
import shutil
import subprocess
import unittest
from unittest.mock import patch

import test_diwali

EFFECTS = {
    "candy_cane": ("CandyCane", "candyCaneFrame"),
    "xmas_tree": ("ChristmasTree", "treeFrame"),
    "snowfall": ("Snowfall", "snowfallFrame"),
    "fairy_lights": ("FairyLights", "fairyLightsFrame"),
    "wreath": ("Wreath", "wreathFrame"),
    "fireworks": ("Fireworks", "fireworksFrame"),
    "countdown": ("Countdown", "countdownFrame"),
    "champagne": ("Champagne", "champagneFrame"),
    "confetti": ("Confetti", "confettiFrame"),
}
TIMES = [i * 0.05 for i in range(1201)] + [0.1, 59.999]


class ChristmasEffectTests(unittest.TestCase):
    setUp = test_diwali.DiwaliEffectTests.setUp
    message = test_diwali.DiwaliEffectTests.message
    wait_until_running = test_diwali.DiwaliEffectTests.wait_until_running

    def test_frames_are_bounded_fade_in_and_out_and_clear(self):
        for name, (cls, _) in EFFECTS.items():
            with self.subTest(name):
                effect = self.app[cls]()
                self.assertTrue(all(p[3] == 0 for p in effect.frame(0)))
                self.assertTrue(all(p[3] == 0 for p in effect.frame(60)))
                self.assertEqual(effect.resting_frame(), [[0, 0, 0, 0.0]] * 8)
                for t in TIMES:
                    frame = effect.frame(t)
                    self.assertEqual(len(frame), 8)
                    for r, g, b, brightness in frame:
                        self.assertTrue(all(0 <= c <= 255 for c in (r, g, b)))
                        self.assertTrue(0 <= brightness <= 0.3)
                self.assertNotEqual(effect.frame(10), effect.frame(20))

    def test_tree_keeps_star_neighbour_green(self):
        effect = self.app["ChristmasTree"]()
        for t in TIMES[::10]:
            frame = effect.frame(t)
            if t >= 1.5:
                self.assertEqual(frame[7][:3], [255, 190, 40])
            self.assertEqual(frame[6][:3], [0, 150, 25])

    def test_advent_lights_one_more_candle_every_three_days(self):
        for day, lit in [(1, 1), (3, 1), (4, 2), (21, 7), (22, 8), (24, 8)]:
            frame = self.app["AdventCandles"](day).frame(10)
            self.assertEqual(sum(p[0] == 255 for p in frame), lit, day)
            self.assertTrue(all(p[:3] == [90, 40, 120] for p in frame[lit:]))

    def test_advent_day_follows_the_calendar(self):
        from types import SimpleNamespace as NS
        advent_day = self.app["advent_day"]
        self.assertEqual(advent_day(NS(tm_mon=12, tm_mday=1)), 1)
        self.assertEqual(advent_day(NS(tm_mon=12, tm_mday=24)), 24)
        self.assertEqual(advent_day(NS(tm_mon=12, tm_mday=26)), 26)
        self.assertEqual(advent_day(NS(tm_mon=12, tm_mday=27)), 25)
        self.assertEqual(advent_day(NS(tm_mon=7, tm_mday=4)), 25)

    def test_christmas_morning_ends_lit(self):
        effect = self.app["AdventCandles"](25)
        self.assertTrue(all(p[3] > 0 for p in effect.resting_frame()))
        self.assertEqual(effect.resting_frame(), effect.frame(60))

    def test_dispatch_can_be_interrupted(self):
        self.app["CHRISTMAS_FRAME_DELAY"] = 10
        for button in ["candy_cane", "xmas_tree", "snowfall", "fairy_lights", "wreath", "advent", "fireworks", "countdown"]:
            with self.subTest(button):
                self.message(command="pressButton", button=button)
                thread = self.wait_until_running()
                self.message(command="clearPixels")
                self.assertFalse(thread.is_alive())
                self.assertEqual(self.app["get_all_pixels"](), [(0, 0, 0, 0.0)] * 8)

    def test_advent_finishes_lit(self):
        times = iter(range(100))
        self.app["effect_clock"] = lambda: next(times) * 20.0
        self.app["CHRISTMAS_FRAME_DELAY"] = 0
        with patch.object(self.app["blinkt"], "show"):
            self.message(command="pressButton", button="advent")
            thread = self.app["effect_thread"]
            thread.join(timeout=5)
        self.assertFalse(thread.is_alive())
        self.assertTrue(all(p[3] > 0 for p in self.app["get_all_pixels"]()))

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for web tests")
    def test_browser_matches_device_frames(self):
        script = """
const fs = require("fs"), vm = require("vm");
const context = { times: JSON.parse(process.argv[2]) };
vm.createContext(context);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8"), context);
const run = (expr) => vm.runInContext(expr, context);
const out = { advent: {} };
for (const name of [
  "candyCaneFrame", "treeFrame", "snowfallFrame", "fairyLightsFrame", "wreathFrame", "fireworksFrame",
  "countdownFrame", "champagneFrame", "confettiFrame"])
  out[name] = run(`times.map(${name})`);
for (const day of [1, 4, 13, 22, 24, 25, 26])
  out.advent[day] = run(`times.map((t) => adventFrame(${day}, t))`);
process.stdout.write(JSON.stringify(out));
"""
        result = subprocess.run(
            ["node", "-e", script, str(test_diwali.ROOT / "src" / "effects.js"),
             json.dumps(TIMES)],
            check=True, capture_output=True, text=True,
        )
        browser = json.loads(result.stdout)
        for cls, frame in EFFECTS.values():
            effect = self.app[cls]()
            self.assertEqual(browser[frame], [effect.frame(t) for t in TIMES], frame)
        for day, frames in browser["advent"].items():
            effect = self.app["AdventCandles"](int(day))
            self.assertEqual(frames, [effect.frame(t) for t in TIMES], day)
