import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { Asset, Banner, Product } from './entities';
import { Initial1760000000000 } from './migrations/1760000000000-initial';
import { Assets1760000001000 } from './migrations/1760000001000-assets';

import { BannerEvents1760000002000 } from './migrations/1760000002000-banner-events';

export const dataDir = resolve(process.env.RELAY_DATA_DIR ?? join(__dirname, '../.relay-data'));

export function databaseOptions(): DataSourceOptions {
  mkdirSync(dataDir, { recursive: true });
  return {
    type: 'better-sqlite3',
    database: join(dataDir, 'relay.sqlite'),
    entities: [Asset, Banner, Product],
    migrations: [Initial1760000000000, Assets1760000001000, BannerEvents1760000002000],
    migrationsRun: true,
    synchronize: false,
    enableWAL: true,
  };
}
