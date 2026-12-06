import assert from "node:assert/strict";
import test from "node:test";
import {
  buildQrMatrix,
  qrGeometry,
  qrSvgMarkup,
  qrSvgTree,
  qrFits,
} from "./qr-matrix.ts";
import {
  contrastRatio,
  isValidColor,
  normalizePhone,
  normalizeUrl,
  qrContrast,
  qrDestination,
  qrFileName,
  qrHasBlockingIssue,
  qrPayload,
  qrPrintGuide,
  qrScanOutcome,
  qrSurfaceColor,
  qrValueIssues,
  readableTextColor,
  safeColor,
  type QrDocument,
} from "./qr-preview-logic.ts";

const design = {
  color: "#000000",
  background: "#ffffff",
  markerBorder: "#000000",
  markerCenter: "#000000",
  shape: "square" as const,
  logoKey: null,
  pageBackground: "#ffffff",
  rimContent: "",
  brand: false,
};

const doc = (
  type: QrDocument["type"],
  value: string,
  extra: Partial<typeof design> = {},
) =>
  ({
    kind: "qrCodes",
    version: 1,
    type,
    value,
    usageLimit: 0,
    design: { ...design, ...extra },
  }) as QrDocument;

test("bare addresses become https links and other schemes are kept as typed", () => {
  assert.equal(normalizeUrl(" example.com/menu "), "https://example.com/menu");
  assert.equal(normalizeUrl("localhost:3000/x"), "https://localhost:3000/x");
  assert.equal(normalizeUrl("http://a.test"), "http://a.test");
  assert.equal(normalizeUrl("javascript:alert(1)"), "javascript:alert(1)");
  assert.equal(qrPayload(doc("url", "example.com")), "https://example.com");
  assert.equal(qrPayload(doc("url", "   ")), "");
});

test("phone, sms, email and whatsapp payloads follow the scheme standards", () => {
  assert.equal(normalizePhone("+1 (555) 123-4567"), "+15551234567");
  assert.equal(qrPayload(doc("call", "+1 (555) 123-4567")), "tel:+15551234567");
  assert.equal(qrPayload(doc("call", "tel:+1555123")), "tel:+1555123");
  assert.equal(
    qrPayload(doc("sms", "+1 555 123 4567 hello there & more")),
    "sms:+15551234567?body=hello%20there%20%26%20more",
  );
  assert.equal(qrPayload(doc("sms", "+15551234567")), "sms:+15551234567");
  assert.equal(qrPayload(doc("email", "a@b.co")), "mailto:a@b.co");
  assert.equal(
    qrPayload(doc("email", "mailto:a@b.co?subject=Hi")),
    "mailto:a@b.co?subject=Hi",
  );
  assert.equal(
    qrPayload(doc("whatsapp", "+1 555 123 4567")),
    "https://wa.me/15551234567",
  );
  assert.equal(
    qrPayload(doc("whatsapp", "https://wa.me/15551234567")),
    "https://wa.me/15551234567",
  );
  assert.equal(
    qrPayload(doc("vcard", "BEGIN:VCARD\nEND:VCARD")),
    "BEGIN:VCARD\nEND:VCARD",
  );
});

test("content is validated per type, and unsafe schemes never pass", () => {
  const codes = (d: QrDocument) => qrValueIssues(d).map((issue) => issue.code);
  assert.deepEqual(codes(doc("url", "")), ["empty"]);
  assert.deepEqual(codes(doc("url", "https://example.com")), []);
  assert.deepEqual(codes(doc("url", "javascript:alert(1)")), ["unsafeScheme"]);
  assert.deepEqual(codes(doc("website", "data:text/html,<b>x</b>")), [
    "unsafeScheme",
  ]);
  assert.deepEqual(codes(doc("url", "not a url")), ["invalidUrl"]);
  assert.deepEqual(codes(doc("url", "nodots")), ["invalidUrl"]);
  assert.deepEqual(codes(doc("url", "http://example.com")), ["insecureHttp"]);
  assert.deepEqual(codes(doc("url", "http://192.168.1.4/x")), [
    "insecureHttp",
    "privateHost",
  ]);
  assert.deepEqual(codes(doc("payment", "upi://pay?pa=a@b")), []);
  assert.deepEqual(codes(doc("url", "upi://pay?pa=a@b")), ["unsafeScheme"]);
  assert.deepEqual(codes(doc("call", "abc")), ["invalidPhone"]);
  assert.deepEqual(codes(doc("call", "+44 20 7946 0958")), []);
  assert.deepEqual(codes(doc("sms", "12")), ["invalidPhone"]);
  assert.deepEqual(codes(doc("email", "nope")), ["invalidEmail"]);
  assert.deepEqual(codes(doc("email", "a@b.co")), []);
  assert.deepEqual(codes(doc("whatsapp", "xx")), ["invalidPhone"]);
  assert.equal(qrHasBlockingIssue(doc("url", "javascript:alert(1)")), true);
  assert.equal(qrHasBlockingIssue(doc("url", "http://example.com")), false);
});

