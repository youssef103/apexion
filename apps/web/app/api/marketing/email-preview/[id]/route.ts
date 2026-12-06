import { handleEmailPreviewRequest } from "@/lib/marketing/email-preview-route";
import { emailPreviewDeps } from "@/lib/marketing/email-preview-deps";

export const dynamic = "force-dynamic";

/**
 * Authenticated preview of one saved email template
 * (`/api/marketing/email-preview/<id>?sample=<contactId|generic>`), opened in a
 * new tab from the Emails screen.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleEmailPreviewRequest(request, id, emailPreviewDeps);
}
