"use client";

import {
  CalendarPlusIcon,
  ImageIcon,
  MessageCircleQuestionIcon,
  QuoteIcon,
  GalleryHorizontalIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useContext,
  useMemo,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  parseFaqItems,
  parseLogos,
  sanitizeSiteUrl,
  styleToReactCss,
  type StyleBreakpoint,
} from "@systemcraft/shared";
import { safeHref } from "@/lib/sites/html-sanitize";
import type { BuilderBlock } from "../page-builder-blocks";
import { parseButtonContent } from "../page-builder-content";
import {
  countdownLanguageFor,
  countdownMarkup,
  formatCountdown,
} from "@/lib/sites/countdown";
import { expiredImageTarget } from "@/lib/marketing/countdown/expired-image";
import { resolveCountdownColors } from "@/lib/marketing/countdown/palette";
import { readCountdownSettings } from "@/lib/marketing/countdown/settings";
import { canvasLanguage } from "../page-builder-canvas-css";
import {
  BuilderDataContext,
  CanvasLookupsContext,
  BuilderViewContext,
  MergePreviewContext,
} from "./contexts";

/** The publisher's rule for image and video sources. */
function safeMediaUrl(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("https://")) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

/** Spacer height as the publisher resolves it: 32px unless a valid value up to 400. */
export function spacerHeight(settings: Record<string, string>): string {
  const raw = settings["height"] ?? "";
  return /^\d{1,3}$/.test(raw) ? String(Math.min(Number(raw), 400)) : "32";
}

function Placeholder({
  icon,
  children,
  style,
}: {
  icon?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={style}
      className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 px-4 py-5 text-center text-sm text-zinc-500 [&_svg]:size-4 [&_svg]:shrink-0"
    >
      {icon}
      <span>{children}</span>
    </div>
  );
}

