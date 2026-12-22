import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { BannerContent } from '@relay/contracts';
import { databaseOptions } from './database/database.options';
import { Banner } from './banners/entities/banner.entity';
import { Product } from './products/entities/product.entity';

const products = [
  { id: 'product-a', name: 'Product A', url: 'https://example.com/product-a' },
  { id: 'product-b', name: 'Product B', url: 'https://example.com/product-b' },
];

const draft: BannerContent = {
  template: 'color-logo',
  sourceLocale: 'en',
  translations: {
    en: { title: 'Meet Product B', description: 'Explore our other product.', buttonText: 'Learn more' },
    pl: { title: 'Poznaj Product B', description: 'Odkryj nasz drugi produkt.', buttonText: 'Dowiedz się więcej' },
  },
  backgroundColor: '#e5f2e6',
  textColor: '#172d23',
  buttonColor: '#172d23',
  buttonTextColor: '#ffffff',
  destinationUrl: products[1].url,
  logoId: null,
  imageId: null,
  imageAlt: '',
};

async function seed() {
  const db = await new DataSource(databaseOptions()).initialize();
  try {
    await db.transaction(async (manager) => {
      await manager.createQueryBuilder().insert().into(Product).values(products).orIgnore().execute();
      const targetProductId = products[1].id;
      const format = 'wide';
      await manager.createQueryBuilder().insert().into(Banner).values({
        id: 'meet-product-b',
        draft,
        targetProductId,
        format,
        published: { ...draft, targetProductId, format },
        publishedTargetProductId: targetProductId,
        publishedFormat: format,
      }).orIgnore().execute();
    });
  } finally {
    await db.destroy();
  }
}

void seed();
