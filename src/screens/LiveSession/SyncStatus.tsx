import styles from "./LiveSession.module.css";

/** "All saved", or how many changes are still waiting for the server. */
export function SyncStatus({ pending }: { pending: number }) {
  return (
    <p className={styles.sync} aria-live="polite">
      {pending > 0 ? (
        <>
          <span className="num">{pending}</span> {pending === 1 ? "change" : "changes"} waiting to save
        </>
      ) : (
        "All saved"
      )}
    </p>
  );
}
