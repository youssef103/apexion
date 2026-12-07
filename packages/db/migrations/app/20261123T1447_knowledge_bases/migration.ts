#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/836dedc646bc54378401faeeb729516bdd3bef52e6928050357155e43ebc5982/contract';
import endContract from '../../snapshots/836dedc646bc54378401faeeb729516bdd3bef52e6928050357155e43ebc5982/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d726c41dd71a2efe410e657a8278ffdde75bc01e6b40acc4e1b7a446ed9ac207/contract';
import startContract from '../../snapshots/d726c41dd71a2efe410e657a8278ffdde75bc01e6b40acc4e1b7a446ed9ac207/contract.json' with { type: 'json' };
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
      this.dropCheckConstraint({
        schema: 'public',
        table: 'sources',
        constraint: 'sources_kind_check_292c8c8f',
      }),
      this.createTable({
        schema: 'public',
        table: 'knowledge_bases',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('suggested_questions', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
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
            'knowledge_bases_suggested_questions_elem_not_null_4bc52d93',
            'array_position("suggested_questions", NULL) IS NULL',
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'knowledge_gaps',
        columns: [
          col('agent_turn_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('occurrences', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('question', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('needs_answers'),
            codecRef: { codecId: 'pg/text@1' },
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
            'knowledge_gaps_status_check_9b004b8d',
            "\"status\" IN ('needs_answers', 'answered', 'archived')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'sources',
        column: col('answer', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'sources',
        column: col('crawl_root', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'sources',
        column: col('knowledge_base_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'sources',
        column: col('next_refresh_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'sources',
        column: col('question', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'sources',
        column: col('refresh_cadence', 'text', {
          notNull: true,
          default: lit('off'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'widgets',
        column: col('knowledge_base_ids', 'uuid[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/uuid@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'sources',
        constraint: 'sources_kind_check_7b9ebf1f',
        expression: "\"kind\" IN ('file', 'text', 'link', 'faq', 'rich_text', 'table', 'crawl')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'sources',
        constraint: 'sources_refresh_cadence_check_bdf52fe5',
        expression: "\"refresh_cadence\" IN ('off', 'daily', 'weekly', 'monthly')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'widgets',
        constraint: 'widgets_knowledge_base_ids_elem_not_null_5ab31051',
        expression: 'array_position("knowledge_base_ids", NULL) IS NULL',
      }),
      this.createIndex({
        schema: 'public',
        table: 'knowledge_bases',
        index: 'knowledge_bases_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'knowledge_bases',
        index: 'knowledge_bases_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'knowledge_gaps',
        index: 'knowledge_gaps_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'knowledge_gaps',
        index: 'knowledge_gaps_workspace_id_status_created_at_idx_2539eff4',
        columns: ['workspace_id', 'status', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sources',
        index: 'sources_knowledge_base_id_created_at_idx_c69c46d6',
        columns: ['knowledge_base_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sources',
        index: 'sources_knowledge_base_id_idx_4ea7439c',
        columns: ['knowledge_base_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sources',
        index: 'sources_refresh_cadence_next_refresh_at_idx_fedea68f',
        columns: ['refresh_cadence', 'next_refresh_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'knowledge_bases',
        foreignKey: {
          name: 'knowledge_bases_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'knowledge_gaps',
        foreignKey: {
          name: 'knowledge_gaps_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'sources',
        foreignKey: {
          name: 'sources_knowledge_base_id_fkey',
          columns: ['knowledge_base_id'],
          references: { schema: 'public', table: 'knowledge_bases', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
