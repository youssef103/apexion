import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import {
  applyAgentOutcome,
  getAgentContext,
  getConversationSummary,
  getMessagesByIds,
  getWidget,
  getWorkspaceFeatures,
  hasKnowledge,
  isAgentTurnCurrent,
  listConversationHistory,
  listSourcesForBases,
  recordAgentTurn,
  recordKnowledgeGap,
  setMessageClassification,
  type AgentTurnOutcomeValue,
  type HandoffReasonValue,
  type MessageClassificationValue,
  type MessageRecord,
  type RetrievedChunk,
  type WorkspaceFeaturesRecord,
} from "@systemcraft/db";
import {
  AGENT_HISTORY_MESSAGES,
  AGENT_MODELS,
  defaultAgentName,
  notificationKeys,
  isLocationFeatureEnabled,
} from "@systemcraft/shared";
import {
  stepCountIs,
  streamText,
  tool,
  type LanguageModelUsage,
  type TextStreamPart,
  type ToolSet,
} from "ai";
import { z } from "zod";
import { agentTakesOver } from "@/lib/agent/activation";
import { toMessages } from "@/lib/orpc/handlers/conversation-mappers";
import { notifyWorkspace } from "@/lib/orpc/handlers/notifications";
import { deliverSavedMessages } from "@/lib/channels/deliver";
import { publishSavedChange as publishSavedChangeBase } from "@/lib/orpc/handlers/realtime";
import { publishConversationEvent } from "@/lib/realtime/publish";
import { classifyMessage } from "./classify";
import {
  languageModel,
  reasoningOptions,
  resolveAnswerSpec,
  type AgentModelSpec,
} from "./models";
import {
  answerPrompt,
  answerSystem,
  CANNOT_ANSWER_DESCRIPTION,
  offTopicSystem,
  shortReplyPrompt,
  smallTalkSystem,
  type Persona,
} from "./prompts";
import { retrieveKnowledge } from "./retrieve";
import { ChunkPublisher } from "./stream-publisher";

const FIRST_OUTPUT_TIMEOUT_MS = 20_000;
const ANSWER_TIMEOUT_MS = 60_000;
const SHORT_REPLY_TIMEOUT_MS = 20_000;
const TURN_CHECK_INTERVAL_MS = 300;

/** Publishes a committed turn, then sends any channel reply it produced. */
async function publishSavedChange(input: {
  workspaceId: string;
  conversationId: string;
  messageIds: readonly string[];
  stateChanged: boolean;
}): Promise<void> {
  await publishSavedChangeBase(input);
  await deliverSavedMessages(input.workspaceId, input.messageIds);
}

export type AgentTurnRequest = {
  workspaceId: string;
  conversationId: string;
  visitorMessageId: string;
};

type TurnLog = {
  classification: MessageClassificationValue;
  outcome: AgentTurnOutcomeValue;
  handoffReason: HandoffReasonValue | null;
  replyMessageId: string | null;
  retrieved: RetrievedChunk[];
  /** The chunks the answer model was given, when it answered. */
  context: RetrievedChunk[];
  model: string | null;
  tokensIn: number;
  tokensOut: number;
  errors: string[];
};

type ReplyKind = "answered" | "small_talk" | "declined";

type StreamedReply =
  | { kind: "text"; text: string }
  | { kind: "cannot_answer" }
  | { kind: "obsolete" };

