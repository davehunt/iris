export const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const OFF = [0, 0, 0, 0];
export const offFrame = () => Array.from({ length: 8 }, () => [...OFF]);

export const toHex = ([r, g, b]) =>
  "#" + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
export const fromHex = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Per-LED style: strong colour, with opacity and a glow that scale on a square-root brightness scale.
export const ledStyle = (pixel) => {
  const brightness = clamp(pixel[3]);
  const rgb = pixel.slice(0, 3);
  const off = brightness === 0 || rgb.every((channel) => channel === 0);
  const intensity = Math.sqrt(brightness);
  const colour = rgb.join(", ");
  const white = !off && rgb.every((channel) => channel === 255);
  const outline = `inset 0 0 0 1px rgba(0, 0, 0, ${white ? 0.4 : 0.14})`;
  return {
    backgroundColor: off ? "#000" : `rgba(${colour}, ${white ? 1 : 0.65 + 0.35 * intensity})`,
    boxShadow: off || brightness <= 0.1 ? outline
      : `${outline}, 0 0 ${2 + 8 * intensity}px ${2 * intensity}px rgba(${colour}, ${0.2 + 0.5 * intensity})`,
  };
};

export const DEFAULT_LED = [255, 120, 40, 0.1];
export const blankPixels = () => Array.from({ length: 8 }, () => [...DEFAULT_LED]);

// Suggested colours for the browser's colour picker (shown as a palette where supported).
export const GAME_COLOURS = ["#ffcc00", "#406a3c", "#0a25ff", "#79399b"];
