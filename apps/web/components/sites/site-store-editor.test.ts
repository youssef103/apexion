import assert from "node:assert/strict";
import test from "node:test";
import {
  addStoreProduct,
  removeStoreProduct,
  setStoreSetup,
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
