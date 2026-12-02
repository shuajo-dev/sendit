import { useState } from "react";
import type { Me } from "../../../shared/types";
import { api } from "../../api/client";
import { navigate } from "../../app/router";
import { Button } from "../../components/Button";
import { Screen, TopBar } from "../../components/Screen";
import styles from "./Home.module.css";

/** Placeholder Home until the real one lands: who you are, and a way out. */
export function Home({ me, onSignedOut }: { me: Me; onSignedOut?: () => void }) {
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await api<void>("POST", "/api/auth/logout");
    } catch {
      // The cookie is gone or the session expired; either way we're signed out here.
    }
    onSignedOut?.();
    navigate("/");
  }

  return (
    <Screen>
      <TopBar title="Home" />
      <main className={styles.main}>
        <p className={styles.who}>
          Signed in as <strong>{me.name}</strong>
        </p>
        {me.isDemo ? (
          <p className={styles.sample}>
            <span className={styles.tag}>Sample data</span>
            This demo account shows generated sessions, not a real climber's log.
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button variant="ghost" block onClick={signOut} disabled={pending}>
            Sign out
          </Button>
        </div>
      </main>
    </Screen>
  );
}
