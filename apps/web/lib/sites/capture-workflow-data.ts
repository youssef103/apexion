import type { CaptureAnswers } from "@systemcraft/shared";

export function captureWorkflowPayload(
  objectId: string,
  answers: CaptureAnswers,
  mappedContactValues: Readonly<Record<string, string>>,
  email: string | null,
) {
  return {
    objectId,
    ...answers,
    ...(email ? { email } : {}),
    ...(Object.keys(mappedContactValues).length > 0
      ? { mappedContactValues }
      : {}),
  };
}
