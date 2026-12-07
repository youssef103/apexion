#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/181ebe82fd0976fcaf8eda11043b035f955180b8c15566d63281e0859e5574ad/contract';
import startContract from '../../snapshots/181ebe82fd0976fcaf8eda11043b035f955180b8c15566d63281e0859e5574ad/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c5099f4ed7d18c1c781567520bddc45a37fa20a30affa6aed27c67114388ab06/contract';
import endContract from '../../snapshots/c5099f4ed7d18c1c781567520bddc45a37fa20a30affa6aed27c67114388ab06/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'site_events',
        columns: [
          col('browser', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('country', 'character varying(80)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('device', 'character varying(40)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('ip_hash', 'character varying(64)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 64 } },
          }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('object_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('path', 'character varying(500)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'site_events_kind_check_8446dd95',
            "\"kind\" IN ('funnels', 'websites', 'stores', 'webinars', 'analytics', 'blogs', 'wordpress', 'clientPortal', 'forms', 'surveys', 'quizzes', 'chatWidget', 'qrCodes')",
          ),
          checkExpression(
            'site_events_type_check_540e83ef',
            "\"type\" IN ('page_view', 'opt_in', 'sale')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'site_folders',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'site_objects',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('document', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('folder_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('published_version', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('revision', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('slug', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('submit_token_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'site_objects_kind_check_8446dd95',
            "\"kind\" IN ('funnels', 'websites', 'stores', 'webinars', 'analytics', 'blogs', 'wordpress', 'clientPortal', 'forms', 'surveys', 'quizzes', 'chatWidget', 'qrCodes')",
          ),
          checkExpression(
            'site_objects_status_check_e888e82e',
            "\"status\" IN ('draft', 'published')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'site_snapshots',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('html', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('object_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('path', 'character varying(500)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('version', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'site_submissions',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('data', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('object_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('result_label', 'character varying(120)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('score', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'site_submissions_kind_check_8446dd95',
            "\"kind\" IN ('funnels', 'websites', 'stores', 'webinars', 'analytics', 'blogs', 'wordpress', 'clientPortal', 'forms', 'surveys', 'quizzes', 'chatWidget', 'qrCodes')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('analytics', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('blogs', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('chat_widget', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('client_portal', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('forms', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('funnels', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('qr_codes', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('quizzes', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('stores', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('surveys', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('webinars', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('websites', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('wordpress', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'site_folders',
        constraint: 'site_folders_workspace_id_name_key',
        columns: ['workspace_id', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'site_objects',
        constraint: 'site_objects_workspace_id_kind_slug_key',
        columns: ['workspace_id', 'kind', 'slug'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'site_snapshots',
        constraint: 'site_snapshots_workspace_id_path_key',
        columns: ['workspace_id', 'path'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'site_snapshots',
        constraint: 'site_snapshots_object_id_version_path_key',
        columns: ['object_id', 'version', 'path'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_events',
        index: 'site_events_object_id_idx_ec2dc84e',
        columns: ['object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_events',
        index: 'site_events_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_events',
        index: 'site_events_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_events',
        index: 'site_events_workspace_id_kind_type_created_at_idx_0a1e2d28',
        columns: ['workspace_id', 'kind', 'type', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_folders',
        index: 'site_folders_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_objects',
        index: 'site_objects_folder_id_idx_61252c35',
        columns: ['folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_objects',
        index: 'site_objects_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_objects',
        index: 'site_objects_workspace_id_kind_created_at_idx_67c8a567',
        columns: ['workspace_id', 'kind', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_snapshots',
        index: 'site_snapshots_object_id_idx_ec2dc84e',
        columns: ['object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_snapshots',
        index: 'site_snapshots_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_snapshots',
        index: 'site_snapshots_workspace_id_object_id_idx_c053d691',
        columns: ['workspace_id', 'object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_submissions',
        index: 'site_submissions_object_id_idx_ec2dc84e',
        columns: ['object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_submissions',
        index: 'site_submissions_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_submissions',
        index: 'site_submissions_workspace_id_object_id_created_at_idx_741f9945',
        columns: ['workspace_id', 'object_id', 'created_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_events',
        foreignKey: {
          name: 'site_events_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_events',
        foreignKey: {
          name: 'site_events_object_id_fkey',
          columns: ['object_id'],
          references: { schema: 'public', table: 'site_objects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_folders',
        foreignKey: {
          name: 'site_folders_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_objects',
        foreignKey: {
          name: 'site_objects_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_objects',
        foreignKey: {
          name: 'site_objects_folder_id_fkey',
          columns: ['folder_id'],
          references: { schema: 'public', table: 'site_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_snapshots',
        foreignKey: {
          name: 'site_snapshots_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_snapshots',
        foreignKey: {
          name: 'site_snapshots_object_id_fkey',
          columns: ['object_id'],
          references: { schema: 'public', table: 'site_objects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_submissions',
        foreignKey: {
          name: 'site_submissions_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_submissions',
        foreignKey: {
          name: 'site_submissions_object_id_fkey',
          columns: ['object_id'],
          references: { schema: 'public', table: 'site_objects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
