#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/bb457db5dac632178151f13b6cc59d062eb9e5d4209b21911648561bd7c5382b/contract';
import endContract from '../../snapshots/bb457db5dac632178151f13b6cc59d062eb9e5d4209b21911648561bd7c5382b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f73ee0e59d2368143a1cb9d20360c0021a932020d2f9062f60c89eee209c2d2a/contract';
import startContract from '../../snapshots/f73ee0e59d2368143a1cb9d20360c0021a932020d2f9062f60c89eee209c2d2a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'marketing_snippets',
        constraint: 'marketing_snippets_type_check_50680266',
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_snippets',
        column: col('subject', 'character varying(160)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
        }),
      }),
      rawSql({
        id: 'data.marketing_snippet_type_email',
        label: 'Rename html snippets to email',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'marketing_snippets' },
        },
        precheck: [{ description: 'backfill can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: "rename 'html' snippet type to 'email'",
            sql: 'UPDATE "public"."marketing_snippets" SET "type" = \'email\' WHERE "type" = \'html\'',
          },
        ],
        postcheck: [
          {
            description: "no 'html' snippet types remain",
            sql: 'SELECT NOT EXISTS (SELECT 1 AS "one" FROM "public"."marketing_snippets" WHERE "type" = \'html\') AS "result"',
          },
        ],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'marketing_snippets',
        constraint: 'marketing_snippets_type_check_c46dacdb',
        expression: "\"type\" IN ('text', 'email')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
