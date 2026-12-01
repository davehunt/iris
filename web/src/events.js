// Calendar events and the presets inside them. To add a preset, append to an event's
// `presets`: either { id, emoji, label, pixels: [[r, g, b, brightness] x 8] } for a static
// pattern, or { id, emoji, label, effect: "<firmware effect id>" } for a built-in animation.
import { SEASONS } from "./seasons.js";
import { effectItem } from "./items.js";

export const EVENTS = [
  {
    id: "valentines", name: "Valentine's Day", emoji: "💝", greeting: "Happy Valentine's Day!",
    presets: [
      { id: "chase", emoji: "💝", label: "Chase", effect: "valentines" },
    ],
  },
  {
    id: "xmas", name: "Christmas", emoji: "🎄", greeting: "Merry Christmas!",
    presets: [
      { id: "candy_cane", emoji: "🍭", label: "Candy cane", effect: "candy_cane" },
      { id: "tree", emoji: "🎄", label: "Tree", effect: "xmas_tree" },
      { id: "snowfall", emoji: "❄️", label: "Snowfall", effect: "snowfall" },
      { id: "fairy_lights", emoji: "✨", label: "Fairy lights", effect: "fairy_lights" },
      { id: "advent", emoji: "🕯️", label: "Advent", effect: "advent" },
    ],
  },
  {
    id: "newyear", name: "New Year", emoji: "🎆", greeting: "Happy New Year!",
    presets: [
      { id: "fireworks", emoji: "🎆", label: "Fireworks", effect: "fireworks" },
      { id: "countdown", emoji: "🕛", label: "Countdown", effect: "countdown" },
      { id: "champagne", emoji: "🥂", label: "Champagne", effect: "champagne" },
      { id: "confetti", emoji: "🎊", label: "Confetti", effect: "confetti" },
    ],
  },
  {
    id: "diwali", name: "Diwali", emoji: "🪔", greeting: "Happy Diwali!",
    presets: [
      { id: "medley", emoji: "🎇", label: "Medley", effect: "diwali" },
    ],
  },
  {
    id: "thanksgiving", name: "Thanksgiving", emoji: "🍂", greeting: "Happy Thanksgiving!",
    presets: [
      { id: "medley", emoji: "🍂", label: "Medley", effect: "thanksgiving" },
    ],
  },
].map((event) => ({ ...event, season: SEASONS.find((s) => s.id === event.id) }));

export const eventItems = (event) => event.presets.map((preset) => {
  const extra = { label: preset.label, emoji: preset.emoji, ariaLabel: `${event.name} ${preset.label}`, secret: true };
  if (preset.effect) return effectItem(preset.effect, extra);
  return {
    key: `event:${event.id}:${preset.id}`, description: `${event.name} preset`,
    pixels: preset.pixels, ...extra,
  };
});

export const allEventItems = () => EVENTS.flatMap(eventItems);
