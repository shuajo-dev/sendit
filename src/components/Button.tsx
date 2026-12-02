import type { AnchorHTMLAttributes, ButtonHTMLAttributes, HTMLAttributes } from "react";
import styles from "./Button.module.css";

export type ButtonVariant = "start" | "sent" | "fell" | "ghost";

interface Common {
  variant?: ButtonVariant;
  /** Stretch to the container width. */
  block?: boolean;
}

const cls = (variant: ButtonVariant, block: boolean | undefined, extra?: string) =>
  [styles.btn, styles[variant], block && styles.block, extra].filter(Boolean).join(" ");

/** The app's one button: 50px tall, labelled with the outcome it causes. */
export function Button({ variant = "start", block, className, type = "button", ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cls(variant, block, className)} {...rest} />;
}

/** A link that looks like a Button, for full-page navigations (OAuth redirects). */
export function ButtonLink({ variant = "start", block, className, ...rest }: Common & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a className={cls(variant, block, className)} {...rest} />;
}

/** Button styling on a non-interactive element, for illustrations of the app. */
export function ButtonFace({ variant = "start", block, className, ...rest }: Common & HTMLAttributes<HTMLSpanElement>) {
  return <span className={cls(variant, block, className)} {...rest} />;
}
