"use client";

import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  FieldSeparator,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Toaster,
} from "@systemcraft/design-system/components";
import {
  BRAND_BOARD_PRESETS,
  createMarketingBrandBoardSchema,
  type BrandBoardTokens,
  type MarketingBrandBoard,
} from "@systemcraft/shared";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { useReadableError, formatDate } from "./marketing-shared";

type Preset = (typeof BRAND_BOARD_PRESETS)[number];
type BoardColor = BrandBoardTokens["colors"][number];
type BoardStyle = BrandBoardTokens["styles"][number];

/** Rows saved before the preset keys were fixed hold a raw "marketing." prefix. */
function boardDisplayName(name: string): string {
  return name.replace(/^marketing\./, "");
}

const PRESET_KEYS: Record<Preset, string> = {
  blank: "brand.startBlank",
  earth: "brand.presets.earth",
  lagoon: "brand.presets.lagoon",
  elements: "brand.presets.elements",
  tender: "brand.presets.tender",
  desert: "brand.presets.desert",
  dusk: "brand.presets.dusk",
  coffee: "brand.presets.coffee",
};

const PRESET_SWATCHES: Record<Preset, string[]> = {
  blank: [],
  earth: ["#4c3a2f", "#92a821", "#384d10", "#6c7f15", "#f2edcf"],
  lagoon: ["#b9d4d3", "#2c6b72", "#163f4a", "#60979e", "#d9ece8"],
  elements: ["#3653a8", "#ef4d3e", "#f2b521", "#fdf6e5", "#7a6dd0"],
  tender: ["#53c9ae", "#f2d93b", "#ee7090", "#fdf9e9", "#e98048"],
  desert: ["#e47736", "#4c9d99", "#a1c8a3", "#fbf0cf", "#e0ad6c"],
  dusk: ["#1e2a4a", "#ea7828", "#e7dd43", "#f4f1df", "#2b3b63"],
  coffee: ["#55565a", "#b58b6d", "#dda980", "#fbf0e4", "#a68666"],
};

const DEFAULT_STYLES: BoardStyle[] = [
  { label: "Heading 1", fontFamily: "Arial", fontSize: 36, fontWeight: 700 },
  { label: "Heading 2", fontFamily: "Arial", fontSize: 30, fontWeight: 700 },
  { label: "Heading 3", fontFamily: "Arial", fontSize: 24, fontWeight: 700 },
  { label: "Heading 4", fontFamily: "Arial", fontSize: 20, fontWeight: 600 },
  { label: "Heading 5", fontFamily: "Arial", fontSize: 18, fontWeight: 600 },
  { label: "Heading 6", fontFamily: "Arial", fontSize: 16, fontWeight: 600 },
  { label: "Subtitle 1", fontFamily: "Arial", fontSize: 16, fontWeight: 400 },
  { label: "Subtitle 2", fontFamily: "Arial", fontSize: 14, fontWeight: 400 },
  { label: "Body 1", fontFamily: "Arial", fontSize: 16, fontWeight: 400 },
  { label: "Body 2", fontFamily: "Arial", fontSize: 14, fontWeight: 400 },
  { label: "Caption", fontFamily: "Arial", fontSize: 12, fontWeight: 400 },
];

const STYLE_LABEL_SLUGS = new Set(
  DEFAULT_STYLES.map((style) => style.label.toLowerCase().replace(/\s+/g, "")),
);

