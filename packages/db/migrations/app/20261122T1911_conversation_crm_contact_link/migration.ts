#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a84dc5019fe50729be99f933df5b2386f3dd9d47304caaf6d3dc89d32beca741/contract';
import startContract from '../../snapshots/a84dc5019fe50729be99f933df5b2386f3dd9d47304caaf6d3dc89d32beca741/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/9d16f7c182317b07c525fff814c2a7222ba4cc2ed39d22477ebfbc565bebe6d0/contract';
import endContract from '../../snapshots/9d16f7c182317b07c525fff814c2a7222ba4cc2ed39d22477ebfbc565bebe6d0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('crm_contact_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'conversations',
        index: 'conversations_crm_contact_id_idx_e2f3f8ed',
        columns: ['crm_contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'conversations',
        index: 'conversations_workspace_id_crm_contact_id_idx_1eb21057',
        columns: ['workspace_id', 'crm_contact_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'conversations',
        foreignKey: {
          name: 'conversations_crm_contact_id_fkey',
          columns: ['crm_contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
