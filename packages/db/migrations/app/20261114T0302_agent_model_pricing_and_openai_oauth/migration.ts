#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/286a3d4817319df4662f26b407cd93c157fccd3326e7b5ec2caefaa64c582372/contract';
import endContract from '../../snapshots/286a3d4817319df4662f26b407cd93c157fccd3326e7b5ec2caefaa64c582372/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/4a686118f93bf5ac2447ad46a7597767b1e5545c33b527abfe258f12a47e8cba/contract';
import startContract from '../../snapshots/4a686118f93bf5ac2447ad46a7597767b1e5545c33b527abfe258f12a47e8cba/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'agent_configs',
        column: col('encrypted_openai_tokens', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'agent_configs',
        column: col('openai_token_iv', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'agent_configs',
        column: col('openai_token_tag', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'agent_models',
        column: col('pricing_source', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
