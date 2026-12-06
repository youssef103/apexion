import assert from "node:assert/strict";
import test from "node:test";
import {
  BREAKPOINTS,
  GLOBAL_FONTS,
  globalStyleToCss,
  globalStyleVars,
  hasStyle,
  parseFaqItems,
  parseLogos,
  parseStyleKey,
  resolveGlobalStyle,
  resolveStyle,
  responsiveKey,
  sanitizeGlobalStyleValue,
  sanitizeSiteUrl,
  sanitizeStyleValue,
  styleClassName,
  styleDeclarations,
  styleToCss,
  styleToReactCss,
  stylesToCss,
} from "./sites-style.ts";

test("breakpoints and responsive keys", () => {
  assert.deepEqual(
    BREAKPOINTS.map((b) => [b.id, b.maxWidth]),
    [
      ["base", null],
      ["tablet", 820],
      ["phone", 640],
    ],
  );
  assert.equal(responsiveKey("base", "padding"), "padding");
  assert.equal(responsiveKey("tablet", "padding"), "tablet.padding");
  assert.equal(responsiveKey("phone", "fontSize"), "phone.fontSize");
  assert.deepEqual(parseStyleKey("phone.fontSize"), {
    breakpoint: "phone",
    prop: "fontSize",
  });
  assert.deepEqual(parseStyleKey("color"), { breakpoint: "base", prop: "color" });
  assert.equal(parseStyleKey("desktop.color"), null);
  assert.equal(parseStyleKey("base.color"), null);
  assert.equal(parseStyleKey("phone.nope"), null);
  assert.equal(parseStyleKey("formId"), null);
});

test("sanitizeStyleValue accepts valid values", () => {
  assert.equal(sanitizeStyleValue("color", "#abc"), "#abc");
  assert.equal(sanitizeStyleValue("color", "#aabbccdd"), "#aabbccdd");
  assert.equal(sanitizeStyleValue("background", " #112233 "), "#112233");
  assert.equal(sanitizeStyleValue("align", "center"), "center");
  assert.equal(sanitizeStyleValue("fontSize", "18px"), "18px");
  assert.equal(sanitizeStyleValue("padding", "8px  16px"), "8px 16px");
  assert.equal(sanitizeStyleValue("padding", "0 12px 0 12px"), "0 12px 0 12px");
  assert.equal(sanitizeStyleValue("margin", "24px"), "24px");
  assert.equal(sanitizeStyleValue("radius", "12px"), "12px");
  assert.equal(sanitizeStyleValue("radius", "0"), "0");
  assert.equal(sanitizeStyleValue("width", "50"), "50");
  assert.equal(sanitizeStyleValue("width", "50%"), "50");
  assert.equal(sanitizeStyleValue("hidden", "1"), "1");
  assert.equal(sanitizeStyleValue("hidden", "0"), "0");
  assert.equal(sanitizeStyleValue("paddingY", "48"), "48");
  assert.equal(sanitizeStyleValue("paddingY", "48px"), "48");
  assert.equal(sanitizeStyleValue("gap", "16"), "16");
  assert.equal(sanitizeStyleValue("minHeight", "480"), "480");
  assert.equal(sanitizeStyleValue("height", "40"), "40");
  assert.equal(
    sanitizeStyleValue("backgroundImage", "https://cdn.example.com/a.jpg"),
    "https://cdn.example.com/a.jpg",
  );
  assert.equal(
    sanitizeStyleValue("backgroundImage", "/media/a.jpg"),
    "/media/a.jpg",
  );
});

