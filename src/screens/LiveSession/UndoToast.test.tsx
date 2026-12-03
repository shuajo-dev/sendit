import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { UNDO_MS, UndoToast } from "./UndoToast";

afterEach(() => vi.useRealTimers());

it("expires after five seconds even when the parent re-renders with a new callback", () => {
  vi.useFakeTimers();
  const first = vi.fn();
  const latest = vi.fn();
  const { rerender } = render(<UndoToast text="Fall logged" onUndo={vi.fn()} onExpire={first} />);
  // The session clock re-renders the screen every second with fresh closures.
  for (let i = 0; i < 4; i++) {
    act(() => vi.advanceTimersByTime(1000));
    rerender(<UndoToast text="Fall logged" onUndo={vi.fn()} onExpire={latest} />);
  }
  act(() => vi.advanceTimersByTime(UNDO_MS - 4000));
  expect(first).not.toHaveBeenCalled();
  expect(latest).toHaveBeenCalledTimes(1);
});
