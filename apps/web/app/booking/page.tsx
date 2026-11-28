import { safe } from "@orpc/client";
import type { Metadata } from "next";
import { SelfServiceTokenInvalidError } from "@systemcraft/shared";
import { BookingInvalid, BookingSelfService } from "./booking-view";
import { serverClient } from "@/lib/orpc/server";

export const metadata: Metadata = {
  title: "Manage your booking",
};

/**
 * The self-service booking page, opened from a booking's manage link. It
 * authorizes with the link's token alone: there is no visitor session here
 * and no dashboard chrome.
 */
export default async function BookingPage({
  searchParams,
}: PageProps<"/booking">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || token === "") {
    return <BookingInvalid />;
  }

  const [error, appointment] = await safe(
    serverClient.booking.lookup({ token }),
  );
  if (error) {
    if (error instanceof SelfServiceTokenInvalidError) {
      return <BookingInvalid />;
    }
    throw error;
  }

  return <BookingSelfService appointment={appointment} token={token} />;
}
