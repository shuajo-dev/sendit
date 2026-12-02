import { navigate } from "../../app/router";
import type { OnSignedIn } from "../../app/useDemoSignIn";
import { useDemoSignIn } from "../../app/useDemoSignIn";
import { Button } from "../../components/Button";
import { Screen, TopBar } from "../../components/Screen";
import styles from "./InviteOnly.module.css";

/** Where Google sign-in lands an account that isn't on the invite list. */
export function InviteOnly({ onSignedIn }: { onSignedIn?: OnSignedIn }) {
  const demo = useDemoSignIn(onSignedIn);
  return (
    <Screen>
      <TopBar title="sendit.shuajo.dev" quiet />
      <main className={styles.main}>
        <h1 className={styles.title}>This account isn't invited</h1>
        <p className={styles.body}>Sign-in is invite-only. You can still try the demo.</p>
        <div className={styles.actions}>
          <Button variant="start" block onClick={demo.start} disabled={demo.pending} aria-busy={demo.pending || undefined}>
            Try the demo
          </Button>
          {demo.error ? (
            <p className={styles.error} role="alert">
              {demo.error}
            </p>
          ) : null}
          <a
            className={styles.back}
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              navigate("/");
            }}
          >
            Back to start
          </a>
        </div>
      </main>
    </Screen>
  );
}
