import { THEME_NAMES, setTheme, useTheme } from "../app/theme";
import styles from "./ThemeToggle.module.css";

/** Switches between Chalk wall and Night wall. Its name states the outcome. */
export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === "chalk" ? "night" : "chalk";
  const label = `Switch to ${THEME_NAMES[next]}`;
  return (
    <button type="button" className={styles.toggle} aria-label={label} title={label} onClick={() => setTheme(next)}>
      <span className={styles.face} aria-hidden="true">
        <svg viewBox="0 0 20 20" width="18" height="18" focusable="false">
          <circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5Z" fill="currentColor" />
        </svg>
      </span>
    </button>
  );
}
