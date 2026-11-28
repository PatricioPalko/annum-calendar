"use client";

import { useEffect, useRef, useState } from "react";

// Previews only need to fill a small grid tile. Decoding up to 52 full
// phone photos at once can exhaust memory on mobile browsers, so each file is
// decoded once, drawn into a small JPEG and released.
const THUMBNAIL_MIN_EDGE_PX = 320;
const THUMBNAIL_JPEG_QUALITY = 0.7;

async function createThumbnailUrl(file: File): Promise<string | null> {
  const sourceUrl = URL.createObjectURL(file);
  const image = document.createElement("img");

  try {
    image.src = sourceUrl;
    await image.decode();

    const scale = Math.min(
      1,
      THUMBNAIL_MIN_EDGE_PX / Math.min(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

    const context = canvas.getContext("2d");

    if (!context) {
      return null;
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", THUMBNAIL_JPEG_QUALITY);
    });

    canvas.width = 0;
    canvas.height = 0;

    return blob ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  } finally {
    image.removeAttribute("src");
    URL.revokeObjectURL(sourceUrl);
  }
}

/**
 * Small preview URLs for image files, generated one at a time. A file maps to
 * `null` when its preview could not be created, and is missing while pending.
 */
export function useImageThumbnails(files: File[]) {
  const cacheRef = useRef(new Map<File, string | null>());
  const [thumbnails, setThumbnails] = useState<
    ReadonlyMap<File, string | null>
  >(() => new Map());

  useEffect(() => {
    const cache = cacheRef.current;
    const current = new Set(files);
    let cancelled = false;

    for (const [file, url] of cache) {
      if (!current.has(file)) {
        if (url) {
          URL.revokeObjectURL(url);
        }

        cache.delete(file);
      }
    }

    void (async () => {
      for (const file of files) {
        if (cancelled) {
          return;
        }

        if (cache.has(file)) {
          continue;
        }

        const url = await createThumbnailUrl(file);

        if (cancelled) {
          if (url) {
            URL.revokeObjectURL(url);
          }

          return;
        }

        cache.set(file, url);
        setThumbnails(new Map(cache));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [files]);

  useEffect(() => {
    const cache = cacheRef.current;

    return () => {
      for (const url of cache.values()) {
        if (url) {
          URL.revokeObjectURL(url);
        }
      }

      cache.clear();
    };
  }, []);

  return thumbnails;
}
