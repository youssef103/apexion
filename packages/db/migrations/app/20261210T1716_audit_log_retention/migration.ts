#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7b7dfb8e603c6d1cbcc4d8b44cecf974c6502faaf1ef0eec25dc1394d867cdf6/contract';
import endContract from '../../snapshots/7b7dfb8e603c6d1cbcc4d8b44cecf974c6502faaf1ef0eec25dc1394d867cdf6/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/dde6222deb5ff954903a9f618550ec586bfb76c18080fc774dd8b5a7090729cb/contract';
import startContract from '../../snapshots/dde6222deb5ff954903a9f618550ec586bfb76c18080fc774dd8b5a7090729cb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('audit_log_retention_days', 'int4', {
          notNull: true,
          default: lit(30),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
