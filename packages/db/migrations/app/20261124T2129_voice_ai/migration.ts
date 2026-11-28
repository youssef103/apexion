#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/577e24c9b7507f15bb8cd0be40c27c5f3475e38c15322c82e4f924c734888b10/contract';
import endContract from '../../snapshots/577e24c9b7507f15bb8cd0be40c27c5f3475e38c15322c82e4f924c734888b10/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/8532e54e9dd8cb39001e9a16fe03a4640f051c7e88479de7fa16125d394d8b7e/contract';
import startContract from '../../snapshots/8532e54e9dd8cb39001e9a16fe03a4640f051c7e88479de7fa16125d394d8b7e/contract.json' with { type: 'json' };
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
        table: 'voice_ai_configs',
        columns: [
          col('actions', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('advanced', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('agent_name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('knowledge_base_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('languages', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('model', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('outbound', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('pause_before_speaking_seconds', 'int4', {
            notNull: true,
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('post_call', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('prompt', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reporting', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('timezone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('voice_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('voice_model', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('voice_provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('welcome_message', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('who_speaks_first', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'voice_ai_configs_languages_elem_not_null_d4aa0a00',
            'array_position("languages", NULL) IS NULL',
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'voice_calls',
        columns: [
          col('conversation_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('direction', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('duration_seconds', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('ended_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('from_number', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('mode', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('model', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('primary_language', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('provider_call_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('recording_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('started_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('to_number', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('transcript', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('voice_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'voice_calls_transcript_elem_not_null_a30238e0',
            'array_position("transcript", NULL) IS NULL',
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'voice_phone_numbers',
        columns: [
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('friendly_name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('number', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'voice_ai_configs',
        constraint: 'voice_ai_configs_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'voice_calls',
        constraint: 'voice_calls_workspace_id_provider_call_id_key',
        columns: ['workspace_id', 'provider_call_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'voice_phone_numbers',
        constraint: 'voice_phone_numbers_workspace_id_number_key',
        columns: ['workspace_id', 'number'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'voice_calls',
        index: 'voice_calls_conversation_id_idx_0c3639df',
        columns: ['conversation_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'voice_calls',
        index: 'voice_calls_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'voice_calls',
        index: 'voice_calls_workspace_id_direction_idx_296344da',
        columns: ['workspace_id', 'direction'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'voice_calls',
        index: 'voice_calls_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'voice_calls',
        index: 'voice_calls_workspace_id_status_idx_1151e294',
        columns: ['workspace_id', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'voice_phone_numbers',
        index: 'voice_phone_numbers_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'voice_ai_configs',
        foreignKey: {
          name: 'voice_ai_configs_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'voice_calls',
        foreignKey: {
          name: 'voice_calls_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'voice_phone_numbers',
        foreignKey: {
          name: 'voice_phone_numbers_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