test("sanitizeStyleValue drops every unsafe or out-of-range value", () => {
  const bad: [string, string | undefined | null][] = [
    ["color", "red;x"],
    ["color", "red"],
    ["color", "#12"],
    ["color", "#12345"],
    ["color", "#gggggg"],
    ["color", "#fff;background:url(x)"],
    ["color", "expression(alert(1))"],
    ["background", "url(javascript:alert(1))"],
    ["background", "#fff} body{display:none"],
    ["align", "center;x"],
    ["align", "start"],
    ["fontSize", "5px"],
    ["fontSize", "201px"],
    ["fontSize", "18"],
    ["fontSize", "18px;color:red"],
    ["fontSize", "calc(1px)"],
    ["padding", "10px 10px 10px 10px 10px"],
    ["padding", "-4px"],
    ["padding", "10em"],
    ["padding", "10px;margin:0"],
    ["padding", "601px"],
    ["margin", "auto"],
    ["radius", "9999px"],
    ["radius", "50%"],
    ["width", "9"],
    ["width", "101"],
    ["width", "50px"],
    ["width", "50%;x"],
    ["hidden", "true"],
    ["hidden", "2"],
    ["paddingY", "-1"],
    ["paddingY", "601"],
    ["paddingY", "4em"],
    ["gap", "201"],
    ["minHeight", "1201"],
    ["height", "401"],
    ["backgroundImage", "javascript:alert(1)"],
    ["backgroundImage", "url(javascript:alert(1))"],
    ["backgroundImage", "http://insecure.example.com/a.jpg"],
    ["backgroundImage", "//evil.example.com/a.jpg"],
    ["backgroundImage", "data:image/png;base64,AAAA"],
    ["backgroundImage", 'https://x.example.com/a.jpg"); color:red'],
    ["backgroundImage", "https://x.example.com/a b.jpg"],
    ["backgroundImage", "https://x.example.com/a.jpg)"],
    ["backgroundImage", "https://x.example.com/a\\.jpg"],
    ["backgroundImage", "/a.jpg;x"],
    ["color", undefined],
    ["color", null],
    ["unknownProp", "x"],
    ["__proto__", "x"],
  ];
  for (const [prop, value] of bad) {
    assert.equal(
      sanitizeStyleValue(prop, value),
      null,
      `${prop}=${String(value)} should be dropped`,
    );
  }
});

test("resolveStyle cascades base -> tablet -> phone and drops invalid overrides", () => {
  const settings = {
    color: "#111111",
    padding: "24px",
    fontSize: "20px",
    "tablet.padding": "16px",
    "phone.padding": "8px",
    "phone.fontSize": "16;x",
    "tablet.color": "red;x",
    "desktop.color": "#ff0000",
  };
  assert.deepEqual(resolveStyle(settings, "base"), {
    color: "#111111",
    padding: "24px",
    fontSize: "20px",
  });
  assert.deepEqual(resolveStyle(settings, "tablet"), {
    color: "#111111",
    padding: "16px",
    fontSize: "20px",
  });
  // tablet override also applies at phone width; invalid phone fontSize is ignored.
  assert.deepEqual(resolveStyle(settings, "phone"), {
    color: "#111111",
    padding: "8px",
    fontSize: "20px",
  });
});

test("resolveStyle respects element scope", () => {
  const settings = { color: "#111", paddingY: "40", gap: "8", height: "12" };
  assert.deepEqual(resolveStyle(settings, "base", "block"), { color: "#111" });
  assert.deepEqual(resolveStyle(settings, "base", "section"), {
    color: "#111",
    paddingY: "40",
    gap: "8",
  });
  assert.deepEqual(resolveStyle(settings, "base", "spacer"), { height: "12" });
  assert.equal(hasStyle({ paddingY: "40" }, "block"), false);
  assert.equal(hasStyle({ paddingY: "40" }, "section"), true);
  assert.equal(hasStyle({ "phone.hidden": "1" }, "block"), true);
  assert.equal(hasStyle({ color: "red;x" }, "block"), false);
});