function answerTools(authMethod: AgentModelSpec["authMethod"]): ToolSet {
  return {
    cannot_answer: tool({
      description: CANNOT_ANSWER_DESCRIPTION,
      inputSchema: z.object({ reason: z.string() }),
      ...(authMethod === "chatgpt_plan"
        ? {
            providerOptions: {
              openai: {
                namespace: {
                  name: "systemcraft_agent",
                  description: "Answer outcome tools for the support agent.",
                },
              },
            },
          }
        : {}),
    }),
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type StreamRun = {
  controller: AbortController;
  obsolete: boolean;
  finished: boolean;
  timeoutError: Error | null;
  text: string;
  cannotAnswer: boolean;
  usage: LanguageModelUsage | null;
};

type TurnTimers = {
  clearFirst: () => void;
  clearAll: () => void;
};

function startTurnTimers(run: StreamRun, timeoutMs: number): TurnTimers {
  const timeOut = (message: string) => {
    run.timeoutError ??= new Error(message);
    run.controller.abort();
  };
  const firstOutputTimer = setTimeout(
    () =>
      timeOut(
        `The model produced nothing within ${FIRST_OUTPUT_TIMEOUT_MS / 1000} s`,
      ),
    FIRST_OUTPUT_TIMEOUT_MS,
  );
  const overallTimer = setTimeout(
    () => timeOut(`The reply took longer than ${timeoutMs / 1000} s`),
    timeoutMs,
  );
  return {
    clearFirst: () => clearTimeout(firstOutputTimer),
    clearAll: () => {
      clearTimeout(firstOutputTimer);
      clearTimeout(overallTimer);
    },
  };
}

async function watchTurnCurrent(
  run: StreamRun,
  isCurrent: () => Promise<boolean>,
): Promise<void> {
  while (!run.finished) {
    await sleep(TURN_CHECK_INTERVAL_MS);
    if (run.finished) return;
    try {
      if (!(await isCurrent())) {
        run.obsolete = true;
        run.controller.abort();
        return;
      }
    } catch {
      // A failed check isn't evidence the turn is obsolete; try again.
    }
  }
}

function handleTextDelta(
  part: Extract<TextStreamPart<ToolSet>, { type: "text-delta" }>,
  run: StreamRun,
  publisher: ChunkPublisher,
  timers: TurnTimers,
): void {
  if (part.text !== "") timers.clearFirst();
  run.text += part.text;
  publisher.push(part.text);
}

function handleFinish(
  part: Extract<TextStreamPart<ToolSet>, { type: "finish" }>,
  run: StreamRun,
): void {
  run.usage = part.totalUsage;
  if (part.finishReason !== "stop" && part.finishReason !== "tool-calls") {
    throw new Error(`The reply ended early (${part.finishReason})`);
  }
}

/** Handles one stream part; returns true when the stream should stop. */
function handleStreamPart(
  part: TextStreamPart<ToolSet>,
  run: StreamRun,
  publisher: ChunkPublisher,
  timers: TurnTimers,
): boolean {
  switch (part.type) {
    case "text-delta":
      handleTextDelta(part, run, publisher, timers);
      return false;
    case "tool-input-start":
      timers.clearFirst();
      return false;
    case "tool-call":
      if (part.toolName === "cannot_answer") {
        timers.clearFirst();
        run.cannotAnswer = true;
      }
      return false;
    case "finish":
      handleFinish(part, run);
      return false;
    case "error":
      throw part.error;
    case "abort":
      if (!run.obsolete) {
        throw run.timeoutError ?? new Error("The reply stream was aborted");
      }
      return true;
    default:
      return false;
  }
}

async function consumeStream(
  parts: AsyncIterable<TextStreamPart<ToolSet>>,
  run: StreamRun,
  publisher: ChunkPublisher,
  timers: TurnTimers,
): Promise<void> {
  for await (const part of parts) {
    if (run.obsolete) break;
    if (handleStreamPart(part, run, publisher, timers)) break;
  }
}

class AgentTurn {
  readonly log: TurnLog = {
    classification: "support_question",
    outcome: "failed",
    handoffReason: null,
    replyMessageId: null,
    retrieved: [],
    context: [],
    model: null,
    tokensIn: 0,
    tokensOut: 0,
    errors: [],
  };
  private publisher: ChunkPublisher | null = null;
  private readonly marks: string[] = [];

  /** Records how long the turn took to reach a stage, for the log line. */
  mark(stage: string): void {
    this.marks.push(
      `${stage}=${Math.round(performance.now() - this.startedAt)}`,
    );
  }

  /** Adds a detail to the log line. */
  note(detail: string): void {
    this.marks.push(detail);
  }

  constructor(
    readonly startedAt: number,
    readonly request: AgentTurnRequest,
    readonly persona: Persona,
    readonly message: string,
    readonly history: readonly MessageRecord[],
    /** Sources this widget's agent is allowed to answer from; empty means all. */
    readonly sourceIds: readonly string[],
    readonly agentEnabled: boolean,
    readonly features: WorkspaceFeaturesRecord,
    /** The single KB a gap should be attributed to, when the widget selects one. */
    readonly knowledgeBaseId: string | null,
  ) {}

  /**
   * The agent's way out of a turn. With the handoff sub-feature on this is a
   * handoff to a member; with it off the agent stays on and politely declines
   * instead — the conversation never waits for a member.
   */
  async handoffOrDecline(reason: HandoffReasonValue): Promise<void> {
    if (isLocationFeatureEnabled(this.features, "agentHandoff")) {
      await this.handoff(reason);
      return;
    }
    await this.publisher?.abandon();
    await this.reply(
      "declined",
      AGENT_MODELS.fast,
      offTopicSystem(this.persona),
      shortReplyPrompt(this.history, this.message),
    );
  }

  addUsage(usage: { inputTokens?: number; outputTokens?: number }): void {
    this.log.tokensIn += usage.inputTokens ?? 0;
    this.log.tokensOut += usage.outputTokens ?? 0;
  }

  isCurrent(): Promise<boolean> {
    const { workspaceId, conversationId, visitorMessageId } = this.request;
    return isAgentTurnCurrent(workspaceId, conversationId, visitorMessageId);
  }

  async handoff(
    reason: HandoffReasonValue,
    outcome: "handoff" | "failed" = "handoff",
  ): Promise<void> {
    const { workspaceId, conversationId, visitorMessageId } = this.request;
    await this.publisher?.abandon();
    const messageIds = await applyAgentOutcome(
      workspaceId,
      conversationId,
      visitorMessageId,
      { kind: "handoff", reason },
    );
    if (!messageIds) {
      this.log.outcome = "discarded";
      return;
    }
    this.log.outcome = outcome;
    this.log.handoffReason = reason;
    await notifyWorkspace(workspaceId, {
      type: "handoff",
      ...notificationKeys("handoff"),
      params: { conversationId, reason },
      entityType: "conversation",
      entityId: conversationId,
    });
    if (reason === "low_confidence" || reason === "no_relevant_knowledge") {
      await recordKnowledgeGap({
        workspaceId,
        question: this.message,
        knowledgeBaseId: this.knowledgeBaseId,
        sourceIds: this.log.retrieved.map((chunk) => chunk.sourceId),
      });
    }
    await publishSavedChange({
      workspaceId,
      conversationId,
      messageIds,
      stateChanged: true,
    });
  }

  async reply(
    kind: ReplyKind,
    spec: AgentModelSpec,
    system: string,
    prompt: string,
  ): Promise<void> {
    const { workspaceId, conversationId, visitorMessageId } = this.request;
    const publisher = new ChunkPublisher(conversationId);
    this.publisher = publisher;
    this.log.model = spec.id;
    const streamed = await this.stream(publisher, {
      spec,
      system,
      prompt,
      tools: kind === "answered" ? answerTools(spec.authMethod) : {},
      timeoutMs:
        kind === "answered" ? ANSWER_TIMEOUT_MS : SHORT_REPLY_TIMEOUT_MS,
    });

    switch (streamed.kind) {
      case "obsolete":
        await publisher.abandon();
        this.log.outcome = "discarded";
        return;
      case "cannot_answer":
        await this.handoffOrDecline("low_confidence");
        return;
      case "text":
        break;
      default: {
        const unhandled: never = streamed;
        throw new Error(`Unhandled reply: ${String(unhandled)}`);
      }
    }

    await publisher.drain();
    const messageIds = await applyAgentOutcome(
      workspaceId,
      conversationId,
      visitorMessageId,
      { kind: "reply", messageId: publisher.messageId, body: streamed.text },
    );
    if (messageIds) {
      this.log.outcome = kind;
      this.log.replyMessageId = publisher.messageId;
      await publishSavedChange({
        workspaceId,
        conversationId,
        messageIds,
        stateChanged: false,
      });
    } else {
      this.log.outcome = "discarded";
    }
    await publisher.done();
  }

  /**
   * Streams one model reply to the room while re-checking every 300 ms that
   * the turn is still current; when it isn't, the model call is aborted. The
   * call is also aborted when the model produces nothing within 20 s, or runs
   * past `timeoutMs` overall.
   */
  private async stream(
    publisher: ChunkPublisher,
    input: {
      spec: AgentModelSpec;
      system: string;
      prompt: string;
      tools: ToolSet;
      timeoutMs: number;
    },
  ): Promise<StreamedReply> {
    if (!(await this.isCurrent())) return { kind: "obsolete" };
    this.mark("streaming");

    const run: StreamRun = {
      controller: new AbortController(),
      obsolete: false,
      finished: false,
      timeoutError: null,
      text: "",
      cannotAnswer: false,
      usage: null,
    };
    const timers = startTurnTimers(run, input.timeoutMs);
    const watcher = watchTurnCurrent(run, () => this.isCurrent());

    try {
      const result = streamText({
        model: languageModel(input.spec),
        system: input.system,
        prompt: input.prompt,
        tools: input.tools,
        stopWhen: stepCountIs(1),
        providerOptions: reasoningOptions(input.spec),
        ...(input.spec.authMethod === "chatgpt_plan"
          ? {}
          : { maxOutputTokens: 1500 }),
        maxRetries: input.spec.authMethod === "chatgpt_plan" ? 0 : 1,
        abortSignal: run.controller.signal,
        onError: () => {},
      });
      await consumeStream(result.fullStream, run, publisher, timers);
    } catch (error) {
      if (!run.obsolete) throw run.timeoutError ?? error;
    } finally {
      run.finished = true;
      timers.clearAll();
      if (run.usage) this.addUsage(run.usage);
      await watcher;
    }

    if (run.obsolete) return { kind: "obsolete" };
    if (run.cannotAnswer) return { kind: "cannot_answer" };
    const body = run.text.trim();
    if (body === "") throw new Error("The model returned an empty reply");
    return { kind: "text", text: body };
  }

  async finish(): Promise<void> {
    const { workspaceId, conversationId, visitorMessageId } = this.request;
    const { log } = this;
    const latencyMs = performance.now() - this.startedAt;
    const firstChunkAt = this.publisher?.firstChunkAt ?? null;
    const firstTokenMs =
      firstChunkAt === null ? null : firstChunkAt - this.startedAt;
    try {
      await recordAgentTurn(workspaceId, {
        conversationId,
        messageId: visitorMessageId,
        replyMessageId: log.replyMessageId,
        classification: log.classification,
        outcome: log.outcome,
        handoffReason: log.handoffReason,
        chunkIds: log.retrieved.map((chunk) => chunk.id),
        scores: log.retrieved.map((chunk) => chunk.score),
        sourceIds:
          log.outcome === "answered"
            ? [...new Set(log.context.map((chunk) => chunk.sourceId))]
            : [],
        classifierModel: AGENT_MODELS.classifier.id,
        model: log.model,
        tokensIn: log.tokensIn,
        tokensOut: log.tokensOut,
        latencyMs,
        firstTokenMs,
        error: log.errors.length > 0 ? log.errors.join("; ") : null,
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "agent_turn_log_failed",
          conversationId,
          visitorMessageId,
          error: errorText(error),
        }),
      );
    }
    console.info(
      `[agent] conversation=${conversationId.slice(-8)} message=${visitorMessageId.slice(-8)} classification=${log.classification} outcome=${log.outcome}${log.handoffReason ? ` reason=${log.handoffReason}` : ""} firstChunkMs=${firstTokenMs === null ? "-" : Math.round(firstTokenMs)} totalMs=${Math.round(latencyMs)}${this.marks.length > 0 ? ` ${this.marks.join(" ")}` : ""}`,
    );
  }
}

async function answerSupportQuestion(turn: AgentTurn): Promise<void> {
  const previousQuestion =
    turn.history.findLast((message) => message.author === "visitor")?.body ??
    null;
  // The knowledge flag off behaves exactly like an empty knowledge base: no
  // retrieval is attempted, so the turn takes the existing no-knowledge path.
  const retrieval = isLocationFeatureEnabled(turn.features, "knowledge")
    ? await retrieveKnowledge(
        turn.request.workspaceId,
        turn.message,
        previousQuestion,
        turn.sourceIds,
      )
    : { retrieved: [], relevant: [], tokensIn: 0, followUpScores: null };
  turn.mark("retrieved");
  if (retrieval.followUpScores) turn.note(retrieval.followUpScores);
  turn.log.retrieved = retrieval.retrieved;
  turn.log.tokensIn += retrieval.tokensIn;
  if (retrieval.relevant.length === 0) {
    await turn.handoffOrDecline("no_relevant_knowledge");
    return;
  }
  turn.log.context = retrieval.relevant;
  const answerSpec = await resolveAnswerSpec(turn.request.workspaceId);
  await turn.reply(
    "answered",
    answerSpec,
    answerSystem(turn.persona),
    answerPrompt(turn.history, retrieval.relevant, turn.message),
  );
}

async function respond(turn: AgentTurn, agentOn: boolean): Promise<void> {
  if (!agentOn) {
    await turn.handoff("agent_off");
    return;
  }
  const { persona, history, message } = turn;
  switch (turn.log.classification) {
    case "human_request":
      await turn.handoffOrDecline("visitor_requested");
      return;
    case "off_topic":
      await turn.reply(
        "declined",
        AGENT_MODELS.fast,
        offTopicSystem(persona),
        shortReplyPrompt(history, message),
      );
      return;
    case "small_talk":
      await turn.reply(
        "small_talk",
        AGENT_MODELS.fast,
        smallTalkSystem(persona),
        shortReplyPrompt(history, message),
      );
      return;
    case "support_question":
      await answerSupportQuestion(turn);
      return;
    default: {
      const unhandled: never = turn.log.classification;
      throw new Error(`Unhandled classification: ${String(unhandled)}`);
    }
  }
}

async function loadTurn(
  startedAt: number,
  request: AgentTurnRequest,
): Promise<AgentTurn | null> {
  const { workspaceId, conversationId, visitorMessageId } = request;
  const conversation = await getConversationSummary(
    workspaceId,
    conversationId,
  );
  const widget = conversation?.widgetId
    ? await getWidget(workspaceId, conversation.widgetId)
    : null;
  const selectedBaseIds = widget?.knowledgeBaseIds ?? [];
  const scopedSources =
    selectedBaseIds.length > 0
      ? await listSourcesForBases(workspaceId, selectedBaseIds)
      : null;
  // An explicit selection that resolves to no sources must mean "no knowledge",
  // not the empty-array default of "all sources". A uuidv7 source id can never
  // be the all-zero uuid, so this sentinel matches nothing in searchChunks.
  const sourceIds =
    scopedSources === null
      ? []
      : scopedSources.length === 0
        ? ["00000000-0000-0000-0000-000000000000"]
        : scopedSources.map((source) => source.id);
  const [settings, [visitorMessage], history, knowledge, features] =
    await Promise.all([
      getAgentContext(workspaceId),
      getMessagesByIds(workspaceId, conversationId, [visitorMessageId]),
      listConversationHistory(
        workspaceId,
        conversationId,
        AGENT_HISTORY_MESSAGES + 1,
      ),
      hasKnowledge(workspaceId, sourceIds),
      getWorkspaceFeatures(workspaceId),
    ]);
  if (
    !conversation ||
    !settings ||
    !visitorMessage ||
    visitorMessage.author !== "visitor" ||
    conversation.state !== "ai"
  ) {
    return null;
  }
  const persona = {
    agentName: widget?.agentName ?? defaultAgentName(settings.workspaceName),
    workspaceName: settings.workspaceName,
  };
  const earlier = history
    .filter((message) => message.id !== visitorMessageId)
    .slice(-AGENT_HISTORY_MESSAGES);
  return new AgentTurn(
    startedAt,
    request,
    persona,
    visitorMessage.body,
    earlier,
    sourceIds,
    // A flagged-off agent is the "agent off" condition, whatever the
    // activation settings say.
    agentTakesOver(settings, knowledge) &&
      isLocationFeatureEnabled(features, "agent"),
    features,
    selectedBaseIds.length === 1 ? selectedBaseIds[0] : null,
  );
}

/** Republishes the visitor message so the inbox shows it as declined. */
async function publishVisitorMessage(request: AgentTurnRequest): Promise<void> {
  const { workspaceId, conversationId, visitorMessageId } = request;
  const [record] = await getMessagesByIds(workspaceId, conversationId, [
    visitorMessageId,
  ]);
  const [message] = toMessages(record ? [record] : []);
  if (!message) return;
  await publishConversationEvent(conversationId, {
    type: "message.created",
    conversationId,
    message,
  });
}

/** Without a loaded turn, hands off so the visitor isn't left without a reply. */
async function handOffAfterLoadFailure(
  request: AgentTurnRequest,
  startedAt: number,
  error: string,
): Promise<void> {
  const { workspaceId, conversationId, visitorMessageId } = request;
  try {
    const messageIds = await applyAgentOutcome(
      workspaceId,
      conversationId,
      visitorMessageId,
      { kind: "handoff", reason: "low_confidence" },
    );
    if (!messageIds) return;
    await notifyWorkspace(workspaceId, {
      type: "handoff",
      ...notificationKeys("handoff"),
      params: { conversationId, reason: "low_confidence" },
      entityType: "conversation",
      entityId: conversationId,
    });
    await publishSavedChange({
      workspaceId,
      conversationId,
      messageIds,
      stateChanged: true,
    });
    await recordAgentTurn(workspaceId, {
      conversationId,
      messageId: visitorMessageId,
      replyMessageId: null,
      classification: "support_question",
      outcome: "failed",
      handoffReason: "low_confidence",
      chunkIds: [],
      scores: [],
      sourceIds: [],
      classifierModel: AGENT_MODELS.classifier.id,
      model: null,
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: performance.now() - startedAt,
      firstTokenMs: null,
      error: `load: ${error}`,
    });
  } catch (handoffError) {
    console.error(
      JSON.stringify({
        event: "agent_turn_failed",
        stage: "load_handoff",
        conversationId,
        visitorMessageId,
        error: errorText(handoffError),
      }),
    );
  }
}

/**
 * Runs the agent for one visitor message (PRD Flow B): classify, then decline,
 * chat, hand off, or answer from the knowledge base. Never throws; whatever
 * fails, the visitor isn't left without a reply or a handoff.
 */
export async function runAgentTurn(
  request: AgentTurnRequest,
): Promise<string | null> {
  const { workspaceId, conversationId, visitorMessageId } = request;
  const startedAt = performance.now();
  let turn: AgentTurn | null = null;
  try {
    turn = await loadTurn(startedAt, request);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "agent_turn_failed",
        stage: "load",
        conversationId,
        visitorMessageId,
        error: errorText(error),
      }),
    );
    await handOffAfterLoadFailure(request, startedAt, errorText(error));
    return null;
  }
  if (!turn) return null;
  turn.mark("loaded");

  try {
    const classification = await classifyMessage(turn.history, turn.message);
    turn.mark("classified");
    turn.log.classification = classification.label;
    turn.addUsage({
      inputTokens: classification.tokensIn,
      outputTokens: classification.tokensOut,
    });
    if (classification.error) turn.log.errors.push(classification.error);

    const agentOn = turn.agentEnabled;
    const classified = setMessageClassification(workspaceId, visitorMessageId, {
      classification: classification.label,
      declined: false,
    }).then(
      () => true,
      (error: unknown) => {
        turn?.log.errors.push(`classification write: ${errorText(error)}`);
        return false;
      },
    );
    await respond(turn, agentOn);
    // Only a refusal that was actually saved marks the message declined.
    if ((await classified) && turn.log.outcome === "declined") {
      await setMessageClassification(workspaceId, visitorMessageId, {
        classification: classification.label,
        declined: true,
      });
      await publishVisitorMessage(request);
    }
  } catch (error) {
    turn.log.errors.push(errorText(error));
    console.error(
      JSON.stringify({
        event: "agent_turn_failed",
        stage: "respond",
        conversationId,
        visitorMessageId,
        classification: turn.log.classification,
        error: errorText(error),
      }),
    );
    try {
      await turn.handoff("low_confidence", "failed");
    } catch (handoffError) {
      turn.log.errors.push(`handoff: ${errorText(handoffError)}`);
    }
  } finally {
    await turn.finish();
  }
  return turn.log.replyMessageId;
}
