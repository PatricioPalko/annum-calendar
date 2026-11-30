import { describe, expect, it } from "vitest";

import {
  getOrderSubmitErrorMessage,
  ORDER_SUBMIT_MESSAGES,
  OrderSubmitError,
} from "@/helpers/order-submit-error";

describe("getOrderSubmitErrorMessage (M-2)", () => {
  it("explains a lost connection", () => {
    expect(getOrderSubmitErrorMessage(new TypeError("Failed to fetch"))).toBe(ORDER_SUBMIT_MESSAGES.network);
  });

  it.each(["sign", "finalize", "order"] as const)("asks to wait after a 429 from %s", (step) => {
    expect(getOrderSubmitErrorMessage(new OrderSubmitError("x", step, { status: 429 }))).toBe(
      ORDER_SUBMIT_MESSAGES.rateLimited,
    );
  });

  it("asks to repeat the robot check", () => {
    expect(getOrderSubmitErrorMessage(new OrderSubmitError("x", "verification", { status: 400 }))).toBe(
      ORDER_SUBMIT_MESSAGES.verification,
    );
  });

  it("tells that uploaded photos are kept for the retry", () => {
    expect(getOrderSubmitErrorMessage(new OrderSubmitError("x", "upload"))).toBe(ORDER_SUBMIT_MESSAGES.upload);
  });

  it("names the fields the server rejected", () => {
    expect(
      getOrderSubmitErrorMessage(new OrderSubmitError("x", "order", { status: 400, fields: ["phone", "email"] })),
    ).toBe(
      "Niektoré údaje sa nepodarilo overiť: telefónne číslo, e-mail. Opravte ich prosím a objednávku odošlite znova.",
    );
  });

  it("asks to resend when the photos could not be verified", () => {
    expect(
      getOrderSubmitErrorMessage(new OrderSubmitError("x", "order", { status: 400, fields: ["photos"] })),
    ).toBe(ORDER_SUBMIT_MESSAGES.photos);
    expect(getOrderSubmitErrorMessage(new OrderSubmitError("x", "finalize", { status: 400 }))).toBe(
      ORDER_SUBMIT_MESSAGES.photos,
    );
  });

  it("points to the contact e-mail on server errors", () => {
    const message = getOrderSubmitErrorMessage(new OrderSubmitError("x", "order", { status: 500 }));

    expect(message).toBe(ORDER_SUBMIT_MESSAGES.server);
    expect(message).toContain("info@annum.sk");
  });

  it("falls back to the generic message", () => {
    expect(getOrderSubmitErrorMessage(new Error("unexpected"))).toBe(ORDER_SUBMIT_MESSAGES.generic);
  });
});
