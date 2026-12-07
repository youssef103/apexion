#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1630efd2f54d571883e7d8e6642573dee7cf62140c998f11d7ecfa462f46f82f/contract';
import startContract from '../../snapshots/1630efd2f54d571883e7d8e6642573dee7cf62140c998f11d7ecfa462f46f82f/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/0a88370a18e06273712cefe13cc515aafc7e171cf9b9025a983893f4b387bc34/contract';
import endContract from '../../snapshots/0a88370a18e06273712cefe13cc515aafc7e171cf9b9025a983893f4b387bc34/contract.json' with { type: 'json' };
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
