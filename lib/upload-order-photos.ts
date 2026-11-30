import type { OrderableCalendarTypes } from "@/app/types/types";
import { OrderSubmitError } from "@/helpers/order-submit-error";
import { supabaseBrowser } from "@/lib/supabase/browser";

const BUCKET = "calendar-uploads";

// A few parallel uploads keep slow mobile connections from timing out, while
// still finishing much faster than one at a time.
const UPLOAD_CONCURRENCY = 3;
const UPLOAD_ATTEMPTS = 3;
const UPLOAD_RETRY_DELAY_MS = 1000;
// A reused upload must leave enough time to finalize before the per-file
// tokens from /api/uploads/sign expire.
const SESSION_REUSE_MARGIN_MS = 5 * 60 * 1000;

type SignedUploadFile = {
  name: string;
  type: string;
  size: number;
  path: string;
  token: string;
  uploadPathToken: string;
};

type SignUploadsResponse = {
  orderNumber: number;
  orderCode: string;
  storageFolder: string;
  expiresAt: number;
  files: SignedUploadFile[];
};

export type UploadedPhoto = {
  name: string;
  type: string;
  size: number;
  path: string;
  uploadPathToken: string;
};

export type FinalizedUploadedPhoto = {
  name: string;
  type: string;
  size: number;
  path: string;
};

/**
 * Photos signed and uploaded for one submit attempt. Kept by the order form
 * so a retry (e.g. after a dropped connection or a rejected order) uploads
 * only the photos that are still missing, under the same order number.
 */
export type OrderPhotoUploadSession = {
  identity: string;
  files: File[];
  signed: SignUploadsResponse;
  uploaded: Array<UploadedPhoto | undefined>;
};

export type OrderPhotoUploadProgress = {
  uploaded: number;
  total: number;
};

type UploadOrderPhotosParams = {
  firstName: string;
  lastName: string;
  type: OrderableCalendarTypes;
  quantity: number;
  files: File[];
  turnstileToken: string;
  /** Holds the upload between submit attempts (a React ref works). */
  session: { current: OrderPhotoUploadSession | null };
  onProgress?: (progress: OrderPhotoUploadProgress) => void;
};

type UploadOrderPhotosResult = {
  orderNumber: number;
  orderCode: string;
  storageFolder: string;
  photos: FinalizedUploadedPhoto[];
  finalizeToken: string;
};

type FinalizeUploadsResponse = {
  storageFolder: string;
  photos: FinalizedUploadedPhoto[];
  finalizeToken: string;
  expiresAt: number;
};

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The order code is built from these, so a change needs a new upload. */
function getSessionIdentity(params: {
  firstName: string;
  lastName: string;
  type: OrderableCalendarTypes;
  quantity: number;
}) {
  return JSON.stringify([
    params.firstName,
    params.lastName,
    params.type,
    params.quantity,
  ]);
}

function canReuseSession(
  session: OrderPhotoUploadSession,
  identity: string,
  files: File[],
) {
  return (
    session.identity === identity &&
    session.files.length === files.length &&
    session.files.every((file, index) => file === files[index]) &&
    session.signed.expiresAt * 1000 - Date.now() > SESSION_REUSE_MARGIN_MS
  );
}

async function signUploads(params: {
  firstName: string;
  lastName: string;
  type: OrderableCalendarTypes;
  quantity: number;
  files: File[];
  turnstileToken: string;
}): Promise<SignUploadsResponse> {
  const response = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      firstName: params.firstName,
      lastName: params.lastName,
      type: params.type,
      quantity: params.quantity,
      turnstileToken: params.turnstileToken,
      files: params.files.map((file) => ({
        name: file.name,
        type: file.type,
        size: file.size,
      })),
    }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      errors?: unknown;
    } | null;
    console.error("SIGN_UPLOADS_ERROR:", response.status);

    // A 400 without field errors is the failed Turnstile check.
    const isVerificationError = response.status === 400 && !body?.errors;

    throw new OrderSubmitError(
      "Nepodarilo sa pripraviť upload fotiek.",
      isVerificationError ? "verification" : "sign",
      { status: response.status },
    );
  }

  return (await response.json()) as SignUploadsResponse;
}

/**
 * Storage rejects a second upload to the same path. That only happens when an
 * earlier attempt stored the file but its response was lost, so it counts as
 * uploaded; /api/uploads/finalize still checks the object exists.
 */
function isAlreadyUploadedError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const status = "status" in error ? error.status : undefined;
  const statusCode = "statusCode" in error ? error.statusCode : undefined;

  return status === 409 || String(statusCode) === "409";
}

