import type { Host, Wire } from "./api";

export const KEYS = [0, 1, 2, 3, 4, 5];
export const KNOB = { press: 16, cw: 17, ccw: 18 };
export const KEY_NAMES: Record<number, string> = {
  0: "Touche 1", 1: "Touche 2", 2: "Touche 3", 3: "Touche 4", 4: "Touche 5", 5: "Touche 6",
  16: "Molette, appui", 17: "Molette, à droite", 18: "Molette, à gauche",
};

// KeyboardEvent.code -> usage HID : une position physique, pas un caractère.
const range = (prefix: string, names: string, start: number) =>
  [...names].map((c, i) => [prefix + c, start + i] as [string, number]);

export const USAGES: Record<string, number> = Object.fromEntries([
  ...range("Key", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", 4),
  ...range("Digit", "1234567890", 30),
  ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 58 + i]),
  ...Array.from({ length: 8 }, (_, i) => [`F${i + 13}`, 104 + i]),
  ...range("Numpad", "1234567890", 89),
  ["Enter", 40], ["Escape", 41], ["Backspace", 42], ["Tab", 43], ["Space", 44], ["Minus", 45],
  ["Equal", 46], ["BracketLeft", 47], ["BracketRight", 48], ["Backslash", 49], ["Semicolon", 51],
  ["Quote", 52], ["Backquote", 53], ["Comma", 54], ["Period", 55], ["Slash", 56], ["CapsLock", 57],
  ["Home", 74], ["PageUp", 75], ["Delete", 76], ["End", 77], ["PageDown", 78],
  ["ArrowRight", 79], ["ArrowLeft", 80], ["ArrowDown", 81], ["ArrowUp", 82],
  ["NumLock", 83], ["NumpadDivide", 84], ["NumpadMultiply", 85], ["NumpadSubtract", 86],
  ["NumpadAdd", 87], ["NumpadEnter", 88], ["NumpadDecimal", 99], ["IntlBackslash", 100], ["NumpadEqual", 103],
  ["ControlLeft", 224], ["ShiftLeft", 225], ["AltLeft", 226], ["MetaLeft", 227],
  ["ControlRight", 228], ["ShiftRight", 229], ["AltRight", 230], ["MetaRight", 231],
]);
const CODES = Object.fromEntries(Object.entries(USAGES).map(([c, u]) => [u, c]));

const NAMED: Record<string, string> = {
  Enter: "Entrée", Escape: "Échap", Backspace: "Effacer", Tab: "Tab", Space: "Espace", CapsLock: "Verr. maj",
  Home: "Début", End: "Fin", PageUp: "Page haut", PageDown: "Page bas", Delete: "Suppr",
  ArrowRight: "→", ArrowLeft: "←", ArrowDown: "↓", ArrowUp: "↑", NumLock: "Verr. num",
  NumpadDivide: "Pavé /", NumpadMultiply: "Pavé *", NumpadSubtract: "Pavé -", NumpadAdd: "Pavé +",
  NumpadEnter: "Pavé Entrée", NumpadDecimal: "Pavé .", NumpadEqual: "Pavé =",
  ControlLeft: "⌃", ShiftLeft: "⇧", AltLeft: "⌥", MetaLeft: "⌘",
  ControlRight: "⌃ droite", ShiftRight: "⇧ droite", AltRight: "⌥ droite", MetaRight: "⌘ droite",
};
const US: Record<string, string> = {
  Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";",
  Quote: "'", Backquote: "`", Comma: ",", Period: ".", Slash: "/", IntlBackslash: "<",
};
const AZERTY: Record<string, string> = {
  KeyQ: "A", KeyA: "Q", KeyW: "Z", KeyZ: "W", KeyM: ",", Semicolon: "M", Comma: ";", Period: ":", Slash: "=",
  Minus: ")", Equal: "-", BracketLeft: "^", BracketRight: "$", Quote: "ù", Backslash: "`", Backquote: "<", IntlBackslash: "@",
};

// Le webview ne connaît pas la disposition active : on l'apprend des touches
// pressées, en partant d'AZERTY si le Mac est en français.
const STORE = "disposition";
const learned: Record<string, string> = (() => {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "{}"); } catch { return {}; }
})();
export function learn(e: KeyboardEvent) {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1 || e.key === " ") return;
  if (!/^(Key|Digit)/.test(e.code) && !(e.code in US)) return;
  learned[e.code] = e.code.startsWith("Digit") ? e.code.slice(5) : e.key.toUpperCase();
  localStorage.setItem(STORE, JSON.stringify(learned));
}

