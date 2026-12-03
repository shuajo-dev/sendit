import type { ReactNode } from "react";
import { ThemeToggle } from "./ThemeToggle";
import styles from "./Screen.module.css";

/**
 * The phone-width column every screen sits in; on desktop, a wide centred card.
 */
export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={[styles.screen, className].filter(Boolean).join(" ")}>{children}</div>;
}

/**
 * Top bar: an optional title on the left, the theme toggle on the right. `lead` sits
 * before the title (a back link), `extra` before the toggle (a session clock).
 * `heading` renders the title as the page's h1.
 */
export function TopBar({ title, heading, lead, extra }: { title?: ReactNode; heading?: boolean; lead?: ReactNode; extra?: ReactNode }) {
  const Title = heading ? "h1" : "div";
  return (
    <header className={styles.bar}>
      <div className={styles.start}>
        {lead}
        {title != null ? <Title className={styles.title}>{title}</Title> : null}
      </div>
      <div className={styles.end}>
        {extra}
        <ThemeToggle />
      </div>
    </header>
  );
}
