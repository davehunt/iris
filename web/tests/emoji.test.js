import { describe, expect, it } from "vitest";
import { formatPresetName, isEmoji, parsePreset, validatePresetForm } from "../src/emoji.js";

describe("emoji presets", () => {
  it("accepts exactly one emoji grapheme, including ZWJ sequences and modifiers", () => {
    for (const ok of ["🌅", "❤️", "👩‍🚀", "👍🏽", "🏖️"]) expect(isEmoji(ok), ok).toBe(true);
    for (const bad of ["", "a", "🌅🌅", "🌅a", "1"]) expect(isEmoji(bad), bad).toBe(false);
  });

  it("parses stored names and falls back for legacy presets", () => {
    expect(parsePreset({ name: "🌅 Sunrise", description: "Warm" }))
      .toEqual({ emoji: "🌅", label: "Sunrise", description: "Warm" });
    expect(parsePreset({ name: "🎉" })).toEqual({ emoji: "🎉", label: "Party", description: "" });
    expect(parsePreset({ name: "Old preset" })).toMatchObject({ emoji: "🔖", label: "Old preset" });
  });

  it("validates the form and rejects duplicates", () => {
    expect(validatePresetForm({ emoji: "", label: "" })).toEqual({
      emoji: "Pick exactly one emoji.", label: "Give it a name.",
    });
    expect(validatePresetForm({ emoji: "🌅", label: "Sunrise" }, ["🌅 Sunrise"]).label)
      .toMatch(/already exists/);
    expect(validatePresetForm({ emoji: "🌅", label: "Sunrise" }, [])).toEqual({});
    expect(formatPresetName("🌅", " Sunrise ")).toBe("🌅 Sunrise");
  });
});
