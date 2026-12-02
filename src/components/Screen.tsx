import type { ReactNode } from "react";
import { ThemeToggle } from "./ThemeToggle";
import styles from "./Screen.module.css";

/** The phone-width column every screen sits in; centred on wide viewports. */
export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={[styles.screen, className].filter(Boolean).join(" ")}>{children}</div>;
}

/** Top bar: a title on the left, the theme toggle on the right. */
export function TopBar({ title, quiet }: { title: ReactNode; quiet?: boolean }) {
  return (
    <header className={styles.bar}>
      <div className={quiet ? `${styles.title} ${styles.quiet}` : styles.title}>{title}</div>
      <ThemeToggle />
    </header>
  );
}
