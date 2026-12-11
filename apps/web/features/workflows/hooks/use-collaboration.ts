"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { client } from "@/lib/orpc/client";

type Collaborator = {
  memberId: string;
  name: string;
  focused: { nodeId: string; kind: string; name: string } | null;
  at: number;
};

type CollaboratorsByNode = Record<string, { name: string; memberId: string }[]>;

const HEARTBEAT_MS = 12_000;
const PRESENCE_TTL_MS = 35_000;

type PresenceEvent = {
  type: "workflow.presence";
  workflowId: string;
  member: { id: string; name: string };
  focused: { nodeId: string; kind: string; name: string } | null;
  at: string;
};
type PresenceLeftEvent = {
  type: "workflow.presence.left";
  workflowId: string;
  memberId: string;
};

/**
 * Ephemeral editing presence plus a staleness signal. Nothing here is stored
 * in Postgres; the workspace realtime room is delivery only.
 */
export function useCollaboration({
  workflowId,
  revision,
  focusedNode,
}: {
  workflowId: string;
  revision: number;
  focusedNode: { nodeId: string; kind: string; name: string } | null;
}) {
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [stale, setStale] = useState(false);
  const [conflict, setConflict] = useState(false);
  const selfId = useRef<string | null>(null);
  const focusedRef = useRef(focusedNode);
  useEffect(() => {
    focusedRef.current = focusedNode;
  }, [focusedNode]);

  useEffect(() => {
    const onPresence = (raw: Event) => {
      const event = (raw as CustomEvent<PresenceEvent | PresenceLeftEvent>)
        .detail;
      if (!event || event.workflowId !== workflowId) return;
      if (event.type === "workflow.presence.left") {
        setCollaborators((current) =>
          current.filter((item) => item.memberId !== event.memberId),
        );
        return;
      }
      if (event.member.id === selfId.current) return;
      setCollaborators((current) => {
        const next = current.filter(
          (item) => item.memberId !== event.member.id,
        );
        return [
          ...next,
          {
            memberId: event.member.id,
            name: event.member.name,
            focused: event.focused,
            at: Date.parse(event.at) || Date.now(),
          },
        ];
      });
    };
    const onUpdated = (raw: Event) => {
      const detail = (
        raw as CustomEvent<{ workflowId: string; revision: number }>
      ).detail;
      if (!detail || detail.workflowId !== workflowId) return;
      if (detail.revision > revision) setStale(true);
    };
    window.addEventListener("systemcraft:workflow-presence", onPresence);
    window.addEventListener("systemcraft:workflow-updated", onUpdated);
    return () => {
      window.removeEventListener("systemcraft:workflow-presence", onPresence);
      window.removeEventListener("systemcraft:workflow-updated", onUpdated);
    };
  }, [workflowId, revision]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCollaborators((current) =>
        current.filter((item) => Date.now() - item.at < PRESENCE_TTL_MS),
      );
    }, 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const announce = useCallback(async () => {
    const [error] = await client.workflows
      .presence({
        workflowId,
        focused: focusedRef.current,
      })
      .then(() => [null] as const)
      .catch((err: unknown) => [err] as const);
    void error;
  }, [workflowId]);

  useEffect(() => {
    void announce();
    // A hidden tab stops announcing; coming back announces right away.
    const timer = window.setInterval(() => {
      if (!document.hidden) void announce();
    }, HEARTBEAT_MS);
    const onVisible = () => {
      if (!document.hidden) void announce();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void client.workflows.presenceLeft({ workflowId }).catch(() => undefined);
    };
  }, [workflowId, announce]);

  useEffect(() => {
    void announce();
  }, [focusedNode?.nodeId, announce]);

  const byNode = useCallback((): CollaboratorsByNode => {
    const result: CollaboratorsByNode = {};
    for (const person of collaborators) {
      if (!person.focused) continue;
      const list = result[person.focused.nodeId] ?? [];
      list.push({ name: person.name, memberId: person.memberId });
      result[person.focused.nodeId] = list;
    }
    return result;
  }, [collaborators]);

  return {
    collaborators,
    collaboratorsByNode: byNode(),
    stale,
    markStale: () => setStale(true),
    clearStale: () => setStale(false),
    conflict,
    setConflict,
    clearConflict: () => setConflict(false),
  };
}