/** Stored labels are DTCG token names; only the display text is translated. */
function styleLabel(t: (key: string) => string, label: string): string {
  const slug = label.toLowerCase().replace(/\s+/g, "");
  return STYLE_LABEL_SLUGS.has(slug) ? t(`brand.styleLabels.${slug}`) : label;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function nameFromUrl(value: string, t: (key: string) => string): string {
  try {
    const host = new URL(value).hostname.replace(/^www\./, "");
    return `${host} ${t("brand.boardSuffix")}`;
  } catch {
    return t("brand.importedBoard");
  }
}

function hexToRgb(hex: string): [number, number, number] | null {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(hex: string): number | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colours, or null when either is invalid. */
function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const LOGO_SLOTS = ["logo1", "logo2", "onDark", "onPrimary", "transparent"] as const;

/** Design Tokens Community Group (DTCG) JSON for a board. */
function toDtcg(name: string, tokens: BrandBoardTokens): unknown {
  const color: Record<string, unknown> = {};
  for (const c of tokens.colors) {
    color[c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "color"] = { $type: "color", $value: c.hex };
  }
  const typography: Record<string, unknown> = {};
  for (const st of tokens.styles) {
    typography[st.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")] = {
      $type: "typography",
      $value: { fontFamily: st.fontFamily, fontSize: `${st.fontSize}px`, fontWeight: st.fontWeight },
    };
  }
  return { $description: name, color: { brand: color }, font: { family: { $type: "fontFamily", $value: tokens.fontFamily } }, typography };
}

function withDefaults(styles: BoardStyle[], fontFamily: string): BoardStyle[] {
  const byLabel = new Map(styles.map((style) => [style.label, style]));
  return DEFAULT_STYLES.map((style) => ({
    ...style,
    fontFamily,
    ...byLabel.get(style.label),
  }));
}

function Swatches({ colors }: { colors: string[] }) {
  const t = useTranslations("marketing");
  if (colors.length === 0) {
    return (
      <div className="flex size-full items-center justify-center border border-dashed text-[10px] text-muted-foreground">
        {t("brand.yourLogo")}
      </div>
    );
  }
  return (
    <div className="grid size-full grid-cols-2 grid-rows-2">
      {colors.slice(0, 4).map((color, index) => (
        <div key={`${color}-${index}`} style={{ backgroundColor: color }} />
      ))}
    </div>
  );
}

function ListError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-sm font-medium">{t("brand.loadError")}</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {readableError(error)}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("common.tryAgain")}
      </Button>
    </div>
  );
}

function CreateBoardDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (board: MarketingBrandBoard) => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create(
    preset: Preset,
    sourceUrl?: string,
    tokens?: BrandBoardTokens,
  ) {
    setBusy(true);
    setError(null);
    try {
      const parsed = createMarketingBrandBoardSchema.safeParse({
        name: sourceUrl
          ? nameFromUrl(sourceUrl, t)
          : preset === "blank"
            ? t("brand.blankBoardName")
            : t("brand.presetBoardName", { name: t(PRESET_KEYS[preset]) }),
        preset,
        sourceUrl,
      });
      if (!parsed.success) throw new Error(t("brand.validUrl"));
      const board = await client.marketing.brandBoards.create(parsed.data);
      if (tokens) {
        await client.marketing.brandBoards.update({ id: board.id, tokens });
      }
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.brandBoards.key(),
      });
      toast.success(t("brand.created"));
      onCreated(board);
    } catch (cause) {
      setError(readableError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function importKit() {
    if (!isHttpUrl(url)) return;
    setBusy(true);
    setError(null);
    try {
      const tokens = await client.marketing.brandBoards.importBrandKit({ url });
      await create("blank", url, tokens);
    } catch (cause) {
      setError(readableError(cause));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("brand.createTitle")}</DialogTitle>
          <DialogDescription>{t("brand.createDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4">
          <p className="text-sm font-medium">{t("brand.importPrompt")}</p>
          <div className="flex flex-wrap gap-2">
            <Input
              type="url"
              className="min-w-56 flex-1"
              placeholder="https://www.brandbox.co"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
            <Button
              variant="outline"
              disabled={!isHttpUrl(url) || busy}
              onClick={() => void importKit()}
            >
              <UploadIcon className="size-4" /> {t("brand.importKit")}
            </Button>
          </div>
        </div>

        <FieldSeparator>{t("brand.orChoose")}</FieldSeparator>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {BRAND_BOARD_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={busy}
              onClick={() => void create(preset)}
              className="flex flex-col items-center gap-2 rounded-lg border p-2 text-left transition-colors duration-150 ease-out-expo outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 motion-reduce:transition-none"
            >
              <div className="h-24 w-full overflow-hidden rounded-md border bg-card">
                <Swatches colors={PRESET_SWATCHES[preset]} />
              </div>
              <span className="text-center text-xs font-medium">
                {t(PRESET_KEYS[preset])}
              </span>
            </button>
          ))}
        </div>
        {error ? <FieldError>{error}</FieldError> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BoardEditor({
  board,
  onClose,
}: {
  board: MarketingBrandBoard;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [name, setName] = useState(board.name);
  const [colors, setColors] = useState<BoardColor[]>(board.tokens.colors);
  const [fontFamily, setFontFamily] = useState(
    board.tokens.fontFamily || "Arial",
  );
  const [styles, setStyles] = useState<BoardStyle[]>(
    withDefaults(board.tokens.styles, board.tokens.fontFamily || "Arial"),
  );
  const [error, setError] = useState<string | null>(null);
  const [logos, setLogos] = useState<BrandBoardTokens["logos"]>(
    board.tokens.logos ?? {},
  );

  const valid =
    Boolean(name.trim()) && colors.length >= 2 && colors.length <= 10;
  const logoProblems = LOGO_SLOTS.filter((slot) => {
    const value = logos[slot];
    return value !== undefined && value !== "" && !/^https:\/\//i.test(value);
  });
  const background = colors
    .map((c) => ({ c, l: luminance(c.hex) ?? -1 }))
    .sort((x, y) => y.l - x.l)[0]?.c.hex;

  const makeDefault = useMutation({
    mutationFn: () => client.marketing.brandBoards.setDefault({ id: board.id }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.brandBoards.key(),
      });
      toast.success(t("brand.defaultSet"));
    },
    onError: (cause) => setError(readableError(cause)),
  });

  function exportTokens(): void {
    const tokens: BrandBoardTokens = { colors, fontFamily, styles, logoUrl: board.tokens.logoUrl, logos };
    const blob = new Blob([JSON.stringify(toDtcg(name, tokens), null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "brand"}.tokens.json`;
    link.click();
    URL.revokeObjectURL(href);
  }

  const save = useMutation({
    mutationFn: async () => {
      const tokens: BrandBoardTokens = {
        colors,
        fontFamily,
        styles,
        logoUrl: board.tokens.logoUrl,
        logos: Object.fromEntries(
          Object.entries(logos).filter(([, value]) => value),
        ),
      };
      return client.marketing.brandBoards.update({
        id: board.id,
        name,
        tokens,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.brandBoards.key(),
      });
      toast.success(t("brand.saved"));
      onClose();
    },
    onError: (cause) => setError(readableError(cause)),
  });

  function updateColor(index: number, patch: Partial<BoardColor>): void {
    setColors((current) =>
      current.map((color, position) =>
        position === index ? { ...color, ...patch } : color,
      ),
    );
  }

  function updateStyle(index: number, patch: Partial<BoardStyle>): void {
    setStyles((current) =>
      current.map((style, position) =>
        position === index ? { ...style, ...patch } : style,
      ),
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          aria-label={t("brand.backToBoards")}
        >
          <ArrowLeftIcon className="size-4" /> {t("common.back")}
        </Button>
        <Input
          className="h-9 max-w-xs font-medium"
          aria-label={t("brand.boardName")}
          value={name}
          maxLength={160}
          onChange={(event) => setName(event.target.value)}
        />
        <Button
          className="ms-auto"
          variant="outline"
          disabled={board.isDefault || makeDefault.isPending}
          onClick={() => makeDefault.mutate()}
        >
          {board.isDefault ? t("brand.isDefault") : t("brand.makeDefault")}
        </Button>
        <Button variant="outline" onClick={exportTokens}>
          {t("brand.exportTokens")}
        </Button>
        <Button
          disabled={!valid || logoProblems.length > 0 || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? t("common.saving") : t("common.save")}
        </Button>
      </div>

      {error ? (
        <p className="px-4 pt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[260px_1fr]">
        <aside className="border-b bg-muted/30 p-4 md:border-e md:border-b-0">
          <h2 className="text-sm font-medium">{t("brand.colors")}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("brand.colorsHint")}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {t("brand.colorsNote")}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={colors.length >= 10}
            onClick={() =>
              setColors((current) => [
                ...current,
                { name: t("brand.newColor"), hex: "#888888" },
              ])
            }
          >
            <PlusIcon className="size-4" /> {t("common.add")}
          </Button>
          <div className="mt-4 flex flex-col gap-2">
            {colors.map((color, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={t("brand.colorLabel", { count: index + 1 })}
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(color.hex) ? color.hex : "#888888"
                  }
                  onChange={(event) =>
                    updateColor(index, { hex: event.target.value })
                  }
                  className="size-8 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0.5"
                />
                <Input
                  className="h-8 min-w-0 flex-1"
                  aria-label={t("brand.colorNameLabel", { count: index + 1 })}
                  value={color.name}
                  onChange={(event) =>
                    updateColor(index, { name: event.target.value })
                  }
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("brand.removeColor", { name: color.name })}
                  disabled={colors.length <= 2}
                  onClick={() =>
                    setColors((current) =>
                      current.filter((_, position) => position !== index),
                    )
                  }
                >
                  <Trash2Icon />
                </Button>
              </div>
            ))}
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-6 p-5">
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t("brand.colors")}</h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("common.ofTen", { count: colors.length })}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {colors.map((color, index) => (
                <div
                  key={index}
                  className="overflow-hidden rounded-lg border border-border"
                >
                  <div
                    className="h-24"
                    style={{ backgroundColor: color.hex }}
                  />
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="truncate text-sm font-medium">
                      {color.name}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {color.hex}
                    </span>
                  </div>
                  {background && color.hex !== background ? (
                    (() => {
                      const ratio = contrastRatio(color.hex, background);
                      if (ratio === null) return null;
                      const ok = ratio >= 4.5;
                      return (
                        <p
                          className={cn(
                            "border-t px-3 py-1.5 text-xs",
                            ok ? "text-muted-foreground" : "text-destructive",
                          )}
                        >
                          {ok
                            ? t("brand.contrastOk", { ratio: ratio.toFixed(1) })
                            : t("brand.contrastLow", { ratio: ratio.toFixed(1) })}
                        </p>
                      );
                    })()
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold">{t("brand.logos")}</h2>
            <p className="text-xs text-muted-foreground">{t("brand.logosHint")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {LOGO_SLOTS.map((slot) => {
                const value = logos[slot] ?? "";
                const bad = value !== "" && !/^https:\/\//i.test(value);
                return (
                  <Field key={slot}>
                    <FieldLabel>{t(`brand.logoSlot.${slot}`)}</FieldLabel>
                    <Input
                      value={value}
                      placeholder="https://"
                      aria-invalid={bad ? true : undefined}
                      onChange={(event) =>
                        setLogos((current) => ({ ...current, [slot]: event.target.value }))
                      }
                    />
                    {bad ? (
                      <p className="text-xs text-destructive">{t("brand.logoInvalid")}</p>
                    ) : null}
                  </Field>
                );
              })}
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{t("brand.typography")}</h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {fontFamily} ·{" "}
                {t("brand.stylesCount", { count: styles.length })}
              </span>
            </div>
            <Field className="max-w-xs">
              <FieldLabel>{t("brand.fontFamily")}</FieldLabel>
              <Input
                value={fontFamily}
                onChange={(event) => {
                  const next = event.target.value;
                  setFontFamily(next);
                  setStyles((current) =>
                    current.map((style) => ({ ...style, fontFamily: next })),
                  );
                }}
              />
            </Field>
            <div className="overflow-hidden rounded-lg border border-border">
              {styles.map((style, index) => (
                <div
                  key={style.label}
                  className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0"
                >
                  <div className="w-24 shrink-0">
                    <p className="text-xs font-medium">{styleLabel(t, style.label)}</p>
                    <p className="text-[10px] text-muted-foreground tabular-nums">
                      {style.fontSize}/{Math.round(style.fontSize * 1.32)}
                    </p>
                  </div>
                  <p
                    className="min-w-0 flex-1 truncate"
                    style={{
                      fontFamily: style.fontFamily,
                      fontSize: Math.min(style.fontSize, 36),
                      fontWeight: style.fontWeight,
                    }}
                  >
                    {t("brand.styleSample", { label: styleLabel(t, style.label) })}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Input
                      className="h-8 w-20"
                      type="number"
                      min={8}
                      max={200}
                      aria-label={t("brand.styleSizeLabel", {
                        label: styleLabel(t, style.label),
                      })}
                      value={style.fontSize}
                      onChange={(event) =>
                        updateStyle(index, {
                          fontSize: Number(event.target.value) || 12,
                        })
                      }
                    />
                    <Select
                      value={String(style.fontWeight)}
                      items={[
                        { value: "400", label: t("brand.weightRegular") },
                        { value: "500", label: t("brand.weightMedium") },
                        { value: "600", label: t("brand.weightSemibold") },
                        { value: "700", label: t("brand.weightBold") },
                      ]}
                      onValueChange={(value) =>
                        value &&
                        updateStyle(index, { fontWeight: Number(value) })
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        className="w-28"
                        aria-label={t("brand.styleWeightLabel", {
                          label: styleLabel(t, style.label),
                        })}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="400">
                          {t("brand.weightRegular")}
                        </SelectItem>
                        <SelectItem value="500">
                          {t("brand.weightMedium")}
                        </SelectItem>
                        <SelectItem value="600">
                          {t("brand.weightSemibold")}
                        </SelectItem>
                        <SelectItem value="700">
                          {t("brand.weightBold")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export function BrandBoardsScreen() {
  const t = useTranslations("marketing");
  const locale = useLocale();
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MarketingBrandBoard | null>(null);

  const term = search.trim();
  const listInput = term
    ? { page, pageSize, search: term }
    : { page, pageSize };
  const list = useQuery({
    ...orpc.marketing.brandBoards.list.queryOptions({ input: listInput }),
    placeholderData: keepPreviousData,
  });

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const remove = useMutation({
    mutationFn: (id: string) => client.marketing.brandBoards.remove({ id }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.brandBoards.key(),
      });
      toast.success(t("brand.deleted"));
    },
    onError: (error) => toast.error(readableError(error)),
  });

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <Toaster position="top-center" />
      {editing ? (
        <BoardEditor board={editing} onClose={() => setEditing(null)} />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h1 className="font-display text-2xl tracking-[-0.03em]">
                {t("brand.heading")}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t("brand.subtitle")}
              </p>
            </div>
            <Button onClick={() => setCreating(true)}>
              <PlusIcon className="size-4" /> {t("brand.newBoard")}
            </Button>
          </div>

          <div className="flex flex-col rounded-xl border border-border bg-card">
            <div className="flex justify-end border-b p-3">
              <div className="relative w-64 max-w-full">
                <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-9 ps-8"
                  placeholder={t("common.search")}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>

            {list.isPending ? (
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 3 }, (_, index) => (
                  <Skeleton key={index} className="h-48" />
                ))}
              </div>
            ) : list.isError ? (
              <ListError
                error={list.error}
                onRetry={() => void list.refetch()}
              />
            ) : items.length === 0 ? (
              <Empty className="border-0">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <PaletteIcon />
                  </EmptyMedia>
                  <EmptyTitle>{t("brand.noBoards")}</EmptyTitle>
                  <EmptyDescription>
                    {t("brand.noBoardsDescription")}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button size="sm" onClick={() => setCreating(true)}>
                    <PlusIcon className="size-4" /> {t("brand.newBoard")}
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((board) => (
                  <div
                    key={board.id}
                    className="flex flex-col gap-3 rounded-lg border border-border p-3"
                  >
                    <button
                      type="button"
                      className="h-28 w-full overflow-hidden rounded-md border text-left transition-colors duration-150 ease-out-expo outline-none hover:border-muted-foreground/60 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                      onClick={() => setEditing(board)}
                      aria-label={t("common.editItem", { name: boardDisplayName(board.name) })}
                    >
                      <Swatches
                        colors={board.tokens.colors.map((color) => color.hex)}
                      />
                    </button>
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {boardDisplayName(board.name)}
                          {board.isDefault ? (
                            <span className="ms-2 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                              {t("brand.defaultBadge")}
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {board.sourceUrl ?? t("brand.noSourceUrl")} ·{" "}
                          {t("brand.updatedDate", {
                            date: formatDate(board.updatedAt, locale),
                          })}
                        </p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("common.optionsFor", {
                                name: boardDisplayName(board.name),
                              })}
                            />
                          }
                        >
                          <EllipsisIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(board)}>
                            <PencilIcon className="size-4" /> {t("common.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => remove.mutate(board.id)}
                          >
                            <Trash2Icon className="size-4" />{" "}
                            {t("common.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>{t("common.rowsPerPage")}</span>
                <Select
                  value={String(pageSize)}
                  items={[10, 20, 50].map((value) => ({
                    value: String(value),
                    label: String(value),
                  }))}
                  onValueChange={(value) => {
                    if (value) {
                      setPageSize(Number(value));
                      setPage(1);
                    }
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-14"
                    aria-label={t("common.rowsPerPageNoColon")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[10, 20, 50].map((value) => (
                      <SelectItem key={value} value={String(value)}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="tabular-nums">
                  {t("common.countOfTotal", { count: items.length, total })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeftIcon className="size-4" /> {t("common.previous")}
                </Button>
                <span className="flex size-8 items-center justify-center rounded-md border text-sm tabular-nums">
                  {page}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((value) => Math.min(totalPages, value + 1))
                  }
                >
                  {t("common.next")} <ChevronRightIcon className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </>
      )}

      {creating ? (
        <CreateBoardDialog
          onClose={() => setCreating(false)}
          onCreated={() => setCreating(false)}
        />
      ) : null}
    </div>
  );
}