export function usageLabel(usage: number): string {
  const code = CODES[usage];
  if (!code) return usage === 127 ? "Muet" : `Code ${usage}`;
  if (NAMED[code]) return NAMED[code];
  if (learned[code]) return learned[code];
  if (navigator.language.startsWith("fr") && AZERTY[code]) return AZERTY[code];
  if (US[code]) return US[code];
  return code.replace(/^Key|^Digit/, "").replace(/^Numpad/, "Pavé ");
}

export const isModifier = (usage: number) => usage >= 224 && usage <= 231;
export const MODIFIERS = [
  { bit: 0x01, label: "⌃", name: "Contrôle" },
  { bit: 0x04, label: "⌥", name: "Option" },
  { bit: 0x02, label: "⇧", name: "Majuscule" },
  { bit: 0x08, label: "⌘", name: "Commande" },
];
export const eventMods = (e: KeyboardEvent) =>
  (e.ctrlKey ? 1 : 0) | (e.shiftKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0);

/** Touches proposées dans les menus déroulants, triées par libellé. */
export const keyOptions = () =>
  Object.values(USAGES)
    .map((u) => ({ usage: u, label: usageLabel(u) }))
    .sort((a, b) => a.label.localeCompare(b.label, "fr", { numeric: true }));

export type Preset = { label: string; wire: Wire };
export const MEDIA: Preset[] = [
  { label: "Volume +", wire: [48, 233, 0, 0] },
  { label: "Volume -", wire: [48, 234, 0, 0] },
  { label: "Muet", wire: [48, 226, 0, 0] },
  { label: "Lecture / pause", wire: [48, 205, 0, 0] },
  { label: "Piste suivante", wire: [48, 181, 0, 0] },
  { label: "Piste précédente", wire: [48, 182, 0, 0] },
  { label: "Stop", wire: [48, 183, 0, 0] },
  { label: "Luminosité écran +", wire: [48, 111, 0, 0] },
  { label: "Luminosité écran -", wire: [48, 112, 0, 0] },
];
export const MOUSE: Preset[] = [
  { label: "Clic gauche", wire: [16, 1, 0, 0] },
  { label: "Clic droit", wire: [16, 2, 0, 0] },
  { label: "Clic milieu", wire: [16, 4, 0, 0] },
  { label: "Précédent", wire: [16, 8, 0, 0] },
  { label: "Suivant", wire: [16, 16, 0, 0] },
  { label: "Défiler vers le haut", wire: [16, 0, 0, 1] },
  { label: "Défiler vers le bas", wire: [16, 0, 0, 255] },
];
export const CONTROL: Preset[] = [
  { label: "Lumière on / off", wire: [31, 0, 0, 0] },
  { label: "Lumière plus forte", wire: [31, 1, 0, 0] },
  { label: "Lumière plus faible", wire: [31, 2, 0, 0] },
  { label: "Changer de couleur", wire: [31, 4, 0, 0] },
  { label: "Effet plus rapide", wire: [31, 5, 0, 0] },
  { label: "Effet plus lent", wire: [31, 6, 0, 0] },
];
export const DISABLED: Wire = [19, 0, 0, 0];

export const same = (a?: Wire, b?: Wire) => !!a && !!b && a.every((v, i) => v === b[i]);

export type Kind = "shortcut" | "media" | "mouse" | "macro" | "action" | "control" | "disabled";

export function kindOf(index: number, wire: Wire, host: Host): Kind {
  if (host.actions[index] && same(wire, host.action_wires[index])) return "action";
  switch (wire[0]) {
    case 48: return "media";
    case 16: return "mouse";
    case 96: return "macro";
    case 31: return "control";
    case 32: return "shortcut";
    default: return "disabled";
  }
}

export const macroName = (slot: number, host: Host) => host.macro_names[slot] || `Macro ${slot + 1}`;

export function describe(index: number, wire: Wire, host: Host): string {
  const kind = kindOf(index, wire, host);
  if (kind === "action") {
    const { kind: k, value } = host.actions[index];
    if (k === "app") return value.split("/").pop()!.replace(/\.app$/, "");
    return k === "open" ? value.replace(/^https?:\/\/(www\.)?/, "") : value;
  }
  if (kind === "macro") return macroName(wire[1], host);
  if (kind === "shortcut") {
    const mods = MODIFIERS.filter((m) => (wire[1] | (wire[1] >> 4)) & m.bit).map((m) => m.label).join("");
    return mods + (wire[2] ? usageLabel(wire[2]) : "");
  }
  if (kind === "disabled") return wire[0] === 19 || wire[0] === 0 ? "Désactivée" : `Code ${wire.join(",")}`;
  return [...MEDIA, ...MOUSE, ...CONTROL].find((p) => same(p.wire, wire))?.label ?? `Code ${wire.join(",")}`;
}
