import json
import shutil
import subprocess
import unittest
from unittest.mock import patch

import test_diwali


class ThanksgivingEffectTests(unittest.TestCase):
    setUp = test_diwali.DiwaliEffectTests.setUp
    message = test_diwali.DiwaliEffectTests.message
    wait_until_running = test_diwali.DiwaliEffectTests.wait_until_running

    def test_frames_are_warm_bounded_and_smooth_and_settle(self):
        effect = self.app["ThanksgivingHarvest"]()
        previous = effect.frame(0)
        self.assertTrue(all(pixel[3] == 0 for pixel in previous))
        for step in range(1, 601):
            frame = effect.frame(step * 0.05)
            self.assertEqual(len(frame), 8)
            for r, g, b, brightness in frame:
                self.assertTrue(0 <= b < g < r <= 255)
                self.assertTrue(0 <= brightness <= 0.22)
            self.assertLessEqual(max(abs(a[3] - b[3]) for a, b in zip(frame, previous)), 0.01)
            previous = frame
        self.assertNotEqual(effect.frame(5), effect.frame(10))
        self.assertEqual(effect.resting_frame(), effect.frame(30))
        self.assertTrue(all(pixel[3] > 0 for pixel in effect.resting_frame()))

    def test_dispatch_finishes_lit_and_can_be_interrupted(self):
        self.app["THANKSGIVING_FRAME_DELAY"] = 10
        self.message(command="pressButton", button="thanksgiving")
        thread = self.wait_until_running()
        self.message(command="clearPixels")
        self.assertFalse(thread.is_alive())
        self.assertEqual(self.app["get_all_pixels"](), [(0, 0, 0, 0.0)] * 8)

        times = iter(range(100))
        self.app["effect_clock"] = lambda: next(times) * 2.0
        self.app["THANKSGIVING_FRAME_DELAY"] = 0
        with patch.object(self.app["blinkt"], "show"):
            self.message(command="pressButton", button="thanksgiving")
            thread = self.app["effect_thread"]
            thread.join(timeout=5)
        self.assertFalse(thread.is_alive())
        self.assertEqual(
            [pixel[:3] for pixel in self.app["get_all_pixels"]()],
            [tuple(pixel[:3]) for pixel in self.app["ThanksgivingHarvest"]().resting_frame()],
        )

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for web tests")
    def test_browser_matches_device_frames(self):
        effect = self.app["ThanksgivingHarvest"]()
        times = [i * 0.05 for i in range(601)] + [0.1, 29.999]
        script = """
const fs = require("fs"), vm = require("vm");
const context = { times: JSON.parse(process.argv[2]) };
vm.createContext(context);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8"), context);
process.stdout.write(JSON.stringify(vm.runInContext("times.map(thanksgivingFrame)", context)));
"""
        result = subprocess.run(
            ["node", "-e", script, str(test_diwali.ROOT / "src" / "effects.js"),
             json.dumps(times)],
            check=True, capture_output=True, text=True,
        )
        self.assertEqual(json.loads(result.stdout), [effect.frame(t) for t in times])


@unittest.skipUnless(shutil.which("node"), "Node.js is required for web tests")
class ThanksgivingWebTests(unittest.TestCase):
    run_web = test_diwali.DiwaliWebTests.run_web

    def test_thanksgiving_dates_and_shortcut(self):
        for year, day in [(2025, 27), (2026, 26), (2030, 28), (2033, 24)]:
            for offset, hour, expected in [(-1, 23, False), (0, 0, True),
                                           (4, 23, True), (5, 0, False)]:
                with self.subTest(year=year, offset=offset):
                    self.assertIs(
                        self.run_web(f"isThanksgivingSeason(new Date({year}, 10, {day + offset}, {hour}, 59))"),
                        expected,
                    )
        self.assertEqual(self.run_web(
            "updateThanksgivingSeason(new Date(2026, 10, 30));"
            "const shown = !elements[0].classList.hidden;"
            "updateThanksgivingSeason(new Date(2026, 11, 1));"
            "[shown, !elements[0].classList.hidden]"
        ), [True, False])

    def test_shortcut_dispatches_to_chosen_device_and_partner(self):
        self.assertEqual(self.run_web(
            "celebrateThanksgiving('loki'); sendThanksgivingToPartner('loki'); published"
        ), [
            {"channel": channel, "message": {
                "command": "pressButton", "button": "thanksgiving", "from": "web",
            }}
            for channel in ("loki_control", "yuzu_control")
        ])
