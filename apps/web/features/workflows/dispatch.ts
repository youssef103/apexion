import "server-only";

/**
 * Dispatch-only entry point. Handlers that merely fire workflow triggers import
 * this instead of `./server`, which registers the oRPC workflow handlers and
 * would otherwise create import cycles (and load auth/env) for them.
 */
export { dispatchWorkflowTriggers } from "./lib/dispatch";
