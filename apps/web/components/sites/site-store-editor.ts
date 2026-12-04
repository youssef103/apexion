import type { SiteDocument } from "@systemcraft/shared";

export type StoreDocument = Extract<SiteDocument, { kind: "stores" }>;

export function addStoreProduct(
  document: StoreDocument,
  name: string,
  price: number,
): StoreDocument {
  const trimmed = name.trim();
  if (!trimmed || !Number.isFinite(price) || price < 0) return document;
  return {
    ...document,
    products: [...document.products, { id: crypto.randomUUID(), name: trimmed, price }],
  };
}

export function updateStoreProduct(
  document: StoreDocument,
  id: string,
  patch: { name?: string; price?: number },
): StoreDocument {
  return {
    ...document,
    products: document.products.map((product) =>
      product.id === id
        ? {
            ...product,
            ...(patch.name !== undefined && patch.name.trim()
              ? { name: patch.name.trim() }
              : {}),
            ...(patch.price !== undefined &&
            Number.isFinite(patch.price) &&
            patch.price >= 0
              ? { price: patch.price }
              : {}),
          }
        : product,
    ),
  };
}

export function removeStoreProduct(
  document: StoreDocument,
  id: string,
): StoreDocument {
  return {
    ...document,
    products: document.products.filter((product) => product.id !== id),
  };
}

export function setStoreSetup(
  document: StoreDocument,
  key: string,
  enabled: boolean,
): StoreDocument {
  return { ...document, setup: { ...document.setup, [key]: enabled } };
}
