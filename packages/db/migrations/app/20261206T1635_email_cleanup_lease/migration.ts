#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/015aebb03f72a5b9d090ccc272a5812717c300b78e2bec623c9d7812575037a7/contract';
import endContract from '../../snapshots/015aebb03f72a5b9d090ccc272a5812717c300b78e2bec623c9d7812575037a7/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6bd6222f4dbda13424a1eaa797d7165ff93cfdc728c3eebc1b744fad5c2da2d2/contract';
import startContract from '../../snapshots/6bd6222f4dbda13424a1eaa797d7165ff93cfdc728c3eebc1b744fad5c2da2d2/contract.json' with { type: 'json' };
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
