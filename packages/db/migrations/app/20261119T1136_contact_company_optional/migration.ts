#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1d94a02f0a06109765eeca25f6291a6195591dd922ad568a160ba48d448bf1ad/contract';
import startContract from '../../snapshots/1d94a02f0a06109765eeca25f6291a6195591dd922ad568a160ba48d448bf1ad/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/8b44c9b75bd5e22aa1c5780214cefab543f4c9503eb5302b26fdf35d445309bf/contract';
import endContract from '../../snapshots/8b44c9b75bd5e22aa1c5780214cefab543f4c9503eb5302b26fdf35d445309bf/contract.json' with { type: 'json' };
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
