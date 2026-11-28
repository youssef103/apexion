import "server-only";
import type { ConnectorStatus } from "@systemcraft/shared";
import { fakeKnowledgeConnectors } from "./fake.ts";
import {
  exportDriveFile,
  fetchSheetRange,
  googleConnectorStatus,
  listDriveFiles,
} from "./google.ts";
import type {
  DriveAccessTokenGetter,
  DriveFile,
  ExportedDriveFile,
  FetchedSheetRange,
  KnowledgeConnectors,
} from "./types.ts";

// Imported lazily so this module stays loadable in Node tests, which inject a
// token getter and never touch the Next-only `@/` alias or the database.
const defaultGetToken: DriveAccessTokenGetter = async (workspaceId) => {
  const { getDriveAccessToken } = await import("@/lib/google-drive/connection");
  return getDriveAccessToken(workspaceId);
};

export function resolveKnowledgeConnectors(
  getToken: DriveAccessTokenGetter,
): KnowledgeConnectors {
  return {
    async listDriveFiles(workspaceId: string): Promise<DriveFile[]> {
      const token = await getToken(workspaceId);
      if (!token) return fakeKnowledgeConnectors.listDriveFiles(workspaceId);
      return listDriveFiles(token.accessToken);
    },
    async exportDriveFile(
      workspaceId: string,
      fileId: string,
    ): Promise<ExportedDriveFile> {
      const token = await getToken(workspaceId);
      if (!token)
        return fakeKnowledgeConnectors.exportDriveFile(workspaceId, fileId);
      return exportDriveFile(token.accessToken, fileId);
    },
    async fetchSheetRange(
      workspaceId: string,
      spreadsheetId: string,
      range?: string,
    ): Promise<FetchedSheetRange> {
      const token = await getToken(workspaceId);
      if (!token) {
        return fakeKnowledgeConnectors.fetchSheetRange(
          workspaceId,
          spreadsheetId,
          range,
        );
      }
      return fetchSheetRange(token.accessToken, spreadsheetId, range);
    },
    async connectorStatus(workspaceId: string): Promise<ConnectorStatus[]> {
      const token = await getToken(workspaceId);
      if (!token) return fakeKnowledgeConnectors.connectorStatus(workspaceId);
      return googleConnectorStatus(token);
    },
  };
}

export const knowledgeConnectors = resolveKnowledgeConnectors(defaultGetToken);