/** One shared 1s clock for every countdown on the canvas; it runs only while one is mounted. */
const clock = (() => {
  const listeners = new Set<() => void>();
  let now = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const read = () => Math.floor(Date.now() / 1000) * 1000;
  return {
    subscribe(listener: () => void) {
      if (listeners.size === 0) {
        now = read();
        timer = setInterval(() => {
          now = read();
          listeners.forEach((notify) => notify());
        }, 1000);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
    snapshot() {
      return listeners.size === 0 ? read() : now;
    },
  };
})();

function useClock(): number | null {
  return useSyncExternalStore(clock.subscribe, clock.snapshot, () => null);
}

/** Same footprint as the live countdown, so loading and empty states never shift the layout. */
const SAMPLE_COUNTDOWN = formatCountdown(((3 * 24 + 12) * 3600 + 45 * 60 + 10) * 1000);

/**
 * The countdown as published: the timer's own template, ticking toward its real
 * deadline. Without a usable timer it shows sample digits and a hint instead.
 * Only text updates every second, so reduced-motion needs no special casing.
 */
function CountdownPreview({
  block,
  style,
}: {
  block: BuilderBlock;
  style: CSSProperties;
}) {
  const t = useTranslations("sites");
  const { timers, timersLoading } = useContext(BuilderDataContext);
  // AI section previews render blocks outside the builder: no document there.
  const view = useContext(BuilderViewContext);
  const { lang } = canvasLanguage(view?.document.settings as Record<string, string> | undefined);
  const now = useClock();
  const timerId = block.settings["timerId"] ?? "";
  const timer = timerId
    ? timers.find((item) => item.id === timerId)
    : undefined;

  if (timer) {
    const config = readCountdownSettings(timer.settings);
    const explicit = config.colors;
    const markup = countdownMarkup({
      id: timer.id,
      name: timer.name || t("builder.countdownFallback"),
      template: timer.template,
      endsAt: timer.endsAt,
      createdAt: timer.createdAt,
      mode: config.mode,
      evergreenHours: config.evergreenHours,
      expiredAction: config.expiredAction,
      expiredText: config.expiredText,
      expiredImageUrl: expiredImageTarget(
        config.expiredImageUrl,
        typeof window === "undefined" ? null : window.location.origin,
      ),
      digits: config.digits,
      language: countdownLanguageFor(lang),
      // Explicit timer colours only; otherwise the canvas's brand-board CSS
      // variables apply, as on the published page.
      colors:
        explicit.background || explicit.text || explicit.accent
          ? resolveCountdownColors({ explicit })
          : null,
      now: now ?? Date.parse(timer.endsAt) - 99_925_000,
    });
    return (
      <div style={style}>
        {/* Our own escaped markup (lib/sites/countdown), identical to the publisher's. */}
        <div dangerouslySetInnerHTML={{ __html: markup }} />
      </div>
    );
  }

  const hint = timersLoading
    ? t("builder.countdownLoading")
    : timerId
      ? t("builder.countdownMissing")
      : t("builder.chooseTimer");
  return (
    <div style={style}>
      <div
        className="rounded-lg border border-dashed border-zinc-300 px-4 py-2 text-center"
        aria-busy={timersLoading || undefined}
      >
        <div
          className={`countdown countdown-minimalist text-zinc-400! ${timersLoading ? "motion-safe:animate-pulse" : ""}`}
          aria-hidden="true"
        >
          {SAMPLE_COUNTDOWN}
        </div>
        <p className="mx-auto mb-0! text-xs! text-zinc-500!">{hint}</p>
      </div>
    </div>
  );
}

/**
 * Renders a block with the published markup and classes, styled through
 * `styleToReactCss`, so the canvas typography and spacing match the live page.
 * Interactive behavior (links, popups, accordions) is inert in the editor.
 */
export function BlockPreview({
  block: source,
  breakpoint,
}: {
  block: BuilderBlock;
  breakpoint: StyleBreakpoint;
}) {
  const t = useTranslations("sites");
  const lookups = useContext(CanvasLookupsContext);
  // Merge fields resolve with the publisher's resolver; the stored block keeps the raw tokens.
  const { merger } = useContext(MergePreviewContext);
  const block = useMemo(() => merger.block(source), [merger, source]);
  const scope = block.type === "spacer" ? "spacer" : "block";
  const settings =
    block.type === "spacer"
      ? { ...block.settings, height: spacerHeight(block.settings) }
      : block.settings;
  const style = styleToReactCss(settings, breakpoint, scope, {
    includeHidden: false,
  }) as CSSProperties;

  switch (block.type) {
    case "heading":
      return <h2 style={style}>{block.content}</h2>;
    case "text":
      return <p style={style}>{block.content}</p>;
    case "divider":
      return <hr style={style} />;
    case "spacer": {
      const height = style.height ?? "32px";
      return (
        <div
          style={style}
          aria-hidden="true"
          className="relative grid place-items-center overflow-hidden text-[11px] text-zinc-400 tabular-nums"
        >
          <span className="absolute inset-0 rounded border border-dashed border-zinc-300 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgb(0_0_0/0.025)_6px,rgb(0_0_0/0.025)_12px)]" />
          <span className="relative">
            {t("builder.block.spacer")} · {String(height)}
          </span>
        </div>
      );
    }
    case "form": {
      const name = lookups.forms[block.settings["formId"] ?? ""];
      return (
        <section style={style}>
          {block.content ? <h2>{block.content}</h2> : null}
          <Placeholder>
            {name ? (
              <>
                <strong className="font-medium text-zinc-800">{name}</strong>
              </>
            ) : (
              t("builder.choosePublishedForm")
            )}
          </Placeholder>
        </section>
      );
    }
    case "image": {
      const url = safeMediaUrl(block.settings["url"]);
      return url ? (
        <p style={style}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={block.content}
            style={{ maxWidth: "100%" }}
            loading="lazy"
            decoding="async"
          />
        </p>
      ) : (
        <Placeholder icon={<ImageIcon aria-hidden />} style={style}>
          {t("builder.imageHint")}
        </Placeholder>
      );
    }
    case "video": {
      const url = safeMediaUrl(block.settings["url"]);
      return url ? (
        <p style={style}>
          <video src={url} style={{ maxWidth: "100%" }} preload="metadata" />
        </p>
      ) : (
        <Placeholder style={style}>{t("builder.videoHint")}</Placeholder>
      );
    }
    case "button": {
      // The publisher links only `https://url Label` with a safe URL; anything else is plain text.
      const { url, label } = parseButtonContent(block.content);
      if (!url || !safeHref(url)) {
        return (
          <p className="relative" style={style}>
            {block.content}
            <span className="pointer-events-none absolute start-0 -top-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] leading-normal font-medium text-amber-900">
              {t("builder.buttonNotLinked")}
            </span>
          </p>
        );
      }
      return (
        <p style={style}>
          <a
            className="button"
            href="#"
            tabIndex={-1}
            onClick={(event) => event.preventDefault()}
          >
            {label || t("builder.block.button")}
          </a>
        </p>
      );
    }
    case "booking":
      return (
        <div
          style={style}
          className="flex items-center gap-3 rounded-lg border border-dashed border-foreground/30 px-4 py-6 text-sm text-foreground/70"
        >
          <CalendarPlusIcon className="size-5 shrink-0" aria-hidden />
          {block.settings["widgetId"]
            ? t("builder.booking.preview")
            : t("builder.booking.choose")}
        </div>
      );
    case "countdown":
      return <CountdownPreview block={block} style={style} />;
    case "popup":
      return (
        <div style={style}>
          <button className="button" type="button" tabIndex={-1}>
            {block.content || t("builder.popupDefault")}
          </button>
        </div>
      );
    case "testimonial": {
      const avatar = sanitizeSiteUrl(block.settings["avatar"]);
      const author = (block.settings["author"] ?? "").trim();
      const role = (block.settings["role"] ?? "").trim();
      if (!block.content.trim() && !author) {
        return (
          <Placeholder icon={<QuoteIcon aria-hidden />} style={style}>
            {t("builder.blocks2.testimonial.empty")}
          </Placeholder>
        );
      }
      return (
        <figure className="testimonial" style={style}>
          <blockquote>
            <p>{block.content}</p>
          </blockquote>
          {author || role || avatar ? (
            <figcaption>
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="testimonial-avatar"
                  src={avatar}
                  alt=""
                  loading="lazy"
                />
              ) : null}
              <span>
                {author ? <strong>{author}</strong> : null}
                {role ? <span className="testimonial-role">{role}</span> : null}
              </span>
            </figcaption>
          ) : null}
        </figure>
      );
    }
    case "faq": {
      const items = parseFaqItems(block.content);
      if (items.length === 0) {
        return (
          <Placeholder
            icon={<MessageCircleQuestionIcon aria-hidden />}
            style={style}
          >
            {t("builder.blocks2.faq.empty")}
          </Placeholder>
        );
      }
      return (
        <div className="faq" style={style}>
          {items.map((item, index) => (
            <details key={index} open={index === 0}>
              <summary onClick={(event) => event.preventDefault()}>
                {item.question}
              </summary>
              {item.answer.map((line, lineIndex) => (
                <p key={lineIndex}>{line}</p>
              ))}
            </details>
          ))}
        </div>
      );
    }
    case "logos": {
      const logos = parseLogos(block.settings["urls"] ?? "");
      if (logos.length === 0) {
        return (
          <Placeholder
            icon={<GalleryHorizontalIcon aria-hidden />}
            style={style}
          >
            {t("builder.blocks2.logos.empty")}
          </Placeholder>
        );
      }
      return (
        <div className="logos" style={style}>
          {block.content.trim() ? (
            <p className="logos-caption">{block.content.trim()}</p>
          ) : null}
          <ul>
            {logos.map((logo, index) => (
              <li key={index}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logo.url} alt={logo.alt} loading="lazy" />
              </li>
            ))}
          </ul>
        </div>
      );
    }
    default:
      return <p style={style}>{block.content}</p>;
  }
}
