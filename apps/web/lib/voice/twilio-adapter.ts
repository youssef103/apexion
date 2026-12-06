import twilio from "twilio";

/** The only module that imports the Twilio SDK. Callers get plain data. */

export type TwilioCredentials = { sid: string; token: string };
export type SpeechLanguage = "en-US" | "es-ES";

const VOICE = "Polly.Joanna";

export function isValidTwilioSignature(input: {
  authToken: string;
  signature: string;
  url: string;
  params: Record<string, string>;
}): boolean {
  return twilio.validateRequest(
    input.authToken,
    input.signature,
    input.url,
    input.params,
  );
}

export function twimlSayAndHangUp(message: string): string {
  const response = new twilio.twiml.VoiceResponse();
  response.say(message);
  response.hangup();
  return response.toString();
}

function addGather(
  response: InstanceType<typeof twilio.twiml.VoiceResponse>,
  url: string,
  language: SpeechLanguage,
): void {
  response.gather({
    input: ["speech"],
    action: url,
    method: "POST",
    speechTimeout: "auto",
    language,
  });
}

/** Speaks `text` (when non-empty), then listens for the caller's reply. */
export function twimlSayAndGather(input: {
  text: string;
  url: string;
  language: SpeechLanguage;
}): string {
  const response = new twilio.twiml.VoiceResponse();
  if (input.text) {
    response.say({ voice: VOICE, language: input.language }, input.text);
  }
  addGather(response, input.url, input.language);
  return response.toString();
}

/** Speaks `text`, then transfers to `dialNumber`, hangs up, or keeps listening. */
export function twimlSayThen(input: {
  text: string;
  language: SpeechLanguage;
  then:
    | { kind: "gather"; url: string }
    | { kind: "dial"; number: string }
    | { kind: "hangup" };
}): string {
  const response = new twilio.twiml.VoiceResponse();
  response.say({ voice: VOICE, language: input.language }, input.text);
  if (input.then.kind === "dial") response.dial(input.then.number);
  else if (input.then.kind === "hangup") response.hangup();
  else addGather(response, input.then.url, input.language);
  return response.toString();
}

/** Buys the first available US local number in `areaCode`. */
export async function buyLocalNumber(
  credentials: TwilioCredentials,
  input: { areaCode: number; voiceUrl: string },
): Promise<{ phoneNumber: string; friendlyName: string | null } | null> {
  const client = twilio(credentials.sid, credentials.token);
  const available = await client.availablePhoneNumbers("US").local.list({
    areaCode: input.areaCode,
    limit: 1,
  });
  const number = available[0]?.phoneNumber;
  if (!number) return null;
  const purchased = await client.incomingPhoneNumbers.create({
    phoneNumber: number,
    voiceUrl: input.voiceUrl,
    voiceMethod: "POST",
  });
  return {
    phoneNumber: purchased.phoneNumber,
    friendlyName: purchased.friendlyName ?? null,
  };
}

export async function placeOutboundCall(
  credentials: TwilioCredentials,
  input: { to: string; from: string; url: string },
): Promise<{ sid: string; status: string }> {
  const client = twilio(credentials.sid, credentials.token);
  const call = await client.calls.create({
    to: input.to,
    from: input.from,
    url: input.url,
    method: "POST",
  });
  return { sid: call.sid, status: call.status };
}