test("styleDeclarations / styleToCss emit base and media-query rules", () => {
  const settings = {
    color: "#112233",
    background: "#fff",
    align: "center",
    fontSize: "18px",
    padding: "10px 20px",
    margin: "4px",
    radius: "8px",
    width: "60",
    "tablet.padding": "8px",
    "phone.hidden": "1",
    "phone.fontSize": "14px",
  };
  assert.deepEqual(styleDeclarations(settings, "base"), [
    ["color", "#112233"],
    ["background-color", "#fff"],
    ["text-align", "center"],
    ["font-size", "18px"],
    ["padding", "10px 20px"],
    ["margin", "4px"],
    ["border-radius", "8px"],
    ["width", "60%"],
    ["max-width", "none"],
  ]);
  const css = styleToCss(settings, ".sc-b-x");
  assert.match(css, /^\.sc-b-x\{color:#112233;background-color:#fff;/);
  assert.match(css, /@media \(max-width:820px\)\{\.sc-b-x\{padding:8px\}\}/);
  assert.match(
    css,
    /@media \(max-width:640px\)\{\.sc-b-x\{font-size:14px;display:none\}\}/,
  );
  assert.ok(css.indexOf("max-width:820px") < css.indexOf("max-width:640px"));
});

test("hidden=0 re-shows an element hidden at a wider breakpoint", () => {
  const css = styleToCss(
    { hidden: "1", "phone.hidden": "0" },
    ".x",
  );
  assert.match(css, /^\.x\{display:none\}/);
  assert.match(css, /@media \(max-width:640px\)\{\.x\{display:block\}\}/);
  assert.equal(styleToCss({ hidden: "0" }, ".x"), "");
});

test("section declarations: padding-block, --gap, background image, min-height", () => {
  const css = styleToCss(
    {
      background: "#112233",
      paddingY: "48",
      gap: "16",
      backgroundImage: "https://cdn.example.com/hero.jpg",
      minHeight: "480",
      "phone.paddingY": "24",
    },
    ".s",
    "section",
  );
  assert.match(
    css,
    /^\.s\{background-color:#112233;padding-block:48px;--gap:16px;background-image:url\("https:\/\/cdn\.example\.com\/hero\.jpg"\);background-size:cover;background-position:center;min-height:480px\}/,
  );
  assert.match(css, /@media \(max-width:640px\)\{\.s\{padding-block:24px\}\}/);
});

test("stylesToCss groups media queries and skips unsafe selectors", () => {
  const css = stylesToCss([
    { selector: ".a", settings: { "phone.color": "#111" } },
    { selector: ".b", settings: { color: "#222", "phone.color": "#333" } },
    { selector: ".c{x}", settings: { color: "#444" } },
    { selector: ".d", settings: { color: "red;x" } },
  ]);
  assert.equal(
    css,
    ".b{color:#222}\n@media (max-width:640px){.a{color:#111}.b{color:#333}}",
  );
});

test("nothing unsafe survives into CSS output", () => {
  const css = styleToCss(
    {
      color: "red;x",
      background: "url(javascript:alert(1))",
      fontSize: "expression(alert(1))",
      padding: "1px;x",
      backgroundImage: "javascript:alert(1)",
      "phone.color": "</style><script>",
    },
    ".x",
    "section",
  );
  assert.equal(css, "");
});

test("styleToReactCss returns camelCase for the resolved breakpoint", () => {
  const settings = {
    color: "#111",
    background: "#fff",
    align: "right",
    fontSize: "18px",
    padding: "8px",
    radius: "4px",
    width: "50",
    "phone.padding": "2px",
    "phone.hidden": "1",
  };
  assert.deepEqual(styleToReactCss(settings, "tablet"), {
    color: "#111",
    backgroundColor: "#fff",
    textAlign: "right",
    fontSize: "18px",
    padding: "8px",
    borderRadius: "4px",
    width: "50%",
    maxWidth: "none",
  });
  const phone = styleToReactCss(settings, "phone");
  assert.equal(phone["padding"], "2px");
  assert.equal(phone["display"], "none");
  assert.equal(
    styleToReactCss(settings, "phone", "block", { includeHidden: false })[
      "display"
    ],
    undefined,
  );
  assert.deepEqual(
    styleToReactCss({ paddingY: "10", gap: "6", minHeight: "100" }, "base", "section"),
    { paddingBlock: "10px", "--gap": "6px", minHeight: "100px" },
  );
  assert.deepEqual(styleToReactCss({ color: "red;x" }), {});
});

test("class names are stable, short and class-safe", () => {
  const a = styleClassName("b", "00000000-0000-4000-8000-000000000005");
  const b = styleClassName("b", "00000000-0000-4000-8000-000000000006");
  assert.match(a, /^sc-b-[0-9a-z]+$/);
  assert.equal(a, styleClassName("b", "00000000-0000-4000-8000-000000000005"));
  assert.notEqual(a, b);
  assert.match(styleClassName("s", 'x"><script>'), /^sc-s-[0-9a-z]+$/);
});

test("sanitizeSiteUrl allows https and root-relative only", () => {
  assert.equal(sanitizeSiteUrl("https://a.example/x.png"), "https://a.example/x.png");
  assert.equal(sanitizeSiteUrl("/media/x.png"), "/media/x.png");
  for (const value of [
    "http://a.example/x.png",
    "//a.example/x.png",
    "javascript:alert(1)",
    "data:text/html,x",
    "https://a.example/x y",
    'https://a.example/"x',
    undefined,
    "",
  ]) {
    assert.equal(sanitizeSiteUrl(value), null, String(value));
  }
});

test("global styles validate and render", () => {
  assert.equal(sanitizeGlobalStyleValue("global.font", "serif"), "serif");
  assert.equal(sanitizeGlobalStyleValue("global.font", "Comic Sans; x"), null);
  assert.equal(sanitizeGlobalStyleValue("global.headingFont", "nope"), null);
  assert.equal(sanitizeGlobalStyleValue("global.accent", "#2563eb"), "#2563eb");
  assert.equal(sanitizeGlobalStyleValue("global.accent", "blue"), null);
  assert.equal(sanitizeGlobalStyleValue("global.buttonRadius", "12"), "12");
  assert.equal(sanitizeGlobalStyleValue("global.buttonRadius", "49"), null);
  assert.equal(sanitizeGlobalStyleValue("global.contentWidth", "960"), "960");
  assert.equal(sanitizeGlobalStyleValue("global.contentWidth", "639"), null);
  assert.equal(sanitizeGlobalStyleValue("global.contentWidth", "1281"), null);
  assert.equal(sanitizeGlobalStyleValue("global.other", "1"), null);
  assert.ok(GLOBAL_FONTS.every((font) => /^[a-z]+$/.test(font.id)));

  const settings = {
    "global.font": "serif",
    "global.headingFont": "geometric",
    "global.accent": "#e11d48",
    "global.buttonRadius": "999",
    "global.contentWidth": "1100",
    brandBoardId: "x",
  };
  assert.deepEqual(resolveGlobalStyle(settings), {
    "global.font": "serif",
    "global.headingFont": "geometric",
    "global.accent": "#e11d48",
    "global.contentWidth": "1100",
  });
  const css = globalStyleToCss(settings);
  assert.match(css, /--site-accent:#e11d48/);
  assert.match(css, /--brand-color-1:#e11d48/);
  assert.match(css, /--site-content-width:1100px/);
  assert.match(css, /\.site-shell\{max-width:var\(--site-content-width\)\}/);
  assert.doesNotMatch(css, /button-radius/);
  assert.equal(globalStyleToCss({}), "");
  assert.equal(globalStyleToCss({ "global.accent": "red;x" }), "");
  assert.equal(globalStyleVars(settings)["--site-accent"], "#e11d48");
  assert.equal(globalStyleVars(settings)["--site-content-width"], "1100px");
});

test("parseFaqItems and parseLogos", () => {
  assert.deepEqual(
    parseFaqItems("Q1?\nA1 line 1\nA1 line 2\n\n\n  \nQ2?\n\nQ3?\nA3"),
    [
      { question: "Q1?", answer: ["A1 line 1", "A1 line 2"] },
      { question: "Q2?", answer: [] },
      { question: "Q3?", answer: ["A3"] },
    ],
  );
  assert.deepEqual(parseFaqItems("  \n\n "), []);
  const urls = [
    "https://a.example/1.png Acme",
    "javascript:alert(1)",
    "/b.png",
    ...Array.from({ length: 12 }, (_, i) => `https://c.example/${i}.png`),
  ].join("\n");
  const logos = parseLogos(urls);
  assert.equal(logos.length, 8);
  assert.deepEqual(logos[0], { url: "https://a.example/1.png", alt: "Acme" });
  assert.deepEqual(logos[1], { url: "/b.png", alt: "" });
  assert.ok(logos.every((l) => !l.url.startsWith("javascript")));
});
