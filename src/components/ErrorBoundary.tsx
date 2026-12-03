import { Component } from "react";
import type { ReactNode } from "react";

/**
 * Catches a render error below it (a lazy chunk that failed to load) and shows
 * `fallback` instead, so one screen failing never unmounts the whole app.
 */
export class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
