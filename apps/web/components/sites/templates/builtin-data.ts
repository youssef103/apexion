import type {
  SiteBlock,
  SiteTemplatePagePayload,
  SiteTemplateSection,
} from "@systemcraft/shared";

/**
 * Built-in section and page templates, as data. Every visible string is a
 * message key (`text("heroCentered.heading")` resolves to
 * `sites.templates.content.heroCentered.heading`), so the same definitions
 * serve every locale. Ids are minted when a template is built, never stored,
 * which is what gives each insert fresh ids.
 */

export type BuildContext = {
  /** Resolves a content key (relative to `templates.content`) to text. */
  text: (key: string) => string;
  /** Mints one uuid. */
  id: () => string;
};

export type SectionCategory =
  | "hero"
  | "features"
  | "proof"
  | "faq"
  | "pricing"
  | "cta"
  | "contact"
  | "footer";

export type PageCategory =
  "landing" | "funnel" | "webinar" | "website" | "thankYou";

export type BuiltinSectionTemplate = {
  id: string;
  kind: "section";
  category: SectionCategory;
  /** False for building blocks that only page templates use. */
  gallery: boolean;
  build: (ctx: BuildContext) => SiteTemplateSection;
};

export type BuiltinPageTemplate = {
  id: string;
  kind: "page";
  category: PageCategory;
  build: (ctx: BuildContext) => SiteTemplatePagePayload;
};

export const SECTION_CATEGORIES: readonly SectionCategory[] = [
  "hero",
  "features",
  "proof",
  "faq",
  "pricing",
  "cta",
  "contact",
  "footer",
];

export const PAGE_CATEGORIES: readonly PageCategory[] = [
  "landing",
  "funnel",
  "webinar",
  "website",
  "thankYou",
];

/**
 * Buttons only publish with an absolute http(s) address, so a template button
 * points here until the author sets the real link.
 */
export const PLACEHOLDER_LINK = "https://example.com";

const DARK = "#0f172a";
const LIGHT = "#f8fafc";
const ACCENT = "#2563eb";
const WHITE = "#ffffff";
const MUTED = "#475569";
const MUTED_ON_DARK = "#cbd5e1";

type Settings = Record<string, string>;

function block(
  ctx: BuildContext,
  type: SiteBlock["type"],
  content: string,
  settings: Settings = {},
): SiteBlock {
  return { id: ctx.id(), type, content, settings };
}

const heading = (ctx: BuildContext, key: string, settings?: Settings) =>
  block(ctx, "heading", ctx.text(key), settings);
const text = (ctx: BuildContext, key: string, settings?: Settings) =>
  block(ctx, "text", ctx.text(key), settings);
const button = (ctx: BuildContext, key: string, settings?: Settings) =>
  block(ctx, "button", `${PLACEHOLDER_LINK} ${ctx.text(key)}`, settings);
const image = (ctx: BuildContext, key: string, settings?: Settings) =>
  block(ctx, "image", ctx.text(key), settings);
const form = (ctx: BuildContext, key: string, settings?: Settings) =>
  block(ctx, "form", ctx.text(key), settings);

function section(
  ctx: BuildContext,
  templateId: string,
  settings: Settings,
  columns: SiteBlock[][],
): SiteTemplateSection {
  return {
    id: ctx.id(),
    name: ctx.text(`${templateId}.name`),
    settings,
    columns: columns.map((blocks) => ({ id: ctx.id(), blocks })),
  };
}

const bigHeading = (size: number, tablet: number, phone: number): Settings => ({
  fontSize: `${size}px`,
  "tablet.fontSize": `${tablet}px`,
  "phone.fontSize": `${phone}px`,
});

