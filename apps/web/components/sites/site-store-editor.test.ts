import assert from "node:assert/strict";
import test from "node:test";
import {
  addStoreProduct,
  duplicateStoreProduct,
  moveStoreProduct,
  parsePrice,
  removeStoreProduct,
  setStoreSetup,
  storeReadiness,
  updateStoreProduct,
} from "./site-store-editor";

const store = {
  kind: "stores" as const,
  version: 1 as const,
  setup: {},
  products: [],
  payments: {},
  shipping: {},
};

test("store editor adds, updates, removes products and toggles setup", () => {
  const withProduct = addStoreProduct(store, "Starter", 19.99);
  assert.equal(withProduct.products.length, 1);
  const productId = withProduct.products[0]!.id;
  const renamed = updateStoreProduct(withProduct, productId, {
    name: "Starter pack",
    price: 24,
  });
  assert.deepEqual(renamed.products[0], {
    id: productId,
    name: "Starter pack",
    price: 24,
  });
  const enabled = setStoreSetup(renamed, "payments", true);
  assert.equal(enabled.setup.payments, true);
  assert.deepEqual(removeStoreProduct(enabled, productId).products, []);
});

test("parsePrice accepts decimals and localized digits, rejects junk", () => {
  assert.equal(parsePrice("19.99"), 19.99);
  assert.equal(parsePrice("19,5"), 19.5);
  assert.equal(parsePrice("٢٥"), 25);
  assert.equal(parsePrice(".5"), 0.5);
  assert.equal(parsePrice(""), null);
  assert.equal(parsePrice("-3"), null);
  assert.equal(parsePrice("1.234"), null);
  assert.equal(parsePrice("abc"), null);
});

test("store products can be reordered and duplicated", () => {
  let doc = addStoreProduct(store, "A", 1);
  doc = addStoreProduct(doc, "B", 2);
  const [a, b] = doc.products;
  const moved = moveStoreProduct(doc, b!.id, -1);
  assert.deepEqual(moved.products.map((product) => product.name), ["B", "A"]);
  assert.equal(moveStoreProduct(doc, a!.id, -1), doc);
  const copied = duplicateStoreProduct(doc, a!.id, "(copy)");
  assert.deepEqual(copied.products.map((product) => product.name), ["A", "A (copy)", "B"]);
  assert.notEqual(copied.products[1]!.id, a!.id);
});

test("storeReadiness reports what is missing", () => {
  assert.deepEqual(storeReadiness(store).issues, ["noProducts", "setupIncomplete"]);
  let doc = addStoreProduct(store, "Same", 0);
  doc = addStoreProduct(doc, "same", 5);
  doc = setStoreSetup(doc, "catalog", true);
  const result = storeReadiness(doc);
  assert.deepEqual(result.issues, ["freeProducts", "duplicateNames", "setupIncomplete"]);
  assert.equal(result.setupDone, 1);
});
