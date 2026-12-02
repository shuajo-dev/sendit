import { navigate } from "../../app/router";
import { Button } from "../../components/Button";
import { Screen, TopBar } from "../../components/Screen";
import styles from "./NotBuilt.module.css";

/** Stand-in for screens later tasks build (practice, session, progression). */
export function NotBuilt({ title, back }: { title: string; back: { label: string; path: string } }) {
  return (
    <Screen>
      <TopBar title="SendIt" />
      <main className={styles.main}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.body}>This screen isn't built yet.</p>
        <div className={styles.actions}>
          <Button variant="ghost" block onClick={() => navigate(back.path)}>
            {back.label}
          </Button>
        </div>
      </main>
    </Screen>
  );
}
