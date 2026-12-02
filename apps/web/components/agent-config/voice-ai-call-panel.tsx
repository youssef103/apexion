"use client";
import { useTranslations } from "next-intl";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Input,
  Switch,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { Field } from "./voice-ai-panels";

function blobToBase64(blob: Blob, readFailed: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string") resolve(result.split(",")[1] ?? "");
      else reject(new Error(readFailed));
    };
    reader.onerror = () => reject(new Error(readFailed));
    reader.readAsDataURL(blob);
  });
}

function playAudio(base64: string, contentType: string, text: string): boolean {
  if (base64 && typeof window !== "undefined") {
    const audio = new Audio(`data:${contentType};base64,${base64}`);
    void audio.play().catch(() => speak(text));
    return true;
  }
  return speak(text);
}

function speak(text: string): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window))
    return false;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  return true;
}

/** Push-to-talk web call: mic → transcription → grounded answer → speech. */
export function WebCallPanel({
  welcomeMessage,
  whoSpeaksFirst,
  pauseBeforeSpeakingSeconds,
}: {
  welcomeMessage: string;
  whoSpeaksFirst: "ai" | "caller";
  pauseBeforeSpeakingSeconds: number;
}) {
  const t = useTranslations("agentConfig");
  const [callId, setCallId] = useState<string | null>(null);
  const callIdRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const history = useRef<string[]>([]);

  async function startRecording() {
    setError(null);
    setEnded(false);
    try {
      if (!callIdRef.current) {
        const session = await client.voiceAi.startWebCall();
        callIdRef.current = session.callId;
        tokenRef.current = session.token;
        setCallId(session.callId);
      }
      const activeCallId = callIdRef.current;
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      chunks.current = [];
      if (whoSpeaksFirst === "ai") {
        speak(welcomeMessage);
        if (pauseBeforeSpeakingSeconds > 0) {
          await new Promise((resolve) =>
            setTimeout(resolve, pauseBeforeSpeakingSeconds * 1000),
          );
        }
      }
      const instance = new MediaRecorder(media);
      recorder.current = instance;
      instance.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data);
      };
      instance.onstop = () => {
        void turn(
          blobToBase64(
            new Blob(chunks.current, {
              type: instance.mimeType || "audio/webm",
            }),
            t("webCall.readFailed"),
          ),
          activeCallId,
        );
        for (const track of media.getTracks()) track.stop();
        stream.current = null;
      };
      instance.start();
      setRecording(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("webCall.microphoneFailed"),
      );
    }
  }

  async function turn(encoded: Promise<string>, activeCallId: string) {
    setBusy(true);
    try {
      const audioBase64 = await encoded;
      const result = await client.voiceAi.webCallTurn({
        audioBase64,
        callId: activeCallId,
        token: tokenRef.current ?? "",
        history: history.current,
      });
      history.current = [
        ...history.current,
        result.transcript,
        result.text,
      ].slice(-20);
      setLines((current) => [
        ...current,
        t("webCall.youLine", { text: result.transcript }),
        t("webCall.agentLine", {
          outcome: result.outcome,
          text: result.text,
        }),
      ]);
      const played = playAudio(
        result.audioBase64,
        result.contentType,
        result.text,
      );
      if (!played) {
        setError(t("webCall.playbackUnavailable"));
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("webCall.callFailed"),
      );
    } finally {
      setRecording(false);
      setBusy(false);
    }
  }

  async function stopRecording() {
    recorder.current?.stop();
    recorder.current = null;
  }

  async function endCall() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      recorder.current = null;
    }
    for (const track of stream.current?.getTracks() ?? []) track.stop();
    stream.current = null;
    const activeCallId = callIdRef.current;
    if (activeCallId) {
      await client.voiceAi.endWebCall({
        callId: activeCallId,
        durationSeconds: Math.max(1, Math.round(history.current.length * 3)),
        transcript: history.current,
      });
    }
    setRecording(false);
    setEnded(true);
    setCallId(null);
    callIdRef.current = null;
    tokenRef.current = null;
    setLines([]);
    history.current = [];
  }

  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">{t("webCall.title")}</h3>
          <p className="text-xs text-muted-foreground">
            {t("webCall.description")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{t("webCall.badge")}</Badge>
          {callId ? (
            <Badge variant="secondary">{t("webCall.inProgress")}</Badge>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {!recording ? (
          <Button
            size="sm"
            onClick={() => void startRecording()}
            disabled={busy || ended}
          >
            {callId ? t("webCall.recordReply") : t("webCall.start")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => void stopRecording()}
          >
            {t("webCall.stopAndSend")}
          </Button>
        )}
        {callId ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void endCall()}
            disabled={recording || busy}
          >
            {t("webCall.endCall")}
          </Button>
        ) : null}
        {ended ? (
          <span className="text-xs text-muted-foreground">
            {t("webCall.ended")}
          </span>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {lines.length > 0 ? (
        <div className="mt-3 max-h-56 space-y-1 overflow-y-auto rounded-lg border border-foreground/10 p-3 text-sm">
          {lines.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </div>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">
        {t("webCall.phoneHint")}
      </p>
    </div>
  );
}

export function PhoneNumberPanel() {
  const t = useTranslations("agentConfig");
  const { data } = useQuery(orpc.voiceAi.listPhoneNumbers.queryOptions());
  const [areaCode, setAreaCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  async function buy() {
    if (!confirmed) {
      setError(t("phoneNumbers.confirmCharge"));
      return;
    }
    if (!/^\d{3}$/.test(areaCode)) {
      setError(t("phoneNumbers.areaCodeError"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await client.voiceAi.buyPhoneNumber({ areaCode, confirm: true });
      setAreaCode("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("phoneNumbers.buyFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h3 className="text-sm font-medium">{t("phoneNumbers.title")}</h3>
      <p className="text-xs text-muted-foreground">
        {t("phoneNumbers.description")}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label={t("phoneNumbers.areaCode")}>
          <Input
            inputMode="numeric"
            maxLength={3}
            value={areaCode}
            placeholder="555"
            onChange={(event) =>
              setAreaCode(event.target.value.replace(/\D/g, ""))
            }
          />
        </Field>
        <div className="pb-2">
          <Button
            size="sm"
            onClick={() => void buy()}
            disabled={busy || !confirmed}
          >
            {busy ? t("phoneNumbers.buying") : t("phoneNumbers.buyNumber")}
          </Button>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <Switch
          id="confirm-number-purchase"
          checked={confirmed}
          onCheckedChange={setConfirmed}
        />
        <label htmlFor="confirm-number-purchase">
          {t("phoneNumbers.billableNotice")}
        </label>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="mt-3 space-y-1">
        {(data?.phoneNumbers ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("phoneNumbers.empty")}
          </p>
        ) : (
          data?.phoneNumbers.map((number) => (
            <div
              key={number.id}
              className="flex items-center justify-between rounded-lg border border-foreground/10 px-3 py-2 text-sm"
            >
              <span>{number.number}</span>
              <Badge variant={number.active ? "secondary" : "outline"}>
                {number.active
                  ? t("phoneNumbers.active")
                  : t("phoneNumbers.inactive")}
              </Badge>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Places an outbound call from the workspace's active Twilio number. */
export function OutboundPanel() {
  const t = useTranslations("agentConfig");
  const queryClient = useQueryClient();
  const { data: numbers } = useQuery(
    orpc.voiceAi.listPhoneNumbers.queryOptions(),
  );
  const { data: calls } = useQuery(
    orpc.voiceAi.listCalls.queryOptions({ input: { limit: 10 } }),
  );
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const call = useMutation({
    mutationFn: (value: string) =>
      client.voiceAi.startOutboundCall({ to: value }),
    onSuccess: () => {
      setTo("");
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: orpc.voiceAi.listCalls.queryKey({ input: { limit: 10 } }),
      });
    },
    onError: (cause: unknown) =>
      setError(
        cause instanceof Error ? cause.message : t("outboundPanel.startFailed"),
      ),
  });
  const hasNumber = Boolean(
    numbers?.phoneNumbers.some((number) => number.active),
  );

  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h3 className="text-sm font-medium">{t("outboundPanel.title")}</h3>
      <p className="text-xs text-muted-foreground">
        {t("outboundPanel.description")}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field
          label={t("outboundPanel.number")}
          description={t("outboundPanel.numberHint")}
        >
          <Input
            value={to}
            placeholder="+14155550100"
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
        <div className="pb-2">
          <Button
            size="sm"
            disabled={
              !hasNumber || call.isPending || !/^\+[1-9]\d{6,14}$/.test(to)
            }
            onClick={() => call.mutate(to)}
          >
            {call.isPending
              ? t("outboundPanel.calling")
              : t("outboundPanel.callNow")}
          </Button>
        </div>
      </div>
      {!hasNumber ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("outboundPanel.buyFirst")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="mt-3 space-y-1">
        <h4 className="text-xs font-medium">
          {t("outboundPanel.recentCalls")}
        </h4>
        {(calls?.calls ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("outboundPanel.empty")}
          </p>
        ) : (
          calls?.calls.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between border-b border-foreground/10 py-1 text-xs last:border-b-0"
            >
              <span>
                {item.direction} · {item.toNumber}
              </span>
              <Badge variant="outline">{item.status}</Badge>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
