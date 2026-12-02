import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Grade } from "../../shared/types";
import { HoldChip } from "./HoldChip";

const grade = (over: Partial<Grade>): Grade => ({
  id: "g", gymId: "gym", label: "", sortOrder: null, colorKey: null, vMin: null, vMax: null, ...over,
});

describe("HoldChip", () => {
  it("colour scale: tag colour labelled with the grade", () => {
    render(<HoldChip grade={grade({ label: "Blue", colorKey: "blue", sortOrder: 5 })} scaleKind="color" />);
    const chip = screen.getByRole("img", { name: "Blue" });
    expect(chip.getAttribute("data-color")).toBe("blue");
  });

  it("colour scale: orange is labelled Wildcard", () => {
    render(<HoldChip grade={grade({ label: "Orange", colorKey: "orange" })} scaleKind="color" />);
    expect(screen.getByRole("img", { name: "Wildcard" })).toBeTruthy();
  });

  it("V scale: neutral hold with a visible V label", () => {
    render(<HoldChip grade={grade({ label: "V4", sortOrder: 4, vMin: 4, vMax: 4 })} scaleKind="v" />);
    const chip = screen.getByRole("img", { name: "V4" });
    expect(chip.textContent).toBe("V4");
  });

  it("slices: 8-slice pie labelled N of 8", () => {
    render(<HoldChip grade={grade({ label: "5", sortOrder: 5 })} scaleKind="slices" />);
    const chip = screen.getByRole("img", { name: "5 of 8" });
    expect(chip.querySelectorAll("[data-filled='true']")).toHaveLength(5);
    expect(chip.querySelectorAll("[data-filled='false']")).toHaveLength(3);
  });

  describe("visible label (colour is never the only carrier)", () => {
    const blue = grade({ label: "Blue", colorKey: "blue", sortOrder: 5 });
    const v4 = grade({ label: "V4", sortOrder: 4 });
    const five = grade({ label: "5", sortOrder: 5 });

    it.each([
      ["color", blue, "Blue"],
      ["v", v4, "V4"],
      ["slices", five, "5 of 8"],
    ] as const)("%s: shows the grade as text by default, announced once", (scaleKind, g, text) => {
      const { container } = render(<HoldChip grade={g} scaleKind={scaleKind} />);
      expect(container.textContent).toContain(text);
      // One accessible name (the img); the visible text is not announced again.
      expect(screen.getByRole("img", { name: text })).toBeTruthy();
      for (const el of screen.getAllByText(text)) expect(el.closest("[aria-hidden='true']")).not.toBeNull();
    });

    it.each([
      ["color", blue, "Blue"],
      ["slices", five, "5 of 8"],
    ] as const)("%s: label='adjacent' hides the text but keeps the accessible name", (scaleKind, g, text) => {
      const { container } = render(<HoldChip grade={g} scaleKind={scaleKind} label="adjacent" />);
      expect(container.textContent).not.toContain(text);
      expect(screen.getByRole("img", { name: text })).toBeTruthy();
    });
  });

  it("accepts a size", () => {
    render(<HoldChip grade={grade({ label: "Teal", colorKey: "teal" })} scaleKind="color" size="lg" />);
    expect(screen.getByRole("img", { name: "Teal" }).getAttribute("data-size")).toBe("lg");
  });
});
