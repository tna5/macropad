import { useEffect, useRef, useState } from "react";
import type { Host, PadState } from "./api";
import { hex, hsvToRgb } from "./color";
import { KEYS, describe } from "./keycodes";
import { createPad, type PadScene } from "./pad3d";

const MODES: PadScene["mode"][] = ["eteint", "fixe", "respiration", "appui", "maree", "touche"];

// Une pièce sombre, éclairée surtout par les LED du pad.
const NIGHT = {
  az: 20, el: 31, fill: (w: number, h: number) => Math.min(0.72, (1.25 * h) / w), shift: [0, 0.035],
  room: "#1d1328", keyColor: "#cbb6ff", key: 0.4, fillLight: 1.1, env: 1.05, sun: 0.35, shadow: 0.5,
  floor: 0.6, glow: 1.7, legend: 0.35, legendLed: 0.9,
};

function sceneOf(pad: PadState, host: Host, selected: number): PadScene {
  const { mode, hue, sat, single, brightness, speed } = pad.light;
  return {
    selected, mode: MODES[mode] ?? "fixe",
    colors: KEYS.map((k) => hex(pad.colors[k])),
    color: hex(hsvToRgb(hue, sat, 255)),
    rainbow: mode !== 5 && !single,
    brightness: brightness / 4, speed: speed / 4,
    labels: KEYS.map((k) => describe(k, pad.keymap[k], host)),
  };
}

export function Stage({ pad, host, selected, onSelect }: {
  pad: PadState; host: Host; selected: number; onSelect: (k: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof createPad>>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  const scene = sceneOf(pad, host, selected);
  const latest = useRef(scene);
  latest.current = scene;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Ton pad en 3D. Clique une touche pour la régler, glisse pour tourner autour.");
    box.current!.append(canvas);
    try {
      view.current = createPad(canvas, { ...NIGHT, onSelect: (k: number) => select.current(k) });
      view.current.update(latest.current);
    } catch {
      setFailed(true);
    }
    return () => { view.current?.dispose(); view.current = null; canvas.remove(); };
  }, []);

  const key = JSON.stringify(scene);
  useEffect(() => { view.current?.update(latest.current); }, [key]);

  return <div className="stage" ref={box}>{failed && <p>La vue 3D n'est pas disponible. Choisis une touche dans la grille.</p>}</div>;
}
