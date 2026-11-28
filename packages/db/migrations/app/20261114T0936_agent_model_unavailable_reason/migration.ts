#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/249a85403aaaa4469fd6b07e492bfca9279b42e97d98c348fb287f99b341c4e6/contract';
import endContract from '../../snapshots/249a85403aaaa4469fd6b07e492bfca9279b42e97d98c348fb287f99b341c4e6/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bf067164a3e21440672c0dbb893c85bacb38db9a622d2c926eb5a04edd3602f6/contract';
import startContract from '../../snapshots/bf067164a3e21440672c0dbb893c85bacb38db9a622d2c926eb5a04edd3602f6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'agent_models',
        column: col('unavailable_reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