const SECTIONS: BuiltinSectionTemplate[] = [
  {
    id: "heroCentered",
    kind: "section",
    category: "hero",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "heroCentered",
        {
          background: DARK,
          color: WHITE,
          align: "center",
          paddingY: "96",
          "phone.paddingY": "56",
          gap: "24",
        },
        [
          [
            heading(ctx, "heroCentered.heading", bigHeading(52, 42, 30)),
            text(ctx, "heroCentered.text", {
              fontSize: "20px",
              color: MUTED_ON_DARK,
              "phone.fontSize": "17px",
            }),
            button(ctx, "heroCentered.button"),
          ],
        ],
      ),
  },
  {
    id: "heroSplit",
    kind: "section",
    category: "hero",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "heroSplit",
        {
          paddingY: "80",
          "phone.paddingY": "48",
          gap: "48",
          "phone.gap": "24",
        },
        [
          [
            heading(ctx, "heroSplit.heading", bigHeading(44, 36, 30)),
            text(ctx, "heroSplit.text", { fontSize: "18px", color: MUTED }),
            button(ctx, "heroSplit.button"),
          ],
          [image(ctx, "heroSplit.image", { radius: "12px" })],
        ],
      ),
  },
  {
    id: "heroLeadForm",
    kind: "section",
    category: "hero",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "heroLeadForm",
        {
          background: LIGHT,
          paddingY: "80",
          "phone.paddingY": "48",
          gap: "48",
          "phone.gap": "24",
        },
        [
          [
            heading(ctx, "heroLeadForm.heading", bigHeading(42, 34, 28)),
            text(ctx, "heroLeadForm.text", { fontSize: "18px", color: MUTED }),
            text(ctx, "heroLeadForm.trust", { fontSize: "14px", color: MUTED }),
          ],
          [form(ctx, "heroLeadForm.formTitle")],
        ],
      ),
  },
  {
    id: "countdownBanner",
    kind: "section",
    category: "hero",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "countdownBanner",
        {
          background: ACCENT,
          color: WHITE,
          align: "center",
          paddingY: "64",
          "phone.paddingY": "40",
          gap: "20",
        },
        [
          [
            heading(ctx, "countdownBanner.heading", bigHeading(38, 34, 26)),
            block(ctx, "countdown", ctx.text("countdownBanner.timer")),
            text(ctx, "countdownBanner.text", { fontSize: "18px" }),
            button(ctx, "countdownBanner.button"),
          ],
        ],
      ),
  },
  {
    id: "features3",
    kind: "section",
    category: "features",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "features3",
        {
          paddingY: "72",
          "phone.paddingY": "40",
          gap: "32",
          "phone.gap": "20",
        },
        [1, 2, 3].map((n) => [
          heading(ctx, `features3.title${n}`, { fontSize: "22px" }),
          text(ctx, `features3.text${n}`, { color: MUTED }),
        ]),
      ),
  },
  {
    id: "stats3",
    kind: "section",
    category: "features",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "stats3",
        {
          background: LIGHT,
          align: "center",
          paddingY: "56",
          "phone.paddingY": "36",
          gap: "32",
          "phone.gap": "20",
        },
        [1, 2, 3].map((n) => [
          heading(ctx, `stats3.value${n}`, {
            ...bigHeading(44, 40, 36),
            color: ACCENT,
          }),
          text(ctx, `stats3.label${n}`, { color: MUTED }),
        ]),
      ),
  },
  {
    id: "splitImageText",
    kind: "section",
    category: "features",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "splitImageText",
        {
          paddingY: "72",
          "phone.paddingY": "40",
          gap: "48",
          "phone.gap": "24",
        },
        [
          [image(ctx, "splitImageText.image", { radius: "12px" })],
          [
            heading(ctx, "splitImageText.heading", bigHeading(32, 30, 26)),
            text(ctx, "splitImageText.text", { color: MUTED }),
            button(ctx, "splitImageText.button"),
          ],
        ],
      ),
  },
  {
    id: "testimonial",
    kind: "section",
    category: "proof",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "testimonial",
        {
          background: LIGHT,
          align: "center",
          paddingY: "72",
          "phone.paddingY": "40",
        },
        [
          [
            block(ctx, "testimonial", ctx.text("testimonial.quote"), {
              author: ctx.text("testimonial.author"),
              role: ctx.text("testimonial.role"),
              fontSize: "22px",
              "phone.fontSize": "18px",
            }),
          ],
        ],
      ),
  },
  {
    id: "testimonials3",
    kind: "section",
    category: "proof",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "testimonials3",
        { paddingY: "72", "phone.paddingY": "40", gap: "24" },
        [1, 2, 3].map((n) => [
          block(ctx, "testimonial", ctx.text(`testimonials3.quote${n}`), {
            author: ctx.text(`testimonials3.author${n}`),
            role: ctx.text(`testimonials3.role${n}`),
          }),
        ]),
      ),
  },
  {
    id: "logos",
    kind: "section",
    category: "proof",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "logos",
        { align: "center", paddingY: "40", "phone.paddingY": "28" },
        // The urls start empty: the logos block publishes nothing until the
        // author adds images, so no stock marks are ever shown as customers.
        [[block(ctx, "logos", ctx.text("logos.caption"), { urls: "" })]],
      ),
  },
  {
    id: "faq",
    kind: "section",
    category: "faq",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "faq",
        { paddingY: "72", "phone.paddingY": "40", gap: "24" },
        [
          [
            heading(ctx, "faq.heading", {
              align: "center",
              ...bigHeading(34, 32, 26),
            }),
            block(
              ctx,
              "faq",
              [1, 2, 3, 4]
                .map(
                  (n) => `${ctx.text(`faq.q${n}`)}\n${ctx.text(`faq.a${n}`)}`,
                )
                .join("\n\n"),
            ),
          ],
        ],
      ),
  },
  {
    id: "pricing3",
    kind: "section",
    category: "pricing",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "pricing3",
        {
          background: LIGHT,
          align: "center",
          paddingY: "72",
          "phone.paddingY": "40",
          gap: "24",
        },
        [1, 2, 3].map((n) => {
          const featured = n === 2;
          return [
            heading(ctx, `pricing3.plan${n}`, {
              fontSize: "20px",
              ...(featured ? { color: ACCENT } : {}),
            }),
            heading(ctx, `pricing3.price${n}`, {
              fontSize: "40px",
              ...(featured ? { color: ACCENT } : {}),
            }),
            text(ctx, `pricing3.features${n}`, { color: MUTED }),
            button(ctx, `pricing3.button${n}`),
          ];
        }),
      ),
  },
  {
    id: "ctaBanner",
    kind: "section",
    category: "cta",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "ctaBanner",
        {
          background: ACCENT,
          color: WHITE,
          align: "center",
          paddingY: "72",
          "phone.paddingY": "44",
          gap: "20",
        },
        [
          [
            heading(ctx, "ctaBanner.heading", bigHeading(36, 32, 26)),
            text(ctx, "ctaBanner.text", { fontSize: "18px" }),
            button(ctx, "ctaBanner.button"),
          ],
        ],
      ),
  },
  {
    id: "contactForm",
    kind: "section",
    category: "contact",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "contactForm",
        {
          paddingY: "72",
          "phone.paddingY": "40",
          gap: "48",
          "phone.gap": "24",
        },
        [
          [
            heading(ctx, "contactForm.heading", bigHeading(34, 32, 26)),
            text(ctx, "contactForm.text", { color: MUTED }),
            text(ctx, "contactForm.details", { color: MUTED }),
          ],
          [form(ctx, "contactForm.formTitle")],
        ],
      ),
  },
  {
    id: "footer",
    kind: "section",
    category: "footer",
    gallery: true,
    build: (ctx) =>
      section(
        ctx,
        "footer",
        {
          background: DARK,
          color: "#e2e8f0",
          paddingY: "48",
          "phone.paddingY": "32",
          gap: "32",
          "phone.gap": "20",
        },
        [
          [
            heading(ctx, "footer.brand", { fontSize: "20px" }),
            text(ctx, "footer.about", {
              fontSize: "14px",
              color: MUTED_ON_DARK,
            }),
          ],
          [
            heading(ctx, "footer.companyTitle", { fontSize: "16px" }),
            text(ctx, "footer.companyLinks", {
              fontSize: "14px",
              color: MUTED_ON_DARK,
            }),
          ],
          [
            heading(ctx, "footer.contactTitle", { fontSize: "16px" }),
            text(ctx, "footer.contactDetails", {
              fontSize: "14px",
              color: MUTED_ON_DARK,
            }),
          ],
        ],
      ),
  },
  // Building blocks for page templates only.
  {
    id: "webinarHero",
    kind: "section",
    category: "hero",
    gallery: false,
    build: (ctx) =>
      section(
        ctx,
        "webinarHero",
        {
          background: DARK,
          color: WHITE,
          align: "center",
          paddingY: "80",
          "phone.paddingY": "48",
          gap: "20",
        },
        [
          [
            text(ctx, "webinarHero.eyebrow", {
              fontSize: "14px",
              color: MUTED_ON_DARK,
            }),
            heading(ctx, "webinarHero.heading", bigHeading(46, 38, 28)),
            text(ctx, "webinarHero.text", {
              fontSize: "18px",
              color: MUTED_ON_DARK,
            }),
            block(ctx, "countdown", ctx.text("webinarHero.timer")),
            button(ctx, "webinarHero.button"),
          ],
        ],
      ),
  },
  {
    id: "webinarLearn",
    kind: "section",
    category: "features",
    gallery: false,
    build: (ctx) =>
      section(
        ctx,
        "webinarLearn",
        {
          paddingY: "72",
          "phone.paddingY": "40",
          gap: "32",
          "phone.gap": "20",
        },
        [1, 2, 3].map((n) => [
          heading(ctx, `webinarLearn.title${n}`, { fontSize: "22px" }),
          text(ctx, `webinarLearn.text${n}`, { color: MUTED }),
        ]),
      ),
  },
  {
    id: "webinarSpeaker",
    kind: "section",
    category: "proof",
    gallery: false,
    build: (ctx) =>
      section(
        ctx,
        "webinarSpeaker",
        {
          background: LIGHT,
          paddingY: "64",
          "phone.paddingY": "40",
          gap: "40",
          "phone.gap": "20",
        },
        [
          [image(ctx, "webinarSpeaker.image", { radius: "16px", width: "60" })],
          [
            heading(ctx, "webinarSpeaker.host", { fontSize: "28px" }),
            text(ctx, "webinarSpeaker.role", { color: ACCENT }),
            text(ctx, "webinarSpeaker.bio", { color: MUTED }),
          ],
        ],
      ),
  },
  {
    id: "webinarForm",
    kind: "section",
    category: "contact",
    gallery: false,
    build: (ctx) =>
      section(
        ctx,
        "webinarForm",
        { align: "center", paddingY: "72", "phone.paddingY": "40", gap: "16" },
        [
          [
            heading(ctx, "webinarForm.heading", bigHeading(34, 32, 26)),
            text(ctx, "webinarForm.text", { color: MUTED }),
            form(ctx, "webinarForm.formTitle"),
          ],
        ],
      ),
  },
  {
    id: "thankYouHero",
    kind: "section",
    category: "cta",
    gallery: false,
    build: (ctx) =>
      section(
        ctx,
        "thankYouHero",
        {
          background: LIGHT,
          align: "center",
          paddingY: "96",
          "phone.paddingY": "56",
          gap: "20",
        },
        [
          [
            heading(ctx, "thankYouHero.heading", bigHeading(44, 38, 30)),
            text(ctx, "thankYouHero.text", { fontSize: "18px", color: MUTED }),
            button(ctx, "thankYouHero.button"),
          ],
        ],
      ),
  },
  {
    id: "thankYouSteps",
    kind: "section",
    category: "features",
    gallery: false,
    build: (ctx) =>
      section(
        ctx,
        "thankYouSteps",
        {
          paddingY: "64",
          "phone.paddingY": "40",
          gap: "32",
          "phone.gap": "20",
        },
        [1, 2, 3].map((n) => [
          heading(ctx, `thankYouSteps.title${n}`, { fontSize: "20px" }),
          text(ctx, `thankYouSteps.text${n}`, { color: MUTED }),
        ]),
      ),
  },
];

