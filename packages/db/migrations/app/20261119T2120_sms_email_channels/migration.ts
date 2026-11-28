#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/d9e3c54392217d2607deca6e59049495121ca7da6ed26dfc9bb4be5fc2e96072/contract';
import startContract from '../../snapshots/d9e3c54392217d2607deca6e59049495121ca7da6ed26dfc9bb4be5fc2e96072/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ffe8bfe9bc9161c51743766ff6c26ce94c2945867a43312e21dba36e76d72530/contract';
import endContract from '../../snapshots/ffe8bfe9bc9161c51743766ff6c26ce94c2945867a43312e21dba36e76d72530/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'channel_accounts',
        constraint: 'channel_accounts_channel_check_0d153f9e',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'visitors',
        constraint: 'visitors_channel_check_0d153f9e',
      }),
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('channel_message_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('channel_subject', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'channel_accounts',
        constraint: 'channel_accounts_channel_check_1116003f',
        expression:
          "\"channel\" IN ('widget', 'telegram', 'whatsapp', 'messenger', 'sms', 'email')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'visitors',
        constraint: 'visitors_channel_check_1116003f',
        expression:
          "\"channel\" IN ('widget', 'telegram', 'whatsapp', 'messenger', 'sms', 'email')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
