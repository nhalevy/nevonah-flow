import type { CSSProperties } from "react";
import type { TagColor, TaskColor } from "./types";

/** Mid-tone colours that read well on both the light and the dark theme. */
export const COLOR_HEX: Record<TagColor, string> = {
  red: "#e5484d",
  orange: "#f76b15",
  yellow: "#e2a336",
  green: "#30a46c",
  teal: "#12a594",
  blue: "#3e63dd",
  purple: "#8e4ec6",
  pink: "#d6409f",
  gray: "#8b8d98",
};

export const TASK_COLORS: TaskColor[] = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"];
export const TAG_COLORS: TagColor[] = [...TASK_COLORS, "gray"];

/**
 * A coloured task gets a stripe down its left edge and a soft wash.
 * Use with the `taskColorClass` classes (hover colours still win).
 */
export function taskColorStyle(color: TaskColor | null | undefined): CSSProperties | undefined {
  if (!color) return undefined;
  const c = COLOR_HEX[color];
  return { "--task-c": c, "--task-tint": `color-mix(in srgb, ${c} 9%, transparent)` } as CSSProperties;
}

export const taskColorClass = "bg-[var(--task-tint)] shadow-[inset_4px_0_0_var(--task-c)]";

/** Soft pill colours for a tag. */
export function tagStyle(color: TagColor): CSSProperties {
  const c = COLOR_HEX[color];
  // text leans toward the theme's text colour so light hues (yellow) stay readable
  return { color: `color-mix(in srgb, ${c} 65%, var(--foreground))`, backgroundColor: `color-mix(in srgb, ${c} 15%, transparent)` };
}
