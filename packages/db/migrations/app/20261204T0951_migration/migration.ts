#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/81a889b2e5116aec4b6ffbe09ccd6ed7f1ea98286381e4ba86972572bd92e4e2/contract';
import startContract from '../../snapshots/81a889b2e5116aec4b6ffbe09ccd6ed7f1ea98286381e4ba86972572bd92e4e2/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/251c96998ee3d488a55cda809aefa0d51c153355a2151550b2377d939f688263/contract';
import endContract from '../../snapshots/251c96998ee3d488a55cda809aefa0d51c153355a2151550b2377d939f688263/contract.json' with { type: 'json' };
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
