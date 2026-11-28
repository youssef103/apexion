#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b8cfceee8f23280193e7f884151ec5a2facaeb8929cbd870573f1283080800b8/contract';
import startContract from '../../snapshots/b8cfceee8f23280193e7f884151ec5a2facaeb8929cbd870573f1283080800b8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ed7d6e633ecc46ac436e6d9a52d57aa313ca25f4f86cd52ea255be62613b0922/contract';
import endContract from '../../snapshots/ed7d6e633ecc46ac436e6d9a52d57aa313ca25f4f86cd52ea255be62613b0922/contract.json' with { type: 'json' };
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
