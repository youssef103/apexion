#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5983dfc8c82b2a16b6d6f09df642049947ff8511e7ac441d5370b2a88afb6e76/contract';
import endContract from '../../snapshots/5983dfc8c82b2a16b6d6f09df642049947ff8511e7ac441d5370b2a88afb6e76/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/4a1ba86b4d86a2e509d2b0852cf147e041f7551c3b6def7c6bb8dcb2d46a76e3/contract';
import startContract from '../../snapshots/4a1ba86b4d86a2e509d2b0852cf147e041f7551c3b6def7c6bb8dcb2d46a76e3/contract.json' with { type: 'json' };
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