test("colors are validated before they reach an svg attribute", () => {
  assert.equal(safeColor("#ABC", "#000000"), "#aabbcc");
  assert.equal(safeColor("red", "#000000"), "#ff0000");
  assert.equal(
    safeColor('url(https://evil.test/x)" onload="1', "#111111"),
    "#111111",
  );
  assert.equal(isValidColor("#12"), false);
  assert.equal(readableTextColor("#000000"), "#fafafa");
  assert.equal(readableTextColor("#ffffff"), "#18181b");
});

test("contrast flags low contrast, inverted codes and unreadable colors", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff")!), 21);
  const good = qrContrast(design);
  assert.equal(good.low, false);
  assert.equal(good.inverted, false);
  assert.deepEqual(good.invalid, []);
  const pale = qrContrast({ ...design, color: "#cccccc" });
  assert.equal(pale.low, true);
  const inverted = qrContrast({
    ...design,
    color: "#ffffff",
    markerBorder: "#ffffff",
    markerCenter: "#ffffff",
    background: "#000000",
  });
  assert.equal(inverted.inverted, true);
  assert.equal(inverted.low, false);
  assert.deepEqual(qrContrast({ ...design, markerCenter: "oops" }).invalid, [
    "markerCenter",
  ]);
});

test("a logo gets stronger error correction and long content falls back or fails", () => {
  assert.equal(buildQrMatrix("https://example.com")!.ec, "M");
  assert.equal(buildQrMatrix("https://example.com", true)!.ec, "H");
  const long = `https://example.com/${"a".repeat(1500)}`;
  assert.equal(buildQrMatrix(long, true)!.ec === "H", false);
  assert.ok(buildQrMatrix(long, false));
  assert.equal(qrFits("x".repeat(3000)), false);
  assert.equal(buildQrMatrix("   "), null);
  assert.ok(buildQrMatrix("مرحبا بالعالم"));
});

