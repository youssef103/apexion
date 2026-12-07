#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8b8c5cab7be50c7ca412432b637fb143f87727570a198dde0e706fcf31464dfe/contract';
import startContract from '../../snapshots/8b8c5cab7be50c7ca412432b637fb143f87727570a198dde0e706fcf31464dfe/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/2a21ba8f89e58d3a308ddcc088c0325c92e0068a734e3522ad6f6b7a889d934e/contract';
import endContract from '../../snapshots/2a21ba8f89e58d3a308ddcc088c0325c92e0068a734e3522ad6f6b7a889d934e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropIndex({
        schema: 'public',
        table: 'channel_accounts',
        index: 'channel_accounts_channel_identifier_idx_7010dbf7',
      }),
      this.createIndex({
        schema: 'public',
        table: 'conversations',
        index: 'conversations_visitor_id_idx_f711bdfd',
        columns: ['visitor_id'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
