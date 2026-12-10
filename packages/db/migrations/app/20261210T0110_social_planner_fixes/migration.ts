#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b18cd4d32467d7da36a74a91b9d9b93e60d527e6eb3546cc1c0ccf0fafeec7ef/contract';
import startContract from '../../snapshots/b18cd4d32467d7da36a74a91b9d9b93e60d527e6eb3546cc1c0ccf0fafeec7ef/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bc5dec22dc8ae191f9d4e6491ec67f9d5269d2c7d8d13bc64e7f4e591b4b4005/contract';
import endContract from '../../snapshots/bc5dec22dc8ae191f9d4e6491ec67f9d5269d2c7d8d13bc64e7f4e591b4b4005/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'marketing_social_rss_items',
        columns: [
          col('account_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('feed_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('item_guid', 'character varying(512)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 512 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('queue_attempted_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('queued', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('series_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_social_rss_items',
        constraint: 'mkt_u_s_rss_item',
        columns: ['feed_id', 'item_guid', 'account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'marketing_social_posts_category_id_idx_da7213d4',
        columns: ['category_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'mkt_i_s10',
        columns: ['queued', 'queue_attempted_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'mkt_social_posts_one_per_series_slot_2770d2c4',
        columns: ['series_id', 'scheduled_at'],
        extras: { where: sql`(series_id IS NOT NULL)`, unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_rss_items',
        index: 'marketing_social_rss_items_feed_id_idx_7c3d58b1',
        columns: ['feed_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_posts',
        foreignKey: {
          name: 'marketing_social_posts_category_id_fkey',
          columns: ['category_id'],
          references: { schema: 'public', table: 'marketing_social_categories', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_rss_items',
        foreignKey: {
          name: 'marketing_social_rss_items_feed_id_fkey',
          columns: ['feed_id'],
          references: { schema: 'public', table: 'marketing_social_rss_feeds', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
