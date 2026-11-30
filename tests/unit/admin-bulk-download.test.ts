import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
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

const { GET } = await import("@/app/api/admin/orders/download-undownloaded/route");

let syntheticJpeg: Uint8Array;

beforeAll(async () => {
  // Synthetic 8×8 image; never real customer photos.
  syntheticJpeg = new Uint8Array(
    await sharp({ create: { width: 8, height: 8, channels: 3, background: "#FC5A61" } })
      .jpeg()
      .toBuffer(),
  );
});

function addOrder(id: string, photoCount: number, options: { missingPhoto?: boolean; createdAt?: string } = {}) {
  const photos = Array.from({ length: photoCount }, (_, index) => ({
    name: `photo-${index + 1}.jpg`,
    type: "image/jpeg",
    size: syntheticJpeg.length,
    path: `orders/2026-${id}/${index + 1}-photo.jpg`,
  }));

  photos.forEach((photo, index) => {
    if (!(options.missingPhoto && index === 0)) {
      mocks.supabase.storageObjects.set(photo.path, syntheticJpeg);
    }
  });

  mocks.supabase.tables.orders!.push({
    id,
    created_at: options.createdAt ?? `2026-11-0${mocks.supabase.tables.orders!.length + 1}T10:00:00.000Z`,
    order_code: `test-${id}-2026-b1-abcd`,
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

function bulkDownload() {
  return GET(
    new Request("https://www.annum.sk/api/admin/orders/download-undownloaded", {
      headers: { origin: "https://www.annum.sk" },
    }),
  );
}

function downloadedIds() {
  return mocks.supabase.tables.orders!.filter((order) => order.downloaded_at).map((order) => order.id);
}

beforeEach(() => {
  process.env.ADMIN_EMAILS = "admin@example.com";
  process.env.NEXT_PUBLIC_APP_URL = "https://www.annum.sk";
  mocks.supabase.reset();
});

describe("admin bulk download (M-4)", () => {
  it("skips an order with a missing photo and leaves it undownloaded", async () => {
    addOrder("001", 14);
    addOrder("002", 14, { missingPhoto: true });
    addOrder("003", 14);

    const response = await bulkDownload();

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Export-Exported")).toBe("2");
    expect(response.headers.get("X-Export-Skipped")).toBe("1");
    expect(response.headers.get("X-Export-Remaining")).toBe("0");
    expect(downloadedIds()).toEqual(["001", "003"]);

    const zip = await JSZip.loadAsync(await response.arrayBuffer());
    const folders = Object.keys(zip.files).filter((name) => name.endsWith("order.json"));

    expect(folders).toEqual(["test-001-2026-b1-abcd/order.json", "test-003-2026-b1-abcd/order.json"]);
    expect(zip.folder("test-001-2026-b1-abcd/photos")!.filter(() => true)).toHaveLength(14);
  });

  it("caps one ZIP at 150 photos and leaves the rest for the next export", async () => {
    addOrder("001", 52);
    addOrder("002", 52);
    addOrder("003", 52);

    const response = await bulkDownload();

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Export-Exported")).toBe("2");
    expect(response.headers.get("X-Export-Remaining")).toBe("1");
    expect(downloadedIds()).toEqual(["001", "002"]);

    const next = await bulkDownload();

    expect(next.headers.get("X-Export-Exported")).toBe("1");
    expect(next.headers.get("X-Export-Remaining")).toBe("0");
    expect(downloadedIds()).toEqual(["001", "002", "003"]);
  });

  it("reports an error and marks nothing when no order is complete", async () => {
    addOrder("001", 14, { missingPhoto: true });

    const response = await bulkDownload();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      message:
        "Nepodarilo sa pripraviť žiadnu objednávku na export. Objednávky s chýbajúcimi alebo poškodenými fotkami: 1. Skúste ich stiahnuť jednotlivo.",
    });
    expect(downloadedIds()).toEqual([]);
  });
});
