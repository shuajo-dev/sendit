import { Button } from "../../components/Button";
import { Screen, TopBar } from "../../components/Screen";
import styles from "./ConnectionError.module.css";

/** Boot couldn't confirm who you are (server error or offline). Not a sign-out. */
export function ConnectionError({ onRetry }: { onRetry: () => void }) {
  return (
    <Screen>
      <TopBar title="sendit.shuajo.dev" quiet />
      <main className={styles.main}>
        <h1 className={styles.title}>Couldn't reach SendIt.</h1>
        <p className={styles.body}>Check your connection, then try again.</p>
        <div className={styles.actions}>
          <Button variant="start" block onClick={onRetry}>
            Try again
          </Button>
        </div>
      </main>
    </Screen>
  );
}
