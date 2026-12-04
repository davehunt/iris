import { useEffect, useState } from "preact/hooks";
import { GAME_COLOURS, fromHex, toHex } from "../pixels.js";
import { send, setCalibration, toast } from "../store.js";

const CHANNELS = ["red", "green", "blue"];

// Colours to judge by eye on the LEDs, at a moderate brightness.
const SWATCHES = [
  { label: "Orange", rgb: [255, 38, 0] },
  { label: "Amber", rgb: [255, 70, 0] },
  { label: "White", rgb: [255, 255, 255] },
  { label: "Warm white", rgb: [255, 200, 120] },
  { label: "Pink", rgb: [247, 0, 162] },
  { label: "Red", rgb: [255, 0, 0] },
  { label: "Green", rgb: [0, 150, 14] },
  { label: "Blue", rgb: [4, 50, 255] },
];

const BRIGHTNESS = Array.from({ length: 11 }, (_, i) => i / 10);

const sendSwatch = (id, { rgb }, brightness) => send(id, {
  command: "setPixels", pixels: Array.from({ length: 8 }, () => [...rgb, brightness]),
});

export const Calibration = ({ id, name, info }) => {
  const saved = info?.calibration;
  const [gains, setGains] = useState(saved);
  const [brightness, setBrightness] = useState(0.2);
  const [swatch, setSwatch] = useState(null);
  const [custom, setCustom] = useState("#406a3c");
  useEffect(() => { setGains(saved); }, [saved?.red, saved?.green, saved?.blue]);

  if (!gains) {
    return <p class="muted small-text">Load the device info to calibrate its LEDs.</p>;
  }
  const move = (channel, value) => setGains({ ...gains, [channel]: value });
  const commit = (next = gains) => setCalibration(id, next);
  const pick = (hex) => {
    setCustom(hex);
    if (/^#[0-9a-f]{6}$/i.test(hex)) {
      const next = { label: "Custom", rgb: fromHex(hex) };
      setSwatch(next);
      sendSwatch(id, next, brightness);
    }
  };
  const copyColour = async () => {
    await navigator.clipboard.writeText(custom);
    toast(`Copied ${custom}`, "success");
  };

  return (
    <details class="calibration">
      <summary>LED calibration</summary>
      <p class="muted small-text">
        Scales each colour channel on {name}'s LEDs, leaving presets as authored. Send a swatch, then change the test brightness or
        adjust until it looks right, then try the others.
      </p>
      {CHANNELS.map((channel) => (
        <label key={channel} class="gain">
          <span>{channel[0].toUpperCase() + channel.slice(1)}</span>
          <input type="range" min="0" max="1" step="0.05" value={gains[channel]}
            aria-label={`${name} ${channel} gain`}
            onInput={(e) => move(channel, Number(e.currentTarget.value))}
            onChange={(e) => commit({ ...gains, [channel]: Number(e.currentTarget.value) })} />
          <output>{gains[channel].toFixed(2)}</output>
        </label>
      ))}
      <label class="gain">
        <span>Bright</span>
        <input type="range" min="0" max={BRIGHTNESS.length - 1} step="1"
          value={BRIGHTNESS.indexOf(brightness)} aria-label={`${name} test brightness`}
          onInput={(e) => {
            const next = BRIGHTNESS[Number(e.currentTarget.value)];
            setBrightness(next);
            if (swatch) sendSwatch(id, swatch, next);
          }} />
        <output>{Math.round(brightness * 100)}%</output>
      </label>
      <div class="actions swatches" role="group" aria-label={`${name} test colours`}>
        {SWATCHES.map((swatch) => (
          <button key={swatch.label} class="btn small" aria-label={`Send ${swatch.label} test colour to ${name}`}
            onClick={() => { setSwatch(swatch); sendSwatch(id, swatch, brightness); }}>
            <span class="swatch-dot" style={{ background: `rgb(${swatch.rgb.join(",")})` }} aria-hidden="true" />
            {swatch.label}
          </button>
        ))}
      </div>
      <div class="actions" role="group" aria-label={`${name} custom colour`}>
        <datalist id={`${id}-palette`}>
          {[...SWATCHES.map(({ rgb }) => toHex(rgb)), ...GAME_COLOURS].map((hex) => <option key={hex} value={hex} />)}
        </datalist>
        <input type="color" list={`${id}-palette`} aria-label={`${name} custom test colour`} value={/^#[0-9a-f]{6}$/i.test(custom) ? toHex(fromHex(custom)) : "#000000"}
          onInput={(e) => pick(e.currentTarget.value)} />
        <input type="text" class="hex" size="8" maxLength="7" spellcheck={false}
          aria-label={`${name} custom colour hex`} value={custom}
          onInput={(e) => pick(e.currentTarget.value)} />
        <button class="btn small" onClick={copyColour}>Copy</button>
      </div>
      <div class="actions">
        <button class="btn small" onClick={() => setCalibration(id, null)}>Reset to default</button>
      </div>
    </details>
  );
};
