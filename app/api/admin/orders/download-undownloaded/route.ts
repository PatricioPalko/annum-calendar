import JSZip from "jszip";
import { NextResponse } from "next/server";
import sharp from "sharp";

import { toOrderFileName } from "@/helpers/order-code";
import { OFFLINE_PAYMENT_STATUS } from "@/helpers/payment-method";
import { isAdminEmail, isAdminMutationOriginAllowed } from "@/lib/auth/admin";
import { buildOrderExportData } from "@/lib/order-export";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const BUCKET = "calendar-uploads";
// Converted photos stay in memory until the ZIP is streamed, so one export is
// capped (about three full orders); the rest follow on the next click.
const MAX_PHOTOS_PER_EXPORT = 150;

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

export async function GET(request: Request) {
  if (!isAdminMutationOriginAllowed(request)) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || !isAdminEmail(user.email)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { data: orders, error: ordersError } = await supabaseAdmin
    .from("orders")
    .select("*")
    .or(`payment_status.eq.paid,payment_status.eq.${OFFLINE_PAYMENT_STATUS}`)
    .is("downloaded_at", null)
    .neq("status", "completed")
    .order("created_at", { ascending: true });

  if (ordersError) {
    console.error("BULK_DOWNLOAD_ORDERS_ERROR:", ordersError);

    return NextResponse.json(
      { message: "Nepodarilo sa načítať objednávky." },
      { status: 500 },
    );
  }

  if (!orders || orders.length === 0) {
    return NextResponse.json(
      { message: "Nie sú žiadne zaplatené nestiahnuté objednávky." },
      { status: 404 },
    );
  }

  const zip = new JSZip();
  const successfullyExportedOrderIds: string[] = [];
  const skippedOrderIds: string[] = [];
  let exportedPhotoCount = 0;
  let remainingOrderCount = 0;

  for (const [orderIndex, order] of orders.entries()) {
    const photos = (order.photos ?? []) as UploadedPhoto[];

    if (
      successfullyExportedOrderIds.length > 0 &&
      exportedPhotoCount + photos.length > MAX_PHOTOS_PER_EXPORT
    ) {
      remainingOrderCount = orders.length - orderIndex;
      break;
    }

    let exportedFiles: Array<{ fileName: string; buffer: Buffer }>;
    let exportPhotos;

    try {
      // An order goes into the ZIP only with every photo: a partial export
      // marked as downloaded would hide the missing photos from the operator.
      const results = [];

      for (const [index, photo] of photos.entries()) {
        const fileName = getExportPhotoFileName(photo.name, index);

        const { data, error } = await supabaseAdmin.storage
          .from(BUCKET)
          .download(photo.path);

        if (error || !data) {
          throw new Error(`Photo ${index + 1} could not be downloaded.`);
        }

        const converted = await convertImageToJpg(await data.arrayBuffer());

        results.push({
          file: { fileName, buffer: converted.buffer },
          meta: {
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
            orientation:
              converted.width >= converted.height ? "landscape" : "portrait",

            processed: true,
          },
        });
      }

      exportedFiles = results.map((result) => result.file);
      exportPhotos = results.map((result) => result.meta);
    } catch (error) {
      console.error("BULK_DOWNLOAD_ORDER_SKIPPED:", {
        orderId: order.id,
        error,
      });
      skippedOrderIds.push(order.id);
      continue;
    }

    const orderFolder = zip.folder(
      toOrderFileName(order.order_code ?? order.id),
    );
    const photosFolder = orderFolder?.folder("photos");

    if (!orderFolder || !photosFolder) {
      skippedOrderIds.push(order.id);
      continue;
    }

    for (const file of exportedFiles) {
      // JPEGs don't compress further; storing them saves time and memory.
      photosFolder.file(file.fileName, file.buffer, { compression: "STORE" });
    }

    const exportData = buildOrderExportData(order, exportPhotos);

    orderFolder.file("order.json", JSON.stringify(exportData, null, 2));
    successfullyExportedOrderIds.push(order.id);
    exportedPhotoCount += photos.length;
  }

  if (successfullyExportedOrderIds.length === 0) {
    return NextResponse.json(
      {
        message: `Nepodarilo sa pripraviť žiadnu objednávku na export. Objednávky s chýbajúcimi alebo poškodenými fotkami: ${skippedOrderIds.length}. Skúste ich stiahnuť jednotlivo.`,
      },
      { status: 500 },
    );
  }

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
    .in("id", successfullyExportedOrderIds);

  if (updateError) {
    console.error("BULK_MARK_AS_DOWNLOADED_ERROR:", updateError);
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
      "Content-Disposition": `attachment; filename="zaplatene-nestiahnute-objednavky.zip"`,
      // Counts only, read by the admin button to report the result.
      "X-Export-Exported": String(successfullyExportedOrderIds.length),
      "X-Export-Skipped": String(skippedOrderIds.length),
      "X-Export-Remaining": String(remainingOrderCount),
    },
  });
}