async function uploadPhotoWithRetry(signedFile: SignedUploadFile, file: File) {
  for (let attempt = 1; ; attempt++) {
    const { error } = await supabaseBrowser.storage
      .from(BUCKET)
      .uploadToSignedUrl(signedFile.path, signedFile.token, file, {
        contentType: file.type,
      });

    if (!error || isAlreadyUploadedError(error)) {
      return;
    }

    if (attempt >= UPLOAD_ATTEMPTS) {
      throw error;
    }

    await wait(UPLOAD_RETRY_DELAY_MS * attempt);
  }
}

/** Uploads every photo the session has not uploaded yet. */
async function uploadMissingPhotos(
  session: OrderPhotoUploadSession,
  onProgress?: (progress: OrderPhotoUploadProgress) => void,
) {
  const total = session.files.length;
  const countUploaded = () => session.uploaded.filter(Boolean).length;
  const pending = session.files
    .map((_, index) => index)
    .filter((index) => !session.uploaded[index]);
  let failedCount = 0;

  onProgress?.({ uploaded: countUploaded(), total });

  const worker = async () => {
    for (
      let index = pending.shift();
      index !== undefined;
      index = pending.shift()
    ) {
      const file = session.files[index];
      const signedFile = session.signed.files[index];

      if (!file || !signedFile) {
        failedCount += 1;
        continue;
      }

      try {
        await uploadPhotoWithRetry(signedFile, file);
      } catch (error) {
        // Keep uploading the rest, so a retry has less left to do.
        console.error("PHOTO_UPLOAD_ERROR:", { index, error });
        failedCount += 1;
        continue;
      }

      session.uploaded[index] = {
        name: file.name,
        type: file.type,
        size: file.size,
        path: signedFile.path,
        uploadPathToken: signedFile.uploadPathToken,
      };
      onProgress?.({ uploaded: countUploaded(), total });
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(UPLOAD_CONCURRENCY, pending.length) },
      worker,
    ),
  );

  if (failedCount > 0) {
    throw new OrderSubmitError(
      `Nepodarilo sa nahrať ${failedCount} z ${total} fotiek.`,
      "upload",
    );
  }
}

export async function uploadOrderPhotos({
  firstName,
  lastName,
  files,
  type,
  quantity,
  turnstileToken,
  session: sessionRef,
  onProgress,
}: UploadOrderPhotosParams): Promise<UploadOrderPhotosResult> {
  const identity = getSessionIdentity({ firstName, lastName, type, quantity });
  let session = sessionRef.current;

  if (!session || !canReuseSession(session, identity, files)) {
    const signed = await signUploads({
      firstName,
      lastName,
      type,
      quantity,
      files,
      turnstileToken,
    });

    session = {
      identity,
      files: [...files],
      signed,
      uploaded: files.map(() => undefined),
    };
    sessionRef.current = session;
  }

  await uploadMissingPhotos(session, onProgress);

  let finalized: FinalizeUploadsResponse;

  try {
    finalized = await finalizeUploadedPhotos({
      storageFolder: session.signed.storageFolder,
      orderNumber: session.signed.orderNumber,
      orderCode: session.signed.orderCode,
      photos: session.uploaded.filter(
        (photo): photo is UploadedPhoto => photo !== undefined,
      ),
    });
  } catch (error) {
    // The server rejected this upload (e.g. a photo is missing in storage), so
    // reusing it would fail again; the next attempt starts a fresh upload.
    if (error instanceof OrderSubmitError && error.status === 400) {
      sessionRef.current = null;
    }

    throw error;
  }

  return {
    orderNumber: session.signed.orderNumber,
    orderCode: session.signed.orderCode,
    storageFolder: finalized.storageFolder,
    photos: finalized.photos,
    finalizeToken: finalized.finalizeToken,
  };
}

export async function finalizeUploadedPhotos(params: {
  storageFolder: string;
  orderNumber: number;
  orderCode: string;
  photos: UploadedPhoto[];
}): Promise<FinalizeUploadsResponse> {
  const response = await fetch("/api/uploads/finalize", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      storageFolder: params.storageFolder,
      orderNumber: params.orderNumber,
      orderCode: params.orderCode,
      photos: params.photos,
    }),
  });

  if (!response.ok) {
    console.error("FINALIZE_UPLOADS_ERROR:", response.status);

    throw new OrderSubmitError(
      "Nepodarilo sa overiť fotky po nahratí.",
      "finalize",
      { status: response.status },
    );
  }

  return (await response.json()) as FinalizeUploadsResponse;
}
