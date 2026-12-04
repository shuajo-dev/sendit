import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { SessionDetail } from "../../../shared/types";
import { fakeLogSource } from "../../test/fakeLogSource";
import { LiveSession } from "./LiveSession";

const NOW = Date.now();
const SID = "s1";

const detail = (over: Partial<SessionDetail> = {}): SessionDetail => ({
  session: { id: SID, gymId: "bhive", startedAt: NOW - 30 * 60_000, endedAt: null },
  problems: [{ id: "p1", gymId: "bhive", gradeId: "bhive-blue", label: "cave left", createdAt: NOW - 20 * 60_000 }],
  attempts: [],
  ...over,
});

async function setup(d: SessionDetail = detail()) {
  const fake = fakeLogSource({ detail: d });
  const user = userEvent.setup();
  render(<LiveSession source={fake.source} sessionId={SID} />);
  const card = await screen.findByRole("article", { name: /Blue · cave left/ });
  return { fake, user, card };
}

describe("LiveSession", () => {
  it("Start then Sent logs a sent attempt with startedAt set", async () => {
    const { fake, user, card } = await setup();
    await user.click(within(card).getByRole("button", { name: "Start" }));
    expect(within(card).queryByRole("button", { name: "Start" })).toBeNull();
    await user.click(within(card).getByRole("button", { name: "Sent" }));
    expect(fake.source.logAttempt).toHaveBeenCalledTimes(1);
    expect(fake.source.logAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: SID, problemId: "p1", startedAt: expect.any(Number), endedAt: expect.any(Number), result: "sent" }),
    );
    const a = fake.source.logAttempt.mock.calls[0]![0];
    expect(a.startedAt).not.toBeNull();
    expect(a.startedAt!).toBeLessThanOrEqual(a.endedAt);
  });

  it("an idle card offers only Start", async () => {
    const { card } = await setup();
    expect(within(card).getAllByRole("button").map((b) => b.textContent)).toEqual(["Start"]);
  });

  it("a resting card offers only Start", async () => {
    const { card } = await setup(
      detail({ attempts: [{ id: "a1", sessionId: SID, problemId: "p1", startedAt: NOW - 120_000, endedAt: NOW - 60_000, result: "fell" }] }),
    );
    expect(within(card).getByText(/1 fall/)).toBeTruthy();
    expect(within(card).getAllByRole("button").map((b) => b.textContent)).toEqual(["Start"]);
  });

  const stat = (name: string) => screen.getByText(name, { selector: "dt" }).nextElementSibling!.textContent;
  const buttons = (card: HTMLElement) => within(card).getAllByRole("button").map((b) => b.textContent);

  it("Discard after Fell deletes the attempt and leaves the card off the wall", async () => {
    const { fake, user, card } = await setup();
    await user.click(within(card).getByRole("button", { name: "Start" }));
    await user.click(within(card).getByRole("button", { name: "Fell" }));
    const logged = await fake.source.logAttempt.mock.results[0]!.value;
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    expect(fake.source.undoAttempt).toHaveBeenCalledWith(logged.id);
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
    expect(buttons(card)).toEqual(["Start"]);
    expect(JSON.parse(localStorage.getItem("sendit_onwall") ?? "{}")).not.toHaveProperty("p1");
  });

  it("Discard after Sent returns a new problem to not tried", async () => {
    const { user, card } = await setup();
    await user.click(within(card).getByRole("button", { name: "Start" }));
    await user.click(within(card).getByRole("button", { name: "Sent" }));
    expect(await within(card).findByText("Flashed")).toBeTruthy();
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    expect(await within(card).findByText("Not tried yet")).toBeTruthy();
    expect(buttons(card)).toEqual(["Start"]);
    expect(stat("Flashes")).toBe("0");
    expect(stat("Sends")).toBe("0");
  });

  it("Discard after a second fall leaves the card resting on the first", async () => {
    const { user, card } = await setup();
    for (let i = 0; i < 2; i++) {
      await user.click(within(card).getByRole("button", { name: "Start" }));
      await user.click(within(card).getByRole("button", { name: "Fell" }));
    }
    expect(within(card).getByText(/2 falls/)).toBeTruthy();
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    expect(await within(card).findByText(/1 fall\b.*resting/)).toBeTruthy();
    expect(buttons(card)).toEqual(["Start"]);
  });

  it("Discard does not take a restarted card off the wall", async () => {
    const { fake, user, card } = await setup();
    await user.click(within(card).getByRole("button", { name: "Start" }));
    await user.click(within(card).getByRole("button", { name: "Fell" }));
    await user.click(within(card).getByRole("button", { name: "Start" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    expect(fake.source.undoAttempt).toHaveBeenCalledTimes(1);
    expect(buttons(card)).toEqual(["Fell", "Sent"]);
    expect(within(card).getByText(/on wall/)).toBeTruthy();
  });

  it("adding a problem takes exactly two taps in the sheet when the label is empty", async () => {
    const { fake, user } = await setup();
    await user.click(screen.getByRole("button", { name: "New problem" }));
    const sheet = await screen.findByRole("dialog", { name: "New problem" });
    expect(within(sheet).getByLabelText("Label (optional)")).toBeTruthy();

    await user.click(within(sheet).getByRole("button", { name: "Pink" })); // tap 1: grade
    expect(fake.source.addProblem).not.toHaveBeenCalled();
    await user.click(within(sheet).getByRole("button", { name: "Add pink problem" })); // tap 2: add
    expect(fake.source.addProblem).toHaveBeenCalledWith({ sessionId: SID, gradeId: "bhive-pink", label: null });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("article", { name: /^Pink/ })).toBeTruthy();
  });

  it("a dropped 409 shows the session-ended banner with a link Home", async () => {
    const { fake } = await setup();
    act(() => fake.emitDropped({ id: "a9", method: "POST", path: "/api/attempts" }, 409));
    expect(await screen.findByText("This session has ended. Start a new one from Home.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to Home" }).getAttribute("href")).toBe("/home");
  });

  it("an ended session is read-only", async () => {
    const d = detail({
      session: { id: SID, gymId: "bhive", startedAt: NOW - 3_600_000, endedAt: NOW - 600_000 },
      attempts: [{ id: "a1", sessionId: SID, problemId: "p1", startedAt: null, endedAt: NOW - 1_000_000, result: "fell" }],
    });
    const { card } = await setup(d);
    expect(within(card).queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByText("This session has ended.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New problem" })).toBeNull();
  });

  it("an untried problem in an ended session says 'Not tried', with no 'yet'", async () => {
    const d = detail({ session: { id: SID, gymId: "bhive", startedAt: NOW - 3_600_000, endedAt: NOW - 600_000 } });
    const { card } = await setup(d);
    expect(within(card).getByText("Not tried")).toBeTruthy();
    expect(within(card).queryByText("Not tried yet")).toBeNull();
  });

  it("an on-wall entry left by an earlier session does not show as on the wall, and is cleared", async () => {
    localStorage.setItem("sendit_onwall", JSON.stringify({ p1: { sessionId: "old-session", t: NOW - 60_000 } }));
    const { card } = await setup();
    expect(within(card).getByRole("button", { name: "Start" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("sendit_onwall")!)).toEqual({});
  });

  it("a Start moment from before the session began (phone clock behind) is clamped to the session start", async () => {
    const d = detail();
    localStorage.setItem("sendit_onwall", JSON.stringify({ p1: { sessionId: SID, t: d.session.startedAt - 60_000 } }));
    const { fake, user, card } = await setup(d);
    // The entry belongs to this session, so the card is on the wall (no Start)...
    expect(within(card).queryByRole("button", { name: "Start" })).toBeNull();
    await user.click(within(card).getByRole("button", { name: "Sent" }));
    // ...but its moment predates the session (the phone's clock is behind the server's), so it is clamped.
    expect(fake.source.logAttempt).toHaveBeenCalledWith(expect.objectContaining({ startedAt: d.session.startedAt, result: "sent" }));
  });

  it("Start stores the moment for this session", async () => {
    const { user, card } = await setup();
    await user.click(within(card).getByRole("button", { name: "Start" }));
    expect(JSON.parse(localStorage.getItem("sendit_onwall")!).p1).toEqual({ sessionId: SID, t: expect.any(Number) });
  });

  it("viewing an ended session leaves another session's on-wall entry alone", async () => {
    // P1 is on the wall in the live session s2; the climber looks back at ended s1, which also has P1.
    const entry = { p1: { sessionId: "s2", t: NOW - 30_000 } };
    localStorage.setItem("sendit_onwall", JSON.stringify(entry));
    const d = detail({ session: { id: SID, gymId: "bhive", startedAt: NOW - 3_600_000, endedAt: NOW - 600_000 } });
    const { card } = await setup(d);
    expect(within(card).queryAllByRole("button")).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("sendit_onwall")!)).toEqual(entry);
  });
});
