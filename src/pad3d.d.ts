export type PadScene = {
  selected: number;
  mode: "eteint" | "fixe" | "respiration" | "appui" | "maree" | "touche";
  colors: string[];
  color: string;
  rainbow: boolean;
  /** 0 à 1. */
  brightness: number;
  speed: number;
  /** Texte gravé sur chacune des six touches. */
  labels: string[];
};
export function createPad(canvas: HTMLCanvasElement, options: Record<string, unknown>): {
  update(scene: PadScene): void;
  resize(): void;
  dispose(): void;
};
