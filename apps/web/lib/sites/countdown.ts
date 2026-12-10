/**
 * Countdown markup shared by the published page (`snapshot.ts`) and the
 * builder canvas, so both show the timer's own template (all nine styles),
 * labels in the page language, the timer's colours and its expired action.
 * The published page ticks with `runCountdowns`, injected as an inline
 * script via `toString()`, so it must stay self-contained (no imports, no
 * helpers from outside its body).
 */
import {
  COUNTDOWN_LABELS,
  localizeDigits,
  type CountdownLanguage,
} from "../marketing/countdown/labels";
import { countdownShades, type CountdownColorSet } from "../marketing/countdown/palette";

export const COUNTDOWN_TEMPLATES = [
  "minimalist",
  "simple",
  "progress",
  "ring",
  "wheel",
  "deadline_dial",
  "round_grid",
  "array_view",
  "square_box",
] as const;
export type CountdownTemplate = (typeof COUNTDOWN_TEMPLATES)[number];

/** Unknown templates publish as `minimalist`. */
export function normalizeCountdownTemplate(value: string): CountdownTemplate {
  return (COUNTDOWN_TEMPLATES as readonly string[]).includes(value)
    ? (value as CountdownTemplate)
    : "minimalist";
}

/** Milliseconds left until `endsAt`, never negative; 0 for an unparsable date. */
export function countdownRemaining(endsAt: string, now: number): number {
  const end = new Date(endsAt).getTime();
  return Number.isFinite(end) ? Math.max(0, end - now) : 0;
}

/** `3d 12h 45m 10s`: days unpadded, the rest two digits (screen-reader summary). */
export function formatCountdown(remainingMs: number): string {
  let seconds = Math.floor(Math.max(0, remainingMs) / 1000);
  const days = Math.floor(seconds / 86400);
  seconds -= days * 86400;
  const hours = Math.floor(seconds / 3600);
  seconds -= hours * 3600;
  const minutes = Math.floor(seconds / 60);
  seconds -= minutes * 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}

