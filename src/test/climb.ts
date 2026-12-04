import { act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { START_GUARD_MS } from "../screens/LiveSession/ProblemCard";

/** A user on fake timers that still advance, so the Start guard can be skipped without waiting. Pair with vi.useRealTimers() after each test. */
export function userOnFakeClock() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

/** Tap Start on a card, then let the guard pass so Fell and Sent can be tapped. */
export async function tapStart(user: ReturnType<typeof userEvent.setup>, card: HTMLElement) {
  await user.click(within(card).getByRole("button", { name: "Start" }));
  act(() => vi.advanceTimersByTime(START_GUARD_MS));
}
