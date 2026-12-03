import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ClimbSession, Me } from "../../../shared/types";
import { fakeLogSource } from "../../test/fakeLogSource";
import { mockFetch } from "../../test/fetch";
import { Home } from "./Home";

const me: Me = { id: "u1", email: "josh@example.com", name: "Josh", isDemo: false };
const demo: Me = { id: "demo", email: "demo@sendit", name: "Demo climber", isDemo: true };
const DAY = 86_400_000;
const T = Date.UTC(2026, 10, 30, 10);

const ended = (id: string, gymId: string, startedAt: number): ClimbSession => ({ id, gymId, startedAt, endedAt: startedAt + 90 * 60_000 });

function setup(user: Me = me, init: Parameters<typeof fakeLogSource>[0] = {}, tweak?: (f: ReturnType<typeof fakeLogSource>) => void) {
  const fake = fakeLogSource(init);
  tweak?.(fake);
  const onSignedOut = vi.fn();
  render(<Home me={user} source={fake.source} onSignedOut={onSignedOut} />);
  return { fake, onSignedOut, user: userEvent.setup() };
}

describe("Home", () => {
  it("is the page's h1 and says who is signed in, without a sample-data note", async () => {
    setup();
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeTruthy();
    expect(screen.getByText(/Josh/)).toBeTruthy();
    expect(screen.queryByText(/Sample data/)).toBeNull();
    expect(await screen.findByRole("radiogroup", { name: "Gym" })).toBeTruthy();
  });

  it("picks one of the four gyms and starts a session there, then opens it", async () => {
    window.history.replaceState(null, "", "/home");
    const { fake, user } = setup();
    const gyms = await screen.findByRole("radiogroup", { name: "Gym" });
    expect(within(gyms).getAllByRole("radio")).toHaveLength(4);
    await user.click(within(gyms).getByRole("radio", { name: /Goodclimbs/ }));
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(fake.source.startSession).toHaveBeenCalledWith("goodclimbs");
    const s = await fake.source.startSession.mock.results[0]!.value;
    expect(window.location.pathname).toBe(`/session/${s.id}`);
  });

  it("defaults the picker to the gym of the most recent session", async () => {
    setup(me, { recent: [ended("r1", "boulderworld", T - DAY)] });
    const radio = await screen.findByRole("radio", { name: /Boulderworld/ });
    expect((radio as HTMLInputElement).checked).toBe(true);
  });

  it("shows an error and stays put when starting fails", async () => {
    window.history.replaceState(null, "", "/home");
    const { fake, user } = setup();
    fake.source.startSession.mockRejectedValueOnce(new Error("offline"));
    await screen.findByRole("radiogroup", { name: "Gym" });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't start the session/);
    expect(window.location.pathname).toBe("/home");
    expect((screen.getByRole("button", { name: "Start session" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("with writes still queued, Start drains them first, then starts the session", async () => {
    window.history.replaceState(null, "", "/home");
    const { fake, user } = setup(me, { pending: 2 });
    await screen.findByRole("radiogroup", { name: "Gym" });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(fake.source.kick).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saving 2 changes…"));
    expect((screen.getByRole("button", { name: "Start session" }) as HTMLButtonElement).disabled).toBe(true);
    expect(fake.source.startSession).not.toHaveBeenCalled();

    act(() => fake.setPending(1));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saving 1 change…"));
    expect(fake.source.startSession).not.toHaveBeenCalled();

    act(() => fake.setPending(0));
    await waitFor(() => expect(fake.source.startSession).toHaveBeenCalledWith("bhive"));
    const s = await fake.source.startSession.mock.results[0]!.value;
    await waitFor(() => expect(window.location.pathname).toBe(`/session/${s.id}`));
  });

  it("if queued writes don't drain in time, Start does not start and says why", async () => {
    window.history.replaceState(null, "", "/home");
    const fake = fakeLogSource({ pending: 1 });
    render(<Home me={me} source={fake.source} drainTimeoutMs={30} />);
    const user = userEvent.setup();
    await screen.findByRole("radiogroup", { name: "Gym" });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Some changes from your last session haven't saved yet. Check your connection and try again.",
    );
    expect(fake.source.startSession).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/home");
    expect((screen.getByRole("button", { name: "Start session" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("leaving Home while Start waits for the drain cancels the start", async () => {
    window.history.replaceState(null, "", "/home");
    const fake = fakeLogSource({ pending: 1 });
    const { unmount } = render(<Home me={me} source={fake.source} />);
    const user = userEvent.setup();
    await screen.findByRole("radiogroup", { name: "Gym" });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saving 1 change…"));
    unmount(); // e.g. the climber tapped Resume instead
    window.history.replaceState(null, "", "/session/open1");
    await act(async () => fake.setPending(0));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(fake.source.startSession).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/session/open1");
  });

  it("while Start waits for the drain, Resume, recent sessions and Sign out are disabled", async () => {
    window.history.replaceState(null, "", "/home");
    const open: ClimbSession = { id: "open1", gymId: "bhive", startedAt: Date.now() - 20 * 60_000, endedAt: null };
    const { user } = setup(me, { pending: 1, open, recent: [open, ended("r1", "goodclimbs", T - DAY)] });
    await screen.findByRole("radiogroup", { name: "Gym" });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saving 1 change…"));

    const resume = screen.getByRole("link", { name: /Resume session/ });
    const recent = within(screen.getByRole("list", { name: "Recent sessions" })).getByRole("link");
    expect(resume.getAttribute("aria-disabled")).toBe("true");
    expect(recent.getAttribute("aria-disabled")).toBe("true");
    expect((screen.getByRole("button", { name: "Sign out" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(resume);
    await user.click(recent);
    expect(window.location.pathname).toBe("/home");
  });

  it("with nothing queued, Start posts at once without waiting", async () => {
    const { fake, user } = setup();
    await screen.findByRole("radiogroup", { name: "Gym" });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(fake.source.startSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Saving/)).toBeNull();
  });

  it("Start session is the filled primary when no session is open", async () => {
    setup();
    await screen.findByRole("radiogroup", { name: "Gym" });
    const start = screen.getByRole("button", { name: "Start session" });
    expect(start.className).toMatch(/start/);
    expect(start.className).not.toMatch(/ghost/);
  });

  it("while a session is open, Start session is quiet (ghost): Resume is the safe action", async () => {
    const open: ClimbSession = { id: "open1", gymId: "bhive", startedAt: Date.now() - 20 * 60_000, endedAt: null };
    setup(me, { open, recent: [open] });
    await screen.findByRole("link", { name: /Resume session/ });
    const start = screen.getByRole("button", { name: "Start session" });
    expect(start.className).toMatch(/ghost/);
    expect(start.className).not.toMatch(/start/);
  });

  it("the Resume card sets its start time in the sans face, like the live meta line", async () => {
    const open: ClimbSession = { id: "open1", gymId: "bhive", startedAt: Date.now() - 20 * 60_000, endedAt: null };
    setup(me, { open });
    const resume = await screen.findByRole("link", { name: /Resume session/ });
    expect(resume.querySelector(".num")).toBeNull();
  });

  it("offers Resume when a session is open", async () => {
    const open: ClimbSession = { id: "open1", gymId: "bhive", startedAt: Date.now() - 20 * 60_000, endedAt: null };
    setup(me, { open, recent: [open, ended("r1", "goodclimbs", T - DAY)] });
    const resume = await screen.findByRole("link", { name: /Resume session/ });
    expect(resume.getAttribute("href")).toBe("/session/open1");
    expect(resume.textContent).toMatch(/BHive/);
    // The open session is not repeated in the recent list.
    const recent = screen.getByRole("list", { name: "Recent sessions" });
    expect(within(recent).getAllByRole("link")).toHaveLength(1);
  });

  it("lists recent sessions as links, and links to Progression", async () => {
    setup(me, { recent: [ended("r1", "goodclimbs", T - DAY), ended("r2", "bhive", T - 3 * DAY)] });
    const recent = await screen.findByRole("list", { name: "Recent sessions" });
    const links = within(recent).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/session/r1", "/session/r2"]);
    expect(links[0]!.textContent).toMatch(/Goodclimbs/);
    expect(links[0]!.textContent).toMatch(/1 h 30 min/);
    expect(screen.getByRole("link", { name: /Progression/ }).getAttribute("href")).toBe("/progression");
  });

  it("demo: a Sample data pill sits beside the demo name, with no explanation paragraph", () => {
    setup(demo);
    const who = screen.getByText(/Signed in as/);
    expect(within(who).getByText("Sample data")).toBeTruthy();
    // A real space, so screen readers and copy/paste don't run the name into the pill.
    expect(who.textContent).toBe("Signed in as Demo climber Sample data");
    expect(screen.queryByText(/generated sessions/)).toBeNull();
  });

  it("demo: labels sample data and offers practice instead of Start", async () => {
    window.history.replaceState(null, "", "/home");
    const { fake, user } = setup(demo, { recent: [ended("r1", "bhive", T - DAY)] });
    expect(screen.getByText(/Sample data/)).toBeTruthy();
    await screen.findByRole("list", { name: "Recent sessions" });
    expect(screen.queryByRole("button", { name: "Start session" })).toBeNull();
    // The picker stays, defaulting to the last sample session's gym.
    expect(((await screen.findByRole("radio", { name: /BHive/ })) as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole("radio", { name: /Boulder Space/ }));
    await user.click(screen.getByRole("button", { name: "Try logging a session" }));
    expect(window.location.pathname + window.location.search).toBe("/practice?gym=boulderspace");
    expect(fake.source.startSession).not.toHaveBeenCalled();
  });

  it("non-demo: no practice entry", async () => {
    setup();
    await screen.findByRole("radiogroup", { name: "Gym" });
    expect(screen.getByRole("button", { name: "Start session" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try logging a session" })).toBeNull();
    expect(screen.queryByText(/practice/i)).toBeNull();
  });

  it("shows a retry when Home can't load, and recovers", async () => {
    const { fake, user } = setup(me, {}, (f) => f.source.gyms.mockRejectedValueOnce(new Error("offline")));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't load/);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("radiogroup", { name: "Gym" })).toBeTruthy();
    expect(fake.source.gyms).toHaveBeenCalledTimes(2);
  });

  it("'Sign out' posts logout, clears the user, then navigates to /", async () => {
    window.history.replaceState(null, "", "/home");
    const fetch = mockFetch({ "POST /api/auth/logout": { status: 204 } });
    const { onSignedOut, user } = setup();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(fetch.mock.calls[0]![0]).toBe("/api/auth/logout");
    expect(fetch.mock.calls[0]![1]!.method).toBe("POST");
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe("/");
  });
});
