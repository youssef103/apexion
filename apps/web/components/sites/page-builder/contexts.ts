import { createContext, useContext } from "react";
import { buildSampleContact } from "@systemcraft/shared";
import type { MergeSampleOption } from "@/components/ui/merge-fields";
import { createSiteMerger, type SiteMerger } from "@/lib/sites/merge-publish";
import type {
  BuilderActions,
  BuilderApi,
  BuilderView,
  PageBuilderExtensions,
} from "./types";

export const BuilderActionsContext = createContext<BuilderActions | null>(null);
export const BuilderViewContext = createContext<BuilderView | null>(null);

export function useBuilderActions(): BuilderActions {
  const value = useContext(BuilderActionsContext);
  if (!value)
    throw new Error("useBuilderActions must be used inside PageBuilder");
  return value;
}

export function useBuilderView(): BuilderView {
  const value = useContext(BuilderViewContext);
  if (!value) throw new Error("useBuilderView must be used inside PageBuilder");
  return value;
}

export type BuilderData = {
  features: {
    countdownTimers: boolean;
    forms: boolean;
    brandBoards: boolean;
    contacts: boolean;
  };
  timers: {
    id: string;
    name: string;
    template: string;
    endsAt: string;
    createdAt?: string;
    settings?: Record<string, unknown>;
  }[];
  /** True while the countdown timers query is loading, so the canvas can hold the block's space. */
  timersLoading: boolean;
  boards: { id: string; name: string }[];
  forms: { id: string; name: string; status: string }[];
};

export const BuilderDataContext = createContext<BuilderData>({
  features: {
    countdownTimers: false,
    forms: false,
    brandBoards: false,
    contacts: false,
  },
  timers: [],
  timersLoading: false,
  boards: [],
  forms: [],
});

/** Display names the canvas needs to label linked forms, timers and steps. */
export type CanvasLookups = {
  forms: Record<string, string>;
  timers: Record<string, string>;
  steps: Record<string, string>;
};

export const CanvasLookupsContext = createContext<CanvasLookups>({
  forms: {},
  timers: {},
  steps: {},
});

export const ExtensionsContext = createContext<
  PageBuilderExtensions | undefined
>(undefined);

export const BuilderApiContext = createContext<BuilderApi | null>(null);

export function useBuilderApi(): BuilderApi {
  const value = useContext(BuilderApiContext);
  if (!value) throw new Error("useBuilderApi must be used inside PageBuilder");
  return value;
}

/**
 * How the canvas fills merge fields. `merger` is the same resolver the
 * publisher uses; only its contact differs: a sample contact while editing, or
 * none in the "as visitors see it" view, which is exactly what gets published.
 */
export type MergePreview = {
  merger: SiteMerger;
  /** True when showing the published (visitor) view rather than a sample contact. */
  published: boolean;
  /** The chosen sample contact id, or `null` for the generic sample. */
  sampleId: string | null;
  /** Readable name of the sample in use. */
  sampleName: string;
  contacts: readonly MergeSampleOption[];
  setSampleId: (id: string | null) => void;
  setPublished: (published: boolean) => void;
};

/** Outside the builder (the AI section preview) the generic sample contact fills the fields. */
export const MergePreviewContext = createContext<MergePreview>({
  merger: createSiteMerger({ contact: buildSampleContact() }),
  published: false,
  sampleId: null,
  sampleName: "",
  contacts: [],
  setSampleId: () => {},
  setPublished: () => {},
});
