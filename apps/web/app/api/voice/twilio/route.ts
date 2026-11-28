import twilio from "twilio";
import { Temporal } from "temporal-polyfill";
import {
  completeVoiceCall,
  getVoiceAiConfig,
  getVoiceCallByProviderId,
  getVoicePhoneNumberByNumber,
  getWorkspaceFeaturesIfExists,
  saveVoiceCall,
} from "@systemcraft/db";
import type { VoiceAiConfig } from "@systemcraft/shared";
import { runVoiceTurn } from "@/lib/voice/pipeline";
import {
  buildPostCallFields,
  dispatchPostCallWorkflow,
} from "@/lib/voice/post-call";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function twilioUrl(request: Request): string {
  return process.env.TWILIO_WEBHOOK_URL?.trim() || request.url;
}

function twimlError(message: string): Response {
  const response = new twilio.twiml.VoiceResponse();
  response.say(message);
  response.hangup();
  return new Response(response.toString(), {
    status: 200,
    headers: { "content-type": "application/xml" },
  });
}

function gatherResponse(
  text: string,
  url: string,
  language: "en-US" | "es-ES",
): Response {
  const response = new twilio.twiml.VoiceResponse();
  if (text) {
    response.say({ voice: "Polly.Joanna", language }, text);
  }
  response.gather({
    input: ["speech"],
    action: url,
    method: "POST",
    speechTimeout: "auto",
    language,
  });
  return new Response(response.toString(), {
    status: 200,
    headers: { "content-type": "application/xml" },
  });
}

