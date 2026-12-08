import { SPECIAL_PRESETS, effectById } from "./effects.js";
import { parsePreset } from "./emoji.js";
import { allEventItems } from "./events.js";

export const SEASONAL_IDS = [
  "valentines", "candy_cane", "xmas_tree", "snowfall", "fairy_lights", "wreath", "advent",
  "diya_lights", "rangoli", "bursts", "heartbeat", "candlelight", "sweethearts",
  "leaves", "turkey", "black_friday", "gratitude", "diwali_shuffle", "xmas_shuffle", "newyear_shuffle",
  "valentines_shuffle", "thanksgiving_shuffle",
  "thanksgiving", "fireworks", "countdown", "champagne", "confetti",
];

export const effectItem = (id, extra = {}) => {
  const effect = effectById(id);
  const t = effect.staysLit ? effect.duration : effect.duration / 2;
  return {
    key: `effect:${id}`, effect: id, emoji: effect.emoji, label: effect.name,
    description: `${effect.duration}s animation`, pixels: effect.create(0)(t), ...extra,
  };
};

export const alwaysEffects = () => SPECIAL_PRESETS
  .filter((effect) => !SEASONAL_IDS.includes(effect.id)).map((effect) => effectItem(effect.id));

export const presetItems = (presets = []) => presets.map((preset) => ({
  key: preset.name, ...parsePreset(preset), pixels: preset.pixels,
  deletable: !preset.default, raw: preset,
}));

export const allKnownItems = (presets) => [
  ...presetItems(presets), ...allEventItems(), ...SPECIAL_PRESETS.map((e) => effectItem(e.id)),
];
