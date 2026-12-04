import { useEffect, useRef } from "react";
import styles from "./LiveSession.module.css";

export const DISCARD_MS = 10_000;

/**
 * "Fall logged on Blue · cave left" with Discard, for ten seconds after Fell or
 * Sent: long enough to pick the phone back up after climbing down. Discard
 * deletes the attempt, for a Start that shouldn't have happened. The countdown starts once per toast (the parent keys it by attempt);
 * re-renders from the ticking session clock must not restart it.
 */
export function DiscardToast({ text, onDiscard, onExpire }: { text: string; onDiscard: () => void; onExpire: () => void }) {
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });

  useEffect(() => {
    const id = setTimeout(() => expire.current(), DISCARD_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className={styles.toast} role="status">
      <span className={styles.toastText}>{text}</span>
      <button type="button" className={styles.discard} onClick={onDiscard}>
        Discard
      </button>
    </div>
  );
}
