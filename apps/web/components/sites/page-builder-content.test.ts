import assert from "node:assert/strict";
import test from "node:test";
import { parseFaqItems, parseLogos } from "@systemcraft/shared";
import {
  blockLayerName,
  blockSeed,
  buildButtonContent,
  canAddFaqItem,
  canAddLogo,
  createBlock,
  draftToFaq,
  draftToLogos,
  faqToDraft,
  isBlockLocked,
  isLogoUrlValid,
  logosToDraft,
  moveListItem,
  parseButtonContent,
  removeListItem,
  updateListItem,
} from "./page-builder-content";

test("button content round-trips url and label", () => {
  assert.deepEqual(parseButtonContent("https://x.test/go Buy now"), {
    url: "https://x.test/go",
    label: "Buy now",
  });
  assert.deepEqual(parseButtonContent("Just a label"), { url: "", label: "Just a label" });
  assert.equal(buildButtonContent("https://x.test/go", "Buy now"), "https://x.test/go Buy now");
  assert.equal(buildButtonContent("", "Label"), "Label");
  assert.equal(buildButtonContent(" https://x.test /a ", "L"), "https://x.test/a L");
});

test("list helpers are pure and bounded", () => {
  const items = ["a", "b", "c"];
  assert.deepEqual(moveListItem(items, 0, 1), ["b", "a", "c"]);
  assert.deepEqual(moveListItem(items, 2, -1), ["a", "c", "b"]);
  assert.deepEqual(moveListItem(items, 0, -1), items);
  assert.deepEqual(moveListItem(items, 2, 1), items);
  assert.deepEqual(removeListItem(items, 1), ["a", "c"]);
  assert.deepEqual(updateListItem([{ a: 1, b: 2 }], 0, { b: 3 }), [{ a: 1, b: 3 }]);
  assert.deepEqual(items, ["a", "b", "c"]);
});

test("FAQ rows serialize to the publisher's format and parse back", () => {
  const items = [
    { question: "What is it?", answer: "A tool.\nA good one." },
    { question: "Price?", answer: "" },
  ];
  const content = draftToFaq(items);
  assert.equal(content, "What is it?\nA tool.\nA good one.\n\nPrice?");
  assert.deepEqual(faqToDraft(content), items);
  const parsed = parseFaqItems(content);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0]!.answer, ["A tool.", "A good one."]);
});

test("FAQ serialization cannot split an item with blank lines or a multi-line question", () => {
  const content = draftToFaq([
    { question: "Line one\nline two", answer: "First\n\n\nSecond" },
    { question: "", answer: "" },
  ]);
  assert.equal(content, "Line one line two\nFirst\nSecond");
  assert.equal(parseFaqItems(content).length, 1);
  assert.equal(draftToFaq([]), "");
});

test("FAQ editor caps the number of items", () => {
  const many = Array.from({ length: 30 }, (_, index) => ({ question: `Q${index}`, answer: "" }));
  assert.equal(canAddFaqItem(many), false);
  assert.equal(canAddFaqItem(many.slice(1)), true);
  assert.equal(parseFaqItems(draftToFaq([...many, { question: "extra", answer: "" }])).length, 30);
});

test("logos rows keep unsafe lines for the editor but never serialize whitespace in urls", () => {
  const draft = logosToDraft("https://a.test/1.png Acme\nnot-a-url\n\n/logos/b.svg");
  assert.deepEqual(draft, [
    { url: "https://a.test/1.png", alt: "Acme" },
    { url: "not-a-url", alt: "" },
    { url: "/logos/b.svg", alt: "" },
  ]);
  assert.equal(isLogoUrlValid("https://a.test/1.png"), true);
  assert.equal(isLogoUrlValid("not-a-url"), false);
  assert.equal(isLogoUrlValid("http://a.test/1.png"), false);
  const content = draftToLogos([
    { url: " https://a.test/1.png ", alt: "  Acme   Inc " },
    { url: "", alt: "orphan alt" },
    { url: "/b.svg", alt: "" },
  ]);
  assert.equal(content, "https://a.test/1.png Acme Inc\n/b.svg");
  assert.deepEqual(parseLogos(content).map((logo) => logo.url), ["https://a.test/1.png", "/b.svg"]);
});

test("logos are limited to eight", () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({ url: `https://a.test/${index}.png`, alt: "" }));
  assert.equal(canAddLogo(rows.slice(0, 7)), true);
  assert.equal(canAddLogo(rows.slice(0, 8)), false);
  assert.equal(draftToLogos(rows).split("\n").length, 8);
  assert.equal(logosToDraft(draftToLogos(rows.slice(0, 8)) + "\nhttps://a.test/x.png").length, 8);
});

const translate = (key: string) => `<${key}>`;

test("new blocks start with helpful, translated sample content", () => {
  const testimonial = blockSeed("testimonial", translate);
  assert.equal(testimonial.content, "<builder.blocks2.testimonial.quote>");
  assert.equal(testimonial.settings.author, "<builder.blocks2.testimonial.author>");
  assert.equal(testimonial.settings.role, "<builder.blocks2.testimonial.role>");
  const faq = faqToDraft(blockSeed("faq", translate).content);
  assert.equal(faq.length, 2);
  assert.equal(faq[0]!.question, "<builder.blocks2.faq.question1>");
  assert.deepEqual(blockSeed("logos", translate), {
    content: "<builder.blocks2.logos.caption>",
    settings: { urls: "" },
  });
  assert.deepEqual(blockSeed("divider", translate), { content: "", settings: {} });
  assert.equal(blockSeed("heading", translate).content, "<builder.starterBlock.headline.content.0>");
});

test("createBlock builds an independent block with a fresh id", () => {
  const a = createBlock("testimonial", translate, () => "id-a");
  const b = createBlock("testimonial", translate, () => "id-b");
  assert.equal(a.id, "id-a");
  assert.notEqual(a.settings, b.settings);
});

test("layer names fall back to the type label and locks are read from settings", () => {
  const block = { id: "b", type: "text" as const, content: "", settings: {} };
  assert.equal(blockLayerName(block, "Text"), "Text");
  assert.equal(blockLayerName({ ...block, settings: { layerName: " Intro " } }, "Text"), "Intro");
  assert.equal(isBlockLocked({ ...block, settings: { locked: "1" } }), true);
  assert.equal(isBlockLocked(block), false);
});
