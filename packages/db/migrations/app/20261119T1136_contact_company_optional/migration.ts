#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5b6df3d4f103b6887b028f209dc8a00f55df719ed2ba83820e83d227d7f1f329/contract';
import startContract from '../../snapshots/5b6df3d4f103b6887b028f209dc8a00f55df719ed2ba83820e83d227d7f1f329/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6828249bebfed14acbe52bd2e7c5502464f8217a2582cd54caa28f7414327fcc/contract';
import endContract from '../../snapshots/6828249bebfed14acbe52bd2e7c5502464f8217a2582cd54caa28f7414327fcc/contract.json' with { type: 'json' };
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
