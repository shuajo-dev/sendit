import type { CSSProperties } from "react";
import type { Grade, ScaleKind } from "../../shared/types";
import styles from "./HoldChip.module.css";

export type HoldChipSize = "sm" | "md" | "lg";

interface Props {
  grade: Grade;
  scaleKind: ScaleKind;
  size?: HoldChipSize;
  /**
   * Where the grade's text label lives. Colour is never the only carrier.
   * - "visible" (default): the chip prints its own label beside the hold.
   * - "adjacent": the caller already prints the grade name right next to the
   *   chip (e.g. "Yellow · overhang"), so the chip shows the hold alone. The
   *   accessible name stays either way. V holds always print their grade on
   *   the hold itself, since a blank neutral hold would carry nothing.
   */
  label?: "visible" | "adjacent";
}

const TAGS = new Set(["green", "yellow", "red", "black", "blue", "pink", "teal", "orange"]);
const SLICES = 8;

/** Accessible text for a grade. Colour is never the only carrier. */
export function gradeLabel(grade: Grade, scaleKind: ScaleKind): string {
  if (scaleKind === "slices") return `${sliceCount(grade)} of ${SLICES}`;
  if (scaleKind === "color" && grade.colorKey === "orange") return "Wildcard";
  return grade.label;
}

function sliceCount(grade: Grade): number {
  const n = grade.sortOrder ?? Number.parseInt(grade.label, 10);
  return Number.isFinite(n) ? Math.min(SLICES, Math.max(0, n)) : 0;
}

/**
 * The signature: every grade is a hold. BHive grades take their tag colour,
 * V grades a neutral hold printed with the grade, Boulderworld an 8-slice pie.
 * The hold is the one accessible element (role="img" + aria-label); the visible
 * label beside it is aria-hidden so the grade is announced once.
 */
export function HoldChip({ grade, scaleKind, size = "md", label = "visible" }: Props) {
  const name = gradeLabel(grade, scaleKind);
  const hold = <Hold grade={grade} scaleKind={scaleKind} size={size} name={name} />;
  // V holds already print the grade on the hold.
  if (label === "adjacent" || scaleKind === "v") return hold;
  return (
    <span className={`${styles.chip} ${styles[`chip-${size}`]}`}>
      {hold}
      <span className={styles.text} aria-hidden="true">
        {name}
      </span>
    </span>
  );
}

function Hold({ grade, scaleKind, size, name }: { grade: Grade; scaleKind: ScaleKind; size: HoldChipSize; name: string }) {
  if (scaleKind === "slices") {
    return (
      <span role="img" aria-label={name} className={`${styles.pie} ${styles[size]}`} data-size={size}>
        <Pie filled={sliceCount(grade)} />
      </span>
    );
  }

  if (scaleKind === "v") {
    return (
      <span role="img" aria-label={name} className={`${styles.hold} ${styles.v} ${styles[size]}`} data-size={size}>
        <span aria-hidden="true">{grade.label}</span>
      </span>
    );
  }

  const key = grade.colorKey && TAGS.has(grade.colorKey) ? grade.colorKey : null;
  const style = { "--hold-color": key ? `var(--tag-${key})` : "var(--muted)" } as CSSProperties;
  return (
    <span
      role="img"
      aria-label={name}
      className={`${styles.hold} ${styles.tag} ${key === "black" ? styles.black : ""} ${styles[size]}`}
      data-size={size}
      data-color={key ?? undefined}
      style={style}
    />
  );
}

const R = 14;
const point = (i: number) => {
  const a = (i / SLICES) * 2 * Math.PI - Math.PI / 2;
  return [+(R * Math.cos(a)).toFixed(3), +(R * Math.sin(a)).toFixed(3)] as const;
};

function Pie({ filled }: { filled: number }) {
  const wedges = Array.from({ length: SLICES }, (_, i) => {
    const [x0, y0] = point(i);
    const [x1, y1] = point(i + 1);
    return { d: `M0 0L${x0} ${y0}A${R} ${R} 0 0 1 ${x1} ${y1}Z`, on: i < filled };
  });
  return (
    <svg viewBox="-16 -16 32 32" focusable="false" aria-hidden="true">
      {wedges.map((w, i) => (
        <path key={i} d={w.d} data-filled={String(w.on)} className={w.on ? styles.on : styles.off} />
      ))}
      {wedges.map((_, i) => {
        const [x, y] = point(i);
        const inside = filled === SLICES || (i > 0 && i < filled);
        return <line key={i} x1="0" y1="0" x2={x} y2={y} className={inside ? styles.gap : styles.rule} />;
      })}
      <circle r={R} className={styles.rim} />
    </svg>
  );
}
