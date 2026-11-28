#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5479a5825c5649a6bbc17ee90c6b4ea04e727045aec35919a2ae2d03b923a79a/contract';
import startContract from '../../snapshots/5479a5825c5649a6bbc17ee90c6b4ea04e727045aec35919a2ae2d03b923a79a/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/fc8b36658ba17f58b875d5b2aa2479f2a7d43fdd69c99c7d193d238662cf568e/contract';
import endContract from '../../snapshots/fc8b36658ba17f58b875d5b2aa2479f2a7d43fdd69c99c7d193d238662cf568e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'workspaces', column: 'owner_active_at' })];
  }
}

MigrationCLI.run(import.meta.url, M);
