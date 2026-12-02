import { useState } from "react";
import { api } from "../api/client";
import { navigate } from "./router";

export type OnSignedIn = () => void | Promise<void>;

/**
 * Start the read-only demo: POST /api/auth/demo (sets the session cookie),
 * let the app load the demo user, then go Home.
 */
export function useDemoSignIn(onSignedIn?: OnSignedIn) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await api<void>("POST", "/api/auth/demo");
      await onSignedIn?.();
      navigate("/home");
    } catch {
      setError("The demo didn't start. Check your connection and try again.");
      setPending(false);
    }
  }

  return { start, pending, error };
}
