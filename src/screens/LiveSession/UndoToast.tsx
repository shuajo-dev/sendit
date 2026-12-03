import { useEffect, useRef } from "react";
import styles from "./LiveSession.module.css";

export const UNDO_MS = 5000;

/**
 * "Fall logged on Blue · cave left" with Undo, for five seconds after Fell or
 * Sent. The countdown starts once per toast (the parent keys it by attempt);
 * re-renders from the ticking session clock must not restart it.
 */
export function UndoToast({ text, onUndo, onExpire }: { text: string; onUndo: () => void; onExpire: () => void }) {
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });

  useEffect(() => {
    const id = setTimeout(() => expire.current(), UNDO_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className={styles.toast} role="status">
      <span className={styles.toastText}>{text}</span>
      <button type="button" className={styles.undo} onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
