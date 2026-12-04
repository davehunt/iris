import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Icon } from "../components/Icon.jsx";
import { GAME_COLOURS, blankPixels, fromHex, ledStyle, offFrame, toHex } from "../pixels.js";
import { formatPresetName, isEmoji, validatePresetForm } from "../emoji.js";
import { EmojiPicker } from "../components/EmojiPicker.jsx";
import { deviceList, devices, me, nameOf, savePreset, send, target, toast } from "../store.js";
import { draft, go } from "../router.js";

const ALL = [0, 1, 2, 3, 4, 5, 6, 7];
const SWATCHES = ["#ff3b30", "#ff9500", "#ffcc00", "#34c759", "#00c7be", "#0a84ff", "#5e5ce6", "#bf5af2", "#ff2d92", "#ffffff"];
// The Blinkt is very bright, so random levels stay between 1/10 and 6/10.
const randomLed = () => [...[0, 0, 0].map(() => Math.floor(Math.random() * 256)), (1 + Math.floor(Math.random() * 6)) / 10];

export const Create = () => {
  const start = useRef(draft.peek());
  const [pixels, setPixels] = useState(() => start.current?.pixels ?? blankPixels());
  const [selected, setSelected] = useState(ALL);
  const [emoji, setEmoji] = useState(start.current?.emoji ?? "");
  const [label, setLabel] = useState(start.current?.label ?? "");
  const [description, setDescription] = useState(start.current?.description ?? "");
  const [targets, setTargets] = useState(deviceList.map((d) => d.id));
  const [live, setLive] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [previewId, setPreviewId] = useState(target.peek());

  useEffect(() => { draft.value = undefined; }, []);

  // Preview on the chosen device while editing; restore what it was showing when switching or leaving.
  // Declared before the send effect so the snapshot is taken before any preview is sent.
  const touched = useRef(false);
  useEffect(() => {
    if (!live) return undefined;
    const before = devices.peek()[previewId].pixels;
    touched.current = false;
    return () => {
      if (!touched.current) return;
      const wasOff = before.every((p) => p[3] === 0 || p.slice(0, 3).every((c) => c === 0));
      send(previewId, wasOff ? { command: "clearPixels" } : { command: "setPixels", pixels: before });
    };
  }, [live, previewId]);
  useEffect(() => {
    if (!live) return undefined;
    const timer = setTimeout(() => {
      touched.current = true;
      send(previewId, { command: "setPixels", pixels });
    }, 150);
    return () => clearTimeout(timer);
  }, [pixels, live, previewId]);

  const existing = useMemo(
    () => (devices.value[target.value].presets ?? []).map((p) => p.name),
    [devices.value[target.value].presets]);
  const errors = validatePresetForm({ emoji, label }, existing);
  const first = selected[0] ?? 0;
  const current = pixels[first];

  const edit = (patch) => setPixels((prev) => prev.map((pixel, i) => (
    selected.includes(i) ? patch(pixel) : pixel)));
  const pick = (i, event) => setSelected((prev) => {
    if (event.shiftKey || event.metaKey || event.ctrlKey)
      return prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i];
    return [i];
  });
  const tools = {
    "Fill all": () => setPixels((prev) => prev.map(() => [...prev[first]])),
    Mirror: () => setPixels((prev) => prev.map((_, i) => (i < 4 ? prev[i] : [...prev[7 - i]]))),
    Reverse: () => setPixels((prev) => [...prev].reverse()),
    Random: () => setPixels(() => ALL.map(randomLed)),
    Clear: () => setPixels(offFrame()),
  };

  const save = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length || !targets.length) return;
    const name = formatPresetName(emoji.trim(), label);
    targets.forEach((id) => savePreset(id, { name, description: description.trim(), pixels }));
    toast(`Saved ${name}`, "success");
    go("/");
  };

  return (
    <main class="create">
      <div class="page-head">
        <a class="icon-btn" href="#/" aria-label="Back"><Icon name="arrowLeft" /></a>
        <h1>New preset</h1>
      </div>

      <section class="editor">
        <div class="stage" role="group" aria-label="LEDs">
          {pixels.map((pixel, i) => (
            <button key={i} class={`stage-led${selected.includes(i) ? " on" : ""}`}
              aria-pressed={selected.includes(i)} aria-label={`LED ${i + 1}`}
              onClick={(event) => pick(i, event)}>
              <i class="led" style={ledStyle(pixel)} />
            </button>
          ))}
        </div>
        <p class="muted small-text">
          Tap an LED to edit it. Shift-click for several.{" "}
          <button class="link" onClick={() => setSelected(ALL)}>Select all</button>
        </p>
        <div class="controls">
          <div class="field">
            <span>Colour</span>
            <div class="swatches">
              <datalist id="create-palette">
                {[...SWATCHES, ...GAME_COLOURS].map((hex) => <option key={hex} value={hex} />)}
              </datalist>
              <input type="color" aria-label="Custom colour" list="create-palette" value={toHex(current)}
                onInput={(e) => { const rgb = fromHex(e.currentTarget.value); edit((p) => [...rgb, p[3]]); }} />
              {SWATCHES.map((hex) => (
                <button key={hex} type="button" class={`swatch${toHex(current) === hex ? " on" : ""}`}
                  style={{ backgroundColor: hex }} aria-label={`Colour ${hex}`}
                  onClick={() => { const rgb = fromHex(hex); edit((p) => [...rgb, p[3]]); }} />
              ))}
            </div>
          </div>
          <label class="field grow">
            <span>Brightness {Math.round(current[3] * 10)}/10</span>
            <input type="range" min="0" max="10" value={Math.round(current[3] * 10)}
              onInput={(e) => { const b = Number(e.currentTarget.value) / 10; edit((p) => [p[0], p[1], p[2], b]); }} />
          </label>
        </div>
        <div class="chips">
          {Object.entries(tools).map(([name, run]) => (
            <button key={name} class="btn small" onClick={run}>{name}</button>
          ))}
        </div>
        <div class="row">
          <label class="check">
            <input type="checkbox" checked={live} onChange={(e) => setLive(e.currentTarget.checked)} />
            Live preview on
          </label>
          <select aria-label="Preview device" value={previewId} onChange={(e) => setPreviewId(e.currentTarget.value)}>
            {deviceList.map((d) => <option key={d.id} value={d.id}>{d.name}'s device</option>)}
          </select>
        </div>
      </section>

      <form class="details" onSubmit={save} noValidate>
        <div class="field">
          <span>Emoji</span>
          <EmojiPicker value={emoji} onChange={setEmoji} />
          {(submitted || (emoji && !isEmoji(emoji.trim()))) && errors.emoji && <small class="error">{errors.emoji}</small>}
        </div>
        <label class="field">
          <span>Name</span>
          <input value={label} maxLength={24} onInput={(e) => setLabel(e.currentTarget.value)} />
          {submitted && errors.label && <small class="error">{errors.label}</small>}
        </label>
        <label class="field">
          <span>Description <em>(optional)</em></span>
          <input value={description} maxLength={80} onInput={(e) => setDescription(e.currentTarget.value)} />
        </label>
        <fieldset class="field">
          <legend>Save to</legend>
          {deviceList.map((d) => (
            <label key={d.id} class="check">
              <input type="checkbox" checked={targets.includes(d.id)}
                onChange={(e) => setTargets((prev) => (e.currentTarget.checked
                  ? [...prev, d.id] : prev.filter((x) => x !== d.id)))} />
              {d.name}{d.id === me.value ? " (you)" : ""}
            </label>
          ))}
        </fieldset>
        <div class="actions">
          <button type="button" class="btn" onClick={() => { send(target.value, { command: "setPixels", pixels }); toast(`Sent to ${nameOf(target.value)}`, "success"); }}>
            <Icon name="send" size={16} /> Send to {nameOf(target.value)} now
          </button>
          <button class="btn primary">Save preset</button>
        </div>
      </form>
    </main>
  );
};
