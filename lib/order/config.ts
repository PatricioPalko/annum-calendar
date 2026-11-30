export const MIN_PHOTOS = 14;
export const MAX_PHOTOS = 52;
export const MAX_BIRTHDAY_NAME_LENGTH = 15;

// Memory set is no longer sold; its label and prices stay for older orders
// shown in the admin.
export const MEMORY_SET_PRICE = 49;

export const MEMORY_SET_UNIT_PRICE_FROM_3 = 45;

export const MEMORY_SET_UNIT_PRICE_FROM_5 = 39;

export const MEMORY_SET_PACK_PRICES = {
  1: MEMORY_SET_PRICE,
  3: MEMORY_SET_UNIT_PRICE_FROM_3 * 3,
  5: MEMORY_SET_UNIT_PRICE_FROM_5 * 5,
} as const;

export const MEMORY_SET_LABEL = "Memory set";

export const ORDER_SHARED_INCLUSIONS = [
  "Personalizovaný fotokalendár vo formáte A3 s kovovou väzbou bielej farby",
  "13 strán (titulná strana + 12 mesiacov)",
  "Vaše fotky rozložené do 12 mesiacov (min. 14, odporúčame 30+)",
  "Grafické spracovanie, príprava a tlač v cene",
  "Osobný odber v Košiciach zdarma",
  "Vhodné ako vianočný darček",
] as const;

export const BASIC_PRICING_FEATURES = [
  "A3 fotokalendár s vašimi fotkami na 12 mesiacov",
  "Profesionálne rozloženie fotiek a príprava na tlač",
  "Bez zvýraznených menín a narodenín",
] as const;

export const PREMIUM_PRICING_FEATURES = [
  "Všetko z balíka Basic",
  "Vybrané meniny zvýraznené v kalendári",
  "Vybrané narodeniny s menom pri dátume",
  "Dátumy jednoducho zadáte v objednávke",
] as const;
