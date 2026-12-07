#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a2f4bca1de2c3ab75975aff1250f1dc05fde95c5fa503b9b0a4b60f6d931eaff/contract';
import startContract from '../../snapshots/a2f4bca1de2c3ab75975aff1250f1dc05fde95c5fa503b9b0a4b60f6d931eaff/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a84dc5019fe50729be99f933df5b2386f3dd9d47304caaf6d3dc89d32beca741/contract';
import endContract from '../../snapshots/a84dc5019fe50729be99f933df5b2386f3dd9d47304caaf6d3dc89d32beca741/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'widgets',
        column: col('lead_capture', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
