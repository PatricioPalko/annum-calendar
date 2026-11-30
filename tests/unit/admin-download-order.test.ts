import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const mocks = await vi.hoisted(async () => {
  const { createFakeSupabase } = await import("./helpers/fake-supabase");

  return { supabase: createFakeSupabase() };
});

vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: mocks.supabase.client }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { email: "admin@example.com" } }, error: null }),
    },
  }),
}));

const { GET } = await import("@/app/api/admin/orders/[orderId]/download/route");

let syntheticJpeg: Uint8Array;

beforeAll(async () => {
  // Synthetic 8×8 image; never real customer photos.
  syntheticJpeg = new Uint8Array(
    await sharp({ create: { width: 8, height: 8, channels: 3, background: "#3E0F28" } })
      .jpeg()
      .toBuffer(),
  );
});

function addOrder(missingPhotoNumbers: number[] = []) {
  const photos = Array.from({ length: 14 }, (_, index) => ({
    name: `photo-${index + 1}.jpg`,
    type: "image/jpeg",
    size: syntheticJpeg.length,
    path: `orders/2026-001/${index + 1}-photo.jpg`,
  }));

  photos.forEach((photo, index) => {
    if (!missingPhotoNumbers.includes(index + 1)) {
      mocks.supabase.storageObjects.set(photo.path, syntheticJpeg);
    }
  });

  mocks.supabase.tables.orders!.push({
    id: "order-1",
    created_at: "2026-11-01T10:00:00.000Z",
    order_code: "test-testovaci-2026-b1-abcd",
    payment_status: "offline",
    payment_method: "cash",
    status: "new",
    downloaded_at: null,
    first_name: "Test",
    last_name: "Testovací",
    email: "test@example.com",
    calendar_type: "basic",
    quantity: 1,
    photos,
  });
}

function download() {
  return GET(
    new Request("https://www.annum.sk/api/admin/orders/order-1/download", {
      headers: { origin: "https://www.annum.sk" },
    }),
    { params: Promise.resolve({ orderId: "order-1" }) },
  );
}

beforeEach(() => {
  process.env.ADMIN_EMAILS = "admin@example.com";
  process.env.NEXT_PUBLIC_APP_URL = "https://www.annum.sk";
  mocks.supabase.reset();
});

describe("admin order download with missing photos", () => {
  it("names the missing photos and leaves the order undownloaded", async () => {
    addOrder([3, 9]);

    const response = await download();

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      message:
        "Podklady sa nepodarilo pripraviť: fotky č. 3, 9 z 14 chýbajú v úložisku alebo sú poškodené. Objednávka ostáva nestiahnutá.",
    });
    expect(mocks.supabase.tables.orders![0]!.downloaded_at).toBeNull();
  });

  it("uses the singular for one missing photo", async () => {
    addOrder([5]);

    const response = await download();

    expect(await response.json()).toEqual({
      message:
        "Podklady sa nepodarilo pripraviť: fotka č. 5 z 14 chýba v úložisku alebo je poškodená. Objednávka ostáva nestiahnutá.",
    });
  });

  it("streams the ZIP and marks the order downloaded when every photo exists", async () => {
    addOrder();

    const response = await download();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="test-testovaci-2026-b1-abcd.zip"',
    );
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
    expect(mocks.supabase.tables.orders![0]!.downloaded_at).not.toBeNull();
  });
});
