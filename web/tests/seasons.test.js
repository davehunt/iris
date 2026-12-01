import { describe, expect, it } from "vitest";
import { SEASONS, activeSeasons, isActive, nextWindow } from "../src/seasons.js";

const on = (y, m, d) => activeSeasons(new Date(y, m - 1, d));

describe("seasons", () => {
  it("keeps the 2026 Diwali window of 6–11 November", () => {
    expect(on(2026, 11, 5)).toEqual([]);
    expect(on(2026, 11, 6)).toEqual(["diwali"]);
    expect(on(2026, 11, 11)).toEqual(["diwali"]);
    expect(on(2026, 11, 12)).toEqual([]);
  });

  it("runs Thanksgiving from the fourth Thursday through the following Monday", () => {
    expect(on(2026, 11, 25)).toEqual([]);
    expect(on(2026, 11, 26)).toEqual(["thanksgiving"]);
    expect(on(2026, 11, 30)).toEqual(["thanksgiving"]);
    expect(on(2026, 12, 1)).toEqual(["xmas"]);
    expect(on(2025, 11, 27)).toEqual(["thanksgiving"]);
  });

  it("runs Christmas from December 1 through December 26", () => {
    expect(on(2026, 12, 1)).toEqual(["xmas"]);
    expect(on(2026, 12, 26)).toEqual(["xmas"]);
    expect(on(2026, 12, 27)).toEqual([]);
  });

  it("runs New Year from December 28 through January 2, across the year boundary", () => {
    expect(on(2026, 12, 27)).toEqual([]);
    expect(on(2026, 12, 28)).toEqual(["newyear"]);
    expect(on(2027, 1, 2)).toEqual(["newyear"]);
    expect(on(2027, 1, 3)).toEqual([]);
  });

  it("allows windows to overlap", () => {
    // Early Diwali (2028: Oct 15–20) never overlaps defaults, so test with custom seasons.
    const a = { id: "a", windows: (y) => [[new Date(y, 0, 1), new Date(y, 0, 10)]] };
    const b = { id: "b", windows: (y) => [[new Date(y, 0, 5), new Date(y, 0, 15)]] };
    const active = [a, b].filter((s) => isActive(s, new Date(2026, 0, 7))).map((s) => s.id);
    expect(active).toEqual(["a", "b"]);
  });

  it("finds the next occurrence, rolling into next year", () => {
    const xmas = SEASONS.find((s) => s.id === "xmas");
    expect(nextWindow(xmas, new Date(2026, 11, 30)).start).toEqual(new Date(2027, 11, 1));
    expect(nextWindow(xmas, new Date(2026, 5, 1)).start).toEqual(new Date(2026, 11, 1));
  });
});
