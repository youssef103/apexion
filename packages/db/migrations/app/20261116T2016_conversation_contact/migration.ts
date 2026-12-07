#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/3f8a6146e7c3424af33f59e54400183791fb0db77907eb6bebdfff730cb062d4/contract';
import endContract from '../../snapshots/3f8a6146e7c3424af33f59e54400183791fb0db77907eb6bebdfff730cb062d4/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ae6a404289251d3371ee33203f6d1366977013539e3f4252d157c19ffa1f5c0c/contract';
import startContract from '../../snapshots/ae6a404289251d3371ee33203f6d1366977013539e3f4252d157c19ffa1f5c0c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('contact_email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('contact_name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('contact_phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
