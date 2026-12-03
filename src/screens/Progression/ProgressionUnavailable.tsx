import { reloadPage } from "../../app/reload";
import { Button } from "../../components/Button";
import { Screen, TopBar } from "../../components/Screen";
import { HomeLink } from "../LiveSession/LiveSession";
import styles from "./ProgressionUnavailable.module.css";

/** Shared with the screen, so both failures read the same. Lives outside the lazy chunk. */
export const LOAD_ERROR = "Couldn't load your progression. Check your connection and try again.";

/**
 * Shown when the Progression chunk itself fails to load (offline at the gym,
 * or a deploy replaced the hashed file). React caches a failed lazy import, so
 * Try again reloads the page, which also picks up a new deploy.
 */
export function ProgressionUnavailable({ onRetry = reloadPage }: { onRetry?: () => void }) {
  return (
    <Screen wide>
      <TopBar title="Progression" heading lead={<HomeLink />} />
      <main className={styles.main}>
        <p role="alert">{LOAD_ERROR}</p>
        <Button variant="ghost" block onClick={() => onRetry()}>
          Try again
        </Button>
      </main>
    </Screen>
  );
}
