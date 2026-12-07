#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/52db22303d4c15606d2d828271fa14dea0a6d668a7c3082dd877b1725c7bdc6e/contract';
import startContract from '../../snapshots/52db22303d4c15606d2d828271fa14dea0a6d668a7c3082dd877b1725c7bdc6e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4a1ba86b4d86a2e509d2b0852cf147e041f7551c3b6def7c6bb8dcb2d46a76e3/contract';
import endContract from '../../snapshots/4a1ba86b4d86a2e509d2b0852cf147e041f7551c3b6def7c6bb8dcb2d46a76e3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('contact_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('internal_notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('opportunity_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'appointments',
        index: 'appointments_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'appointments',
        index: 'appointments_opportunity_id_idx_fc0baca8',
        columns: ['opportunity_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'appointments',
        foreignKey: {
          name: 'appointments_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'appointments',
        foreignKey: {
          name: 'appointments_opportunity_id_fkey',
          columns: ['opportunity_id'],
          references: { schema: 'public', table: 'crm_opportunities', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
