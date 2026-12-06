import type { SiteDocument, SiteKind } from "@systemcraft/shared";

const id = () => crypto.randomUUID();

export type DefaultDocumentOptions = {
  /** The object's name, used to seed documents that repeat it (webinars). */
  name?: string;
};

/** A sensible starting document for each kind, used by the create dialogs. */
export function defaultDocument(
  kind: SiteKind,
  options: DefaultDocumentOptions = {},
): SiteDocument {
  switch (kind) {
    case "funnels":
      return {
        kind,
        version: 1,
        steps: [
          {
            id: id(),
            name: "Step 1",
            slug: "step-1",
            blocks: [
              {
                id: id(),
                type: "heading",
                content: "Your headline",
                settings: {},
              },
              {
                id: id(),
                type: "text",
                content: "Describe what you offer.",
                settings: {},
              },
            ],
            seo: { title: "", description: "" },
          },
        ],
        splitTest: { enabled: false, control: "", variation: "" },
        settings: {},
      };
    case "websites":
      return {
        kind,
        version: 1,
        pages: [
          {
            id: id(),
            name: "Home",
            slug: "home",
            blocks: [
              { id: id(), type: "heading", content: "Welcome", settings: {} },
            ],
            seo: { title: "", description: "" },
          },
        ],
        settings: {},
      };
    case "forms":
    case "surveys":
      return {
        kind,
        version: 1,
        fields: [
          {
            id: id(),
            type: "text",
            label: "Name",
            placeholder: "",
            shortLabel: "",
            queryKey: "",
            width: 100,
            required: true,
            hidden: false,
            options: [],
            alignment: "left",
            validation: "none",
          },
          {
            id: id(),
            type: "email",
            label: "Email",
            placeholder: "",
            shortLabel: "",
            queryKey: "",
            width: 100,
            required: true,
            hidden: false,
            options: [],
            alignment: "left",
            validation: "email",
          },
        ],
        slides: [
          {
            id: id(),
            title: "Slide 1",
            fieldIds: [],
            jumpTo: null,
            submitMessage: "Thanks for your response.",
          },
        ],
        integrations: {
          embedType: "standard",
          cookieConsent: false,
          connections: [],
        },
        styles: {},
      };
    case "blogs":
      return {
        kind,
        version: 1,
        domain: "",
        slug: "",
        metaDescription: "",
        posts: [],
      };
    case "stores":
      return {
        kind,
        version: 1,
        setup: {},
        products: [],
        payments: {},
        shipping: {},
      };
    case "webinars":
      return {
        kind,
        version: 1,
        mode: "live",
        name: (options.name ?? "").trim().slice(0, 160),
        timezone: "UTC",
        startsAt: null,
        recurring: false,
        registrationFormId: null,
        liveLink: "",
        videoKey: null,
        template: "",
      };
    case "qrCodes":
      return {
        kind,
        version: 1,
        type: "url",
        value: "",
        usageLimit: 0,
        design: {
          color: "#000000",
          background: "#ffffff",
          markerBorder: "#000000",
          markerCenter: "#000000",
          shape: "square",
          logoKey: null,
          pageBackground: "#ffffff",
          rimContent: "",
          brand: false,
        },
      };
    case "quizzes":
      return {
        kind,
        version: 1,
        fields: [],
        slides: [
          {
            id: id(),
            title: "Slide 1",
            fieldIds: [],
            jumpTo: null,
            submitMessage: "Thanks for your response.",
          },
        ],
        categories: [],
        tiers: [
          { label: "Low", min: 0, max: 39, message: "" },
          { label: "Medium", min: 40, max: 70, message: "" },
          { label: "High", min: 71, max: 100, message: "" },
        ],
        resultPages: [],
        settings: {
          generatePdf: false,
          stickyContact: false,
          saveProgress: false,
          timezone: "UTC",
          gdprFont: false,
        },
      };
    case "chatWidget":
      return { kind, version: 1, activeType: "allInOne", widgetIds: [] };
    case "clientPortal":
      return {
        kind,
        version: 1,
        branding: {},
        permissions: {},
        language: "en",
        chatWidget: true,
        email: {},
        users: [],
      };
    case "analytics":
      return {
        kind,
        version: 1,
        entity: "funnels",
        itemId: null,
        dateRange: "14",
        filters: [],
      };
    case "wordpress":
      return { kind, version: 1, activated: false, sites: [] };
  }
}
