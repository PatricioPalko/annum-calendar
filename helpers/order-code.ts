import { randomInt } from "node:crypto";

const calendarTypeCodes = {
  basic: "b",
  premium: "p",
  memory: "m",
  business: "u",
} as const;

type CalendarType = keyof typeof calendarTypeCodes;

const MAX_ORDER_CODE_NAME_PART_LENGTH = 40;

/**
 * Every order code the server creates matches this (two name parts of at
 * most 40 characters, year, variant and suffix stay well below 120).
 * Codes end up in file names, ZIP folders and email subjects, so anything
 * else is rejected at the API boundary.
 */
export const ORDER_CODE_PATTERN = /^[a-z0-9-]{1,120}$/;

export function isValidOrderCode(value: string) {
  return ORDER_CODE_PATTERN.test(value);
}

/**
 * File and folder name for an order in admin downloads. Order codes are
 * validated on input; this also covers rows stored before that check.
 */
export function toOrderFileName(value: string) {
  const safe = value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);

  return safe || "objednavka";
}

function normalizeOrderCodePart(value: string) {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, MAX_ORDER_CODE_NAME_PART_LENGTH)
    .replace(/-$/, "");
}

function createRandomOrderSuffix(length = 4) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

  return Array.from({ length }, () => {
    return alphabet[randomInt(alphabet.length)];
  }).join("");
}

export function createOrderCode({
  firstName,
  lastName,
  year,
  type,
  quantity,
}: {
  firstName: string;
  lastName: string;
  year: number;
  type: CalendarType;
  quantity: number;
}) {
  const safeFirstName = normalizeOrderCodePart(firstName);
  const safeLastName = normalizeOrderCodePart(lastName);

  const typeCode = calendarTypeCodes[type];
  const variantCode = `${typeCode}${quantity}`;
  const suffix = createRandomOrderSuffix();

  return `${safeLastName}-${safeFirstName}-${year}-${variantCode}-${suffix}`;
}

export function createStorageFolder({
  year,
  orderNumber,
}: {
  year: number;
  orderNumber: number;
}) {
  return `orders/${year}-${String(orderNumber).padStart(3, "0")}`;
}

export function parseStorageFolder(storageFolder: string): {
  year: number;
  orderNumber: number;
} | null {
  const match = /^orders\/(\d{4})-(\d+)$/.exec(storageFolder);

  if (!match) {
    return null;
  }

  return {
    year: Number(match[1]),
    orderNumber: Number(match[2]),
  };
}

export function isStorageFolderForOrderNumber(
  storageFolder: string,
  orderNumber: number,
) {
  const parsed = parseStorageFolder(storageFolder);

  return parsed !== null && parsed.orderNumber === orderNumber;
}
