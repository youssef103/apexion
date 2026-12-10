import assert from "node:assert/strict";
import test from "node:test";
import {
  COUNTDOWN_TEMPLATES,
  countdownLanguageFor,
  countdownMarkup,
  countdownRemaining,
  countdownState,
  formatCountdown,
  normalizeCountdownTemplate,
  runCountdowns,
  type CountdownMarkupInput,
} from "./countdown.ts";

test("formatCountdown matches the published tick format", () => {
  const ms = ((3 * 24 + 12) * 3600 + 45 * 60 + 10) * 1000;
  assert.equal(formatCountdown(ms), "3d 12h 45m 10s");
  assert.equal(formatCountdown(1999), "0d 00h 00m 01s");
  assert.equal(formatCountdown(0), "0d 00h 00m 00s");
  assert.equal(formatCountdown(-5000), "0d 00h 00m 00s");
});

test("countdownRemaining clamps ended and invalid deadlines to zero", () => {
  const now = Date.parse("2030-01-01T00:00:00Z");
  assert.equal(countdownRemaining("2030-01-01T00:00:10Z", now), 10_000);
  assert.equal(countdownRemaining("2029-12-31T00:00:00Z", now), 0);
  assert.equal(countdownRemaining("not a date", now), 0);
});

test("all nine templates are publishable; unknown ones fall back to minimalist", () => {
  assert.equal(COUNTDOWN_TEMPLATES.length, 9);
  for (const template of COUNTDOWN_TEMPLATES) assert.equal(normalizeCountdownTemplate(template), template);
  assert.equal(normalizeCountdownTemplate("fancy"), "minimalist");
});

test("page language picks the label language", () => {
  assert.equal(countdownLanguageFor("ar"), "ar");
  assert.equal(countdownLanguageFor("ar-EG"), "ar");
  assert.equal(countdownLanguageFor("en-GB"), "en");
  assert.equal(countdownLanguageFor(undefined), "en");
  assert.equal(countdownLanguageFor("sv"), "en");
});

const base: CountdownMarkupInput = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Summer <sale>",
  template: "ring",
  endsAt: "2030-01-02T00:00:00Z",
  createdAt: "2030-01-01T00:00:00Z",
  mode: "fixed",
  evergreenHours: 24,
  expiredAction: "text",
  expiredText: "",
  expiredImageUrl: null,
  digits: "latin",
  language: "en",
  colors: null,
};

test("countdownState splits the remaining time and fills each unit", () => {
  const now = Date.parse("2030-01-01T12:00:00Z");
  const state = countdownState(base, now);
  assert.deepEqual(state.parts, [0, 12, 0, 0]);
  assert.equal(state.fraction, 0.5);
  assert.deepEqual(state.fractions, [0, 0.5, 0, 0]);
  const evergreen = countdownState({ ...base, mode: "evergreen", evergreenHours: 2 }, now);
  assert.deepEqual(evergreen.parts, [0, 2, 0, 0]);
});

