import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { BannerEvent, BannerFormat } from '@relay/contracts';
import { Banner } from './entities/banner.entity';
import { StudioWrites } from '../database/studio-writes.service';

export function historyCutoff(now: Date) {
  const cutoff = new Date(now);
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 3);
  const endOfMonth = new Date(cutoff);
  endOfMonth.setUTCMonth(endOfMonth.getUTCMonth() + 1, 0);
  cutoff.setUTCDate(Math.min(now.getUTCDate(), endOfMonth.getUTCDate()));
  return cutoff.getTime();
}

@Injectable()
export class BannerDelivery implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private readonly logger = new Logger(BannerDelivery.name);

  constructor(private readonly database: DataSource, private readonly writes: StudioWrites) {}

  async onModuleInit() {
    await this.cleanup();
    this.timer = setInterval(() => {
      void this.cleanup().catch((error: unknown) => this.logger.error(error));
    }, 24 * 60 * 60 * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  cleanup(now = new Date()) {
    return this.writes.run(() => this.database.query(
      'DELETE FROM banner_clients WHERE lastUsedAt < ?', [historyCutoff(now)],
    ));
  }

  select(clientId: string | null, productId: string, format: BannerFormat) {
    return this.writes.run(() => this.database.transaction(async (manager) => {
      if (clientId) await this.touch(manager, clientId, Date.now());
      const query = manager.getRepository(Banner).createQueryBuilder('banner')
        .where('banner.publishedFormat = :format AND banner.publishedTargetProductId != :productId', { format, productId });
      if (clientId) {
        query.leftJoin('banner_history', 'history', 'history.bannerId = banner.id AND history.clientId = :clientId', { clientId })
          .orderBy('COALESCE(history.impressions, 0)', 'ASC')
          .addOrderBy('RANDOM()');
      } else {
        query.orderBy('banner.id', 'ASC');
      }
      const banner = await query.getOne();
      if (!banner?.published || !clientId) return { banner, deliveryId: null };
      const deliveryId = randomUUID();
      await manager.query(
        'INSERT INTO banner_deliveries (id, clientId, bannerId) VALUES (?, ?, ?)',
        [deliveryId, clientId, banner.id],
      );
      return { banner, deliveryId };
    }));
  }

  record(clientId: string, deliveryId: string, event: BannerEvent, source?: string) {
    const counter = event === 'impression' ? 'impressions' : 'clicks';
    return this.writes.run(() => this.database.transaction(async (manager) => {
      const deliveries: { bannerId: string }[] = await manager.query(
        `UPDATE banner_deliveries SET ${counter} = 1
        WHERE id = ? AND clientId = ? AND ${counter} = 0 RETURNING bannerId`,
        [deliveryId, clientId],
      );
      const delivery = deliveries[0];
      if (!delivery) return;
      const now = Date.now();
      await this.touch(manager, clientId, now);
      await manager.increment(Banner, { id: delivery.bannerId }, counter, 1);
      if (event === 'impression') {
        if (source) {
          await manager.query(`INSERT INTO banner_source_impressions (bannerId, source, impressions)
            VALUES (?, ?, 1) ON CONFLICT(bannerId, source)
            DO UPDATE SET impressions = impressions + 1`, [delivery.bannerId, source]);
        }
        const viewers: { clientId: string }[] = await manager.query(
          `INSERT INTO banner_viewers (bannerId, clientId) VALUES (?, ?)
          ON CONFLICT(bannerId, clientId) DO NOTHING RETURNING clientId`,
          [delivery.bannerId, clientId],
        );
        if (viewers.length) await manager.increment(Banner, { id: delivery.bannerId }, 'uniqueImpressions', 1);
        await manager.query(`INSERT INTO banner_history (clientId, bannerId, impressions, lastShownAt)
          VALUES (?, ?, 1, ?) ON CONFLICT(clientId, bannerId)
          DO UPDATE SET impressions = impressions + 1, lastShownAt = excluded.lastShownAt`,
        [clientId, delivery.bannerId, now]);
      }
    }));
  }

  private touch(manager: EntityManager, clientId: string, now: number) {
    return manager.query(`INSERT INTO banner_clients (id, lastUsedAt) VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET lastUsedAt = excluded.lastUsedAt`, [clientId, now]);
  }
}
