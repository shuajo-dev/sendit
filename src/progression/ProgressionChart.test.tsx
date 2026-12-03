import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubMatchMedia } from "../test/setup";
import { ProgressionChart, dashedOutline, flashEdge } from "./ProgressionChart";
import type { ChartData } from "./toChartData";

// jsdom has no canvas: stand in for Chart.js and record what the component asks of it.
const mock = vi.hoisted(() => {
  const instances: { canvas: unknown; config: any; destroy: ReturnType<typeof import("vitest").vi.fn> }[] = [];
  const registered: unknown[][] = [];
  return { instances, registered };
});

vi.mock("chart.js", () => {
  class Chart {
    static register = (...parts: unknown[]) => void mock.registered.push(parts);
    config: unknown;
    canvas: unknown;
    destroy = vi.fn();
    update = vi.fn();
    constructor(canvas: unknown, config: unknown) {
      this.canvas = canvas;
      this.config = config;
      mock.instances.push(this as never);
    }
  }
  return { Chart, BarController: "BarController", BarElement: "BarElement", CategoryScale: "CategoryScale", LinearScale: "LinearScale", Tooltip: "Tooltip" };
});

const data: ChartData = {
  labels: ["Nov 2", "Nov 9", "Nov 16"],
  startedAt: [Date.UTC(2026, 10, 2, 12), Date.UTC(2026, 10, 9, 12), Date.UTC(2026, 10, 16, 12)],
  flashed: [2, 1, 0],
  sent: [4, 3, 1],
  triedNotSent: [1, 2, 3],
  attempts: [9, 10, 8],
};

const TOKENS = {
  chalk: { "--flash": "#ffe14a", "--flash-edge": "#9a7b00", "--sent-bg": "#c8007a", "--purple": "#6a2bb0" },
  night: { "--flash": "#ffe14b", "--flash-edge": "#ffe14b", "--sent-bg": "#d6007f", "--purple": "#b793f2" },
};

/** Stand in for tokens.css: the chart must read its colours from the theme, never hard-code them. */
function applyTheme(t: "chalk" | "night") {
  document.documentElement.dataset.theme = t;
  for (const [k, v] of Object.entries(TOKENS[t])) document.documentElement.style.setProperty(k, v);
}

const last = () => mock.instances[mock.instances.length - 1]!;
const dataset = (label: string) => last().config.data.datasets.find((d: { label: string }) => d.label === label);

beforeEach(() => {
  mock.instances.length = 0;
  applyTheme("chalk");
});

afterEach(() => {
  document.documentElement.removeAttribute("style");
});