test("markup: escaped, localized, with Arabic-Indic digits and inline colours", () => {
  const now = Date.parse("2030-01-01T12:34:56Z");
  const html = countdownMarkup({
    ...base,
    language: "ar",
    digits: "arabic",
    now,
    colors: { background: "#FFFFFF", text: "#111111", accent: "#C2410C" },
  });
  assert.match(html, /aria-label="Summer &lt;sale&gt;"/);
  assert.match(html, /<span class="countdown-label">أيام<\/span>/);
  assert.match(html, /data-unit="hours" style="--p:0\.458"><span class="countdown-value">١١<\/span>/);
  assert.match(html, /style="--cd-bg:#FFFFFF;--cd-text:#111111;--cd-accent:#C2410C;--cd-on-accent:#FFFFFF;/);
  // Text action without a message falls back to the localized default.
  assert.match(html, /<div class="countdown-expired" hidden><p>انتهى هذا العرض<\/p><\/div>/);
});

test("markup: ended timers already show their expired state", () => {
  const now = Date.parse("2031-01-01T00:00:00Z");
  assert.match(countdownMarkup({ ...base, expiredAction: "hide", now }), /data-digits="latin" hidden>/);
  const image = countdownMarkup({
    ...base,
    expiredAction: "image",
    expiredImageUrl: "https://cdn.example.com/a.png",
    expiredText: "Gone",
    now,
  });
  assert.match(image, /<div class="countdown-units" hidden>/);
  assert.match(image, /<div class="countdown-expired"><img src="https:\/\/cdn\.example\.com\/a\.png" alt="Gone"><\/div>/);
  // An image action without an image keeps the zeroed timer, captioned.
  const frame = countdownMarkup({ ...base, expiredAction: "image", expiredText: "Gone", now });
  assert.match(frame, /<div class="countdown-units">/);
  assert.match(frame, /<div class="countdown-expired"><p>Gone<\/p><\/div>/);
});

/** Just enough DOM for `runCountdowns`, built from the markup's own structure. */
class FakeElement {
  hidden = false;
  textContent = "";
  readonly props = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly children: FakeElement[] = [];
  readonly attrs: Record<string, string>;
  constructor(attrs: Record<string, string> = {}, classes: string[] = []) {
    this.attrs = attrs;
    classes.forEach((c) => this.classes.add(c));
  }
  style = { setProperty: (name: string, value: string) => void this.props.set(name, value) };
  classList = { add: (name: string) => void this.classes.add(name) };
  get childNodes() {
    return this.children;
  }
  getAttribute(name: string) {
    return this.attrs[name] ?? null;
  }
  add(child: FakeElement) {
    this.children.push(child);
    return child;
  }
  private all(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
  querySelectorAll(selector: string): FakeElement[] {
    if (selector === "[data-unit]") return this.all().filter((el) => "data-unit" in el.attrs);
    if (selector === ".countdown[data-deadline]") {
      return this.all().filter((el) => el.classes.has("countdown") && "data-deadline" in el.attrs);
    }
    if (selector === "img") return this.all().filter((el) => el.classes.has("img"));
    if (selector.startsWith(".")) return this.all().filter((el) => el.classes.has(selector.slice(1)));
    throw new Error(`unsupported selector ${selector}`);
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function fakeTimer(attrs: Record<string, string>, options: { image?: boolean; caption?: boolean; dial?: boolean } = {}) {
  const root = new FakeElement();
  const node = root.add(new FakeElement(attrs, ["countdown"]));
  const dial = options.dial ? node.add(new FakeElement({}, ["countdown-dial"])) : null;
  const pct = dial ? dial.add(new FakeElement({}, ["countdown-pct"])) : null;
  const body = node.add(new FakeElement({}, ["countdown-units"]));
  const values = ["days", "hours", "minutes", "seconds"].map((unit) => {
    const el = body.add(new FakeElement({ "data-unit": unit }));
    return { unit: el, value: el.add(new FakeElement({}, ["countdown-value"])) };
  });
  const expired = node.add(new FakeElement({}, ["countdown-expired"]));
  expired.hidden = true;
  if (options.image) expired.add(new FakeElement({}, ["img"]));
  else if (options.caption) expired.add(new FakeElement({}, ["p"]));
  return { root, node, body, values, expired, pct };
}

test("runCountdowns ticks, localizes digits and applies the expired action", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.parse("2030-01-01T23:59:58Z") });
  const timer = fakeTimer(
    {
      "data-deadline": "2030-01-02T00:00:00Z",
      "data-start": "2030-01-01T00:00:00Z",
      "data-mode": "fixed",
      "data-expired": "text",
      "data-digits": "arabic",
    },
    { caption: true, dial: true },
  );
  runCountdowns(timer.root as unknown as ParentNode);
  assert.deepEqual(timer.values.map((v) => v.value.textContent), ["٠٠", "٠٠", "٠٠", "٠٢"]);
  assert.equal(timer.pct?.textContent, "١%");
  t.mock.timers.tick(2000);
  assert.equal(timer.body.hidden, true);
  assert.equal(timer.expired.hidden, false);
  assert.ok(timer.node.classes.has("countdown-ended"));
});

test("runCountdowns hides on 'hide' and keeps the zeroed timer for an image action without an image", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.parse("2030-01-03T00:00:00Z") });
  const hidden = fakeTimer({ "data-deadline": "2030-01-02T00:00:00Z", "data-expired": "hide" });
  runCountdowns(hidden.root as unknown as ParentNode);
  assert.equal(hidden.node.hidden, true);

  const frame = fakeTimer({ "data-deadline": "2030-01-02T00:00:00Z", "data-expired": "image" }, { caption: true });
  runCountdowns(frame.root as unknown as ParentNode);
  assert.equal(frame.body.hidden, false);
  assert.equal(frame.expired.hidden, false);
  assert.equal(frame.values[3]!.value.textContent, "00");

  const image = fakeTimer({ "data-deadline": "2030-01-02T00:00:00Z", "data-expired": "image" }, { image: true });
  runCountdowns(image.root as unknown as ParentNode);
  assert.equal(image.body.hidden, true);
  assert.equal(image.expired.hidden, false);
});

test("runCountdowns starts evergreen timers at the visitor's first view and remembers it", (t) => {
  const store = new Map<string, string>();
  const g = globalThis as { window?: unknown };
  const previous = g.window;
  g.window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  };
  t.after(() => {
    g.window = previous;
  });
  const start = Date.parse("2030-01-01T00:00:00Z");
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: start });
  const attrs = { "data-deadline": "2020-01-01T00:00:00Z", "data-mode": "evergreen", "data-hours": "2", "data-timer": "abc" };
  const first = fakeTimer(attrs);
  runCountdowns(first.root as unknown as ParentNode);
  assert.equal(store.get("sc-countdown-abc"), String(start));
  assert.deepEqual(first.values.map((v) => v.value.textContent), ["00", "02", "00", "00"]);
  // A later visit continues from the stored start instead of restarting.
  t.mock.timers.tick(30 * 60 * 1000);
  const again = fakeTimer(attrs);
  runCountdowns(again.root as unknown as ParentNode);
  assert.deepEqual(again.values.map((v) => v.value.textContent), ["00", "01", "30", "00"]);
  assert.equal(first.values[2]!.unit.props.get("--p"), String(30 / 60));
});

test("the published script is self-contained", () => {
  const source = runCountdowns.toString();
  // Evaluated on its own, as the publisher does, it must not reference module scope.
  const fn = new Function(`return (${source});`)() as (root: unknown) => void;
  assert.doesNotThrow(() => fn({ querySelectorAll: () => [] }));
});