/** Label language for a page's `lang` tag: Arabic pages get Arabic labels. */
export function countdownLanguageFor(lang: string | null | undefined): CountdownLanguage {
  return lang?.trim().toLowerCase().split(/[-_]/)[0] === "ar" ? "ar" : "en";
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type CountdownMarkupInput = {
  id: string;
  name?: string;
  template: string;
  endsAt: string;
  createdAt?: string;
  mode: "fixed" | "evergreen";
  evergreenHours: number;
  expiredAction: "hide" | "text" | "image";
  expiredText: string;
  /** Absolute or same-origin image URL already validated by the caller. */
  expiredImageUrl: string | null;
  digits: "latin" | "arabic";
  language: CountdownLanguage;
  /** Inline colours; null leaves the page's brand-board CSS variables in charge. */
  colors: CountdownColorSet | null;
  /** Clock for the initial values (canvas); null renders zeros for the script to fill. */
  now?: number | null;
};

/** Values and fill fractions for each unit at `now` (shared with the canvas). */
export function countdownState(input: Pick<CountdownMarkupInput, "endsAt" | "createdAt" | "mode" | "evergreenHours">, now: number) {
  let end = new Date(input.endsAt).getTime();
  let start = new Date(input.createdAt ?? "").getTime();
  if (input.mode === "evergreen") {
    start = now;
    end = now + Math.max(1, input.evergreenHours) * 3_600_000;
  }
  if (!Number.isFinite(end)) end = now;
  if (!Number.isFinite(start) || start >= end) start = end - 86_400_000;
  const total = Math.max(1000, end - start);
  const left = Math.max(0, end - now);
  const s = Math.floor(left / 1000);
  const parts = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
  const max = [Math.max(1, Math.ceil(total / 86_400_000)), 24, 60, 60];
  return {
    left,
    fraction: Math.min(1, left / total),
    parts,
    fractions: parts.map((part, index) => Math.min(1, part / max[index]!)),
  };
}

function colorStyle(colors: CountdownColorSet | null): string {
  if (!colors) return "";
  const shade = countdownShades(colors);
  return ` style="--cd-bg:${shade.background};--cd-text:${shade.text};--cd-accent:${shade.accent};--cd-on-accent:${shade.onAccent};--cd-track:${shade.track};--cd-label:${shade.label};--cd-tint:${shade.tint}"`;
}

/** Markup of one countdown; every value written here is escaped. */
export function countdownMarkup(input: CountdownMarkupInput): string {
  const template = normalizeCountdownTemplate(input.template);
  const labels = COUNTDOWN_LABELS[input.language];
  const state = input.now == null ? null : countdownState(input, input.now);
  const pad = (n: number) => localizeDigits(n < 10 ? `0${n}` : String(n), input.digits);
  const fraction = (value: number) => String(Math.round(value * 1000) / 1000);
  const units = ["days", "hours", "minutes", "seconds"]
    .map((unit, index) => {
      const value = state ? pad(state.parts[index]!) : pad(0);
      const p = state ? fraction(state.fractions[index]!) : "0";
      return `<div class="countdown-unit" data-unit="${unit}" style="--p:${p}"><span class="countdown-value">${value}</span><span class="countdown-label">${esc(labels.units[index]!)}</span></div>`;
    })
    .join("");
  const total = state ? fraction(state.fraction) : "1";
  const pct = localizeDigits(String(state ? Math.ceil(state.fraction * 100) : 100), input.digits);
  const dial =
    template === "deadline_dial"
      ? `<div class="countdown-dial" style="--p:${total}" aria-hidden="true"><span class="countdown-pct">${pct}%</span></div>`
      : "";
  const bar =
    template === "progress"
      ? `<div class="countdown-bar" style="--p:${total}" aria-hidden="true"><span></span></div>`
      : "";
  const caption = input.expiredText.trim() || (input.expiredAction === "text" ? labels.ended : "");
  let expired = "";
  if (input.expiredAction === "image" && input.expiredImageUrl) {
    expired = `<img src="${esc(input.expiredImageUrl)}" alt="${esc(caption || labels.ended)}">`;
  } else if (input.expiredAction !== "hide" && caption) {
    expired = `<p>${esc(caption)}</p>`;
  }
  const ended = state !== null && state.left <= 0;
  const attrs = [
    `class="countdown countdown-${template}${ended ? " countdown-ended" : ""}"`,
    `role="timer"`,
    `aria-label="${esc(input.name?.trim() || labels.title)}"`,
    `data-timer="${esc(input.id)}"`,
    `data-deadline="${esc(input.endsAt)}"`,
    input.createdAt ? `data-start="${esc(input.createdAt)}"` : "",
    `data-mode="${input.mode}"`,
    `data-hours="${Math.max(1, Math.floor(input.evergreenHours))}"`,
    `data-expired="${input.expiredAction}"`,
    `data-digits="${input.digits}"`,
    ended && input.expiredAction === "hide" ? "hidden" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const showExpired = ended && expired !== "";
  const hideBody = ended && (input.expiredAction === "text" || (input.expiredAction === "image" && !!input.expiredImageUrl));
  return `<div ${attrs}${colorStyle(input.colors)}>${dial}<div class="countdown-units"${hideBody ? " hidden" : ""}>${units}</div>${bar}<div class="countdown-expired"${showExpired ? "" : " hidden"}>${expired}</div></div>`;
}

/**
 * Ticks every countdown under `root` once a second. Evergreen timers start at
 * the visitor's first view (kept in localStorage). On expiry the configured
 * action runs: hide the timer, or swap the units for the message / image (an
 * image action without an image keeps the zeroed timer with its caption).
 */
export function runCountdowns(root: ParentNode): void {
  const AR = "٠١٢٣٤٥٦٧٨٩";
  function local(text: string, mode: string | null): string {
    return mode === "arabic"
      ? text.replace(/[0-9]/g, function (d) {
          return AR.charAt(Number(d));
        })
      : text;
  }
  function pad(n: number): string {
    return n < 10 ? "0" + n : String(n);
  }
  const nodes = root.querySelectorAll<HTMLElement>(".countdown[data-deadline]");
  Array.prototype.forEach.call(nodes, function (node: HTMLElement) {
    const digits = node.getAttribute("data-digits");
    let end = new Date(node.getAttribute("data-deadline") || "").getTime();
    let start = new Date(node.getAttribute("data-start") || "").getTime();
    if (node.getAttribute("data-mode") === "evergreen") {
      const hours = Number(node.getAttribute("data-hours")) || 24;
      const key = "sc-countdown-" + node.getAttribute("data-timer");
      let first = Date.now();
      try {
        const saved = Number(window.localStorage.getItem(key));
        if (saved > 0 && saved <= first) first = saved;
        else window.localStorage.setItem(key, String(first));
      } catch {
        // Storage blocked: the countdown restarts on each view.
      }
      start = first;
      end = first + hours * 3600000;
    }
    if (!isFinite(end)) end = Date.now();
    if (!isFinite(start) || start >= end) start = end - 86400000;
    const total = Math.max(1000, end - start);
    const max = [Math.max(1, Math.ceil(total / 86400000)), 24, 60, 60];
    const units = node.querySelectorAll<HTMLElement>("[data-unit]");
    const dial = node.querySelector<HTMLElement>(".countdown-dial");
    const pct = node.querySelector<HTMLElement>(".countdown-pct");
    const bar = node.querySelector<HTMLElement>(".countdown-bar");
    function expire() {
      const action = node.getAttribute("data-expired");
      if (action === "hide") {
        node.hidden = true;
        return;
      }
      const expired = node.querySelector<HTMLElement>(".countdown-expired");
      const hasImage = !!(expired && expired.querySelector("img"));
      if (action === "text" || (action === "image" && hasImage)) {
        const body = node.querySelector<HTMLElement>(".countdown-units");
        if (body) body.hidden = true;
        if (dial) dial.hidden = true;
        if (bar) bar.hidden = true;
      }
      if (expired && expired.childNodes.length > 0) expired.hidden = false;
      node.classList.add("countdown-ended");
    }
    function tick(): boolean {
      const left = Math.max(0, end - Date.now());
      const s = Math.floor(left / 1000);
      const parts = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
      for (let i = 0; i < units.length && i < 4; i++) {
        const unit = units[i]!;
        const value = unit.querySelector<HTMLElement>(".countdown-value");
        if (value) value.textContent = local(pad(parts[i]!), digits);
        unit.style.setProperty("--p", String(Math.min(1, parts[i]! / max[i]!)));
      }
      const fraction = Math.min(1, left / total);
      if (dial) dial.style.setProperty("--p", String(fraction));
      if (bar) bar.style.setProperty("--p", String(fraction));
      if (pct) pct.textContent = local(String(Math.ceil(fraction * 100)), digits) + "%";
      if (left <= 0) {
        expire();
        return false;
      }
      return true;
    }
    if (tick()) {
      const timer = setInterval(function () {
        if (!tick()) clearInterval(timer);
      }, 1000);
    }
  });
}
