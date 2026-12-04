import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DISCARD_MS, DiscardToast } from "./DiscardToast";

afterEach(() => vi.useRealTimers());

it("expires after ten seconds even when the parent re-renders with a new callback", () => {
  vi.useFakeTimers();
  const first = vi.fn();
  const latest = vi.fn();
  const { rerender } = render(<DiscardToast text="Fall logged" onDiscard={vi.fn()} onExpire={first} />);
  // The session clock re-renders the screen every second with fresh closures.
  for (let i = 0; i < 4; i++) {
    act(() => vi.advanceTimersByTime(1000));
    rerender(<DiscardToast text="Fall logged" onDiscard={vi.fn()} onExpire={latest} />);
  }
  act(() => vi.advanceTimersByTime(DISCARD_MS - 4000));
  expect(first).not.toHaveBeenCalled();
  expect(latest).toHaveBeenCalledTimes(1);
});

it("lasts ten seconds", () => {
  vi.useFakeTimers();
  const onExpire = vi.fn();
  render(<DiscardToast text="Fall logged" onDiscard={vi.fn()} onExpire={onExpire} />);
  act(() => vi.advanceTimersByTime(9_900));
  expect(onExpire).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(100));
  expect(onExpire).toHaveBeenCalledTimes(1);
  expect(DISCARD_MS).toBe(10_000);
});

it("offers Discard", () => {
  const onDiscard = vi.fn();
  const { getByRole } = render(<DiscardToast text="Fall logged" onDiscard={onDiscard} onExpire={vi.fn()} />);
  act(() => getByRole("button", { name: "Discard" }).click());
  expect(onDiscard).toHaveBeenCalledTimes(1);
});
