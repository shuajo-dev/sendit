import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ALL_GYMS } from "../../test/fakeLogSource";
import { Practice, PRACTICE_BANNER } from "./Practice";

const at = (path: string) => window.history.replaceState(null, "", path);

function setup(path = "/practice?gym=bhive", loadGyms = vi.fn(async () => ALL_GYMS)) {
  at(path);
  const fetch = vi.fn(async () => new Response(null, { status: 500 }));
  vi.stubGlobal("fetch", fetch);
  const user = userEvent.setup();
  const view = render(<Practice loadGyms={loadGyms} />);
  return { fetch, loadGyms, user, view };
}

/** Every localStorage write, whatever the key; and a spy proven to see device writes (see the control test). */
function spyStorage() {
  const proto = Object.getPrototypeOf(localStorage) as Storage;
  return { setItem: vi.spyOn(proto, "setItem"), removeItem: vi.spyOn(proto, "removeItem"), clear: vi.spyOn(proto, "clear") };
}

async function addProblem(user: ReturnType<typeof userEvent.setup>, grade: string) {
  await user.click(screen.getByRole("button", { name: "New problem" }));
  const sheet = await screen.findByRole("dialog", { name: "New problem" });
  await user.click(within(sheet).getByRole("button", { name: grade }));
  await user.click(within(sheet).getByRole("button", { name: `Add ${grade.toLowerCase()} problem` }));
  return screen.findByRole("article", { name: new RegExp(`^${grade}`) });
}

describe("Practice", () => {
  it("is the live screen at the chosen gym with the practice banner, empty, and no sync line", async () => {
    setup("/practice?gym=goodclimbs");
    expect(await screen.findByRole("heading", { level: 1, name: "Goodclimbs" })).toBeTruthy();
    expect(screen.getByText(PRACTICE_BANNER)).toBeTruthy();
    expect(PRACTICE_BANNER).toBe("Practice mode. Nothing is saved.");
    expect(screen.getByText("No problems yet. Add the first one below.")).toBeTruthy();
    expect(screen.queryByText("All saved")).toBeNull();
    expect(screen.queryByText(/waiting to save/)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Open projects" })).toBeNull();
  });

  it.each([["/practice"], ["/practice?gym=nowhere"]])("%s falls back to the first gym", async (path) => {
    setup(path);
    expect(await screen.findByRole("heading", { level: 1, name: ALL_GYMS[0]!.name })).toBeTruthy();
  });

  it("reads the gyms once, then never touches the network", async () => {
    const { fetch, loadGyms, user } = setup();
    await screen.findByRole("heading", { level: 1, name: "BHive" });
    const card = await addProblem(user, "Pink");
    await user.click(within(card).getByRole("button", { name: "Start" }));
    await user.click(within(card).getByRole("button", { name: "Fell" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    await user.click(within(card).getByRole("button", { name: "Start" }));
    await user.click(within(card).getByRole("button", { name: "Sent" }));
    await user.click(screen.getByRole("button", { name: "End session" }));
    await user.click(within(screen.getByRole("group", { name: "End this session?" })).getByRole("button", { name: "End session" }));
    await waitFor(() => expect(window.location.pathname).toBe("/home"));
    expect(loadGyms).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("writes nothing to localStorage across a full practice session", async () => {
    const spies = spyStorage();
    const { user } = setup();
    await screen.findByRole("heading", { level: 1, name: "BHive" });

    const pink = await addProblem(user, "Pink");
    await user.click(within(pink).getByRole("button", { name: "Start" }));
    await user.click(within(pink).getByRole("button", { name: "Fell" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    // Discard took the fall back off; start again and send. The fall is gone, so this is a flash.
    await user.click(within(pink).getByRole("button", { name: "Start" }));
    await user.click(within(pink).getByRole("button", { name: "Sent" }));
    expect(await within(pink).findByText("Flashed")).toBeTruthy();

    const blue = await addProblem(user, "Blue");
    await user.click(within(blue).getByRole("button", { name: "Start" }));
    expect(within(blue).getByText(/on wall/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "End session" }));
    await user.click(within(screen.getByRole("group", { name: "End this session?" })).getByRole("button", { name: "End session" }));
    await waitFor(() => expect(window.location.pathname).toBe("/home"));

    expect(spies.setItem).not.toHaveBeenCalled();
    expect(spies.removeItem).not.toHaveBeenCalled();
    expect(spies.clear).not.toHaveBeenCalled();
    expect(Object.keys(localStorage).filter((k) => k.startsWith("sendit_"))).toEqual([]);
  });

  it("control: the storage spy does see the signed-in screen's on-wall write", async () => {
    // Proves the spy above would catch a write: the device on-wall store goes through the same prototype.
    const spies = spyStorage();
    const { deviceStores } = await import("../../session/stores");
    deviceStores.onWall.start("s1", "p1", 1);
    expect(spies.setItem).toHaveBeenCalledWith("sendit_onwall", expect.any(String));
  });

  it("ending goes Home, and the back chevron goes Home", async () => {
    const { user } = setup();
    await screen.findByRole("heading", { level: 1, name: "BHive" });
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/home");
    await user.click(screen.getByRole("button", { name: "End session" }));
    await user.click(within(screen.getByRole("group", { name: "End this session?" })).getByRole("button", { name: "End session" }));
    await waitFor(() => expect(window.location.pathname).toBe("/home"));
  });

  it("a fresh mount starts empty", async () => {
    const { user, view } = setup();
    await screen.findByRole("heading", { level: 1, name: "BHive" });
    await addProblem(user, "Pink");
    view.unmount();
    setup();
    await screen.findByRole("heading", { level: 1, name: "BHive" });
    expect(screen.getByText("No problems yet. Add the first one below.")).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("shows a retry when the gyms can't load, and recovers", async () => {
    const loadGyms = vi.fn(async () => ALL_GYMS);
    loadGyms.mockRejectedValueOnce(new Error("offline"));
    const { user } = setup("/practice?gym=bhive", loadGyms);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't load the gyms/);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "BHive" })).toBeTruthy();
    expect(loadGyms).toHaveBeenCalledTimes(2);
  });
});
