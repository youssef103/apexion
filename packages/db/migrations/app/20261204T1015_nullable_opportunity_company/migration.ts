#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8aad333af42a35e2075e0c39b785fcd84a97498d1148b1902487af3791ff7b88/contract';
import endContract from '../../snapshots/8aad333af42a35e2075e0c39b785fcd84a97498d1148b1902487af3791ff7b88/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ecca7b664d5783de3a867d513403929582128a68f0b552083a62162cc03c0208/contract';
import startContract from '../../snapshots/ecca7b664d5783de3a867d513403929582128a68f0b552083a62162cc03c0208/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: "public",
        table: "crm_opportunities",
        constraint: "crm_opportunities_company_id_fkey",
        kind: "foreignKey",
      }),
      this.dropNotNull({
        schema: "public",
        table: "crm_opportunities",
        column: "company_id",
      }),
      this.addForeignKey({
        schema: "public",
        table: "crm_opportunities",
        foreignKey: {
          name: "crm_opportunities_company_id_fkey",
          columns: ["company_id"],
          references: { schema: "public", table: "crm_companies", columns: ["id"] },
          onDelete: "setNull",
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
