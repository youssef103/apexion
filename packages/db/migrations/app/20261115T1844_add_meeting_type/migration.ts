#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7bf763fae6be8fac7b0b6bcc2c7bbc6e26ff23da8fce08bde0d7bd2563dd8c61/contract';
import startContract from '../../snapshots/7bf763fae6be8fac7b0b6bcc2c7bbc6e26ff23da8fce08bde0d7bd2563dd8c61/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/af1fa977dba72f1514e000e5e16b5482da74f5e4cf271f0d8d130ef719da933e/contract';
import endContract from '../../snapshots/af1fa977dba72f1514e000e5e16b5482da74f5e4cf271f0d8d130ef719da933e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'appointment_types',
        column: col('location', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'appointment_types',
        column: col('meeting_type', 'text', {
          notNull: true,
          default: lit('remote'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('location', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('meeting_type', 'text', {
          notNull: true,
          default: lit('remote'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'appointment_types',
        constraint: 'appointment_types_meeting_type_check_1eba9cd4',
        expression: "\"meeting_type\" IN ('remote', 'in-place')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'appointments',
        constraint: 'appointments_meeting_type_check_1eba9cd4',
        expression: "\"meeting_type\" IN ('remote', 'in-place')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
