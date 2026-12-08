// Calendar events and the presets inside them. To add a preset, append to an event's
// `presets`: either { id, emoji, label, pixels: [[r, g, b, brightness] x 8] } for a static
// pattern, or { id, emoji, label, effect: "<firmware effect id>" } for a built-in animation.
import { SEASONS } from "./seasons.js";
import { effectItem } from "./items.js";

export const EVENTS = [
  {
    id: "valentines", name: "Valentine's Day", emoji: "💝", greeting: "Happy Valentine's Day!",
    shuffle: "valentines_shuffle",
    presets: [
      { id: "chase", emoji: "💝", label: "Chase", effect: "valentines" },
      { id: "heartbeat", emoji: "❤️", label: "Heartbeat", effect: "heartbeat" },
      { id: "candlelight", emoji: "🕯️", label: "Candlelight", effect: "candlelight" },
      { id: "sweethearts", emoji: "💑", label: "Sweethearts", effect: "sweethearts" },
    ],
  },
  {
    id: "xmas", name: "Christmas", emoji: "🎄", greeting: "Merry Christmas!",
    shuffle: "xmas_shuffle",
    presets: [
      { id: "candy_cane", emoji: "🍭", label: "Candy cane", effect: "candy_cane" },
      { id: "tree", emoji: "🎄", label: "Tree", effect: "xmas_tree" },
      { id: "snowfall", emoji: "❄️", label: "Snowfall", effect: "snowfall" },
      { id: "fairy_lights", emoji: "✨", label: "Fairy lights", effect: "fairy_lights" },
      { id: "wreath", emoji: "🎁", label: "Wreath", effect: "wreath" },
      { id: "advent", emoji: "🕯️", label: "Advent", effect: "advent" },
    ],
  },
  {
    id: "newyear", name: "New Year", emoji: "🎆", greeting: "Happy New Year!",
    shuffle: "newyear_shuffle",
    presets: [
      { id: "fireworks", emoji: "🎆", label: "Fireworks", effect: "fireworks" },
      { id: "countdown", emoji: "🕛", label: "Countdown", effect: "countdown" },
      { id: "champagne", emoji: "🥂", label: "Champagne", effect: "champagne" },
      { id: "confetti", emoji: "🎊", label: "Confetti", effect: "confetti" },
    ],
  },
  {
    id: "diwali", name: "Diwali", emoji: "🪔", greeting: "Happy Diwali!",
    shuffle: "diwali_shuffle",
    presets: [
      { id: "diya_lights", emoji: "🪔", label: "Diya lights", effect: "diya_lights" },
      { id: "rangoli", emoji: "🌸", label: "Rangoli", effect: "rangoli" },
      { id: "bursts", emoji: "🎇", label: "Bursts", effect: "bursts" },
    ],
  },
  {
    id: "thanksgiving", name: "Thanksgiving", emoji: "🍂", greeting: "Happy Thanksgiving!",
    shuffle: "thanksgiving_shuffle",
    presets: [
      { id: "leaves", emoji: "🍁", label: "Falling leaves", effect: "leaves" },
      { id: "turkey", emoji: "🦃", label: "Turkey", effect: "turkey" },
      { id: "black_friday", emoji: "🛍️", label: "Black Friday", effect: "black_friday" },
      { id: "gratitude", emoji: "🙏", label: "Gratitude", effect: "gratitude" },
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
