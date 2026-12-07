#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/cfb52ed2ec9511bd0570b931e61ca1b46df5c1357c30eeea6725478ee56bde7a/contract';
import endContract from '../../snapshots/cfb52ed2ec9511bd0570b931e61ca1b46df5c1357c30eeea6725478ee56bde7a/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/aaa4f6199ba3bcf0c365d9d6c35a04db97bb2344774289d4ac6f0d35bae1c19f/contract';
import startContract from '../../snapshots/aaa4f6199ba3bcf0c365d9d6c35a04db97bb2344774289d4ac6f0d35bae1c19f/contract.json' with { type: 'json' };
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
