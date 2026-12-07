#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/25ed92cc8abbbad75246a35e7df740bf5c6ad35de44b522e452c359d1ab1507c/contract';
import startContract from '../../snapshots/25ed92cc8abbbad75246a35e7df740bf5c6ad35de44b522e452c359d1ab1507c/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a3cb8e7e371862bfe6235444a4fa0cb28cb91169f51dfbfd4eae005e153fc4ac/contract';
import endContract from '../../snapshots/a3cb8e7e371862bfe6235444a4fa0cb28cb91169f51dfbfd4eae005e153fc4ac/contract.json' with { type: 'json' };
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
