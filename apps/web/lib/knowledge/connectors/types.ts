import "server-only";
import type { ConnectorStatus } from "@systemcraft/shared";

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
};

export type ExportedDriveFile = {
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

export interface KnowledgeConnectors {
  listDriveFiles(workspaceId: string): Promise<DriveFile[]>;
  exportDriveFile(
    workspaceId: string,
    fileId: string,
  ): Promise<ExportedDriveFile>;
  fetchSheetRange(
    workspaceId: string,
    spreadsheetId: string,
    range?: string,
  ): Promise<FetchedSheetRange>;
  connectorStatus(workspaceId: string): Promise<ConnectorStatus[]>;
}
