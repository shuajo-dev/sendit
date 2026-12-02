import type { CSSProperties } from "react";
import type { Grade, ScaleKind } from "../../shared/types";
import styles from "./HoldChip.module.css";

export type HoldChipSize = "sm" | "md" | "lg";

interface Props {
  grade: Grade;
  scaleKind: ScaleKind;
  size?: HoldChipSize;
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
 */
export function HoldChip({ grade, scaleKind, size = "md" }: Props) {
  const label = gradeLabel(grade, scaleKind);

  if (scaleKind === "slices") {
    return (
      <span role="img" aria-label={label} className={`${styles.pie} ${styles[size]}`} data-size={size}>
        <Pie filled={sliceCount(grade)} />
      </span>
    );
  }

  if (scaleKind === "v") {
    return (
      <span role="img" aria-label={label} className={`${styles.hold} ${styles.v} ${styles[size]}`} data-size={size}>
        <span aria-hidden="true">{grade.label}</span>
      </span>
    );
  }

  const key = grade.colorKey && TAGS.has(grade.colorKey) ? grade.colorKey : null;
  const style = { "--hold-color": key ? `var(--tag-${key})` : "var(--muted)" } as CSSProperties;
  return (
    <span
      role="img"
      aria-label={label}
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
