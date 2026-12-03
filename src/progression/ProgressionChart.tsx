import { useEffect, useRef } from "react";
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from "chart.js";
import type { ChartConfiguration, Plugin, TooltipItem } from "chart.js";
import type { Theme } from "../app/theme";
import type { ChartData } from "./toChartData";
import styles from "./ProgressionChart.module.css";

// Only the parts a stacked bar chart with tooltips needs; chart.js/auto would pull in every controller.
Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

declare module "chart.js" {
  interface BarControllerDatasetOptions {
    /** Draw this dataset as a dashed outline (see dashedOutline) instead of a fill. */
    dashed?: { color: string };
    /** Stroke a solid 1px edge inside each bar (see flashEdge). */
    edge?: { color: string };
  }
}

/** The theme's colours, read from tokens.css at draw time so the canvas follows the wall like the DOM does. */
interface Tokens {
  flash: string;
  flashEdge: string;
  sent: string;
  purple: string;
  ink: string;
  muted: string;
  line: string;
  surface: string;
  bg: string;
  sans: string;
  mono: string;
}

function readTokens(el: Element): Tokens {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    flash: v("--flash", "#ffe14a"),
    flashEdge: v("--flash-edge", "#9a7b00"),
    sent: v("--sent-bg", "#c8007a"),
    purple: v("--purple", "#6a2bb0"),
    ink: v("--ink", "#141414"),
    muted: v("--muted", "#5b5850"),
    line: v("--line", "#ddd9cf"),
    surface: v("--surface", "#ffffff"),
    bg: v("--bg", "#f4f2ec"),
    sans: v("--font-sans", "system-ui, sans-serif"),
    mono: v("--font-mono", "ui-monospace, monospace"),
  };
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Gap between stacked segments, drawn as a border in the card colour (the comp's 2px gap). */
const SEGMENT_GAP = 1.5;
const RADIUS = 4;

/**
 * Chart.js bars have no dashed border, so tried-not-sent is drawn hollow and
 * this plugin strokes a dashed rounded outline where each bar sits. It is
 * passed in this chart's config, not registered globally.
 */
export const dashedOutline: Plugin<"bar"> = {
  id: "sendit-dashed-outline",
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    chart.data.datasets.forEach((ds, i) => {
      // Dataset options are deep-partial in Chart.js types, so the colour may be absent.
      const color = ds.dashed?.color;
      const meta = chart.getDatasetMeta(i);
      if (!color || meta.hidden) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      for (const bar of meta.data) {
        const { x, y, base, width } = bar.getProps(["x", "y", "base", "width"], true) as { x: number; y: number; base: number; width: number };
        const inset = SEGMENT_GAP + 1;
        const full = Math.abs(base - y);
        if (full < 0.5) continue; // a zero: nothing tried-not-sent this session
        const h = full - 2 * inset;
        const left = x - width / 2 + inset;
        const top = Math.min(y, base) + inset;
        if (h < 2) {
          // Too short for an outline (a 1 on a tall axis): a solid 2px stub at the segment's top, so it never vanishes.
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(left, Math.min(y, base) + 1);
          ctx.lineTo(x + width / 2 - inset, Math.min(y, base) + 1);
          ctx.stroke();
          ctx.setLineDash([4, 3]);
          continue;
        }
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") ctx.roundRect(left, top, width - 2 * inset, h, RADIUS - 1);
        else ctx.rect(left, top, width - 2 * inset, h);
        ctx.stroke();
      }
      ctx.restore();
    });
  },
};

/**
 * Flash yellow is about 1.3:1 on the Chalk card, under the 3:1 shapes need.
 * This strokes a 1px edge just inside each segment of a dataset with `edge`
 * (flashed), in --flash-edge. Per chart, like dashedOutline.
 */
