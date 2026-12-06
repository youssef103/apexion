import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

// ---------------------------------------------------------------------------
// Records

export type WorkspaceFeaturesRecord = {
  inbox: boolean;
  knowledge: boolean;
  pipeline: boolean;
  contacts: boolean;
  companies: boolean;
  appointments: boolean;
  agent: boolean;
  agentHandoff: boolean;
  funnels: boolean;
  websites: boolean;
  stores: boolean;
  webinars: boolean;
  analytics: boolean;
  blogs: boolean;
  wordpress: boolean;
  clientPortal: boolean;
  forms: boolean;
  surveys: boolean;
  quizzes: boolean;
  chatWidget: boolean;
  qrCodes: boolean;
  workflows: boolean;
  mediaStorage: boolean;
  socialPlanner: boolean;
  marketingEmails: boolean;
  snippets: boolean;
  countdownTimers: boolean;
  triggerLinks: boolean;
  brandBoards: boolean;
  adManager: boolean;
  siteAi: boolean;
};

// ---------------------------------------------------------------------------
// Inputs

export type WorkspaceFeaturesUpdate = {
  inbox?: boolean;
  knowledge?: boolean;
  pipeline?: boolean;
  contacts?: boolean;
  companies?: boolean;
  appointments?: boolean;
  agent?: boolean;
  agentHandoff?: boolean;
  funnels?: boolean;
  websites?: boolean;
  stores?: boolean;
  webinars?: boolean;
  analytics?: boolean;
  blogs?: boolean;
  wordpress?: boolean;
  clientPortal?: boolean;
  forms?: boolean;
  surveys?: boolean;
  quizzes?: boolean;
  chatWidget?: boolean;
  qrCodes?: boolean;
  workflows?: boolean;
  mediaStorage?: boolean;
  socialPlanner?: boolean;
  marketingEmails?: boolean;
  snippets?: boolean;
  countdownTimers?: boolean;
  triggerLinks?: boolean;
  brandBoards?: boolean;
  adManager?: boolean;
  siteAi?: boolean;
};

// ---------------------------------------------------------------------------
// Row mappers

const workspaceFeaturesFields = [
  "id",
  "workspaceId",
  "inbox",
  "knowledge",
  "pipeline",
  "contacts",
  "companies",
  "appointments",
  "agent",
  "agentHandoff",
  "funnels",
  "websites",
  "stores",
  "webinars",
  "analytics",
  "blogs",
  "wordpress",
  "clientPortal",
  "forms",
  "surveys",
  "quizzes",
  "chatWidget",
  "qrCodes",
  "workflows",
  "mediaStorage",
  "socialPlanner",
  "marketingEmails",
  "snippets",
  "countdownTimers",
  "triggerLinks",
  "brandBoards",
  "adManager",
  "siteAi",
] as const;

type WorkspaceFeaturesRow = {
  id: string;
  workspaceId: string;
  inbox: boolean;
  knowledge: boolean;
  pipeline: boolean;
  contacts: boolean;
  companies: boolean;
  appointments: boolean;
  agent: boolean;
  agentHandoff: boolean;
  funnels: boolean;
  websites: boolean;
  stores: boolean;
  webinars: boolean;
  analytics: boolean;
  blogs: boolean;
  wordpress: boolean;
  clientPortal: boolean;
  forms: boolean;
  surveys: boolean;
  quizzes: boolean;
  chatWidget: boolean;
  qrCodes: boolean;
  workflows: boolean;
  mediaStorage: boolean;
  socialPlanner: boolean;
  marketingEmails: boolean;
  snippets: boolean;
  countdownTimers: boolean;
  triggerLinks: boolean;
  brandBoards: boolean;
  adManager: boolean;
  siteAi: boolean;
};

function toWorkspaceFeaturesRecord(
  row: WorkspaceFeaturesRow,
): WorkspaceFeaturesRecord {
  return {
    inbox: row.inbox,
    knowledge: row.knowledge,
    pipeline: row.pipeline,
    contacts: row.contacts,
    companies: row.companies,
    appointments: row.appointments,
    agent: row.agent,
    agentHandoff: row.agentHandoff,
    funnels: row.funnels,
    websites: row.websites,
    stores: row.stores,
    webinars: row.webinars,
    analytics: row.analytics,
    blogs: row.blogs,
    wordpress: row.wordpress,
    clientPortal: row.clientPortal,
    forms: row.forms,
    surveys: row.surveys,
    quizzes: row.quizzes,
    chatWidget: row.chatWidget,
    qrCodes: row.qrCodes,
    workflows: row.workflows,
    mediaStorage: row.mediaStorage,
    socialPlanner: row.socialPlanner,
    marketingEmails: row.marketingEmails,
    snippets: row.snippets,
    countdownTimers: row.countdownTimers,
    triggerLinks: row.triggerLinks,
    brandBoards: row.brandBoards,
    adManager: row.adManager,
    siteAi: row.siteAi,
  };
}

