#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/cf4ac961897b0d40b2e4d1ed1614a506e9616a32225b80693bf539e4476f024e/contract';
import endContract from '../../snapshots/cf4ac961897b0d40b2e4d1ed1614a506e9616a32225b80693bf539e4476f024e/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f05c7dbe5c7e12740ea21aaa522b0f774979bedda6c5198253c68b2153f522c1/contract';
import startContract from '../../snapshots/f05c7dbe5c7e12740ea21aaa522b0f774979bedda6c5198253c68b2153f522c1/contract.json' with { type: 'json' };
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
