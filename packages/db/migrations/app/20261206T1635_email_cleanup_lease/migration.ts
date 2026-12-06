#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/e5910345016807b27209d581bdbe0bd6215a9bb945793b4de272291634d6cf82/contract';
import endContract from '../../snapshots/e5910345016807b27209d581bdbe0bd6215a9bb945793b4de272291634d6cf82/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f759c4d3e90f4a225d68682f7b9b51b6405e6f8bd03a44f18eb7610bca2a37a4/contract';
import startContract from '../../snapshots/f759c4d3e90f4a225d68682f7b9b51b6405e6f8bd03a44f18eb7610bca2a37a4/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('audience_cleanup_claim_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
