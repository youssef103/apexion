import {
  type WidgetColor,
  contrastRatio,
  readableTextColor,
} from "@systemcraft/shared";

const AA_CONTRAST = 4.5;

export type ButtonColors = {
  background: string;
  foreground: string;
  ratio: number;
  meetsAA: boolean;
};

/** The accent and the text color the widget's buttons use on it. */
export function buttonColors(color: WidgetColor): ButtonColors {
  const foreground = readableTextColor(color);
  const ratio = contrastRatio(color, foreground);
  return {
    background: color,
    foreground,
    ratio,
    meetsAA: ratio >= AA_CONTRAST,
  };
}

/** Rounded down, so the label never claims more contrast than there is. */
export function formatContrastRatio(ratio: number): string {
  return (Math.floor(ratio * 10) / 10).toFixed(1);
}
