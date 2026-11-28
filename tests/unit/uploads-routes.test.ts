import { beforeEach, describe, expect, it, vi } from "vitest";

import { ORDER_CODE_PATTERN } from "@/helpers/order-code";

const mocks = await vi.hoisted(async () => {
  const { vi: hoistedVi } = await import("vitest");

  return {
    consumeRateLimit: hoistedVi.fn(),
    storedObjects: [] as Array<{ name: string; metadata: { size: number; mimetype: string } }>,
  };
});

// Placeholder for the Turnstile check; the siteverify call itself is stubbed.
process.env.TURNSTILE_SECRET_KEY = "vitest-turnstile-secret";

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: 7, error: null }),
    storage: {
      from: () => ({
        createSignedUploadUrl: async (path: string) => ({
          data: { path, token: `signed-${path}` },
          error: null,
        }),
        list: async () => ({ data: mocks.storedObjects, error: null }),
      }),
    },
  },
}));

vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  consumeRateLimit: mocks.consumeRateLimit,
}));

const { POST: sign } = await import("@/app/api/uploads/sign/route");
const { POST: finalize } = await import("@/app/api/uploads/finalize/route");

type SignedFile = {
  name: string;
  type: string;
  size: number;
  path: string;
  uploadPathToken: string;
};

type SignResponse = {
  orderNumber: number;
  orderCode: string;
  storageFolder: string;
  files: SignedFile[];
};

function post(handler: (request: Request) => Promise<Response>, url: string, body: unknown) {
  return handler(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.1" },
      body: JSON.stringify(body),
    }),
  );
}

async function signPhotos(): Promise<SignResponse> {
  const response = await post(sign, "https://www.annum.sk/api/uploads/sign", {
    firstName: "Test",
    lastName: "Testovací",
    type: "basic",
    quantity: 1,
    turnstileToken: "turnstile-token",
    files: Array.from({ length: 14 }, (_, index) => ({
      name: `photo-${index + 1}.jpg`,
      type: "image/jpeg",
      size: 1000,
    })),
  });

  expect(response.status).toBe(200);

  const signed = (await response.json()) as SignResponse;

  // Pretend the browser uploaded every signed file.
  mocks.storedObjects.splice(
    0,
    mocks.storedObjects.length,
    ...signed.files.map((file) => ({
      name: file.path.split("/").pop()!,
      metadata: { size: file.size, mimetype: file.type },
    })),
  );

  return signed;
}

function finalizeBody(signed: SignResponse, orderCode = signed.orderCode) {
  return {
    storageFolder: signed.storageFolder,
    orderNumber: signed.orderNumber,
    orderCode,
    photos: signed.files.map(({ name, type, size, path, uploadPathToken }) => ({
      name,
      type,
      size,
      path,
      uploadPathToken,
    })),
  };
}

beforeEach(() => {
  mocks.storedObjects.length = 0;
  mocks.consumeRateLimit.mockReset().mockResolvedValue({ ok: true, remaining: 9, retryAfterMs: 0 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ success: true })),
  );
});

describe("upload sign and finalize order code (H-1)", () => {
  it("signs an order code in the server format", async () => {
    const signed = await signPhotos();

    expect(signed.orderCode).toMatch(ORDER_CODE_PATTERN);
    expect(signed.orderCode).toMatch(/^testovaci-test-\d{4}-b1-[a-z0-9]{4}$/);
  });

  it("finalizes the upload with the order code the sign route created", async () => {
    const signed = await signPhotos();

    const response = await post(finalize, "https://www.annum.sk/api/uploads/finalize", finalizeBody(signed));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ orderCode: signed.orderCode });
  });

  it("rejects a different order code, even in a valid format", async () => {
    const signed = await signPhotos();

    const response = await post(
      finalize,
      "https://www.annum.sk/api/uploads/finalize",
      finalizeBody(signed, "podvrh-test-2026-b1-abcd"),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "Invalid finalize request: unverified upload" });
  });

  it("rejects an order code outside the server format", async () => {
    const signed = await signPhotos();

    const response = await post(
      finalize,
      "https://www.annum.sk/api/uploads/finalize",
      finalizeBody(signed, "../../evil"),
    );
    const json = (await response.json()) as { errors?: { fieldErrors?: Record<string, unknown> } };

    expect(response.status).toBe(400);
    expect(json.errors?.fieldErrors?.orderCode).toBeDefined();
  });
});
