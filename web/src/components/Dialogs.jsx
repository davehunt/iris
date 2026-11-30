import { signal } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { EmojiPicker } from "./EmojiPicker.jsx";
import { toasts } from "../store.js";

const current = signal(undefined);

export const askConfirm = (title, body, confirmLabel = "Delete") =>
  new Promise((resolve) => { current.value = { kind: "confirm", title, body, confirmLabel, resolve }; });
export const askText = (title, value = "", label = "Name") =>
  new Promise((resolve) => { current.value = { kind: "text", title, value, label, resolve }; });

export const askPreset = (title, emoji, label, description = "") =>
  new Promise((resolve) => { current.value = { kind: "preset", title, emoji, label, description, resolve }; });

const Modal = ({ title, children, onClose, dismissible = true }) => {
  const ref = useRef();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} class="dialog" aria-labelledby="dialog-title"
      onCancel={(event) => { if (!dismissible) event.preventDefault(); else onClose?.(); }}>
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  );
};

const TextDialog = ({ dialog }) => {
  const [value, setValue] = useState(dialog.value);
  const done = (result) => { current.value = undefined; dialog.resolve(result); };
  return (
    <Modal title={dialog.title} onClose={() => done(null)}>
      <form onSubmit={(event) => { event.preventDefault(); done(value.trim() || null); }}>
        <label class="field">
          <span>{dialog.label}</span>
          <input autofocus value={value} maxLength={24} onInput={(e) => setValue(e.currentTarget.value)} />
        </label>
        <div class="actions">
          <button type="button" class="btn" onClick={() => done(null)}>Cancel</button>
          <button class="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
};

const PresetDialog = ({ dialog }) => {
  const [emoji, setEmoji] = useState(dialog.emoji);
  const [label, setLabel] = useState(dialog.label);
  const [description, setDescription] = useState(dialog.description);
  const done = (result) => { current.value = undefined; dialog.resolve(result); };
  return (
    <Modal title={dialog.title} onClose={() => done(null)}>
      <form onSubmit={(event) => { event.preventDefault(); done(label.trim() ? { emoji, label: label.trim(), description: description.trim() } : null); }}>
        <div class="field"><span>Emoji</span><EmojiPicker value={emoji} onChange={setEmoji} /></div>
        <label class="field">
          <span>Name</span>
          <input autofocus value={label} maxLength={24} onInput={(e) => setLabel(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span>Description (optional)</span>
          <input value={description} maxLength={80} onInput={(e) => setDescription(e.currentTarget.value)} />
        </label>
        <div class="actions">
          <button type="button" class="btn" onClick={() => done(null)}>Cancel</button>
          <button class="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
};

const ConfirmDialog = ({ dialog }) => {
  const done = (result) => { current.value = undefined; dialog.resolve(result); };
  return (
    <Modal title={dialog.title} onClose={() => done(false)}>
      <p>{dialog.body}</p>
      <div class="actions">
        <button class="btn" onClick={() => done(false)}>Cancel</button>
        <button class="btn danger" onClick={() => done(true)}>{dialog.confirmLabel}</button>
      </div>
    </Modal>
  );
};

export const DialogHost = () => {
  const dialog = current.value;
  return (
    <>
      {dialog?.kind === "text" && <TextDialog key={dialog.title} dialog={dialog} />}
      {dialog?.kind === "preset" && <PresetDialog key={dialog.title} dialog={dialog} />}
      {dialog?.kind === "confirm" && <ConfirmDialog key={dialog.title} dialog={dialog} />}
      <div class="toasts" role="status" aria-live="polite">
        {toasts.value.map((t) => <div key={t.id} class={`toast ${t.kind}`}>{t.message}</div>)}
      </div>
    </>
  );
};
