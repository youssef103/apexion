// The save queue behind the calendar widget's autosave. No React in here, so
// node can test it: one save in flight, later edits collapse into the newest
// snapshot, and a failed or pending edit can still be sent on leaving.
import type { AutosaveStatus } from "@/components/widget-settings/use-widget-settings-autosave";

export type AutosaveEntry<T> = { widgetId: string; settings: T };

export type AutosaveParse<T> =
  { success: true; settings: T } | { success: false };

export type AutosaveQueueOptions<T> = {
  widgetId: string;
  /** The serialized settings the server already has. */
  initialSerialized: string;
  parse: () => AutosaveParse<T>;
  serialize: (settings: T) => string;
  save: (entry: AutosaveEntry<T>) => Promise<void>;
  onStatus: (status: AutosaveStatus) => void;
};

export type AutosaveQueue = {
  /** Call after an edit; saves once the delay passes without another edit. */
  schedule: (delayMs: number) => void;
  /** Sends the current valid edit, or the last failed one, right away. */
  sendNow: () => void;
  /** Leaving the page: sends a pending or failed edit instead of dropping it. */
  dispose: () => void;
  status: () => AutosaveStatus;
};

export function createAutosaveQueue<T>(
  options: AutosaveQueueOptions<T>,
): AutosaveQueue {
  let lastSaved = options.initialSerialized;
  let queued: AutosaveEntry<T> | null = null;
  let failed: AutosaveEntry<T> | null = null;
  let inFlight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let status: AutosaveStatus = "idle";

  function setStatus(next: AutosaveStatus) {
    status = next;
    options.onStatus(next);
  }

  async function flush() {
    if (inFlight || !queued) return;
    inFlight = true;
    setStatus("saving");

    while (queued) {
      const entry: AutosaveEntry<T> = queued;
      queued = null;
      try {
        await options.save(entry);
        lastSaved = options.serialize(entry.settings);
        failed = null;
      } catch {
        failed = entry;
      }
    }
    inFlight = false;

    if (failed) setStatus("failed");
    else if (timer) setStatus("pending");
    else setStatus(options.parse().success ? "saved" : "invalid");
  }

  function schedule(delayMs: number) {
    if (timer) clearTimeout(timer);
    timer = null;

    const parsed = options.parse();
    if (!parsed.success) {
      queued = null;
      if (!inFlight) setStatus("invalid");
      return;
    }
    const settings = parsed.settings;
    if (options.serialize(settings) === lastSaved && !inFlight) {
      queued = null;
      failed = null;
      setStatus(status === "idle" ? "idle" : "saved");
      return;
    }

    if (!inFlight) setStatus("pending");
    timer = setTimeout(() => {
      timer = null;
      queued = { widgetId: options.widgetId, settings };
      void flush();
    }, delayMs);
  }

  function sendNow() {
    const parsed = options.parse();
    const entry: AutosaveEntry<T> | null = parsed.success
      ? { widgetId: options.widgetId, settings: parsed.settings }
      : failed;
    if (!entry) return;
    queued = entry;
    void flush();
  }

  function dispose() {
    if (!timer && !failed) return;
    if (timer) clearTimeout(timer);
    timer = null;
    sendNow();
  }

  return { schedule, sendNow, dispose, status: () => status };
}
