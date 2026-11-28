import type { WidgetSettings, WidgetSettingsInput } from "@systemcraft/shared";
import type { UseFormReturn } from "react-hook-form";

export type WidgetSettingsForm = UseFormReturn<
  WidgetSettingsInput,
  unknown,
  WidgetSettings
>;
