import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClimbSession, ProgressionRow } from "../../../shared/types";
import { fakeLogSource } from "../../test/fakeLogSource";
import { Progression } from "./Progression";

const mock = vi.hoisted(() => ({ instances: [] as { config: any; destroy: () => void }[] }));

vi.mock("chart.js", () => {
  class Chart {
    static register() {}
    config: unknown;
    destroy = vi.fn();
    update = vi.fn();
    constructor(_canvas: unknown, config: unknown) {
      this.config = config;
      mock.instances.push(this as never);
    }
  }
  return { Chart, BarController: {}, BarElement: {}, CategoryScale: {}, LinearScale: {}, Tooltip: {} };
});

const DAY = 86_400_000;
const T = Date.UTC(2026, 9, 19, 12);
const ended = (id: string, gymId: string, startedAt: number): ClimbSession => ({ id, gymId, startedAt, endedAt: startedAt + 3_600_000 });

/** One row per (session, grade): sessions a week apart from Oct 19. */
function rows(gradeId: string, series: [flashed: number, sent: number, tried: number][], from = 0): ProgressionRow[] {
  return series.map(([flashed, sent, triedNotSent], i) => ({
    sessionId: `s${from + i}`,
    startedAt: T + (from + i) * 7 * DAY,
    gradeId,
    flashed,
    sent,
    triedNotSent,
    attempts: flashed + sent + triedNotSent + 2,
  }));
}

/** The comp's blue slump: 6, 6, 6, 5, 3, 2 sent (flashed + sent). */
const SLUMP = rows("bhive-blue", [
  [2, 4, 3],
  [1, 5, 2],
  [2, 4, 2],
  [1, 4, 4],
  [0, 3, 5],
  [0, 2, 6],
]);

function setup(init: Parameters<typeof fakeLogSource>[0] = {}, gymId?: string) {
  const fake = fakeLogSource(init);
  render(<Progression source={fake.source} gymId={gymId} />);
  return { fake, user: userEvent.setup() };
}

const lastChart = () => mock.instances[mock.instances.length - 1]!;

beforeEach(() => {
  mock.instances.length = 0;
  window.history.replaceState(null, "", "/progression");
});

