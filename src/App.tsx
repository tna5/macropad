import { listen } from "@tauri-apps/api/event";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Host, type Light, type PadState, type Rgb } from "./api";
import { KeyEditor } from "./KeyEditor";
import { macroName } from "./keycodes";
import { LightEditor } from "./LightEditor";
import { MacroEditor } from "./MacroEditor";
import { Stage } from "./Stage";

const TABS = { keys: "Touches", light: "Lumières", macros: "Macros", device: "Réglages" };
type Tab = keyof typeof TABS;

export default function App() {
  const [pad, setPad] = useState<PadState>();
  const [host, setHost] = useState<Host>();
  const [offline, setOffline] = useState("");
  const [tab, setTab] = useState<Tab>("keys");
  const [selected, setSelected] = useState(0);
  const [slot, setSlot] = useState<number>();
  const [note, setNote] = useState<{ text: string; bad: boolean }>();
  const timer = useRef(0);
  const pending = useRef<{ timer: number; light?: Light; colors: Record<number, Rgb> }>({ timer: 0, colors: {} });

  const notify = useCallback((text: string, bad = false) => {
    clearTimeout(timer.current);
    setNote({ text, bad });
    timer.current = window.setTimeout(() => setNote(undefined), bad ? 8000 : 2500);
  }, []);

  const reload = useCallback(async () => {
    setHost(await api.host());
    try {
      setPad(await api.pad());
      setOffline("");
    } catch (e) {
      setPad(undefined);
      setOffline(String(e));
    }
  }, []);

  useEffect(() => {
    reload();
    const subs = [
      listen("pad-connection", reload),
      listen("pad-light", async () => {
        if (pending.current.timer) return;
        const light = await api.light().catch(() => undefined);
        if (light) setPad((p) => p && { ...p, light });
      }),
      listen<string>("action-error", (e) => notify(e.payload, true)),
    ];
    return () => subs.forEach((s) => s.then((off) => off()));
  }, [reload, notify]);

  const run = async (p: Promise<unknown>, ok?: string) => {
    try {
      await p;
      if (ok) notify(ok);
      return true;
    } catch (e) {
      notify(String(e), true);
      return false;
    }
  };
  /** Écrit dans le pad puis relit tout : l'écran montre ce qui est vraiment stocké. */
  const write = async (p: Promise<unknown>, ok: string) => {
    const done = await run(p, ok);
    await reload();
    return done;
  };

  /** L'écran suit le curseur tout de suite ; le pad ne reçoit que la dernière valeur. */
  const paint = (next: { light?: Light; colors?: Record<number, Rgb> }) => {
    const p = pending.current;
    setPad((s) => s && { ...s, light: next.light ?? s.light, colors: { ...s.colors, ...next.colors } });
    p.light = next.light ?? p.light;
    Object.assign(p.colors, next.colors);
    clearTimeout(p.timer);
    p.timer = window.setTimeout(async () => {
      const { light, colors } = p;
      pending.current = { timer: 0, colors: {} };
      const sends = async () => {
        if (light) await api.setLight(light);
        if (Object.keys(colors).length) await api.setColors(colors);
      };
      if (!(await run(sends()))) reload();
    }, 200);
  };
  const setMode = async (m: number) => {
    clearTimeout(pending.current.timer);
    pending.current.timer = 0;
    pending.current.light = undefined;
    await run(api.setMode(m).then((light) => setPad((p) => p && { ...p, light })));
    if (Object.keys(pending.current.colors).length) paint({});
  };

  if (!host || (!pad && !offline)) return <main className="center" data-tauri-drag-region>Lecture du pad…</main>;
  if (!pad) return (
    <main className="center" data-tauri-drag-region>
      <h1>Pad non connecté</h1>
      <p>{offline}</p>
      <button className="primary" onClick={reload}>Réessayer</button>
    </main>
  );

  const editing = slot !== undefined;
  const lightKey = selected < 6 ? selected : 0;
  return (
    <main>
      <header className="bar" data-tauri-drag-region>
        <nav aria-label="Sections">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => { setTab(t); setSlot(undefined); }}>{TABS[t]}</button>
          ))}
        </nav>
      </header>
      <Stage pad={pad} host={host}
        selected={editing ? -1 : tab === "keys" ? selected : tab === "light" && pad.light.mode === 5 ? lightKey : -1}
        onSelect={(k) => {
          if (editing) return;
          setSelected(k);
          if (tab !== "light" || k > 5) setTab("keys");
        }} />
      <section className="dock">
          {editing ? (
            <MacroEditor key={slot} slot={slot} host={host} initial={pad.macros[slot]} close={() => setSlot(undefined)}
              save={async (name, steps) => {
                const isNew = !pad.macros[slot].length;
                if (await write(api.setMacro(slot, name, steps), "Macro enregistrée dans le pad")) {
                  if (isNew && tab === "keys") await write(api.setKey(selected, [96, slot, 1, 0]), "Macro enregistrée et affectée");
                  setSlot(undefined);
                }
              }} />
          ) : tab === "keys" ? (
            <KeyEditor key={`${selected}:${pad.keymap[selected]}`} index={selected} pad={pad} host={host} run={run} select={setSelected} editMacro={setSlot}
              setKey={(w) => write(api.setKey(selected, w), "Enregistré dans le pad")}
              setAction={(a) => write(api.setAction(selected, a), "Action enregistrée")} />
          ) : tab === "light" ? (
            <LightEditor pad={pad} selected={lightKey}
              setMode={setMode} setLight={(light) => paint({ light })} setColors={(colors) => paint({ colors })} />
          ) : tab === "macros" ? (
            <Macros pad={pad} host={host} edit={setSlot} clear={(s) => write(api.setMacro(s, "", []), "Macro supprimée")} />
          ) : (
            <Settings pad={pad} host={host} run={run} write={write} />
          )}
      </section>
      <div className="notes" role="status">{note && <p className={note.bad ? "bad" : ""}>{note.text}</p>}</div>
    </main>
  );
}

