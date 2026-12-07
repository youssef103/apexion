#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/d96f330b2b7155568ff6b6b8d34b7932071590360f987be46ea49b5ac6afda87/contract';
import endContract from '../../snapshots/d96f330b2b7155568ff6b6b8d34b7932071590360f987be46ea49b5ac6afda87/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/75f04bb72eea72bbe4241108624402860a7c2a11d008a37256e70768739c1086/contract';
import startContract from '../../snapshots/75f04bb72eea72bbe4241108624402860a7c2a11d008a37256e70768739c1086/contract.json' with { type: 'json' };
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