describe("ProgressionChart", () => {
  it("registers only the bar parts it uses (no chart.js/auto)", () => {
    expect(mock.registered.flat().sort()).toEqual(["BarController", "BarElement", "CategoryScale", "LinearScale", "Tooltip"]);
  });

  it("draws stacked bars: flashed, sent, then tried-not-sent, from the session data", () => {
    render(<ProgressionChart data={data} theme="chalk" />);
    const c = last().config;
    expect(c.type).toBe("bar");
    expect(c.data.labels).toEqual(data.labels);
    expect(c.data.datasets.map((d: { label: string }) => d.label)).toEqual(["Flashed", "Sent", "Tried, not sent"]);
    expect(dataset("Flashed").data).toEqual([2, 1, 0]);
    expect(dataset("Sent").data).toEqual([4, 3, 1]);
    expect(dataset("Tried, not sent").data).toEqual([1, 2, 3]);
    expect(c.options.scales.x.stacked).toBe(true);
    expect(c.options.scales.y.stacked).toBe(true);
  });

  it("fills flashed and sent from the role tokens, and leaves tried-not-sent hollow for a dashed outline", () => {
    render(<ProgressionChart data={data} theme="chalk" />);
    expect(dataset("Flashed").backgroundColor).toBe("#ffe14a");
    expect(dataset("Sent").backgroundColor).toBe("#c8007a");
    expect(dataset("Tried, not sent").backgroundColor).toBe("transparent");
    expect(dataset("Tried, not sent").dashed).toEqual({ color: "#6a2bb0" });
    // The dashed outline is drawn by a plugin local to this chart, not a global registration.
    expect(last().config.plugins.map((p: { id: string }) => p.id)).toContain("sendit-dashed-outline");
  });

  it("edges flashed segments with the --flash-edge token, so yellow holds 3:1 on the Chalk card", () => {
    render(<ProgressionChart data={data} theme="chalk" />);
    expect(dataset("Flashed").edge).toEqual({ color: "#9a7b00" });
    expect(dataset("Sent").edge).toBeUndefined();
    expect(last().config.plugins.map((p: { id: string }) => p.id)).toContain("sendit-flash-edge");
    applyTheme("night");
    render(<ProgressionChart data={data} theme="night" />);
    expect(dataset("Flashed").edge).toEqual({ color: "#ffe14b" });
  });

  it("shows attempts in the tooltip", () => {
    render(<ProgressionChart data={data} theme="chalk" />);
    const footer = last().config.options.plugins.tooltip.callbacks.footer;
    expect(footer([{ dataIndex: 1 }])).toBe("Attempts: 10");
  });

  it("is an image to screen readers, with a summary", () => {
    render(<ProgressionChart data={data} theme="chalk" label="Blue at BHive, last 3 sessions." />);
    expect(screen.getByRole("img", { name: "Blue at BHive, last 3 sessions." }).tagName).toBe("CANVAS");
  });

  it("destroys the chart on unmount", () => {
    const { unmount } = render(<ProgressionChart data={data} theme="chalk" />);
    const chart = last();
    expect(chart.destroy).not.toHaveBeenCalled();
    unmount();
    expect(chart.destroy).toHaveBeenCalledTimes(1);
  });

  it("re-renders with the new wall's colours when the theme changes", () => {
    const { rerender } = render(<ProgressionChart data={data} theme="chalk" />);
    const first = last();
    applyTheme("night");
    rerender(<ProgressionChart data={data} theme="night" />);
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(mock.instances).toHaveLength(2);
    expect(dataset("Sent").backgroundColor).toBe("#d6007f");
    expect(dataset("Tried, not sent").dashed).toEqual({ color: "#b793f2" });
  });

  it("does not animate under reduced motion", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    render(<ProgressionChart data={data} theme="chalk" />);
    expect(last().config.options.animation).toBe(false);
  });

  it("animates briefly otherwise", () => {
    stubMatchMedia(false);
    render(<ProgressionChart data={data} theme="chalk" />);
    expect(last().config.options.animation).toMatchObject({ duration: 200 });
  });

  describe("dashed outline plugin", () => {
    /** A fake chart with one hollow dataset whose bars have the given pixel heights (base at y=200). */
    function draw(heights: number[], plugin = dashedOutline, ds: object = { dashed: { color: "#6a2bb0" } }) {
      const calls: string[] = [];
      const ctx = {
        save: () => calls.push("save"),
        restore: () => calls.push("restore"),
        setLineDash: (d: number[]) => calls.push(`dash ${d.join(",")}`),
        beginPath: () => calls.push("path"),
        roundRect: (x: number, y: number, w: number, h: number) => calls.push(`roundRect ${x},${y},${w},${h}`),
        rect: (x: number, y: number, w: number, h: number) => calls.push(`rect ${x},${y},${w},${h}`),
        moveTo: (x: number, y: number) => calls.push(`moveTo ${x},${y}`),
        lineTo: (x: number, y: number) => calls.push(`lineTo ${x},${y}`),
        stroke: () => calls.push("stroke"),
        set strokeStyle(v: string) { calls.push(`stroke ${v}`); },
        set lineWidth(v: number) { calls.push(`width ${v}`); },
      };
      const bars = heights.map((h, i) => ({ getProps: () => ({ x: 50 + i * 60, y: 200 - h, base: 200, width: 40 }) }));
      const chart = { ctx, data: { datasets: [ds] }, getDatasetMeta: () => ({ hidden: false, data: bars }) };
      (plugin.afterDatasetsDraw as (c: unknown) => void)(chart);
      return calls;
    }

    it("outlines a tall enough bar as a dashed rounded rectangle", () => {
      const calls = draw([40]);
      expect(calls).toContain("dash 4,3");
      expect(calls.some((c) => c.startsWith("roundRect"))).toBe(true);
    });

    it("draws a small tried-not-sent segment as a solid stub at its top, so it never vanishes", () => {
      const calls = draw([4]);
      expect(calls.some((c) => c.startsWith("roundRect"))).toBe(false);
      expect(calls).toContain("moveTo 32.5,197");
      expect(calls).toContain("lineTo 67.5,197");
      expect(calls.filter((c) => c === "stroke")).toHaveLength(1);
    });

    it("draws nothing for a zero bar", () => {
      expect(draw([0]).filter((c) => c === "stroke")).toHaveLength(0);
    });

    it("flash edge: strokes a solid 1px edge inside each flashed segment, none on zero-height ones", () => {
      const calls = draw([40, 0, 3], flashEdge, { edge: { color: "#9a7b00" } });
      expect(calls).toContain("stroke #9a7b00");
      expect(calls).toContain("width 1");
      expect(calls.filter((c) => c.startsWith("dash") && c !== "dash ")).toHaveLength(0);
      expect(calls.filter((c) => c === "stroke")).toHaveLength(2);
    });

    it("flash edge: draws nothing on a dataset without an edge", () => {
      expect(draw([40], flashEdge, {}).filter((c) => c === "stroke")).toHaveLength(0);
    });
  });
});
