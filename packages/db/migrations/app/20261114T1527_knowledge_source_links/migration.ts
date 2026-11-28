#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/249a85403aaaa4469fd6b07e492bfca9279b42e97d98c348fb287f99b341c4e6/contract';
import startContract from '../../snapshots/249a85403aaaa4469fd6b07e492bfca9279b42e97d98c348fb287f99b341c4e6/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d0580e9425d93660eb5ec657990e30f9f6eda8f7f297c8ecb9b5e231facf4526/contract';
import endContract from '../../snapshots/d0580e9425d93660eb5ec657990e30f9f6eda8f7f297c8ecb9b5e231facf4526/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'sources',
        constraint: 'sources_kind_check_6299d266',
      }),
      this.addColumn({
        schema: 'public',
        table: 'sources',
        column: col('url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('knowledge_enabled_types', 'text[]', {
          notNull: true,
          default: lit(['.pdf', '.docx', '.md', '.txt']),
          codecRef: { codecId: 'pg/text@1', many: true },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('knowledge_max_file_bytes', 'int4', {
          notNull: true,
          default: lit(10485760),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'sources',
        constraint: 'sources_kind_check_292c8c8f',
        expression: "\"kind\" IN ('file', 'text', 'link')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_knowledge_enabled_types_elem_not_null_6f36f6a7',
        expression: 'array_position("knowledge_enabled_types", NULL) IS NULL',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
