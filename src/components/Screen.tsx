import type { ReactNode } from "react";
import { ThemeToggle } from "./ThemeToggle";
import styles from "./Screen.module.css";

/**
 * The phone-width column every screen sits in; centred on wide viewports.
 * `wide` lets a reading screen (Progression) open up on a desktop, still as one column.
 */
export function Screen({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <div className={[styles.screen, wide ? styles.wide : null, className].filter(Boolean).join(" ")}>{children}</div>;
}

/**
 * Top bar: a title on the left, the theme toggle on the right. `lead` sits
 * before the title (a back link), `extra` before the toggle (a session clock).
 * `heading` renders the title as the page's h1.
 */
export function TopBar({ title, quiet, heading, lead, extra }: { title: ReactNode; quiet?: boolean; heading?: boolean; lead?: ReactNode; extra?: ReactNode }) {
  const Title = heading ? "h1" : "div";
  return (
    <header className={styles.bar}>
      <div className={styles.start}>
        {lead}
        <Title className={quiet ? `${styles.title} ${styles.quiet}` : styles.title}>{title}</Title>
      </div>
      <div className={styles.end}>
        {extra}
        <ThemeToggle />
      </div>
    </header>
  );
}
