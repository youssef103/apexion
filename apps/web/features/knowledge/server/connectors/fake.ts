import "server-only";
import type { ConnectorStatus } from "@systemcraft/shared";
import type { KnowledgeConnectors } from "./types.ts";
import { googleDriveFileUrl } from "./google.ts";

const STATUS: ConnectorStatus[] = [
  {
    provider: "google_drive",
    connected: false,
    accountEmail: null,
    needsReconsent: false,
  },
  {
    provider: "google_sheets",
    connected: false,
    accountEmail: null,
    needsReconsent: false,
  },
];

/** Deterministic stand-ins. They never report a real import or stored credential. */
export const fakeKnowledgeConnectors: KnowledgeConnectors = {
  files: {
    google_drive: {
      async listFiles() {
        return [
          {
            id: "example-drive-file",
            name: "Example product guide.txt",
            mimeType: "text/plain",
          },
        ];
      },
      async exportText(_workspaceId, fileId) {
        return {
          name: "Example product guide.txt",
          text: "This is example content. No real file was imported.",
          sourceUrl: googleDriveFileUrl(fileId),
        };
      },
    },
  },
  async fetchSheetRange() {
    return {
      name: "Example pricing.csv",
      csv: "Example,Value\nNo real import,Example only\n",
    };
  },
  async connectorStatus() {
    return STATUS.map((status) => ({ ...status }));
  },
};
