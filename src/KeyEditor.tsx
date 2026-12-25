import { useEffect, useRef, useState } from "react";
import { api, type Action, type Host, type PadState, type Wire } from "./api";
import {
  CONTROL, DISABLED, KEYS, KEY_NAMES, KNOB, MEDIA, MODIFIERS, MOUSE, USAGES, describe, eventMods, isModifier,
  keyOptions, kindOf, learn, macroName, same, type Kind, type Preset,
} from "./keycodes";

const KINDS: [Kind, string][] = [
  ["shortcut", "Raccourci"], ["media", "Média"], ["mouse", "Souris"], ["macro", "Macro"],
  ["action", "Action Mac"], ["control", "Lumière"], ["disabled", "Désactivée"],
];

type Props = {
  index: number; pad: PadState; host: Host;
  setKey: (wire: Wire) => void; setAction: (a: Action) => void;
  select: (k: number) => void; editMacro: (slot: number) => void; run: (p: Promise<unknown>, ok?: string) => void;
};

export function KeyEditor(p: Props) {
  const wire = p.pad.keymap[p.index];
  const [kind, setKind] = useState<Kind>(kindOf(p.index, wire, p.host));
  const factory = p.pad.factory[p.index];

  return (
    <>
      <header>
        <p>{KEY_NAMES[p.index]}</p>
        <h2>{describe(p.index, wire, p.host)}</h2>
        {!same(wire, factory) && (
          <button className="link" onClick={() => p.setKey(factory)}>
            Remettre le réglage d'usine ({describe(-1, factory, p.host)})
          </button>
        )}
      </header>
      <div className="stack">
      <div className="choices" role="group" aria-label="Type d'affectation">
        {KINDS.map(([k, label]) => (
          <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>

      {kind === "shortcut" && <Shortcut wire={wire} save={p.setKey} />}
      {kind === "media" && <Presets list={MEDIA} wire={wire} save={p.setKey} />}
      {kind === "mouse" && <Presets list={MOUSE} wire={wire} save={p.setKey} />}
      {kind === "control" && <Presets list={CONTROL} wire={wire} save={p.setKey} />}
      {kind === "macro" && (
        <div className="choices">
          {p.pad.macros.map((steps, slot) => steps.length > 0 && (
            <button key={slot} aria-pressed={same(wire, [96, slot, 1, 0])} onClick={() => p.setKey([96, slot, 1, 0])}>
              {macroName(slot, p.host)}
            </button>
          ))}
          {wire[0] === 96 && p.pad.macros[wire[1]]?.length > 0 && (
            <button className="quiet" onClick={() => p.editMacro(wire[1])}>Modifier « {macroName(wire[1], p.host)} »</button>
          )}
          <button
            className="quiet"
            disabled={p.pad.macros.every((s) => s.length)}
            onClick={() => p.editMacro(p.pad.macros.findIndex((s) => !s.length))}
          >
            Créer une macro
          </button>
        </div>
      )}
      {kind === "action" && <MacAction current={p.host.actions[p.index]} save={p.setAction} run={p.run} />}
      {kind === "disabled" && (
        <button className="primary fit" disabled={same(wire, DISABLED)} onClick={() => p.setKey(DISABLED)}>
          Désactiver cette touche
        </button>
      )}

      </div>
      <div className="keygrid" role="group" aria-label="Touches du pad">
        {[...KEYS, KNOB.ccw, KNOB.press, KNOB.cw].map((k) => (
          <button key={k} aria-pressed={k === p.index} onClick={() => p.select(k)}>{KEY_NAMES[k]}</button>
        ))}
      </div>
    </>
  );
}

function Presets({ list, wire, save }: { list: Preset[]; wire: Wire; save: (w: Wire) => void }) {
  return (
    <div className="choices">
      {list.map((m) => (
        <button key={m.label} aria-pressed={same(m.wire, wire)} onClick={() => save(m.wire)}>{m.label}</button>
      ))}
    </div>
  );
}

function Shortcut({ wire, save }: { wire: Wire; save: (w: Wire) => void }) {
  const init = wire[0] === 32 ? wire : ([32, 0, 0, 0] as Wire);
  const [mods, setMods] = useState((init[1] | (init[1] >> 4)) & 15);
  const [usage, setUsage] = useState(init[2]);
  const [listening, setListening] = useState(false);
  const box = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!listening) return;
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const u = USAGES[e.code];
      if (u === undefined || isModifier(u) || e.repeat) return;
      learn(e);
      setMods(eventMods(e));
      setUsage(u);
      setListening(false);
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [listening]);

  const next: Wire = [32, mods, usage, 0];
  const options = keyOptions();
  return (
    <div className="stack">
      <div className="row wrap">
      <button ref={box} className="capture" aria-pressed={listening} onClick={() => setListening(!listening)}>
        {listening ? "Appuie sur le raccourci…" : usage || mods ? describe(-1, next, { actions: {} } as Host) : "Cliquer pour saisir au clavier"}
      </button>
      <button className="primary" disabled={(!usage && !mods) || same(next, wire)} onClick={() => save(next)}>Enregistrer</button>
      </div>
      <div className="row">
        {MODIFIERS.map((m) => (
          <button key={m.bit} title={m.name} aria-label={m.name} aria-pressed={!!(mods & m.bit)} onClick={() => setMods(mods ^ m.bit)}>{m.label}</button>
        ))}
        <select aria-label="Touche" value={usage} onChange={(e) => setUsage(+e.target.value)}>
          <option value={0}>Aucune touche</option>
          {!options.some((o) => o.usage === usage) && usage !== 0 && <option value={usage}>Code {usage}</option>}
          {options.map((o) => <option key={o.usage} value={o.usage}>{o.label}</option>)}
        </select>
      </div>
      <p className="hint">Compose-le ici si macOS intercepte la saisie (⌘Tab, ⌘Espace…).</p>
    </div>
  );
}

const ACTIONS: [Action["kind"], string][] = [
  ["app", "App"], ["open", "Lien ou fichier"], ["terminal", "Terminal"], ["shell", "Arrière-plan"],
];

function MacAction({ current, save, run }: {
  current?: Action; save: (a: Action) => void; run: Props["run"];
}) {
  const [kind, setKind] = useState<Action["kind"]>(current?.kind ?? "app");
  const [value, setValue] = useState(current?.value ?? "");
  const [apps, setApps] = useState<{ name: string; path: string }[]>([]);
  useEffect(() => { api.apps().then(setApps); }, []);

  const action = { kind, value };
  const change = (k: Action["kind"]) => { setKind(k); setValue(current?.kind === k ? current.value : ""); };
  return (
    <div className="stack">
      <div className="choices" role="group" aria-label="Type d'action">
        {ACTIONS.map(([k, label]) => <button key={k} aria-pressed={kind === k} onClick={() => change(k)}>{label}</button>)}
      </div>
      <div className="field">
      {kind === "app" && (
        <select aria-label="Application" value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="">Choisir une application</option>
          {value && !apps.some((a) => a.path === value) && <option value={value}>{value}</option>}
          {apps.map((a) => <option key={a.path} value={a.path}>{a.name}</option>)}
        </select>
      )}
      {kind === "open" && (
        <input aria-label="Lien ou fichier" value={value} spellCheck={false} onChange={(e) => setValue(e.target.value)} placeholder="https://… ou ~/Documents/notes.txt" />
      )}
      {kind === "shell" && (
        <textarea aria-label="Commande" value={value} spellCheck={false} rows={3} onChange={(e) => setValue(e.target.value)} placeholder="say bonjour" />
      )}
      {kind === "terminal" && (
        <textarea aria-label="Commande à lancer dans Terminal" value={value} spellCheck={false} rows={3} onChange={(e) => setValue(e.target.value)} placeholder="cd ~/mon-projet && bun run dev" />
      )}
      <div className="stack">
        <button className="primary" disabled={!value.trim()} onClick={() => save(action)}>Enregistrer</button>
        <button disabled={!value.trim()} onClick={() => run(api.testAction(action))}>Tester</button>
      </div>
      </div>
      <p className="hint">
        {kind === "terminal" && "S'ouvre dans une nouvelle fenêtre. "}{kind === "shell" && "S'exécute sans fenêtre. "}
        Garde Macropad dans la barre de menus pour que la touche agisse.
      </p>
    </div>
  );
}
