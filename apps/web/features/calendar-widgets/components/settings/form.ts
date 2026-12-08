import type {
  CalendarWidgetSettings,
  CalendarWidgetSettingsInput,
} from "@systemcraft/shared";
import type { UseFormReturn } from "react-hook-form";

export type CalendarWidgetForm = UseFormReturn<
  CalendarWidgetSettingsInput,
  unknown,
  CalendarWidgetSettings
>;
