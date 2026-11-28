#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2fee95ff31801e36300122c29bf4bbe9dfe081ad1d9c0bb9d9b9c982a73b1db8/contract';
import startContract from '../../snapshots/2fee95ff31801e36300122c29bf4bbe9dfe081ad1d9c0bb9d9b9c982a73b1db8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ba7877a3b7c0ff5dbf992d87655f643e349de52329e3c3c8a1da66defa62d5d3/contract';
import endContract from '../../snapshots/ba7877a3b7c0ff5dbf992d87655f643e349de52329e3c3c8a1da66defa62d5d3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'conversations',
        constraint: 'conversations_widget_id_fkey',
        kind: 'foreignKey',
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'conversations',
        foreignKey: {
          name: 'conversations_widget_id_fkey',
          columns: ['widget_id'],
          references: { schema: 'public', table: 'widgets', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'visitors',
        constraint: 'visitors_widget_id_fkey',
        kind: 'foreignKey',
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'visitors',
        foreignKey: {
          name: 'visitors_widget_id_fkey',
          columns: ['widget_id'],
          references: { schema: 'public', table: 'widgets', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