// ---------------------------------------------------------------------------
// Features (the lazy bootstrap)

export async function getWorkspaceFeaturesIfExists(
  workspaceId: string,
): Promise<WorkspaceFeaturesRecord | null> {
  return readFeatures(workspaceId);
}

async function readFeatures(
  workspaceId: string,
): Promise<WorkspaceFeaturesRecord | null> {
  const row = await getDb()
    .orm.public.WorkspaceFeatures.select(...workspaceFeaturesFields)
    .where({ workspaceId })
    .first();
  return row ? toWorkspaceFeaturesRecord(row) : null;
}

/**
 * The workspace's feature flags, creating the row with all-on defaults when
 * missing. Concurrent first access converges on the row's workspace-id
 * unique key: the loser of the insert re-reads instead of overwriting.
 */
export async function getWorkspaceFeatures(
  workspaceId: string,
): Promise<WorkspaceFeaturesRecord> {
  const existing = await readFeatures(workspaceId);
  if (existing) return existing;
  await getDb().transaction(async (tx) => {
    try {
      await tx.orm.public.WorkspaceFeatures.select("id").create({
        workspaceId,
      });
    } catch (error) {
      if (!isUniqueViolation(error, "workspace_features_workspace_id_key")) {
        throw error;
      }
    }
  });
  const result = await readFeatures(workspaceId);
  if (!result) throw new Error("The workspace features row is gone.");
  return result;
}

/**
 * Saves the flags given in the update, leaving the rest as they are.
 * All-on defaults are created first when the workspace has no row yet.
 */
export async function updateWorkspaceFeatures(
  workspaceId: string,
  update: WorkspaceFeaturesUpdate,
): Promise<WorkspaceFeaturesRecord> {
  await getWorkspaceFeatures(workspaceId);
  await getDb().transaction(async (tx) => {
    const row = await tx.orm.public.WorkspaceFeatures.select("id")
      .where({ workspaceId })
      .update({
        ...(update.inbox !== undefined ? { inbox: update.inbox } : {}),
        ...(update.knowledge !== undefined
          ? { knowledge: update.knowledge }
          : {}),
        ...(update.pipeline !== undefined ? { pipeline: update.pipeline } : {}),
        ...(update.contacts !== undefined ? { contacts: update.contacts } : {}),
        ...(update.companies !== undefined
          ? { companies: update.companies }
          : {}),
        ...(update.appointments !== undefined
          ? { appointments: update.appointments }
          : {}),
        ...(update.agent !== undefined ? { agent: update.agent } : {}),
        ...(update.agentHandoff !== undefined
          ? { agentHandoff: update.agentHandoff }
          : {}),
        ...(update.funnels !== undefined ? { funnels: update.funnels } : {}),
        ...(update.websites !== undefined ? { websites: update.websites } : {}),
        ...(update.stores !== undefined ? { stores: update.stores } : {}),
        ...(update.webinars !== undefined ? { webinars: update.webinars } : {}),
        ...(update.analytics !== undefined
          ? { analytics: update.analytics }
          : {}),
        ...(update.blogs !== undefined ? { blogs: update.blogs } : {}),
        ...(update.wordpress !== undefined
          ? { wordpress: update.wordpress }
          : {}),
        ...(update.clientPortal !== undefined
          ? { clientPortal: update.clientPortal }
          : {}),
        ...(update.forms !== undefined ? { forms: update.forms } : {}),
        ...(update.surveys !== undefined ? { surveys: update.surveys } : {}),
        ...(update.quizzes !== undefined ? { quizzes: update.quizzes } : {}),
        ...(update.chatWidget !== undefined
          ? { chatWidget: update.chatWidget }
          : {}),
        ...(update.qrCodes !== undefined ? { qrCodes: update.qrCodes } : {}),
        ...(update.workflows !== undefined
          ? { workflows: update.workflows }
          : {}),
        ...(update.mediaStorage !== undefined
          ? { mediaStorage: update.mediaStorage }
          : {}),
        ...(update.socialPlanner !== undefined
          ? { socialPlanner: update.socialPlanner }
          : {}),
        ...(update.marketingEmails !== undefined
          ? { marketingEmails: update.marketingEmails }
          : {}),
        ...(update.snippets !== undefined ? { snippets: update.snippets } : {}),
        ...(update.countdownTimers !== undefined
          ? { countdownTimers: update.countdownTimers }
          : {}),
        ...(update.triggerLinks !== undefined
          ? { triggerLinks: update.triggerLinks }
          : {}),
        ...(update.brandBoards !== undefined
          ? { brandBoards: update.brandBoards }
          : {}),
        ...(update.adManager !== undefined
          ? { adManager: update.adManager }
          : {}),
        ...(update.siteAi !== undefined ? { siteAi: update.siteAi } : {}),
      });
    if (!row) throw new Error("The workspace features row is gone.");
  });
  const result = await readFeatures(workspaceId);
  if (!result) throw new Error("The workspace features row is gone.");
  return result;
}
