import type { Grade, ScaleKind } from "../../shared/types";
import { gradeLabel } from "../components/HoldChip";

/**
 * A grade as it reads mid-sentence: colour tags lowercased ("blue",
 * "wildcard"), V grades verbatim ("V4"), Boulderworld by its slices
 * ("5-slice"), so "Fewer 5-slice sends" and "No 5-slice problems" read as
 * English rather than "Fewer 5 of 8 sends".
 */
export function gradeNoun(grade: Grade, scaleKind: ScaleKind): string {
  const name = gradeLabel(grade, scaleKind);
  if (scaleKind === "color") return name.toLowerCase();
  if (scaleKind === "slices") return `${name.split(" ")[0]}-slice`;
  return name;
}

/** The slump callout's lead-in, as the comp has it: "Blues sent", "V4s sent", "5-slice problems sent". */
export function gradeHeadline(grade: Grade, scaleKind: ScaleKind): string {
  const name = gradeLabel(grade, scaleKind);
  if (scaleKind === "slices") return `${gradeNoun(grade, scaleKind)} problems sent`;
  return `${name}s sent`;
}

/** A gym's grades easiest first, unordered ones (the BHive wildcard) last. */
export function sortGrades(grades: Grade[]): Grade[] {
  return [...grades].sort((a, b) => (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity));
}
