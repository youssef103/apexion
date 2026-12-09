import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import {
  CalendarWidgetNotFoundError,
  FeatureDisabledError,
  SiteRateLimitedError,
  bookingErrors,
  ownerErrors,
} from "../errors";
import {
  bookingAvailabilityInputSchema,
  bookingAvailabilitySchema,
  bookingResultSchema,
  createBookingSchema,
} from "../schemas/appointments";
import {
  calendarWidgetIdSchema,
  calendarWidgetSummarySchema,
  createCalendarWidgetSchema,
  publicCalendarWidgetConfigSchema,
  renameCalendarWidgetSchema,
  savedCalendarWidgetSchema,
  updateCalendarWidgetSettingsSchema,
} from "../schemas/calendar-widget";
import { bookableTypeListSchema } from "./appointments";

const notFound = {
  [CalendarWidgetNotFoundError.code]: CalendarWidgetNotFoundError,
};
const ownerWidgetErrors = { ...ownerErrors, ...notFound };

/** Public errors: an unknown widget, the feature off, and the booking failures. */
const publicWidgetErrors = {
  ...bookingErrors,
  ...notFound,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [SiteRateLimitedError.code]: SiteRateLimitedError,
};

/** Console: the owner manages the workspace's calendar widgets. */
export const calendarWidgetsContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/calendar-widgets",
        summary: "List the workspace's calendar widgets",
        tags: ["Calendar widgets"],
      }),
    )
    .output(z.array(calendarWidgetSummarySchema)),
  create: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/calendar-widgets",
        summary: "Create a calendar widget with default settings",
        tags: ["Calendar widgets"],
      }),
    )
    .input(createCalendarWidgetSchema)
    .output(calendarWidgetSummarySchema),
  get: oc
    .errors(ownerWidgetErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/calendar-widgets/{widgetId}",
        summary: "Get a calendar widget's settings",
        tags: ["Calendar widgets"],
      }),
    )
    .input(calendarWidgetIdSchema)
    .output(savedCalendarWidgetSchema),
  update: oc
    .errors(ownerWidgetErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/calendar-widgets/{widgetId}",
        summary: "Save a calendar widget's settings",
        tags: ["Calendar widgets"],
      }),
    )
    .input(updateCalendarWidgetSettingsSchema)
    .output(savedCalendarWidgetSchema),
  rename: oc
    .errors(ownerWidgetErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/calendar-widgets/{widgetId}/name",
        summary: "Rename a calendar widget",
        tags: ["Calendar widgets"],
      }),
    )
    .input(renameCalendarWidgetSchema)
    .output(calendarWidgetSummarySchema),
  delete: oc
    .errors(ownerWidgetErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/calendar-widgets/{widgetId}",
        summary: "Remove a calendar widget",
        tags: ["Calendar widgets"],
      }),
    )
    .input(calendarWidgetIdSchema)
    .output(z.object({ success: z.boolean() })),
};

const publicWidgetInput = calendarWidgetIdSchema;

/**
 * Embedded widget: unauthenticated, keyed by the widget's public id. The
 * workspace is resolved from the widget, never from client input.
 */
export const calendarWidgetContract = {
  getConfig: oc
    .errors(publicWidgetErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/public-calendar-widgets/{widgetId}",
        summary: "Get the public config of a calendar widget",
        tags: ["Calendar widgets"],
      }),
    )
    .input(
      publicWidgetInput.extend({
        embedHost: z.string().min(1).max(253).optional(),
      }),
    )
    .output(publicCalendarWidgetConfigSchema),
  listTypes: oc
    .errors(publicWidgetErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/public-calendar-widgets/{widgetId}/types",
        summary: "List the appointment types a widget offers",
        tags: ["Calendar widgets"],
      }),
    )
    .input(publicWidgetInput)
    .output(bookableTypeListSchema),
  getAvailability: oc
    .errors(publicWidgetErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/public-calendar-widgets/{widgetId}/availability",
        summary: "Get the free slots a widget offers",
        tags: ["Calendar widgets"],
      }),
    )
    .input(publicWidgetInput.extend(bookingAvailabilityInputSchema.shape))
    .output(bookingAvailabilitySchema),
  book: oc
    .errors(publicWidgetErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/public-calendar-widgets/{widgetId}/appointments",
        summary: "Book an appointment through a widget",
        tags: ["Calendar widgets"],
      }),
    )
    .input(
      publicWidgetInput.extend({
        ...createBookingSchema.shape,
        bookingKey: z.uuidv4(),
      }),
    )
    .output(bookingResultSchema),
};
