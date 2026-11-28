#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/270f4b4b18c30b848b059be7257d51d4fa43a13b751a935439c47495eca3c7db/contract';
import startContract from '../../snapshots/270f4b4b18c30b848b059be7257d51d4fa43a13b751a935439c47495eca3c7db/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5479a5825c5649a6bbc17ee90c6b4ea04e727045aec35919a2ae2d03b923a79a/contract';
import endContract from '../../snapshots/5479a5825c5649a6bbc17ee90c6b4ea04e727045aec35919a2ae2d03b923a79a/contract.json' with { type: 'json' };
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
