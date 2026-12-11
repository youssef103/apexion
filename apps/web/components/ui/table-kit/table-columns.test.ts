import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  defaultVisibleIds,
  orderByVisibleIds,
  parseStoredColumns,
  sanitizeVisibleIds,
  serializeVisibleIds,
  tableColumnsStorageKey,
  type TableColumnCatalogEntry,
} from "./table-columns";

const catalog: TableColumnCatalogEntry[] = [
  { id: "name", label: "Name", locked: true },
  { id: "email", label: "Email" },
  { id: "phone", label: "Phone", defaultVisible: false },
  { id: "city", label: "City", defaultVisible: true },
];

describe("table columns helpers", () => {
  it("builds a versioned key", () => {
    assert.equal(
      tableColumnsStorageKey("contacts"),
      "systemcraft:table-columns:v1:contacts",
    );
  });

  it("defaults to locked and default-visible columns", () => {
    assert.deepEqual(defaultVisibleIds(catalog), ["name", "email", "city"]);
  });

  it("falls back to the first column when everything is hidden by default", () => {
    assert.deepEqual(
      defaultVisibleIds([
        { id: "a", label: "A", defaultVisible: false },
        { id: "b", label: "B", defaultVisible: false },
      ]),
      ["a"],
    );
  });

  it("drops unknown, duplicate and non-string ids and keeps order", () => {
    assert.deepEqual(
      sanitizeVisibleIds(["city", "ghost", "name", "city", 4, null], catalog),
      ["city", "name"],
    );
  });

  it("forces locked ids on at the front", () => {
    assert.deepEqual(sanitizeVisibleIds(["phone", "email"], catalog), [
      "name",
      "phone",
      "email",
    ]);
  });

  it("falls back to defaults for non-arrays and unusable lists", () => {
    const defaults = ["name", "email", "city"];
    assert.deepEqual(sanitizeVisibleIds("x", catalog), defaults);
    assert.deepEqual(sanitizeVisibleIds(undefined, catalog), defaults);
    const noLocked = [{ id: "a", label: "A" }, { id: "b", label: "B" }];
    assert.deepEqual(sanitizeVisibleIds(["zzz"], noLocked), ["a", "b"]);
  });

  it("round-trips through serialize and parse", () => {
    const raw = serializeVisibleIds(["name", "city", "phone"]);
    assert.deepEqual(parseStoredColumns(raw, catalog), [
      "name",
      "city",
      "phone",
    ]);
  });

  it("returns null for empty, malformed or wrong-version values", () => {
    assert.equal(parseStoredColumns(null, catalog), null);
    assert.equal(parseStoredColumns(undefined, catalog), null);
    assert.equal(parseStoredColumns("", catalog), null);
    assert.equal(parseStoredColumns("{not json", catalog), null);
    assert.equal(parseStoredColumns("[1,2]", catalog), null);
    assert.equal(parseStoredColumns("null", catalog), null);
    assert.equal(parseStoredColumns('{"v":2,"ids":["name"]}', catalog), null);
    assert.equal(parseStoredColumns('{"v":1,"ids":"name"}', catalog), null);
  });

  it("sanitizes against a catalog that changed since it was stored", () => {
    const raw = serializeVisibleIds(["removed", "email"]);
    assert.deepEqual(parseStoredColumns(raw, catalog), ["name", "email"]);
  });

  it("orders items by the visible ids and hides the rest", () => {
    const items = [{ id: "name" }, { id: "email" }, { id: "city" }];
    assert.deepEqual(
      orderByVisibleIds(items, ["city", "name", "ghost"]).map((i) => i.id),
      ["city", "name"],
    );
  });
});
