#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/32153e69096ecee9b8d4f72989d2f3080142404ce0f86dc06dc5a38ba640a1b6/contract';
import endContract from '../../snapshots/32153e69096ecee9b8d4f72989d2f3080142404ce0f86dc06dc5a38ba640a1b6/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/251c96998ee3d488a55cda809aefa0d51c153355a2151550b2377d939f688263/contract';
import startContract from '../../snapshots/251c96998ee3d488a55cda809aefa0d51c153355a2151550b2377d939f688263/contract.json' with { type: 'json' };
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
