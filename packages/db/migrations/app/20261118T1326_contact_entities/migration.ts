#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/35474ed58bd650ac2b4fd47840ad2fe5219a5fe8817b6943aec2a4af8eb22cf5/contract';
import endContract from '../../snapshots/35474ed58bd650ac2b4fd47840ad2fe5219a5fe8817b6943aec2a4af8eb22cf5/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/0bd98ce182642cb282a616d5d66c2717b6a5a8253e3a4996b6f8f7f8e88b533d/contract';
import startContract from '../../snapshots/0bd98ce182642cb282a616d5d66c2717b6a5a8253e3a4996b6f8f7f8e88b533d/contract.json' with { type: 'json' };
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
        table: 'crm_audit_events',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actor_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('entity_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('entity_label', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('entity_type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('summary', 'character varying(500)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_audit_events_action_check_fe4e7e7c',
            "\"action\" IN ('created', 'edited', 'deleted', 'merged')",
          ),
          checkExpression(
            'crm_audit_events_entity_type_check_a8cc3616',
            "\"entity_type\" IN ('contact', 'company', 'opportunity', 'task', 'note')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_contact_tags',
        columns: [
          col('contact_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('tag_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['contact_id', 'tag_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_custom_fields',
        columns: [
          col('archived_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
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
          col('options', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('slug', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_custom_fields_type_check_808cde99',
            "\"type\" IN ('text', 'number', 'date', 'select')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_custom_values',
        columns: [
          col('contact_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('field_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('value', 'character varying(1000)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 1000 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_import_runs',
        columns: [
          col('completed_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('created_by', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_count', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('errors', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('failed_count', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('file_name', 'character varying(255)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 255 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('mode', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('object', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('skipped_count', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('started_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('running'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('total_rows', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updated_count', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_import_runs_mode_check_4214467c',
            "\"mode\" IN ('create', 'create_update', 'update')",
          ),
          checkExpression(
            'crm_import_runs_object_check_c0f504e9',
            "\"object\" IN ('contact', 'company', 'opportunity')",
          ),
          checkExpression(
            'crm_import_runs_status_check_d4f74d81',
            "\"status\" IN ('running', 'completed', 'completed_with_errors', 'failed')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_note_contacts',
        columns: [
          col('contact_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('note_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['note_id', 'contact_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_notes',
        columns: [
          col('body', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('color', 'character varying(20)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('title', 'character varying(200)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_smart_lists',
        columns: [
          col('columns', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('filters', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(80)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('sort', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_tags',
        columns: [
          col('color', 'character varying(20)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(60)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 60 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_task_contacts',
        columns: [
          col('contact_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('task_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['task_id', 'contact_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_tasks',
        columns: [
          col('assignee_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('done_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('due_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('title', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('city', 'character varying(100)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('country', 'character varying(100)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('domain', 'character varying(255)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 255 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('email', 'character varying(320)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 320 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('phone', 'character varying(40)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('postal_code', 'character varying(20)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('state', 'character varying(100)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_companies',
        column: col('street', 'character varying(200)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('date_of_birth', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('source', 'character varying(60)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 60 } },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_custom_fields',
        constraint: 'crm_custom_fields_workspace_id_slug_key',
        columns: ['workspace_id', 'slug'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_custom_values',
        constraint: 'crm_custom_values_field_id_contact_id_key',
        columns: ['field_id', 'contact_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_smart_lists',
        constraint: 'crm_smart_lists_workspace_id_position_key',
        columns: ['workspace_id', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_tags',
        constraint: 'crm_tags_workspace_id_name_key',
        columns: ['workspace_id', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_audit_events',
        index: 'crm_audit_events_actor_id_idx_69a2164d',
        columns: ['actor_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_audit_events',
        index: 'crm_audit_events_entity_idx_4b5108b7',
        columns: ['workspace_id', 'entity_type', 'entity_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_audit_events',
        index: 'crm_audit_events_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_audit_events',
        index: 'crm_audit_events_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contact_tags',
        index: 'crm_contact_tags_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contact_tags',
        index: 'crm_contact_tags_tag_id_idx_94b47830',
        columns: ['tag_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_custom_fields',
        index: 'crm_custom_fields_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_custom_values',
        index: 'crm_custom_values_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_custom_values',
        index: 'crm_custom_values_field_id_idx_a58bbd5b',
        columns: ['field_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_import_runs',
        index: 'crm_import_runs_created_by_idx_e13bb8bf',
        columns: ['created_by'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_import_runs',
        index: 'crm_import_runs_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_import_runs',
        index: 'crm_import_runs_workspace_id_started_at_idx_89bb2f73',
        columns: ['workspace_id', 'started_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_note_contacts',
        index: 'crm_note_contacts_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_note_contacts',
        index: 'crm_note_contacts_note_id_idx_5bf540c5',
        columns: ['note_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_notes',
        index: 'crm_notes_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_notes',
        index: 'crm_notes_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_smart_lists',
        index: 'crm_smart_lists_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tags',
        index: 'crm_tags_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_contacts',
        index: 'crm_task_contacts_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_contacts',
        index: 'crm_task_contacts_task_id_idx_5d5ac774',
        columns: ['task_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_assignee_id_idx_d45afe9c',
        columns: ['assignee_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_workspace_id_due_at_idx_00695056',
        columns: ['workspace_id', 'due_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_audit_events',
        foreignKey: {
          name: 'crm_audit_events_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_audit_events',
        foreignKey: {
          name: 'crm_audit_events_actor_id_fkey',
          columns: ['actor_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contact_tags',
        foreignKey: {
          name: 'crm_contact_tags_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contact_tags',
        foreignKey: {
          name: 'crm_contact_tags_tag_id_fkey',
          columns: ['tag_id'],
          references: { schema: 'public', table: 'crm_tags', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_custom_fields',
        foreignKey: {
          name: 'crm_custom_fields_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_custom_values',
        foreignKey: {
          name: 'crm_custom_values_field_id_fkey',
          columns: ['field_id'],
          references: { schema: 'public', table: 'crm_custom_fields', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_custom_values',
        foreignKey: {
          name: 'crm_custom_values_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_import_runs',
        foreignKey: {
          name: 'crm_import_runs_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_import_runs',
        foreignKey: {
          name: 'crm_import_runs_created_by_fkey',
          columns: ['created_by'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_note_contacts',
        foreignKey: {
          name: 'crm_note_contacts_note_id_fkey',
          columns: ['note_id'],
          references: { schema: 'public', table: 'crm_notes', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_note_contacts',
        foreignKey: {
          name: 'crm_note_contacts_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_notes',
        foreignKey: {
          name: 'crm_notes_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_smart_lists',
        foreignKey: {
          name: 'crm_smart_lists_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_tags',
        foreignKey: {
          name: 'crm_tags_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_contacts',
        foreignKey: {
          name: 'crm_task_contacts_task_id_fkey',
          columns: ['task_id'],
          references: { schema: 'public', table: 'crm_tasks', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_contacts',
        foreignKey: {
          name: 'crm_task_contacts_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_tasks',
        foreignKey: {
          name: 'crm_tasks_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_tasks',
        foreignKey: {
          name: 'crm_tasks_assignee_id_fkey',
          columns: ['assignee_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
