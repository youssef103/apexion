#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/83d6a25b5bc4b3ed7141fed054c6b5f595e5f6bd9ea30aa7b5b0b739ec106603/contract';
import endContract from '../../snapshots/83d6a25b5bc4b3ed7141fed054c6b5f595e5f6bd9ea30aa7b5b0b739ec106603/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9a08607911441c1acc332d2d99d192bc731f58d8d181a94c9a1829725638aa04/contract';
import startContract from '../../snapshots/9a08607911441c1acc332d2d99d192bc731f58d8d181a94c9a1829725638aa04/contract.json' with { type: 'json' };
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
