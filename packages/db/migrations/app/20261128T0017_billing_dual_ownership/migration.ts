#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/4cc81cb6f1513e2ee0118ab5f6be9ae3f00027bb8f9501181c962d87b6f40c16/contract';
import endContract from '../../snapshots/4cc81cb6f1513e2ee0118ab5f6be9ae3f00027bb8f9501181c962d87b6f40c16/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/15e1d712b696fa3c54182ac76a6c50ed8c4dd6d4935f8b79008b158f9200dee1/contract';
import startContract from '../../snapshots/15e1d712b696fa3c54182ac76a6c50ed8c4dd6d4935f8b79008b158f9200dee1/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  lit,
  rawSql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'billing_subscriptions',
        constraint: 'billing_subscriptions_workspace_id_key',
      }),
      this.addColumn({
        schema: 'public',
        table: 'billing_subscriptions',
        column: col('agency_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'billing_subscriptions',
        column: col('owner_type', 'text', {
          notNull: true,
          default: lit('workspace'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      // Existing rows get 'workspace' from the column default. This guarded
      // statement only covers a row left with NULL by an interrupted add column;
      // it never touches agency-owned rows on a replay.
      rawSql({
        id: 'data.billing_owner_type_backfill',
        label: 'Mark existing subscriptions as workspace-owned',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: {
            schema: 'public',
            objectType: 'table',
            name: 'billing_subscriptions',
          },
        },
        precheck: [{ description: 'backfill can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'mark existing subscriptions as workspace-owned',
            sql: 'UPDATE "public"."billing_subscriptions" SET "owner_type" = \'workspace\' WHERE "owner_type" IS NULL',
          },
        ],
        postcheck: [
          {
            description: 'every existing subscription has an owner type',
            sql: 'SELECT NOT EXISTS (SELECT 1 FROM "public"."billing_subscriptions" WHERE "owner_type" IS NULL OR "owner_type" NOT IN (\'agency\', \'workspace\')) AS "result"',
          },
        ],
      }),
      this.dropNotNull({
        schema: 'public',
        table: 'billing_subscriptions',
        column: 'workspace_id',
      }),
      this.addUnique({
        schema: 'public',
        table: 'billing_subscriptions',
        constraint: 'billing_subscriptions_owner_type_agency_id_key',
        columns: ['owner_type', 'agency_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'billing_subscriptions',
        constraint: 'billing_subscriptions_owner_type_workspace_id_key',
        columns: ['owner_type', 'workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'billing_subscriptions',
        index: 'billing_subscriptions_agency_id_idx_2d866cfd',
        columns: ['agency_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'billing_subscriptions',
        index: 'billing_subscriptions_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'billing_subscriptions',
        foreignKey: {
          name: 'billing_subscriptions_agency_id_fkey',
          columns: ['agency_id'],
          references: { schema: 'public', table: 'agencies', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
