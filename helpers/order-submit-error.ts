import { OPERATOR } from "@/lib/legal";

/** Where submitting the order failed. */
export type OrderSubmitStep =
  "sign" | "verification" | "upload" | "finalize" | "order";

export class OrderSubmitError extends Error {
  readonly step: OrderSubmitStep;
  readonly status?: number;
  /** Field names the server rejected (`errors.fieldErrors` keys). */
  readonly fields: string[];

  constructor(
    message: string,
    step: OrderSubmitStep,
    options: { status?: number; fields?: string[] } = {},
  ) {
    super(message);
    this.name = "OrderSubmitError";
    this.step = step;
    this.status = options.status;
    this.fields = options.fields ?? [];
  }
}

export const ORDER_SUBMIT_MESSAGES = {
  network:
    "Nepodarilo sa spojiť so serverom. Skontrolujte pripojenie na internet a objednávku odošlite znova.",
  rateLimited:
    "Príliš veľa pokusov za krátky čas. Počkajte prosím niekoľko minút a objednávku odošlite znova. Vyplnené údaje zostanú vo formulári.",
  verification:
    "Overenie, že nie ste robot, zlyhalo. Potvrďte ho prosím znova a objednávku odošlite.",
  upload:
    "Niektoré fotky sa nepodarilo nahrať. Skontrolujte pripojenie na internet a objednávku odošlite znova. Už nahraté fotky sa nebudú nahrávať znova.",
  photos:
    "Nahraté fotky sa nepodarilo overiť. Objednávku prosím odošlite znova.",
  server: `Na našej strane nastala chyba. Skúste to prosím o chvíľu znova. Ak problém pretrváva, napíšte nám na ${OPERATOR.email}.`,
  generic: `Objednávku sa nepodarilo odoslať. Skúste to prosím znova alebo nám napíšte na ${OPERATOR.email}.`,
} as const;

// Server fields that mean the uploaded photos could not be verified.
const PHOTO_FIELDS = new Set([
  "photos",
  "orderNumber",
  "orderCode",
  "storageFolder",
  "finalizeToken",
]);

const FIELD_LABELS: Record<string, string> = {
  firstName: "meno",
  lastName: "priezvisko",
  email: "e-mail",
  phone: "telefónne číslo",
  note: "poznámka",
  type: "typ kalendára",
  quantity: "počet kusov",
  birthdays: "narodeniny",
  namedays: "meniny",
  dedications: "venovanie",
  paymentMethod: "spôsob platby",
  discountCode: "zľavový kód",
};

function isNetworkError(error: unknown) {
  // fetch() rejects with a TypeError when the request never got a response.
  return error instanceof TypeError;
}

/** Actionable Slovak message for a failed order submit (UX-2). */
export function getOrderSubmitErrorMessage(error: unknown): string {
  if (isNetworkError(error)) {
    return ORDER_SUBMIT_MESSAGES.network;
  }

  if (!(error instanceof OrderSubmitError)) {
    return ORDER_SUBMIT_MESSAGES.generic;
  }

  if (error.status === 429) {
    return ORDER_SUBMIT_MESSAGES.rateLimited;
  }

  if (error.step === "verification") {
    return ORDER_SUBMIT_MESSAGES.verification;
  }

  if (error.step === "upload") {
    return ORDER_SUBMIT_MESSAGES.upload;
  }

  if (error.status !== undefined && error.status >= 500) {
    return ORDER_SUBMIT_MESSAGES.server;
  }

  if (error.step === "finalize") {
    return ORDER_SUBMIT_MESSAGES.photos;
  }

  if (error.step === "order" && error.fields.length > 0) {
    if (error.fields.some((field) => PHOTO_FIELDS.has(field))) {
      return ORDER_SUBMIT_MESSAGES.photos;
    }

    const labels = [
      ...new Set(error.fields.map((field) => FIELD_LABELS[field] ?? field)),
    ];

    return `Niektoré údaje sa nepodarilo overiť: ${labels.join(", ")}. Opravte ich prosím a objednávku odošlite znova.`;
  }

  return ORDER_SUBMIT_MESSAGES.generic;
}
