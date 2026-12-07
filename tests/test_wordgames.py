import json
import shutil
import subprocess
import unittest

import test_diwali

EFFECTS = {
    "Wordle": "wordleFrame",
    "SpellingBee": "spellingBeeFrame",
    "Connections": "connectionsFrame",
    "Mini": "miniFrame",
    "Rainbow": "rainbowFrame",
}


class WordGameEffectTests(unittest.TestCase):
    setUp = test_diwali.DiwaliEffectTests.setUp
    message = test_diwali.DiwaliEffectTests.message
    wait_until_running = test_diwali.DiwaliEffectTests.wait_until_running

    def test_frames_are_bounded_animated_and_fade_in_from_dark(self):
        for name in EFFECTS:
            with self.subTest(name):
                effect = self.app[name]()
                for step in range(1201):
                    frame = effect.frame(step * 0.05)
                    self.assertEqual(len(frame), 8)
                    for *rgb, brightness in frame:
                        self.assertTrue(all(0 <= c <= 255 for c in rgb))
                        self.assertTrue(0 <= brightness <= 0.3)
                self.assertNotEqual(effect.frame(2), effect.frame(10))
                self.assertTrue(all(p[3] == 0 for p in effect.frame(0)))

    def test_wordle_logs_guesses_and_solution(self):
        effect = self.app["Wordle"]()
        guesses, _ = effect.play(0)
        with self.assertLogs(level="INFO") as logs:
            for k in range(len(guesses)):
                effect.frame(k * effect.round_length + 0.1)
        self.assertEqual(len(logs.output), len(guesses))
        self.assertIn(guesses[-1].upper(), logs.output[-1])
        self.assertIn("solved", logs.output[-1])

    def test_wordle_is_a_consistent_game_that_ends_all_green(self):
        effect = self.app["Wordle"]()
        for cycle in range(100):
            rows = effect.game(cycle)
            self.assertEqual(rows[-1], [2, 2, 2, 2])
            for a, b in zip(rows, rows[1:]):
                for slot in range(4):
                    if a[slot] == 2:
                        self.assertEqual(b[slot], 2)
            guesses, _ = effect.play(cycle)
            self.assertTrue(all(g in self.app["WORDLE_WORDS"] for g in guesses))
            self.assertEqual(len(set(guesses)), len(guesses))
        self.assertTrue(any(1 in row for c in range(20) for row in effect.game(c)))

    def test_device_logs_fit_in_a_pubnub_message(self):
        for _ in range(100):
            self.app["recent_logs"].lines.append("x" * 5000)
        lines = self.app["recent_log_lines"]()
        self.assertTrue(lines)
        self.assertLess(len(json.dumps({"logs": lines})), 32000)

    def test_connections_and_mini_vary_and_spelling_bee_has_dark_leds(self):
        connections = self.app["Connections"]()
        orders = {
            tuple(max(range(8), key=lambda i, t=t: connections.frame(c * 14 + t)[i][3])
                  for t in (4, 9))
            for c in range(4)
        }
        self.assertGreater(len(orders), 1)
        bee = self.app["SpellingBee"]()
        self.assertTrue(any(p[3] == 0 for t in range(5, 60) for p in bee.frame(t)))
        mini = self.app["Mini"]()
        dark = [sum(p[3] == 0 for p in mini.frame(c * 18 + 10)) for c in range(2)]
        self.assertEqual(dark, [2, 2])

    def test_buttons_start_and_clear_effects(self):
        self.app["CHRISTMAS_FRAME_DELAY"] = 10
        for button in ("wordle", "spelling_bee", "connections", "mini", "rainbow"):
            self.message(command="pressButton", button=button)
            thread = self.wait_until_running()
            self.message(command="clearPixels")
            self.assertFalse(thread.is_alive())

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for web tests")
    def test_browser_matches_device_frames(self):
        times = [i * 0.05 for i in range(1201)] + [0.1, 13.999]
        script = """
const fs = require("fs"), vm = require("vm");
const context = { times: JSON.parse(process.argv[2]) };
vm.createContext(context);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8"), context);
const out = {};
for (const name of process.argv.slice(3)) {
    out[name] = vm.runInContext("times.map(" + name + ")", context);
}
process.stdout.write(JSON.stringify(out));
"""
        result = subprocess.run(
            ["node", "-e", script, str(test_diwali.ROOT / "src" / "effects.js"),
             json.dumps(times)] + list(EFFECTS.values()),
            check=True, capture_output=True, text=True,
        )
        frames = json.loads(result.stdout)
        for name, js in EFFECTS.items():
            with self.subTest(name):
                effect = self.app[name]()
                self.assertEqual(frames[js], [effect.frame(t) for t in times])
