#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b6372849de0e6f872f7c0b155608c0b0f516b6cab4851d7e1848c40e20e053ca/contract';
import startContract from '../../snapshots/b6372849de0e6f872f7c0b155608c0b0f516b6cab4851d7e1848c40e20e053ca/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/75b0e8c81dfefb3bce1b5e609bc06e425d82b354f1fe5122049191d783fc3821/contract';
import endContract from '../../snapshots/75b0e8c81dfefb3bce1b5e609bc06e425d82b354f1fe5122049191d783fc3821/contract.json' with { type: 'json' };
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
