import { invoke } from "@tauri-apps/api/core";

export type Wire = [number, number, number, number];
export type Rgb = [number, number, number];
export type Step = { kind: number; code: number; press: boolean; delay: number };
export type Action = { kind: "app" | "open" | "shell" | "terminal"; value: string };
export type Light = {
  mode: number; brightness: number; speed: number; direction: number;
  single: boolean; hue: number; sat: number;
};
export type PadState = {
  info: { firmware: number; profile: number; profiles: number; serial: string };
  light: Light;
  keymap: Record<number, Wire>;
  factory: Record<number, Wire>;
  colors: Record<number, Rgb>;
  macros: Step[][];
};
export type Host = {
  actions: Record<number, Action>;
  action_wires: Record<number, Wire>;
  macro_names: Record<number, string>;
  has_saved: boolean;
};

export const api = {
  pad: () => invoke<PadState>("pad_state"),
  host: () => invoke<Host>("host_state"),
  light: () => invoke<Light>("get_light"),
  setLight: (light: Light) => invoke<void>("set_light", { light }),
  setMode: (mode: number) => invoke<Light>("set_mode", { mode }),
  setColors: (colors: Record<number, Rgb>) => invoke<void>("set_colors", { colors }),
  setKey: (index: number, wire: Wire) => invoke<void>("set_key", { index, wire }),
  setAction: (index: number, action: Action) => invoke<void>("set_action", { index, action }),
  testAction: (action: Action) => invoke<void>("test_action", { action }),
  setMacro: (slot: number, name: string, steps: Step[]) => invoke<void>("set_macro", { slot, name, steps }),
  apps: () => invoke<{ name: string; path: string }[]>("list_apps"),
  save: () => invoke<void>("save_backup"),
  restore: (original: boolean) => invoke<void>("restore_backup", { original }),
};
