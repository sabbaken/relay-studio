import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { BannerContent, BannerFormat } from '@relay/contracts';
import { Product } from '../../products/entities/product.entity';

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
  uniqueImpressions!: number;

  @Column('integer', { default: 0 })
  clicks!: number;

  @Column('text', { nullable: true })
  publishedFormat!: BannerFormat | null;

  @Column('text', { nullable: true })
  publishedTargetProductId!: string | null;
}
