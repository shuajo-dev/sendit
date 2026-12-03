import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type { Gym } from "../../../shared/types";
import { Button } from "../../components/Button";
import { HoldChip, gradeLabel } from "../../components/HoldChip";
import styles from "./NewProblemSheet.module.css";

const LABEL_MAX = 60;

/** "pink" for colour tags (a colour reads as a word), the grade as printed otherwise. */
export function gradeWord(label: string, scaleKind: Gym["scaleKind"]): string {
  return scaleKind === "color" ? label.toLowerCase() : label;
}

/**
 * Two taps: pick a grade, then Add. The label is optional and never needed at
 * the wall. Escape, the scrim or Close dismisses without adding.
 */
export function NewProblemSheet({ gym, onAdd, onClose }: { gym: Gym; onAdd: (gradeId: string, label: string | null) => void; onClose: () => void }) {
  const titleId = useId();
  const inputId = useId();
  const [gradeId, setGradeId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const sheetRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    firstRef.current?.focus();
    return () => prev?.focus?.();
  }, []);

  const grade = gym.grades.find((g) => g.id === gradeId) ?? null;
  const name = grade ? gradeWord(gradeLabel(grade, gym.scaleKind), gym.scaleKind) : null;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!grade) return;
    const trimmed = label.trim();
    onAdd(grade.id, trimmed === "" ? null : trimmed);
  };

  // Keep Tab inside the sheet while it is open.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !sheetRef.current) return;
    const focusable = sheetRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), input");
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  return (
    <div className={styles.layer} onKeyDown={onKeyDown}>
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <div ref={sheetRef} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className={styles.grab} aria-hidden="true" />
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            New problem
          </h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <form onSubmit={submit}>
          <fieldset className={styles.fieldset}>
            <legend className={styles.label}>Grade</legend>
            <div className={styles.grid}>
              {gym.grades.map((g, i) => {
                const selected = g.id === gradeId;
                return (
                  <button
                    key={g.id}
                    ref={i === 0 ? firstRef : undefined}
                    type="button"
                    className={selected ? `${styles.cell} ${styles.selected}` : styles.cell}
                    aria-pressed={selected}
                    onClick={() => setGradeId(g.id)}
                  >
                    <HoldChip grade={g} scaleKind={gym.scaleKind} size="lg" label="adjacent" />
                    {gym.scaleKind === "v" ? null : (
                      <span className={styles.cellText} aria-hidden="true">
                        {gradeLabel(g, gym.scaleKind)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label htmlFor={inputId} className={styles.label}>
            Label <span className={styles.optional}>(optional)</span>
          </label>
          <input
            id={inputId}
            className={styles.input}
            type="text"
            value={label}
            maxLength={LABEL_MAX}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="cave left"
            onChange={(e) => setLabel(e.target.value)}
          />

          <Button type="submit" variant="start" block disabled={!grade}>
            {name ? `Add ${name} problem` : "Add problem"}
          </Button>
        </form>
      </div>
    </div>
  );
}
