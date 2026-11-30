const segmenter = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
  : undefined;
const graphemes = (text) => (segmenter
  ? [...segmenter.segment(text)].map((part) => part.segment)
  : [...text]);

const EMOJI = /^\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*$/u;
export const isEmoji = (text) => graphemes(text).length === 1 && EMOJI.test(text);

// Names for the firmware's emoji-only default presets.
const BUILT_INS = {
  "🩷": "Love", "🎉": "Party", "🙂": "Happy", "🫂": "Hug", "🌈": "Rainbow", "🍰": "Cake",
};

// Presets are stored as "<emoji> <name>"; older presets may lack either part.
export const parsePreset = (preset) => {
  const raw = preset.name || "";
  const [first = "", ...rest] = graphemes(raw);
  const hasEmoji = isEmoji(first);
  const label = (hasEmoji ? rest.join("") : raw).trim();
  const emoji = hasEmoji ? first : "🔖";
  return {
    emoji,
    label: label || BUILT_INS[emoji] || "",
    description: preset.description || "",
  };
};

export const formatPresetName = (emoji, label) => `${emoji} ${label.trim()}`;

export const validatePresetForm = ({ emoji, label }, existingNames = []) => {
  const errors = {};
  if (!isEmoji(emoji.trim())) errors.emoji = "Pick exactly one emoji.";
  if (!label.trim()) errors.label = "Give it a name.";
  else if (label.trim().length > 24) errors.label = "Keep the name to 24 characters.";
  if (!errors.emoji && !errors.label
    && existingNames.includes(formatPresetName(emoji.trim(), label)))
    errors.label = "A preset with this emoji and name already exists.";
  return errors;
};

export const PICKER = [
  "🌅", "🌙", "⭐", "🔥", "🌊", "🌸", "🍀", "🦋", "☀️", "❄️", "🌈", "💜",
  "❤️", "🧡", "💛", "💚", "💙", "🖤", "🤍", "💫", "✨", "🎈", "🎶", "🍕",
  "☕", "🍓", "🐱", "🐶", "🦊", "🌻", "🌴", "🏖️", "🎁", "🥳", "😴", "🤗",
];
