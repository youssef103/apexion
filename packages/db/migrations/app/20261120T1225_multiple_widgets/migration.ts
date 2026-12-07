#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/eba5ec3b7fccac6985c819357217dde29e46f6dcc69a0ef950f35526f88c8ca0/contract';
import endContract from '../../snapshots/eba5ec3b7fccac6985c819357217dde29e46f6dcc69a0ef950f35526f88c8ca0/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6c8a29fcef951bcb69ae1deebf6486de9c8f1a5beb8f614912f500435350c76d/contract';
import startContract from '../../snapshots/6c8a29fcef951bcb69ae1deebf6486de9c8f1a5beb8f614912f500435350c76d/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'widgets',
        columns: [
          col('agent_avatar_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('agent_name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('allowed_domains', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('color', 'text', {
            notNull: true,
            default: lit('#2563eb'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('greeting', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'text', {
            notNull: true,
            default: lit('Default widget'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('position', 'text', {
            notNull: true,
            default: lit('bottom-right'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('snippet_installed_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'widgets_allowed_domains_elem_not_null_50f9fffb',
            'array_position("allowed_domains", NULL) IS NULL',
          ),
          checkExpression(
            'widgets_position_check_dbe7ba49',
            "\"position\" IN ('bottom-left', 'bottom-right')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('widget_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'visitors',
        column: col('widget_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      // Copy the single widget's settings into one row per workspace before the
      // old columns are dropped. Widget visitors inherit that widget so their
      // existing conversations stay attached to it.
      rawSql({
        id: 'data.widgets_backfill',
        label: 'Backfill widgets from workspace settings',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'widgets' },
        },
        precheck: [
          {
            description: 'backfill can run',
            sql: 'SELECT TRUE AS "result"',
          },
        ],
        execute: [
          {
            description: 'create one widget per workspace',
            sql: 'INSERT INTO "public"."widgets" ("id", "workspace_id", "name", "agent_name", "agent_avatar_key", "color", "position", "greeting", "allowed_domains", "snippet_installed_at", "created_at", "updated_at") SELECT gen_random_uuid(), "w"."id", \'Default widget\', "w"."agent_name", "w"."agent_avatar_key", "w"."color", "w"."position", "w"."greeting", "w"."allowed_domains", "w"."snippet_installed_at", now(), now() FROM "public"."workspaces" AS "w"',
          },
          {
            description: 'attach widget visitors to their workspace widget',
            sql: 'UPDATE "public"."visitors" AS "v" SET "widget_id" = "w"."id" FROM "public"."widgets" AS "w" WHERE "w"."workspace_id" = "v"."workspace_id" AND "v"."channel" = \'widget\'',
          },
          {
            description: 'attach widget conversations to their visitor widget',
            sql: 'UPDATE "public"."conversations" AS "c" SET "widget_id" = "v"."widget_id" FROM "public"."visitors" AS "v" WHERE "v"."id" = "c"."visitor_id" AND "v"."widget_id" IS NOT NULL',
          },
        ],
        postcheck: [
          {
            description: 'every workspace has a widget',
            sql: 'SELECT NOT EXISTS (SELECT 1 AS "one" FROM "public"."workspaces" AS "w" WHERE NOT EXISTS (SELECT 1 FROM "public"."widgets" AS "wi" WHERE "wi"."workspace_id" = "w"."id")) AS "result"',
          },
        ],
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_allowed_domains_elem_not_null_50f9fffb',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_position_check_dbe7ba49',
      }),
      this.dropColumn({ schema: 'public', table: 'workspaces', column: 'agent_avatar_key' }),
      this.dropColumn({ schema: 'public', table: 'workspaces', column: 'agent_name' }),
      this.dropColumn({ schema: 'public', table: 'workspaces', column: 'allowed_domains' }),
      this.dropColumn({ schema: 'public', table: 'workspaces', column: 'color' }),
      this.dropColumn({ schema: 'public', table: 'workspaces', column: 'greeting' }),
      this.dropColumn({ schema: 'public', table: 'workspaces', column: 'position' }),
      this.dropColumn({ schema: 'public', table: 'workspaces', column: 'snippet_installed_at' }),
      this.createIndex({
        schema: 'public',
        table: 'conversations',
        index: 'conversations_widget_id_idx_0308a584',
        columns: ['widget_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'visitors',
        index: 'visitors_widget_id_idx_0308a584',
        columns: ['widget_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'widgets',
        index: 'widgets_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'widgets',
        foreignKey: {
          name: 'widgets_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'conversations',
        foreignKey: {
          name: 'conversations_widget_id_fkey',
          columns: ['widget_id'],
          references: { schema: 'public', table: 'widgets', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'visitors',
        foreignKey: {
          name: 'visitors_widget_id_fkey',
          columns: ['widget_id'],
          references: { schema: 'public', table: 'widgets', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
