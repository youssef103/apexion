#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7a9ac13cd0647c256344ca8f1800efc89ff469990b5b25592ae5f859e41a6aac/contract';
import startContract from '../../snapshots/7a9ac13cd0647c256344ca8f1800efc89ff469990b5b25592ae5f859e41a6aac/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/91327f602a704ab55b4e42fc2b3b13d221350f283ac6cf07fa5b0673b071f919/contract';
import endContract from '../../snapshots/91327f602a704ab55b4e42fc2b3b13d221350f283ac6cf07fa5b0673b071f919/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'members',
        constraint: 'members_role_check_389fa750',
      }),
      this.createTable({
        schema: 'public',
        table: 'workspace_invitations',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('neon_invitation_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('role', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workspace_invitations_role_check_7f9f6ca4',
            "\"role\" IN ('owner', 'admin', 'member')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'members',
        column: col('neon_auth_member_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('neon_auth_org_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'members',
        constraint: 'members_role_check_7f9f6ca4',
        expression: "\"role\" IN ('owner', 'admin', 'member')",
      }),
      this.addUnique({
        schema: 'public',
        table: 'members',
        constraint: 'members_neon_auth_member_id_key',
        columns: ['neon_auth_member_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workspace_invitations',
        constraint: 'workspace_invitations_neon_invitation_id_key',
        columns: ['neon_invitation_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_neon_auth_org_id_key',
        columns: ['neon_auth_org_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workspace_invitations',
        index: 'workspace_invitations_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workspace_invitations',
        foreignKey: {
          name: 'workspace_invitations_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