describe("Progression", () => {
  it("is the page's h1, with a back chevron to Home", async () => {
    setup({ progression: { bhive: SLUMP } });
    expect(screen.getByRole("heading", { level: 1, name: "Progression" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/home");
    await screen.findByRole("img", { name: /Blue at BHive/ });
  });

  it("charts the default grade's last 6 sessions with a legend in words", async () => {
    setup({ progression: { bhive: SLUMP } });
    await screen.findByRole("img", { name: /Blue at BHive/ });
    expect(lastChart().config.data.labels).toEqual(["Oct 19", "Oct 26", "Nov 2", "Nov 9", "Nov 16", "Nov 23"]);
    expect(screen.getByText("Last 6 sessions · problems per session")).toBeTruthy();
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(within(legend).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Flashed", "Sent", "Tried, not sent"]);
  });

  it("calls out a slump as the comp does: pill, the series in order, and the note", async () => {
    setup({ progression: { bhive: SLUMP } });
    const callout = await screen.findByRole("region", { name: "Slump" });
    expect(within(callout).getByText("Slump")).toBeTruthy();
    expect(within(callout).getByText("Blues sent:")).toBeTruthy();
    expect(callout.textContent).toContain("6 → 6 → 6 → 5 → 3 → 2");
    expect(within(callout).getByText("Fewer blue sends in each of your last 3 sessions.")).toBeTruthy();
  });

  it("has no slump callout when sends did not fall three times running", async () => {
    setup({ progression: { bhive: rows("bhive-blue", [[1, 5, 0], [0, 4, 0], [2, 4, 0], [0, 5, 0]]) } });
    await screen.findByRole("img", { name: /Blue at BHive/ });
    expect(screen.queryByRole("region", { name: "Slump" })).toBeNull();
  });

  it("gives screen readers the numbers as a table: one row per session", async () => {
    setup({ progression: { bhive: SLUMP } });
    const table = await screen.findByRole("table", { name: /Blue at BHive/ });
    const header = within(table).getAllByRole("columnheader").map((th) => th.textContent);
    expect(header).toEqual(["Session", "Flashed", "Sent", "Tried, not sent", "Attempts"]);
    const body = within(table).getAllByRole("row").slice(1);
    expect(body).toHaveLength(6);
    expect(within(body[0]!).getAllByRole("cell").map((td) => td.textContent)).toEqual(["2", "4", "3", "11"]);
    expect(within(body[0]!).getByRole("rowheader").textContent).toBe("Oct 19, 8:00 PM");
    expect(table.closest(".sr-only")).not.toBeNull();
  });

  it("with no gym in the route, opens at the gym of the most recent session", async () => {
    const { fake } = setup({ recent: [ended("r", "goodclimbs", T)], progression: { goodclimbs: rows("goodclimbs-v3", [[0, 2, 1]]) } });
    expect(await screen.findByRole("img", { name: /V3 at Goodclimbs/ })).toBeTruthy();
    expect(fake.source.progression).toHaveBeenCalledWith("goodclimbs");
    expect((screen.getByRole("combobox", { name: "Gym" }) as HTMLSelectElement).value).toBe("goodclimbs");
  });

  it("with no gym in the route and no sessions, opens at the first gym", async () => {
    const { fake } = setup();
    expect(await screen.findByText("No sessions at this gym yet.")).toBeTruthy();
    expect(fake.source.progression).toHaveBeenCalledWith("bhive");
  });

  it("the gym in the route wins", async () => {
    const { fake } = setup({ recent: [ended("r", "goodclimbs", T)], progression: { boulderworld: rows("boulderworld-5", [[1, 1, 0]]) } }, "boulderworld");
    expect(await screen.findByRole("img", { name: /5 of 8 at Boulderworld/ })).toBeTruthy();
    expect(fake.source.progression).toHaveBeenCalledWith("boulderworld");
  });

  it("an unknown gym in the route falls back to the default gym", async () => {
    const { fake } = setup({ recent: [ended("r", "goodclimbs", T)], progression: { goodclimbs: rows("goodclimbs-v3", [[0, 2, 1]]) } }, "unknown");
    expect(await screen.findByRole("img", { name: /V3 at Goodclimbs/ })).toBeTruthy();
    expect(fake.source.progression).toHaveBeenCalledWith("goodclimbs");
    expect(fake.source.progression).not.toHaveBeenCalledWith("unknown");
  });

  it("a slow answer for the previous gym never replaces the newer gym's chart", async () => {
    const fake = fakeLogSource();
    const pending = new Map<string, (r: ProgressionRow[]) => void>();
    fake.source.progression.mockImplementation((g: string) => new Promise<ProgressionRow[]>((resolve) => pending.set(g, resolve)));
    const { rerender } = render(<Progression source={fake.source} gymId="bhive" />);
    await waitFor(() => expect(pending.has("bhive")).toBe(true));
    rerender(<Progression source={fake.source} gymId="goodclimbs" />);
    await waitFor(() => expect(pending.has("goodclimbs")).toBe(true));
    pending.get("goodclimbs")!(rows("goodclimbs-v3", [[0, 2, 1]]));
    expect(await screen.findByRole("img", { name: /V3 at Goodclimbs/ })).toBeTruthy();
    pending.get("bhive")!(SLUMP);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole("img", { name: /V3 at Goodclimbs/ })).toBeTruthy();
    expect(screen.queryByRole("img", { name: /at BHive/ })).toBeNull();
    expect((screen.getByRole("combobox", { name: "Gym" }) as HTMLSelectElement).value).toBe("goodclimbs");
  });

  it("two sessions on one day get distinct row headers in the table: day and start time", async () => {
    const day = Date.UTC(2026, 10, 23, 2); // 10:00 AM in Manila
    const two: ProgressionRow[] = [
      { sessionId: "a", startedAt: day, gradeId: "bhive-blue", flashed: 1, sent: 0, triedNotSent: 0, attempts: 1 },
      { sessionId: "b", startedAt: day + 8 * 3_600_000 + 40 * 60_000, gradeId: "bhive-blue", flashed: 0, sent: 1, triedNotSent: 0, attempts: 2 },
    ];
    setup({ progression: { bhive: two } });
    const table = await screen.findByRole("table", { name: /Blue at BHive/ });
    expect(within(table).getAllByRole("rowheader").map((th) => th.textContent)).toEqual(["Nov 23, 10:00 AM", "Nov 23, 6:40 PM"]);
  });

  it("switching gym replaces the URL with /progression/<gym>", async () => {
    const { user } = setup({ progression: { bhive: SLUMP } });
    await screen.findByRole("img", { name: /Blue at BHive/ });
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    await user.selectOptions(screen.getByRole("combobox", { name: "Gym" }), "goodclimbs");
    expect(replace).toHaveBeenCalledWith(null, "", "/progression/goodclimbs");
    expect(push).not.toHaveBeenCalled();
  });

  it("defaults the grade to a slumping one, even when another was logged later", async () => {
    setup({ progression: { bhive: [...SLUMP, ...rows("bhive-pink", [[0, 1, 1]], 6)] } });
    expect(await screen.findByRole("region", { name: "Slump" })).toBeTruthy();
    expect((screen.getByRole("radio", { name: "Blue" }) as HTMLInputElement).checked).toBe(true);
  });

  it("with no slump, defaults the grade to the most recently logged one at the gym", async () => {
    const steady = rows("bhive-blue", [[1, 5, 0], [0, 4, 0], [2, 4, 0], [0, 5, 0]]);
    const later = rows("bhive-pink", [[0, 1, 1]], 6);
    setup({ progression: { bhive: [...steady, ...later] } });
    expect(await screen.findByRole("img", { name: /Pink at BHive/ })).toBeTruthy();
    const pink = screen.getByRole("radio", { name: "Pink" }) as HTMLInputElement;
    expect(pink.checked).toBe(true);
  });

  it("offers every grade at the gym as a chip, the wildcard last, and switches the chart", async () => {
    const { user } = setup({ progression: { bhive: [...SLUMP, ...rows("bhive-red", [[1, 0, 0]])] } });
    await screen.findByRole("img", { name: /Blue at BHive/ });
    const grades = screen.getByRole("radiogroup", { name: "Grade" });
    const ids = within(grades).getAllByRole("radio").map((r) => (r as HTMLInputElement).value);
    expect(ids).toEqual(["green", "yellow", "red", "black", "blue", "pink", "teal", "orange"].map((k) => `bhive-${k}`));
    expect(within(grades).getByRole("radio", { name: "Wildcard" })).toBeTruthy();
    await user.click(within(grades).getByRole("radio", { name: "Red" }));
    expect(await screen.findByRole("img", { name: /Red at BHive/ })).toBeTruthy();
  });

  it("empty gym: says so and draws no chart", async () => {
    setup({ progression: { bhive: [] } }, "bhive");
    expect(await screen.findByText("No sessions at this gym yet.")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(mock.instances).toHaveLength(0);
  });

  it("empty grade: says so in the grade's words, no chart", async () => {
    const { user } = setup({ progression: { bhive: SLUMP } });
    await screen.findByRole("img", { name: /Blue at BHive/ });
    await user.click(screen.getByRole("radio", { name: "Teal" }));
    expect(await screen.findByText("No teal problems logged yet.")).toBeTruthy();
    expect(screen.queryByText(/problems per session/)).toBeNull();
    expect(screen.queryByRole("img", { name: /Teal at BHive/ })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Wildcard" }));
    expect(await screen.findByText("No wildcard problems logged yet.")).toBeTruthy();
  });

  it("empty grade at a V gym keeps the grade verbatim", async () => {
    const { user } = setup({ progression: { goodclimbs: rows("goodclimbs-v3", [[0, 2, 1]]) } }, "goodclimbs");
    await screen.findByRole("img", { name: /V3 at Goodclimbs/ });
    await user.click(screen.getByRole("radio", { name: "V4" }));
    expect(await screen.findByText("No V4 problems logged yet.")).toBeTruthy();
  });

  it("one session: charts it and says a trend needs more, with no slump callout", async () => {
    setup({ progression: { bhive: rows("bhive-blue", [[1, 2, 1]]) } });
    await screen.findByRole("img", { name: /Blue at BHive, 1 session/ });
    expect(screen.getByText("Trends show after 4 sessions with this grade.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Slump" })).toBeNull();
  });

  it("a grade with no sends still charts its tries", async () => {
    setup({ progression: { bhive: rows("bhive-black", [[0, 0, 2], [0, 0, 3]]) } });
    await screen.findByRole("img", { name: /Black at BHive/ });
    const sets = lastChart().config.data.datasets;
    expect(sets.map((d: { data: number[] }) => d.data)).toEqual([[0, 0], [0, 0], [2, 3]]);
    expect(screen.getByRole("img", { name: /Black at BHive/ }).getAttribute("aria-label")).toMatch(/Sends per session: 0, 0\. Tried, not sent: 2, 3\./);
  });

  it("shows an error with a retry when the progression fails to load", async () => {
    const { fake, user } = setup({ progression: { bhive: SLUMP } });
    fake.source.progression.mockRejectedValueOnce(new Error("offline"));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't load your progression. Check your connection and try again.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("img", { name: /Blue at BHive/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
