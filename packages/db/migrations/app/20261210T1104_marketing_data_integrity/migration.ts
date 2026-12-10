#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/bc5dec22dc8ae191f9d4e6491ec67f9d5269d2c7d8d13bc64e7f4e591b4b4005/contract';
import startContract from '../../snapshots/bc5dec22dc8ae191f9d4e6491ec67f9d5269d2c7d8d13bc64e7f4e591b4b4005/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e6ee5be19cbe332825ff9f34f738f3cfc125e1217d8a4139861f4830da55a834/contract';
import endContract from '../../snapshots/e6ee5be19cbe332825ff9f34f738f3cfc125e1217d8a4139861f4830da55a834/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'data.trigger_links_backfill_key',
        label: 'Give every trigger link a public key',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'marketing_trigger_links' },
        },
        precheck: [{ description: 'cleanup can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'derive a unique 12-character key from each keyless link id',
            sql: `UPDATE "public"."marketing_trigger_links" SET "link_key" = substr(replace("id"::text, '-', ''), 17, 12) WHERE "link_key" IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'constraint will hold',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."marketing_trigger_links" WHERE "link_key" IS NULL) AS "result"`,
          },
        ],
      }),
      rawSql({
        id: 'data.affiliate_conversions_one_per_order',
        label: 'Keep one affiliate conversion per order',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'marketing_affiliate_conversions' },
        },
        precheck: [{ description: 'cleanup can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'later duplicates of an order keep their rows and ledger entries but get a distinct order_ref',
            sql: `UPDATE "public"."marketing_affiliate_conversions" c
SET "order_ref" = c."order_ref" || ' [duplicate ' || left(c."id"::text, 8) || ']'
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "workspace_id", "order_ref" ORDER BY "created_at", "id") AS rn
  FROM "public"."marketing_affiliate_conversions"
) d
WHERE c."id" = d."id" AND d.rn > 1`,
          },
        ],
        postcheck: [
          {
            description: 'constraint will hold',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."marketing_affiliate_conversions" GROUP BY "workspace_id", "order_ref" HAVING count(*) > 1) AS "result"`,
          },
        ],
      }),
      rawSql({
        id: 'data.brand_boards_one_default',
        label: 'Keep one default brand board per workspace',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'marketing_brand_boards' },
        },
        precheck: [{ description: 'cleanup can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'keep the most recently updated default board in each workspace',
            sql: `UPDATE "public"."marketing_brand_boards" b SET "is_default" = false
WHERE b."is_default" AND b."id" <> (
  SELECT x."id" FROM "public"."marketing_brand_boards" x
  WHERE x."workspace_id" = b."workspace_id" AND x."is_default"
  ORDER BY x."updated_at" DESC, x."id" DESC LIMIT 1)`,
          },
        ],
        postcheck: [
          {
            description: 'constraint will hold',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."marketing_brand_boards" WHERE "is_default" GROUP BY "workspace_id" HAVING count(*) > 1) AS "result"`,
          },
        ],
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        constraint: 'mkt_u_a12',
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        constraint: 'mkt_u_a16',
        columns: ['workspace_id', 'order_ref'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_brand_boards',
        index: 'mkt_brand_boards_one_default_e7a02d0f',
        columns: ['workspace_id'],
        extras: { where: sql`(is_default)`, unique: true },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
