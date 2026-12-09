#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/47ac792996aaf340a1968012d8848a1a822216cfa699cb219900e63d8f538520/contract';
import startContract from '../../snapshots/47ac792996aaf340a1968012d8848a1a822216cfa699cb219900e63d8f538520/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b2044bdcc251572fb58091bdc59a854255c0640a46d80103310cc8e2b230d22c/contract';
import endContract from '../../snapshots/b2044bdcc251572fb58091bdc59a854255c0640a46d80103310cc8e2b230d22c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('crm_contact_unlinked_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
