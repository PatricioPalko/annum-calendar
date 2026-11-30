import JSZip from "jszip";
import { NextResponse } from "next/server";
import sharp from "sharp";

import { toOrderFileName } from "@/helpers/order-code";
import { isFulfillablePaymentStatus } from "@/helpers/payment-method";
import { isAdminEmail, isAdminMutationOriginAllowed } from "@/lib/auth/admin";
import { buildOrderExportData } from "@/lib/order-export";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const BUCKET = "calendar-uploads";
const CONVERT_CONCURRENCY = 3;

type RouteParams = {
  params: Promise<{
    orderId: string;
  }>;
};

type UploadedPhoto = {
  name: string;
  type: string;
  size: number;
  path: string;
};

function getExportPhotoFileName(originalName: string, index: number) {
  const safeBaseName = originalName
    .replace(/\.[^/.]+$/, "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();

  return `${String(index + 1).padStart(3, "0")}-${safeBaseName}.jpg`;
}

async function convertImageToJpg(input: ArrayBuffer) {
  const outputBuffer = await sharp(Buffer.from(input), {
    failOn: "none",
    limitInputPixels: 80_000_000,
  })
    .rotate()
    .flatten({ background: "#ffffff" })
    .toColorspace("srgb")
    .jpeg({
      quality: 95,
      progressive: false,
      mozjpeg: true,
    })
    .toBuffer();

  const metadata = await sharp(outputBuffer).metadata();

  return {
    buffer: outputBuffer,
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
  };
}

async function mapWithConcurrencyLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
) {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  const workers = Array.from({ length: Math.max(1, limit) }, async () => {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;

      if (current >= items.length) {
        return;
      }

      results[current] = await mapper(items[current]!, current);
    }
  });

  await Promise.all(workers);

  return results;
}

export async function GET(request: Request, { params }: RouteParams) {
  if (!isAdminMutationOriginAllowed(request)) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }

  const { orderId } = await params;

  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || !isAdminEmail(user.email)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();

  if (orderError || !order) {
    return NextResponse.json(
      { message: "Objednávka neexistuje." },
      { status: 404 },
    );
  }

  if (!isFulfillablePaymentStatus(order.payment_status)) {
    return NextResponse.json(
      { message: "Objednávka ešte nie je zaplatená." },
      { status: 403 },
    );
  }

  const photos = (order.photos ?? []) as UploadedPhoto[];
  const fileName = toOrderFileName(order.order_code ?? order.id);

  const zip = new JSZip();
  const photosFolder = zip.folder("photos");

  if (!photosFolder) {
    return NextResponse.json(
      { message: "Nepodarilo sa vytvoriť ZIP." },
      { status: 500 },
    );
  }

  const failedPhotoNumbers: number[] = [];

  const exportedPhotos = await mapWithConcurrencyLimit(
    photos,
    CONVERT_CONCURRENCY,
    async (photo, index) => {
      const fileName = getExportPhotoFileName(photo.name, index);

      const { data, error } = await supabaseAdmin.storage
        .from(BUCKET)
        .download(photo.path);

      let converted: Awaited<ReturnType<typeof convertImageToJpg>>;

      try {
        if (error || !data) {
          throw error ?? new Error("Empty download");
        }

        converted = await convertImageToJpg(await data.arrayBuffer());
      } catch (photoError) {
        console.error("ADMIN_DOWNLOAD_PHOTO_ERROR:", {
          orderId: order.id,
          photoNumber: index + 1,
          error: photoError,
        });
        failedPhotoNumbers.push(index + 1);
        return null;
      }

      photosFolder.file(fileName, converted.buffer);

      const orientation =
        converted.width >= converted.height ? "landscape" : "portrait";

      return {
        index: index + 1,
        name: photo.name,
        path: photo.path,
        originalType: photo.type,
        originalSize: photo.size,

        type: "image/jpeg",
        size: converted.buffer.length,
        fileName,
        localPath: `./photos/${fileName}`,

        width: converted.width,
        height: converted.height,
        orientation,

        processed: true,
      };
    },
  );

  // Never hand out (and mark as downloaded) an order with photos missing.
  if (failedPhotoNumbers.length > 0) {
    const numbers = failedPhotoNumbers.sort((a, b) => a - b).join(", ");

    return NextResponse.json(
      {
        message: `Podklady sa nepodarilo pripraviť: ${failedPhotoNumbers.length === 1 ? "fotka" : "fotky"} č. ${numbers} z ${photos.length} ${failedPhotoNumbers.length === 1 ? "chýba" : "chýbajú"} v úložisku alebo ${failedPhotoNumbers.length === 1 ? "je poškodená" : "sú poškodené"}. Objednávka ostáva nestiahnutá.`,
      },
      { status: 422 },
    );
  }

  const exportPhotos = exportedPhotos.filter(
    (photo): photo is NonNullable<typeof photo> => photo !== null,
  );

  const exportData = buildOrderExportData(order, exportPhotos);

  zip.file("order.json", JSON.stringify(exportData, null, 2));

  const zipStream = zip.generateInternalStream({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });

  const { error: updateError } = await supabaseAdmin
    .from("orders")
    .update({
      downloaded_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  if (updateError) {
    console.error("MARK_AS_DOWNLOADED_ERROR:", updateError);
  }

  // Streamed so the ZIP is not subject to Vercel's 4.5 MB buffered response limit.
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      zipStream
        .on("data", (chunk) => controller.enqueue(chunk))
        .on("error", (error) => controller.error(error))
        .on("end", () => controller.close())
        .resume();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}.zip"`,
    },
  });
}
