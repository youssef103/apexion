#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b5c8df47d13eb69724cfe756a2f0b30cc7413655604d5f8914161810ed34ed61/contract';
import startContract from '../../snapshots/b5c8df47d13eb69724cfe756a2f0b30cc7413655604d5f8914161810ed34ed61/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6c8a29fcef951bcb69ae1deebf6486de9c8f1a5beb8f614912f500435350c76d/contract';
import endContract from '../../snapshots/6c8a29fcef951bcb69ae1deebf6486de9c8f1a5beb8f614912f500435350c76d/contract.json' with { type: 'json' };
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
