#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/86458ff65b02fa96a5751965082621a60c2c0a3abdafa0fcb49b20c34e95a882/contract';
import endContract from '../../snapshots/86458ff65b02fa96a5751965082621a60c2c0a3abdafa0fcb49b20c34e95a882/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/fc8b36658ba17f58b875d5b2aa2479f2a7d43fdd69c99c7d193d238662cf568e/contract';
import startContract from '../../snapshots/fc8b36658ba17f58b875d5b2aa2479f2a7d43fdd69c99c7d193d238662cf568e/contract.json' with { type: 'json' };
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
