import type { Rgb } from "./api";

/** Tout est sur 0-255, comme dans le pad. */
export function hsvToRgb(h: number, s: number, v: number): Rgb {
  const f = (n: number) => {
    const k = (n + (h / 255) * 6) % 6;
    return Math.round(v * (1 - (s / 255) * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

export function rgbToHsv([r, g, b]: Rgb): [number, number, number] {
  const v = Math.max(r, g, b);
  const c = v - Math.min(r, g, b);
  if (!c) return [0, 0, v];
  const h = v === r ? (g - b) / c : v === g ? 2 + (b - r) / c : 4 + (r - g) / c;
  return [Math.round((((h + 6) % 6) / 6) * 255), Math.round((c / v) * 255), v];
}

export const css = (c: Rgb) => `rgb(${c.join(" ")})`;
export const hex = (c: Rgb) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
