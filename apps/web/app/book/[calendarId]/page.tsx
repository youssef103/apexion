import type { Metadata } from "next";
import { PublicCalendarBooking } from "@/components/booking/public-calendar-booking";

export const metadata: Metadata = {
  title: "Book an appointment",
};

export default async function PublicCalendarPage({
  params,
}: PageProps<"/book/[calendarId]">) {
  const { calendarId } = await params;
  return <PublicCalendarBooking calendarId={calendarId} />;
}
