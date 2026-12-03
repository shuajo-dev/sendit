import { expect, it } from "vitest";
import { formatDuration, formatTimer } from "./format";

it("formats timers from milliseconds", () => {
  expect(formatTimer(0)).toBe("0:00");
  expect(formatTimer(24_999)).toBe("0:24");
  expect(formatTimer(12 * 60_000 + 5000)).toBe("12:05");
  expect(formatTimer(3_723_000)).toBe("1:02:03");
  expect(formatTimer(-5)).toBe("0:00");
});

it("formats durations", () => {
  expect(formatDuration(45 * 60_000)).toBe("45 min");
  expect(formatDuration(92 * 60_000)).toBe("1 h 32 min");
  expect(formatDuration(120 * 60_000)).toBe("2 h");
});
