#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/a76af28b099040d76e712d0d9dc9dfaa82bb5440e248f44f2ca87f4a60dbab8d/contract';
import endContract from '../../snapshots/a76af28b099040d76e712d0d9dc9dfaa82bb5440e248f44f2ca87f4a60dbab8d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/35474ed58bd650ac2b4fd47840ad2fe5219a5fe8817b6943aec2a4af8eb22cf5/contract';
import startContract from '../../snapshots/35474ed58bd650ac2b4fd47840ad2fe5219a5fe8817b6943aec2a4af8eb22cf5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'crm_contacts', column: 'notes' })];
  }
}

MigrationCLI.run(import.meta.url, M);
