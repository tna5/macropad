import { useEffect, useRef, useState } from "react";
import type { Host, Step } from "./api";
import { USAGES, isModifier, keyOptions, learn, usageLabel } from "./keycodes";

const BUTTONS: Record<number, string> = { 1: "Clic gauche", 2: "Clic droit", 4: "Clic milieu" };
const GAP = 20;

const stepLabel = (s: Step) =>
  s.kind === 2 ? usageLabel(s.code)
  : s.kind === 3 ? BUTTONS[s.code] ?? `Bouton ${s.code}`
  : s.code === 1 ? "Défiler +" : "Défiler -";

/** Vrai si une touche reste enfoncée à la fin de la macro. */
function stuck(steps: Step[]) {
  const held = new Set<string>();
  for (const s of steps) {
    if (s.kind > 3) continue;
    const id = `${s.kind}:${s.code}`;
    if (s.press) held.add(id); else held.delete(id);
  }
  return held.size > 0;
}

export function MacroEditor({ slot, host, initial, close, save }: {
  slot: number; host: Host; initial: Step[];
  close: () => void; save: (name: string, steps: Step[]) => void;
}) {
  const [name, setName] = useState(host.macro_names[slot] ?? "");
  const [steps, setSteps] = useState(initial);
  const [recording, setRecording] = useState(false);
  const [realTime, setRealTime] = useState(false);
  const real = useRef(realTime);
  real.current = realTime;

  useEffect(() => {
    if (!recording) return;
    const held = new Set<number>();
    let last = 0;
    const push = (code: number, press: boolean) => {
      const now = performance.now();
      const wait = last && real.current ? Math.min(Math.round(now - last), 65535) : GAP;
      last = now;
      if (press) held.add(code); else held.delete(code);
      // Le délai d'une étape est la pause qui la suit.
      setSteps((s) => [
        ...s.slice(0, -1),
        ...s.slice(-1).map((p) => ({ ...p, delay: wait })),
        { kind: 2, code, press, delay: GAP },
      ]);
    };
    const release = (filter: (c: number) => boolean) => [...held].filter(filter).forEach((c) => push(c, false));
    const key = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const code = USAGES[e.code];
      if (code === undefined || e.repeat) return;
      const press = e.type === "keydown";
      if (press) learn(e);
      // macOS n'envoie pas le relâchement des touches tenues avec ⌘.
      if (!press && (code === 227 || code === 231)) release((c) => !isModifier(c));
      if (press && held.has(code)) push(code, false);
      if (press || held.has(code)) push(code, press);
    };
    const stop = () => setRecording(false);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("blur", stop);
      release((c) => !isModifier(c));
      release(() => true);
    };
  }, [recording]);

  const edit = (i: number, patch: Partial<Step>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) => {
    const s = [...steps];
    [s[i], s[i + d]] = [s[i + d], s[i]];
    setSteps(s);
  };
  const add = (value: string) => {
    const [kind, code] = value.split(":").map(Number);
    setSteps([...steps, ...[true, false].map((press) => ({ kind, code, press, delay: GAP }))]);
  };

  return (
    <>
      <header>
        <p>{initial.length ? "Modifier la macro" : "Nouvelle macro"}</p>
        <input className="name" aria-label="Nom de la macro" value={name} onChange={(e) => setName(e.target.value)} placeholder={`Macro ${slot + 1}`} />
      </header>
      <div className="stack">
        {steps.length === 0 ? (
          <p className="empty">{recording ? "Tape ta séquence, elle s'affiche ici." : "Aucune étape. Enregistre une séquence au clavier ou ajoute une touche."}</p>
        ) : (
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={i}>
                {s.kind <= 3 ? (
                  <button title="Inverser" disabled={recording} onClick={() => edit(i, { press: !s.press })}>{s.press ? "Appuyer" : "Relâcher"}</button>
                ) : <span />}
                <kbd>{stepLabel(s)}</kbd>
                <label><span>puis attendre</span>
                  <input type="number" min={0} max={65535} value={s.delay} disabled={recording}
                    onChange={(e) => edit(i, { delay: Math.max(0, Math.min(65535, Math.round(+e.target.value) || 0)) })} /> ms
                </label>
                <span className="tools">
                  <button aria-label="Monter" disabled={recording || i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button aria-label="Descendre" disabled={recording || i === steps.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button aria-label="Supprimer l'étape" disabled={recording} onClick={() => setSteps(steps.filter((_, j) => j !== i))}>×</button>
                </span>
              </li>
            ))}
          </ol>
        )}
        {!recording && stuck(steps) && <p className="warning">Une touche reste enfoncée à la fin : ajoute l'étape « Relâcher » correspondante.</p>}
      </div>
      <div className="stack">
        <button className={recording ? "recording" : ""} aria-pressed={recording}
          onClick={(e) => { e.currentTarget.blur(); setRecording(!recording); }}>
          {recording ? "Arrêter l'enregistrement" : "Enregistrer au clavier"}
        </button>
        <label className="check"><input type="checkbox" checked={realTime} disabled={recording} onChange={(e) => setRealTime(e.target.checked)} />Garder mon rythme</label>
        <select aria-label="Ajouter une étape" value="" disabled={recording} onChange={(e) => add(e.target.value)}>
          <option value="">Ajouter une touche ou un clic…</option>
          <optgroup label="Souris">{Object.entries(BUTTONS).map(([c, l]) => <option key={c} value={`3:${c}`}>{l}</option>)}</optgroup>
          <optgroup label="Clavier">{keyOptions().map((o) => <option key={o.usage} value={`2:${o.usage}`}>{o.label}</option>)}</optgroup>
        </select>
        <div className="row">
          <button className="primary" disabled={recording || !steps.length || stuck(steps)} onClick={() => save(name, steps)}>Enregistrer</button>
          <button onClick={close}>Annuler</button>
        </div>
      </div>
    </>
  );
}
