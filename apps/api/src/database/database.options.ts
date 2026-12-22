import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { Banner } from '../banners/entities/banner.entity';
import { Product } from '../products/entities/product.entity';
import { Initial1760000000000 } from './migrations/1760000000000-initial';
import { Assets1760000001000 } from './migrations/1760000001000-assets';
import { BannerEvents1760000002000 } from './migrations/1760000002000-banner-events';
import { AssetRevisions1760000003000 } from './migrations/1760000003000-asset-revisions';

import { ProductLogos1760000004000 } from './migrations/1760000004000-product-logos';
import { UniqueImpressions1760000005000 } from './migrations/1760000005000-unique-impressions';

import { BannerSources1760000006000 } from './migrations/1760000006000-banner-sources';

export const dataDir = resolve(process.env.RELAY_DATA_DIR ?? join(__dirname, '../../.relay-data'));

export function databaseOptions(): DataSourceOptions {
  mkdirSync(dataDir, { recursive: true });
  return {
    type: 'better-sqlite3',
    database: join(dataDir, 'relay.sqlite'),
    entities: [Asset, Banner, Product],
    migrations: [Initial1760000000000, Assets1760000001000, BannerEvents1760000002000, AssetRevisions1760000003000, ProductLogos1760000004000, UniqueImpressions1760000005000, BannerSources1760000006000],
    migrationsRun: true,
    synchronize: false,
    enableWAL: true,
  };
}
