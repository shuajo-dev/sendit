import { useEffect, useRef } from "react";
import type { Grade } from "../../../shared/types";
import type { OnSignedIn } from "../../app/useDemoSignIn";
import { useDemoSignIn } from "../../app/useDemoSignIn";
import { Button, ButtonFace, ButtonLink } from "../../components/Button";
import { HoldChip } from "../../components/HoldChip";
import { Screen, TopBar } from "../../components/Screen";
import styles from "./Landing.module.css";

const sample = (key: string, label: string, sortOrder: number): Grade => ({
  id: `sample-${key}`, gymId: "bhive", label, sortOrder, colorKey: key, vMin: null, vMax: null,
});
const YELLOW = sample("yellow", "Yellow", 2);
const BLUE = sample("blue", "Blue", 5);

export function Landing({ onSignedIn }: { onSignedIn?: OnSignedIn }) {
  const demo = useDemoSignIn(onSignedIn);

  return (
    <Screen>
      <TopBar title="sendit.shuajo.dev" quiet />
      <main className={styles.main}>
        <div className={styles.intro}>
          <section className={styles.hero}>
            <h1 className={styles.word}>
              Send<span className={styles.it}>It</span>
            </h1>
            <p className={styles.lede}>
              Log each attempt at the wall. Track sends and flashes by grade at every gym you climb.
            </p>
          </section>

          <figure
            className={styles.stack}
            role="img"
            aria-label="Two problems from a sample session: a yellow flashed on the first attempt, and a blue on its fourth attempt with the climber on the wall."
          >
            <div className={`${styles.card} ${styles.behind}`} aria-hidden="true">
              <div className={styles.row}>
                <HoldChip grade={YELLOW} scaleKind="color" label="adjacent" />
                <div className={styles.text}>
                  <div className={styles.name}>Yellow · overhang</div>
                  <div className={styles.sub}>1 attempt</div>
                </div>
                <span className={styles.flashed}>Flashed</span>
              </div>
            </div>
            <div className={`${styles.card} ${styles.live}`} aria-hidden="true">
              <div className={styles.row}>
                <HoldChip grade={BLUE} scaleKind="color" label="adjacent" />
                <div className={styles.text}>
                  <div className={styles.name}>Blue · cave left</div>
                  <div className={styles.sub}>
                    Attempt 4 · on wall <OnWallTimer from={24} />
                  </div>
                </div>
              </div>
              <div className={styles.btns}>
                <ButtonFace variant="fell">Fell</ButtonFace>
                <ButtonFace variant="sent">Sent</ButtonFace>
              </div>
            </div>
          </figure>
        </div>

        <div className={styles.actions}>
          <Button variant="start" block onClick={demo.start} disabled={demo.pending} aria-busy={demo.pending || undefined}>
            Try the demo
          </Button>
          <ButtonLink variant="ghost" block href="/api/auth/google">
            Sign in with Google
          </ButtonLink>
          {demo.error ? (
            <p className={styles.error} role="alert">
              {demo.error}
            </p>
          ) : null}
          <p className={styles.fine}>Sign-in is invite-only. The demo runs on sample data.</p>
        </div>
      </main>
      <footer className={styles.credit}>
        Made with <span aria-label="love" role="img">♥</span> by Josh · <a href="https://shuajo.dev">shuajo.dev</a>
      </footer>
    </Screen>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * The live card's on-wall clock ticks, so the illustration reads as a session
 * in progress. Writes the DOM directly (no re-render) and holds still when the
 * visitor prefers reduced motion.
 */
function OnWallTimer({ from }: { from: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      // No matchMedia: tick.
    }
    if (reduce) return;
    let s = from;
    const id = window.setInterval(() => {
      s = s >= 5 * 60 ? from : s + 1;
      if (ref.current) ref.current.textContent = fmt(s);
    }, 1000);
    return () => window.clearInterval(id);
  }, [from]);
  return (
    <span ref={ref} className={`num ${styles.timer}`}>
      {fmt(from)}
    </span>
  );
}
