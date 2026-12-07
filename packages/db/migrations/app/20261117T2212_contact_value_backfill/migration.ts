#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0bd98ce182642cb282a616d5d66c2717b6a5a8253e3a4996b6f8f7f8e88b533d/contract';
import endContract from '../../snapshots/0bd98ce182642cb282a616d5d66c2717b6a5a8253e3a4996b6f8f7f8e88b533d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e48a3db22d82c9a9487c360502dbcc07e02618d72b29679fc2a80dfcd06a6cb2/contract';
import startContract from '../../snapshots/e48a3db22d82c9a9487c360502dbcc07e02618d72b29679fc2a80dfcd06a6cb2/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropColumn({ schema: 'public', table: 'crm_contacts', column: 'email' }),
      this.dropColumn({ schema: 'public', table: 'crm_contacts', column: 'phone' }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