export const flashEdge: Plugin<"bar"> = {
  id: "sendit-flash-edge",
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    chart.data.datasets.forEach((ds, i) => {
      const color = ds.edge?.color;
      const meta = chart.getDatasetMeta(i);
      if (!color || meta.hidden) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      for (const bar of meta.data) {
        const { x, y, base, width } = bar.getProps(["x", "y", "base", "width"], true) as { x: number; y: number; base: number; width: number };
        const full = Math.abs(base - y);
        if (full < 0.5) continue; // nothing flashed this session
        const inset = SEGMENT_GAP + 0.5;
        const h = Math.max(1, full - 2 * inset);
        const left = x - width / 2 + inset;
        const top = Math.min(y, base) + inset;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") ctx.roundRect(left, top, width - 2 * inset, h, RADIUS - 1);
        else ctx.rect(left, top, width - 2 * inset, h);
        ctx.stroke();
      }
      ctx.restore();
    });
  },
};

function config(data: ChartData, t: Tokens): ChartConfiguration<"bar"> {
  const segment = { borderColor: t.surface, borderWidth: SEGMENT_GAP, borderRadius: RADIUS, borderSkipped: false as const };
  const most = Math.max(1, ...data.flashed.map((f, i) => f + data.sent[i]! + data.triedNotSent[i]!));
  return {
    type: "bar",
    data: {
      labels: data.labels,
      // Bottom to top: flashed (yellow fill), sent (magenta fill), tried-not-sent (purple dashed outline).
      datasets: [
        { label: "Flashed", data: data.flashed, backgroundColor: t.flash, ...segment, edge: { color: t.flashEdge } },
        { label: "Sent", data: data.sent, backgroundColor: t.sent, ...segment },
        { label: "Tried, not sent", data: data.triedNotSent, backgroundColor: "transparent", ...segment, borderColor: "transparent", dashed: { color: t.purple } },
      ],
    },
    plugins: [flashEdge, dashedOutline],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reducedMotion() ? false : { duration: 200, easing: "easeOutQuart" },
      datasets: { bar: { categoryPercentage: 0.86, barPercentage: 0.92, maxBarThickness: 96 } },
      interaction: { mode: "index", intersect: false },
      layout: { padding: { top: 4 } },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          border: { color: t.line, width: 1.5 },
          ticks: { color: t.muted, font: { family: t.sans, size: 11 }, maxRotation: 0, autoSkip: false },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          suggestedMax: most,
          grid: { color: t.line, lineWidth: 1 },
          border: { display: false },
          ticks: { color: t.muted, font: { family: t.mono, size: 11 }, precision: 0, maxTicksLimit: 5 },
        },
      },
      plugins: {
        tooltip: {
          backgroundColor: t.ink,
          titleColor: t.bg,
          bodyColor: t.bg,
          footerColor: t.bg,
          titleFont: { family: t.sans, weight: 600 },
          bodyFont: { family: t.sans },
          footerFont: { family: t.sans, weight: 600 },
          cornerRadius: 10,
          padding: 10,
          // The swatch would be empty for the hollow bucket; the words carry it.
          displayColors: false,
          callbacks: {
            label: (item: TooltipItem<"bar">) => `${item.dataset.label}: ${item.parsed.y}`,
            footer: (items: TooltipItem<"bar">[]) => `Attempts: ${data.attempts[items[0]?.dataIndex ?? 0] ?? 0}`,
          },
        },
      },
    },
  };
}

/**
 * Stacked bars per session for one grade. The canvas is an image to assistive
 * tech (`label` summarises it); the screen pairs it with a visible legend and a
 * visually hidden table of the same numbers. The chart is rebuilt when the data
 * or the wall changes, reading colours from the theme tokens each time, and
 * destroyed on unmount.
 */
export function ProgressionChart({ data, theme, label = "Progression chart" }: { data: ChartData; theme: Theme; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const chart = new Chart(canvas, config(data, readTokens(canvas)));
    let live = true;
    // Canvas text is drawn once; redraw when Plex has loaded so the axis is not left in the fallback face.
    void document.fonts?.ready.then(() => {
      if (live) chart.update("none");
    });
    return () => {
      live = false;
      chart.destroy();
    };
  }, [data, theme]);

  return (
    <div className={styles.frame}>
      <canvas ref={ref} role="img" aria-label={label} />
    </div>
  );
}
