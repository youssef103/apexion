#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/27c73350f665387bdbbc71accdf6024925f68de3e83a1fcd7d663f277cfd456d/contract';
import endContract from '../../snapshots/27c73350f665387bdbbc71accdf6024925f68de3e83a1fcd7d663f277cfd456d/contract.json' with { type: 'json' };
import startContract from '../../snapshots/27c73350f665387bdbbc71accdf6024925f68de3e83a1fcd7d663f277cfd456d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      // Slots outside a week can never be placed by the queue, and the API
      // never wrote them (the schema bounds both fields); drop any stray row so
      // the constraints can be added.
      rawSql({
        id: 'data.social_queue_slots_out_of_range',
        label: 'Remove queue slots outside the week',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'marketing_social_queue_slots' },
        },
        precheck: [{ description: 'cleanup can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'delete queue slots with an invalid weekday or minute',
            sql: 'DELETE FROM "public"."marketing_social_queue_slots" WHERE "weekday" NOT BETWEEN 0 AND 6 OR "minute_of_day" NOT BETWEEN 0 AND 1439',
          },
        ],
        postcheck: [
          {
            description: 'every queue slot is inside the week',
            sql: 'SELECT NOT EXISTS (SELECT 1 FROM "public"."marketing_social_queue_slots" WHERE "weekday" NOT BETWEEN 0 AND 6 OR "minute_of_day" NOT BETWEEN 0 AND 1439) AS "result"',
          },
        ],
      }),
      rawSql({
        id: 'ddl.social_queue_slot_checks',
        label: 'Bound queue slot weekday (0-6) and minute of day (0-1439)',
        operationClass: 'additive',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'marketing_social_queue_slots' },
        },
        precheck: [{ description: 'constraints can be added', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'add the weekday check',
            sql: 'ALTER TABLE "public"."marketing_social_queue_slots" DROP CONSTRAINT IF EXISTS "mkt_ck_s_slot_weekday", ADD CONSTRAINT "mkt_ck_s_slot_weekday" CHECK ("weekday" BETWEEN 0 AND 6)',
          },
          {
            description: 'add the minute-of-day check',
            sql: 'ALTER TABLE "public"."marketing_social_queue_slots" DROP CONSTRAINT IF EXISTS "mkt_ck_s_slot_minute", ADD CONSTRAINT "mkt_ck_s_slot_minute" CHECK ("minute_of_day" BETWEEN 0 AND 1439)',
          },
        ],
        postcheck: [
          {
            description: 'both checks exist',
            sql: 'SELECT (SELECT count(*) FROM pg_constraint WHERE conrelid = \'"public"."marketing_social_queue_slots"\'::regclass AND contype = \'c\' AND conname IN (\'mkt_ck_s_slot_weekday\', \'mkt_ck_s_slot_minute\')) = 2 AS "result"',
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
