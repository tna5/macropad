import { useEffect, useState } from "react";
import type { Light, PadState, Rgb } from "./api";
import { css, hsvToRgb, rgbToHsv } from "./color";
import { KEYS, KEY_NAMES } from "./keycodes";

const MODES = ["Éteint", "Fixe", "Respiration", "À l'appui", "Marée", "Par touche"];
const SWATCHES: [number, number][] = [[0, 255], [18, 255], [38, 255], [85, 255], [120, 255], [150, 255], [170, 255], [200, 255], [230, 220], [0, 0]];

export function LightEditor({ pad, selected, setMode, setLight, setColors }: {
  pad: PadState; selected: number;
  setMode: (m: number) => void; setLight: (l: Light) => void; setColors: (c: Record<number, Rgb>) => void;
}) {
  const { light } = pad;
  const { mode } = light;
  const perKey = mode === 5;
  const [hsv, setHsv] = useState(rgbToHsv(pad.colors[selected]));
  useEffect(() => setHsv(rgbToHsv(pad.colors[selected])), [selected]);
  const [h, s] = perKey ? hsv : [light.hue, light.sat];
  const v = hsv[2];

  const change = (patch: Partial<Light>) => setLight({ ...light, ...patch });
  const paint = (nh: number, ns: number, nv = v || 255) => {
    if (!perKey) return change({ single: true, hue: nh, sat: ns });
    setHsv([nh, ns, nv]);
    setColors({ [selected]: hsvToRgb(nh, ns, nv) });
  };
  const colored = perKey || light.single;
  return (
    <>
      <header>
        <h2>Lumières</h2>
        <p>
          {mode === 0 ? "Éteintes. Les touches marchent toujours."
            : perKey ? `Couleur de ${KEY_NAMES[selected]}. Clique une autre touche pour la changer.`
            : "Le même effet sur les six touches."}
        </p>
      </header>
      <div className="stack">
        <div className="choices" role="group" aria-label="Effet">
          {MODES.map((m, i) => <button key={m} aria-pressed={mode === i} onClick={() => setMode(i)}>{m}</button>)}
        </div>
        {mode !== 0 && (
          <div className="swatches">
            {SWATCHES.map(([sh, ss]) => (
              <button key={`${sh}-${ss}`} aria-label={ss ? `Teinte ${Math.round((sh / 255) * 360)}°` : "Blanc"}
                aria-pressed={colored && sh === h && ss === s} onClick={() => paint(sh, ss)}>
                <span style={{ background: css(hsvToRgb(sh, ss, 255)) }} />
              </button>
            ))}
            {!perKey && <button className="rainbow" aria-pressed={!light.single} onClick={() => change({ single: !light.single })}>Arc-en-ciel</button>}
          </div>
        )}
        {perKey && (
          <button className="quiet fit" onClick={() => setColors(Object.fromEntries(KEYS.map((k) => [k, hsvToRgb(h, s, v)])))}>
            Appliquer aux six touches
          </button>
        )}
      </div>
      {mode !== 0 && (
        <div>
          <Slider label="Luminosité" max={4} value={light.brightness} onChange={(brightness) => change({ brightness })} />
          {mode >= 2 && mode <= 4 && <Slider label="Vitesse" max={4} value={light.speed} onChange={(speed) => change({ speed })} />}
          {colored && <Slider label="Teinte" max={255} value={h} onChange={(nh) => paint(nh, s || 255)} className="hue" />}
          {colored && <Slider label="Saturation" max={255} value={s} onChange={(ns) => paint(h, ns)} />}
          {perKey && <Slider label="Intensité" max={255} value={v} onChange={(nv) => paint(h, s, nv)} />}
        </div>
      )}
    </>
  );
}

function Slider({ label, max, value, onChange, className }: {
  label: string; max: number; value: number; onChange: (v: number) => void; className?: string;
}) {
  return (
    <label className={`slider ${className ?? ""}`}>
      <span>{label}</span>
      <input type="range" min={0} max={max} value={value} onChange={(e) => onChange(+e.target.value)} />
      <output>{max === 4 ? value : `${Math.round((value / max) * 100)} %`}</output>
    </label>
  );
}
