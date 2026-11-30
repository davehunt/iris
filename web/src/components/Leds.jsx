import { ledStyle } from "../pixels.js";

export const Leds = ({ pixels, size = "md", dim = false }) => (
  <span class={`leds leds-${size}${dim ? " leds-dim" : ""}`} aria-hidden="true">
    {pixels.map((pixel, i) => <i key={i} class="led" style={ledStyle(pixel)} />)}
  </span>
);
