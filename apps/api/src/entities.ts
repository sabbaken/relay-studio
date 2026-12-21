import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { BannerContent, BannerFormat } from '@relay/contracts';

@Entity('products')
export class Product {
  @PrimaryColumn('text')
  id!: string;

  @Column('text')
  name!: string;

  @Column('text')
  url!: string;
}

@Entity('banners')
export class Banner {
  @PrimaryColumn('text')
  id!: string;

  @Column('text')
  targetProductId!: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'targetProductId' })
  targetProduct!: Product;

  @Column('text')
  format!: BannerFormat;

  @Column('simple-json')
  draft!: BannerContent;

  @Column('simple-json', { nullable: true })
  published!: (BannerContent & { targetProductId: string; format: BannerFormat }) | null;

  @Column('integer', { default: 0 })
  impressions!: number;

  @Column('integer', { default: 0 })
  clicks!: number;

  @Column('text', { nullable: true })
  publishedFormat!: BannerFormat | null;

  @Column('text', { nullable: true })
  publishedTargetProductId!: string | null;
}

@Entity('assets')
export class Asset {
  @PrimaryColumn('text')
  id!: string;

  @Column('text')
  name!: string;

  @Column('text')
  mimeType!: string;
}
