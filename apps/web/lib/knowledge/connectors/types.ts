import "server-only";
import type { ConnectorStatus } from "@systemcraft/shared";

export type KnowledgeFile = {
  id: string;
  name: string;
  mimeType: string;
};

export type ExportedKnowledgeText = {
  name: string;
  text: string;
};

export type FetchedSheetRange = {
  name: string;
  csv: string;
};

/** The subset of `getDriveAccessToken` the connector layer depends on. */
export type DriveToken = {
  accessToken: string;
  needsReconsent: boolean;
};

export type DriveAccessTokenGetter = (
  workspaceId: string,
) => Promise<DriveToken | null>;

export interface KnowledgeFileConnector {
  listFiles(workspaceId: string): Promise<KnowledgeFile[]>;
  exportText(
    workspaceId: string,
    fileId: string,
  ): Promise<ExportedKnowledgeText & { sourceUrl: string | null }>;
}

export interface KnowledgeConnectors {
  files: { google_drive: KnowledgeFileConnector };
  fetchSheetRange(
    workspaceId: string,
    spreadsheetId: string,
    range?: string,
  ): Promise<FetchedSheetRange>;
  connectorStatus(workspaceId: string): Promise<ConnectorStatus[]>;
}