function Macros({ pad, host, edit, clear }: { pad: PadState; host: Host; edit: (s: number) => void; clear: (s: number) => void }) {
  const used = pad.macros.flatMap((s, i) => (s.length ? [i] : []));
  const free = pad.macros.findIndex((s) => !s.length);
  const bound = (slot: number) => Object.values(pad.keymap).some((w) => w[0] === 96 && w[1] === slot);
  return (
    <>
      <header><h2>Macros</h2><p>{used.length} sur 16, enregistrées dans le pad</p></header>
      <div className="list">
        {used.map((s) => (
          <div className="row" key={s}>
            <span className="grow">{macroName(s, host)} <small>{pad.macros[s].length} étapes</small></span>
            <button onClick={() => edit(s)}>Modifier</button>
            <button disabled={bound(s)} title={bound(s) ? "Une touche utilise cette macro" : undefined} onClick={() => clear(s)}>Supprimer</button>
          </div>
        ))}
        {!used.length && <p className="empty">Aucune macro. Une macro rejoue une suite de touches quand tu appuies sur le pad.</p>}
      </div>
      <div><button className="primary" disabled={free < 0} onClick={() => edit(free)}>Créer une macro</button></div>
    </>
  );
}

function Settings({ pad, host, run, write }: {
  pad: PadState; host: Host;
  run: (p: Promise<unknown>, ok?: string) => Promise<boolean>; write: (p: Promise<unknown>, ok: string) => Promise<boolean>;
}) {
  const [auto, setAuto] = useState(false);
  const [confirm, setConfirm] = useState<"original" | "saved">();
  useEffect(() => { isEnabled().then(setAuto).catch(() => {}); }, []);
  return (
    <>
      <header><h2>Réglages</h2><p>SDINNOVATION HCY-K006, firmware {pad.info.firmware}</p></header>
      <div className="stack">
        <label className="check">
          <input type="checkbox" checked={auto} onChange={async (e) => {
            const on = e.target.checked;
            if (await run(on ? enable() : disable())) setAuto(on);
          }} />
          Lancer Macropad à l'ouverture de session
        </label>
        <p className="hint">Nécessaire seulement pour les actions Mac. Raccourcis, macros et couleurs restent dans le pad.</p>
      </div>
      <div className="stack">
        <div className="row wrap">
          <button onClick={() => write(api.save(), "Sauvegarde enregistrée")}>Sauvegarder l'état actuel</button>
          <button disabled={!host.has_saved} onClick={() => setConfirm("saved")}>Restaurer ma sauvegarde</button>
        </div>
        <button className="link" onClick={() => setConfirm("original")}>Revenir à l'état d'avant Macropad</button>
        {confirm && (
          <div className="confirm">
            <p>Touches, macros, couleurs et actions actuelles seront remplacées.</p>
            <div className="row">
              <button className="primary" onClick={() => { write(api.restore(confirm === "original"), "Pad restauré"); setConfirm(undefined); }}>
                {confirm === "original" ? "Revenir à l'état d'origine" : "Restaurer ma sauvegarde"}
              </button>
              <button onClick={() => setConfirm(undefined)}>Annuler</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
