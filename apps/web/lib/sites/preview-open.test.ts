import assert from "node:assert/strict";
import test from "node:test";
import { openPreviewInNewTab, type PreviewTab } from "./preview-open.ts";

function fakeTab(): PreviewTab & { replaced: string[] } {
  const replaced: string[] = [];
  return {
    closed: false,
    opener: { editor: true },
    replaced,
    location: { replace: (url: string) => void replaced.push(url) },
    document: { title: "", body: { textContent: "" } },
  };
}

test("the tab is claimed before the save finishes, then loads the preview", async () => {
  const tab = fakeTab();
  const order: string[] = [];
  const result = await openPreviewInNewTab({
    href: "https://app.test/s/preview/1",
    loadingText: "Preparing",
    openTab: () => {
      order.push("open");
      return tab;
    },
    flush: async () => {
      order.push("flush");
      assert.deepEqual(tab.replaced, []);
      assert.equal(tab.document.body?.textContent, "Preparing");
      return true;
    },
  });
  assert.equal(result, "opened");
  assert.deepEqual(order, ["open", "flush"]);
  assert.deepEqual(tab.replaced, ["https://app.test/s/preview/1"]);
  assert.equal(tab.opener, null);
});

test("a failed save still opens the preview but reports it", async () => {
  const tab = fakeTab();
  for (const flush of [
    async () => false,
    async (): Promise<boolean> => {
      throw new Error("offline");
    },
  ]) {
    const result = await openPreviewInNewTab({
      href: "/s/preview/1",
      loadingText: "",
      openTab: () => tab,
      flush,
    });
    assert.equal(result, "opened-unsaved");
  }
  assert.equal(tab.replaced.length, 2);
});

test("a blocked tab never saves-then-navigates the editor", async () => {
  let flushed = false;
  const result = await openPreviewInNewTab({
    href: "/s/preview/1",
    loadingText: "",
    openTab: () => null,
    flush: async () => {
      flushed = true;
      return true;
    },
  });
  assert.equal(result, "blocked");
  assert.equal(flushed, false);
});

test("a tab closed during the save is left alone", async () => {
  const tab = fakeTab();
  const result = await openPreviewInNewTab({
    href: "/s/preview/1",
    loadingText: "",
    openTab: () => tab,
    flush: async () => {
      tab.closed = true;
      return true;
    },
  });
  assert.equal(result, "closed");
  assert.deepEqual(tab.replaced, []);
});
