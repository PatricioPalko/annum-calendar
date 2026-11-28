import { describe, expect, it } from "vitest";

import {
  createOrderCode,
  isValidOrderCode,
  toOrderFileName,
} from "@/helpers/order-code";

describe("createOrderCode (H-1)", () => {
  it.each([
    ["Ján", "Novák"],
    ["Mária Anna", "Kováčová-Horváthová"],
    ["李", "王"],
    ["Test".repeat(30), "Testovací".repeat(20)],
  ])("creates a valid code for %s %s", (firstName, lastName) => {
    const code = createOrderCode({ firstName, lastName, year: 2026, type: "memory", quantity: 200 });

    expect(isValidOrderCode(code)).toBe(true);
  });

  it("keeps the readable name parts", () => {
    const code = createOrderCode({ firstName: "Ján", lastName: "Novák", year: 2026, type: "basic", quantity: 1 });

    expect(code).toMatch(/^novak-jan-2026-b1-[a-z0-9]{4}$/);
  });
});

describe("toOrderFileName (H-1)", () => {
  it("keeps a valid order code unchanged", () => {
    expect(toOrderFileName("novak-jan-2026-b1-abcd")).toBe("novak-jan-2026-b1-abcd");
  });

  it.each([
    ["../../evil", "evil"],
    ['evil".zip\r\nX: 1', "evil-zip-x-1"],
    ["Novák Ján", "nov-k-j-n"],
    ["///", "objednavka"],
  ])("sanitizes %j", (input, expected) => {
    expect(toOrderFileName(input)).toBe(expected);
  });
});
