import threading
import unittest

import test_diwali


class BootSequenceTests(unittest.TestCase):
    setUp = test_diwali.DiwaliEffectTests.setUp

    def test_pulses_are_uniform_bounded_and_end_dark(self):
        app = self.app
        for state, (colour, period, count) in app["BOOT_PULSES"].items():
            for step in range(101):
                pixels = app["boot_pulse_frame"](period * step / 100, state)
                self.assertEqual(len(pixels), 8)
                self.assertEqual(len({tuple(p) for p in pixels}), 1)
                self.assertEqual(pixels[0][:3], list(colour))
                self.assertTrue(0 <= pixels[0][3] <= 0.1)
            self.assertEqual(app["boot_pulse_frame"](0, state)[0][3], 0)
            if count:
                self.assertEqual(app["boot_pulse_frame"](period * count, state)[0][3], 0)

    def test_first_outcome_wins(self):
        app = self.app
        app["stop_effect"]()
        app["boot_state"] = "booting"
        app["report_boot"]("connecting")
        app["report_boot"]("connected")
        app["report_boot"]("failed")
        self.assertEqual(app["boot_state"], "connected")

    def test_connected_plays_to_dark_and_publishes(self):
        app = self.app
        app["stop_effect"]()
        app["boot_state"] = "connected"
        app["BOOT_FRAME_DELAY"] = 0.001
        ticks = iter(i * 0.05 for i in range(10000))
        app["effect_clock"] = lambda: next(ticks)
        app["run_boot"](threading.Event())
        self.assertTrue(all(app["blinkt"].get_pixel(i)[3] == 0 for i in range(8)))
        self.assertTrue(self.publish.called)


if __name__ == "__main__":
    unittest.main()
