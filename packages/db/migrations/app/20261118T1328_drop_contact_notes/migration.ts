#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/069a3be2a388df5d1406dc5171db864308db4f11a7e773dc0a8dc0ae849fa6f9/contract';
import endContract from '../../snapshots/069a3be2a388df5d1406dc5171db864308db4f11a7e773dc0a8dc0ae849fa6f9/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9ed99db5e9bd7645640e4fc7bf9a6e302d4a337bd10d692e51b1cb6ac0ec403a/contract';
import startContract from '../../snapshots/9ed99db5e9bd7645640e4fc7bf9a6e302d4a337bd10d692e51b1cb6ac0ec403a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'crm_contacts', column: 'notes' })];
  }
}

MigrationCLI.run(import.meta.url, M);