export const BUILTIN_SECTION_TEMPLATES: readonly BuiltinSectionTemplate[] =
  SECTIONS;

const sectionById = new Map(
  SECTIONS.map((template) => [template.id, template]),
);

function page(
  id: string,
  category: PageCategory,
  sectionIds: readonly string[],
): BuiltinPageTemplate {
  return {
    id,
    kind: "page",
    category,
    build: (ctx) => ({
      blocks: [],
      sections: sectionIds.map((sectionId) => {
        const template = sectionById.get(sectionId);
        if (!template) throw new Error(`Unknown section template ${sectionId}`);
        return template.build(ctx);
      }),
    }),
  };
}

export const BUILTIN_PAGE_TEMPLATES: readonly BuiltinPageTemplate[] = [
  page("landingPage", "landing", [
    "heroCentered",
    "logos",
    "features3",
    "testimonial",
    "pricing3",
    "faq",
    "ctaBanner",
    "footer",
  ]),
  page("leadCapture", "funnel", ["heroLeadForm", "logos", "testimonials3"]),
  page("webinarRegistration", "webinar", [
    "webinarHero",
    "webinarLearn",
    "webinarSpeaker",
    "webinarForm",
  ]),
  page("businessSite", "website", [
    "heroSplit",
    "features3",
    "splitImageText",
    "testimonials3",
    "contactForm",
    "footer",
  ]),
  page("thankYou", "funnel", ["thankYouHero", "thankYouSteps"]),
];

/** Every built-in, for lookups by kind and id. */
export function findBuiltinSection(id: string) {
  return sectionById.get(id) ?? null;
}

export function findBuiltinPage(id: string) {
  return BUILTIN_PAGE_TEMPLATES.find((template) => template.id === id) ?? null;
}