test("geometry and svg export keep finders intact and escape the logo source", () => {
  const built = buildQrMatrix("https://example.com", true)!;
  const geometry = qrGeometry(built, {
    ...design,
    shape: "rounded",
    markerBorder: "#ff0000",
    logoKey: 'https://x.test/a.png?a=1&b="2"',
  });
  assert.equal(geometry.rounded, true);
  assert.ok(
    geometry.rects.some(
      (rect) => rect.fill === "#ff0000" && rect.x === 0 && rect.y === 0,
    ),
  );
  assert.ok(geometry.logo);
  const withoutLogo = qrSvgMarkup(geometry, { size: 300 });
  assert.equal(withoutLogo.includes("<image"), false);
  assert.ok(withoutLogo.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  const embedded = qrSvgMarkup(geometry, {
    logoHref: 'data:image/png;base64,AAA"onload="x',
  });
  assert.ok(embedded.includes("<image"));
  assert.equal(embedded.includes('"onload="x'), false);
  assert.equal(/onload|javascript:/i.test(qrSvgMarkup(geometry)), false);

  const square = qrGeometry(buildQrMatrix("https://example.com")!, design);
  const modules = buildQrMatrix("https://example.com")!.matrix.length ** 2;
  assert.ok(square.rects.length < modules / 2, "square runs are merged");
  assert.equal(
    qrGeometry(built, { ...design, logoKey: "javascript:alert(1)" }).logo,
    null,
  );
});

test("download names are safe", () => {
  assert.equal(qrFileName("Spring Menu / 2026", "png"), "spring-menu-2026.png");
  assert.equal(qrFileName("../..", "svg"), "qr-code.svg");
});

test("the destination preview follows what the code contains", () => {
  const link = qrDestination(doc("url", "example.com/menu?table=4"))!;
  assert.equal(link.kind, "link");
  assert.equal(link.title, "example.com");
  assert.equal(link.secure, true);
  assert.deepEqual(link.fields, [{ field: "path", value: "/menu?table=4" }]);
  assert.equal(qrDestination(doc("url", "http://example.com"))!.secure, false);

  const call = qrDestination(doc("call", "+1 (555) 123-4567"))!;
  assert.equal(call.kind, "call");
  assert.equal(call.title, "+15551234567");

  const sms = qrDestination(doc("sms", "+1 555 123 4567 See you at 5"))!;
  assert.equal(sms.kind, "sms");
  assert.deepEqual(sms.fields, [{ field: "message", value: "See you at 5" }]);

  const email = qrDestination(
    doc("email", "hi@example.com?subject=Hello%20there"),
  )!;
  assert.equal(email.title, "hi@example.com");
  assert.deepEqual(email.fields, [{ field: "subject", value: "Hello there" }]);

  const wa = qrDestination(doc("whatsapp", "+1 555 123 4567"))!;
  assert.equal(wa.kind, "whatsapp");
  assert.equal(wa.title, "+15551234567");

  const card = qrDestination(
    doc(
      "vcard",
      "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Sara Ali\r\nORG:Acme\r\nTEL;TYPE=CELL:+1555\r\nEND:VCARD",
    ),
  )!;
  assert.equal(card.kind, "contact");
  assert.equal(card.title, "Sara Ali");
  assert.deepEqual(
    card.fields.map((item) => item.field),
    ["phone", "org"],
  );

  const text = qrDestination(doc("vcard", "just some words"))!;
  assert.equal(text.kind, "text");
  assert.equal(qrDestination(doc("url", "")), null);
  assert.equal(qrDestination(doc("url", "javascript:alert(1)")), null);
});

test("scan outcome and print guide are conservative", () => {
  assert.equal(qrScanOutcome(doc("url", "example.com"), true), "ok");
  assert.equal(qrScanOutcome(doc("url", ""), false), "empty");
  assert.equal(qrScanOutcome(doc("url", "example.com"), false), "empty");
  assert.equal(
    qrScanOutcome(doc("url", "example.com", { color: "#eeeeee" }), true),
    "unreadable",
  );
  assert.equal(
    qrScanOutcome(
      doc("url", "example.com", { color: "#ffffff", background: "#000000" }),
      true,
    ),
    "unreadable",
  );
  assert.deepEqual(qrPrintGuide(21), { minCm: 2, distanceCm: 20 });
  assert.deepEqual(qrPrintGuide(65), { minCm: 3, distanceCm: 30 });
  assert.equal(qrSurfaceColor("dark", "#ff0000"), "#111113");
  assert.equal(qrSurfaceColor("page", "#ff0000"), "#ff0000");
  assert.equal(qrSurfaceColor("page", "nonsense"), "#ffffff");
});

test("preview and downloads are built from one element tree", () => {
  const built = buildQrMatrix("https://example.com", true)!;
  const geometry = qrGeometry(built, {
    ...design,
    shape: "rounded",
    logoKey: "https://x.test/a.png",
  });
  const tree = qrSvgTree(geometry, {
    size: 300,
    clipId: "c1",
    logoHref: geometry.logo!.href,
  });
  const count = (node: typeof tree): number =>
    1 + (node.children ?? []).reduce((sum, child) => sum + count(child), 0);
  const markup = qrSvgMarkup(geometry, {
    size: 300,
    clipId: "c1",
    logoHref: geometry.logo!.href,
  });
  assert.equal((markup.match(/<[a-zA-Z]/g) ?? []).length, count(tree));
  assert.ok(markup.includes('clip-path="url(#c1)"'));
  assert.ok(markup.includes('<image href="https://x.test/a.png"'));
});