/** Twilio inbound/outbound voice webhook. Signature is verified before any write. */
export async function POST(request: Request): Promise<Response> {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!authToken) return twimlError("Phone calls are not configured.");

  const signature = request.headers.get("x-twilio-signature") ?? "";
  const form = await request.formData();
  const params: Record<string, string> = {};
  form.forEach((value, key) => {
    if (typeof value === "string") params[key] = value;
  });
  const url = twilioUrl(request);
  if (!twilio.validateRequest(authToken, signature, url, params)) {
    return new Response("Invalid signature", { status: 403 });
  }

  const callSid = params["CallSid"]?.trim() ?? "";
  if (!callSid) return twimlError("This call can't be identified.");
  // Inbound calls are addressed to our number; on outbound callbacks Twilio
  // puts our number in `From` and the dialled party in `To`.
  const outbound = params["Direction"] === "outbound-api";
  const calledNumber = outbound ? (params["From"] ?? "") : (params["To"] ?? "");
  const phoneNumber = await getVoicePhoneNumberByNumber(calledNumber);
  if (!phoneNumber || !phoneNumber.active) {
    return twimlError("This number is not connected to an agent.");
  }
  const workspaceId = phoneNumber.workspaceId;
  const features = await getWorkspaceFeaturesIfExists(workspaceId);
  if (!features?.agent) {
    return twimlError("The voice agent is switched off for this workspace.");
  }
  const config = await getVoiceAiConfig(workspaceId);
  if (!config) return twimlError("The voice agent is not configured.");

  const speechResult = params["SpeechResult"]?.trim() ?? "";
  const language = config.languages[0] ?? "English";
  const twilioLanguage: "en-US" | "es-ES" = language
    .toLowerCase()
    .startsWith("es")
    ? "es-ES"
    : "en-US";
  const existing = await getVoiceCallByProviderId(workspaceId, callSid);
  const base = {
    direction: (outbound ? "outbound" : "inbound") as "inbound" | "outbound",
    fromNumber: params["From"] ?? "",
    toNumber: params["To"] ?? "",
    primaryLanguage: language,
    voiceId: config.voiceId,
    model: config.model,
  };

  // Twilio's terminal status callback: close the row without touching the text.
  if (params["CallStatus"] === "completed" && !speechResult) {
    if (existing && existing.status !== "completed") {
      const postCall = await buildPostCallFields({
        config: config as unknown as VoiceAiConfig,
        transcript: existing.transcript,
        previousTranslated: existing.translatedTranscript,
      });
      const closed = await completeVoiceCall(workspaceId, existing.id, {
        status: "completed",
        endedAt: Temporal.Now.instant(),
        expectedStatuses: ["ringing", "active"],
        ...postCall,
      });
      if (closed) {
        await dispatchPostCallWorkflow({
          workspaceId,
          config: config as unknown as VoiceAiConfig,
          callId: existing.id,
          summary: postCall.summary,
        });
      }
    }
    return new Response(null, { status: 204 });
  }

  // A delayed initial callback must not clear an existing transcript.
  if (!speechResult) {
    if (!existing) {
      await saveVoiceCall(workspaceId, {
        ...base,
        providerCallId: callSid,
        mode: "phone",
        status: "active",
        transcript: [],
      });
    }
    const outboundSettings = config.outbound;
    const disclosure =
      outbound &&
      typeof outboundSettings === "object" &&
      outboundSettings !== null &&
      "disclosure" in outboundSettings &&
      typeof outboundSettings.disclosure === "string"
        ? outboundSettings.disclosure
        : "";
    const opening = disclosure
      ? `${disclosure} ${config.welcomeMessage}`
      : config.welcomeMessage;
    return gatherResponse(opening, url, twilioLanguage);
  }

  if (existing?.status === "completed" || existing?.status === "failed") {
    return twimlError("This call has already ended.");
  }

  // Duplicate speech callbacks replay the previous answer instead of re-running.
  if (existing?.transcript.at(-2) === speechResult) {
    return gatherResponse(
      existing.transcript.at(-1) ?? "",
      url,
      twilioLanguage,
    );
  }

  const transcript = [...(existing?.transcript ?? []), speechResult];
  const handoffNumber = process.env.VOICE_HANDOFF_NUMBER?.trim();
  try {
    const turn = await runVoiceTurn({
      workspaceId,
      config: config as unknown as VoiceAiConfig,
      text: speechResult,
    });
    let spoken = turn.text;
    let status: "active" | "completed" = "active";
    if (turn.outcome === "handoff") {
      spoken = handoffNumber
        ? "I couldn't find that answer. One moment while I connect you."
        : "I couldn't find that answer in the knowledge base. Goodbye.";
      status = "completed";
    }
    transcript.push(spoken);

    const postCall =
      status === "completed"
        ? await buildPostCallFields({
            config: config as unknown as VoiceAiConfig,
            transcript,
            previousTranslated: existing?.translatedTranscript ?? [],
          })
        : {};
    const saved = existing
      ? await completeVoiceCall(workspaceId, existing.id, {
          status,
          appendTranscript: [speechResult, spoken],
          ...(status === "completed"
            ? { endedAt: Temporal.Now.instant() }
            : {}),
          expectedStatuses: [existing.status],
          ...postCall,
        })
      : await saveVoiceCall(workspaceId, {
          ...base,
          providerCallId: callSid,
          mode: "phone",
          status,
          transcript,
          summary: postCall.summary ?? null,
          translatedTranscript: postCall.translatedTranscript ?? [],
        });
    if (!saved) {
      return twimlError("This call changed while it was being answered.");
    }
    if (status === "completed") {
      await dispatchPostCallWorkflow({
        workspaceId,
        config: config as unknown as VoiceAiConfig,
        callId: saved.id,
        summary: postCall.summary,
      });
    }

    const response = new twilio.twiml.VoiceResponse();
    response.say({ voice: "Polly.Joanna", language: twilioLanguage }, spoken);
    if (turn.outcome === "handoff" && handoffNumber) {
      response.dial(handoffNumber);
    } else if (turn.outcome === "handoff") {
      response.hangup();
    } else {
      response.gather({
        input: ["speech"],
        action: url,
        method: "POST",
        speechTimeout: "auto",
        language: twilioLanguage,
      });
    }
    return new Response(response.toString(), {
      status: 200,
      headers: { "content-type": "application/xml" },
    });
  } catch {
    const failedTranscript = [...transcript, "Something went wrong. Goodbye."];
    if (existing) {
      await completeVoiceCall(workspaceId, existing.id, {
        status: "failed",
        appendTranscript: [speechResult, "Something went wrong. Goodbye."],
        error: "The voice turn failed",
        expectedStatuses: [existing.status],
      });
    } else {
      await saveVoiceCall(workspaceId, {
        ...base,
        providerCallId: callSid,
        mode: "phone",
        status: "failed",
        transcript: failedTranscript,
        error: "The voice turn failed",
      });
    }
    return twimlError("Something went wrong. Goodbye.");
  }
}
