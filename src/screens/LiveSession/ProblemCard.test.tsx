import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Grade, Problem } from "../../../shared/types";
import type { CardState } from "../../session/derive";
import { ProblemCard, START_GUARD_MS } from "./ProblemCard";

afterEach(() => vi.useRealTimers());

const problem: Problem = { id: "p1", gymId: "bhive", gradeId: "bhive-blue", label: null, createdAt: 0 };
const grade: Grade = { id: "bhive-blue", gymId: "bhive", label: "Blue", sortOrder: 5, colorKey: "blue", vMin: null, vMax: null };
const onWall: CardState = { kind: "onWall", attemptNumber: 1, falls: 0, timerMs: 0 };

function renderCard(onWallSince: number) {
  const onFell = vi.fn();
  const onSent = vi.fn();
  render(
    <ProblemCard
      problem={problem}
      grade={grade}
      scaleKind="color"
      state={onWall}
      onWallSince={onWallSince}
      projectSince={null}
      readOnly={false}
      onStart={vi.fn()}
      onFell={onFell}
      onSent={onSent}
    />,
  );
  const fell = screen.getByRole("button", { name: "Fell" }) as HTMLButtonElement;
  const sent = screen.getByRole("button", { name: "Sent" }) as HTMLButtonElement;
  return { fell, sent, onFell, onSent };
}

it("disables Fell and Sent for one second after Start", () => {
  vi.useFakeTimers();
  const { fell, sent, onFell } = renderCard(Date.now());
  expect(START_GUARD_MS).toBe(1000);
  expect(fell.disabled).toBe(true);
  expect(sent.disabled).toBe(true);
  fell.click();
  expect(onFell).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(999));
  expect(fell.disabled).toBe(true);
  act(() => vi.advanceTimersByTime(1));
  expect(fell.disabled).toBe(false);
  expect(sent.disabled).toBe(false);
});

it("counts the second from the Start moment, so an older Start is ready at once", () => {
  vi.useFakeTimers();
  const { fell, sent } = renderCard(Date.now() - 5000);
  expect(fell.disabled).toBe(false);
  expect(sent.disabled).toBe(false);
});

it("waits only the rest of the second when Start was moments ago", () => {
  vi.useFakeTimers();
  const { fell } = renderCard(Date.now() - 600);
  expect(fell.disabled).toBe(true);
  act(() => vi.advanceTimersByTime(400));
  expect(fell.disabled).toBe(false);
});
