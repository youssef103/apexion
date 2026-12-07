#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5bc7eee32bd01430cfa042c0890123cdecb2dbd3e4d35a21824f1f1463eccfad/contract';
import startContract from '../../snapshots/5bc7eee32bd01430cfa042c0890123cdecb2dbd3e4d35a21824f1f1463eccfad/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/9d0eb6401ce661551652a4a55cc84ffaef55f7b00942cde0ae0c279e6535531d/contract';
import endContract from '../../snapshots/9d0eb6401ce661551652a4a55cc84ffaef55f7b00942cde0ae0c279e6535531d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'crm_contacts',
        constraint: 'crm_contacts_company_id_fkey',
        kind: 'foreignKey',
      }),
      this.dropNotNull({
        schema: 'public',
        table: 'crm_contacts',
        column: 'company_id',
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contacts',
        foreignKey: {
          name: 'crm_contacts_company_id_fkey',
          columns: ['company_id'],
          references: { schema: 'public', table: 'crm_companies', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
