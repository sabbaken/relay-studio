import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, Post, Put, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { layerText, supportedLocales, type BannerSourceImpressions } from '@relay/contracts';
import { Asset } from '../assets/entities/asset.entity';
import { StudioGuard } from '../auth/studio.guard';
import { record } from '../common/validation';
import { StudioWrites } from '../database/studio-writes.service';
import { Product } from '../products/entities/product.entity';
import { BannerTranslator } from './banner-translator.service';
import { bannerInput } from './dto/banner-input';
import { Banner } from './entities/banner.entity';

@Controller('studio/banners')
@UseGuards(StudioGuard)
export class StudioBannersController {
  constructor(
    @InjectRepository(Banner) private readonly banners: Repository<Banner>,
    private readonly writes: StudioWrites,
    private readonly translator: BannerTranslator,
  ) {}

  @Get()
  listBanners() {
    return this.writes.run(() => this.banners.manager.transaction(async (manager) => {
      const banners = await manager.find(Banner, { order: { id: 'ASC' } });
      const rows: (BannerSourceImpressions & { bannerId: string })[] = await manager.query(
        'SELECT bannerId, source, impressions FROM banner_source_impressions ORDER BY impressions DESC, source ASC',
      );
      const byBanner = new Map<string, BannerSourceImpressions[]>();
      for (const { bannerId, source, impressions } of rows) {
        const sources = byBanner.get(bannerId) ?? [];
        sources.push({ source, impressions });
        byBanner.set(bannerId, sources);
      }
      return banners.map((banner) => ({ ...banner, sourceImpressions: byBanner.get(banner.id) ?? [] }));
    }));
  }

  @Post()
  createBanner(@Body() body: unknown) {
    return this.saveBanner(null, body, false);
  }

  @Put(':id')
  updateBanner(@Param('id') id: string, @Body() body: unknown) {
    return this.saveBanner(id, body, false);
  }

  @Delete(':id')
  @HttpCode(204)
  async deleteBanner(@Param('id') id: string) {
    const result = await this.writes.run(() => this.banners.delete(id));
    if (!result.affected) throw new NotFoundException('Banner not found');
  }

  @Delete(':id/analytics')
  resetBannerAnalytics(@Param('id') id: string) {
    return this.resetAnalytics(id, 'banner');
  }

  @Delete('by-product/:id/analytics')
  resetProductAnalytics(@Param('id') id: string) {
    return this.resetAnalytics(id, 'product');
  }

  private resetAnalytics(id: string, scope: 'banner' | 'product') {
    // Attribute existing analytics to the published product, even if the draft has moved.
    const filter = scope === 'banner' ? 'id = ?' : 'COALESCE(publishedTargetProductId, targetProductId) = ?';
    return this.writes.run(() => this.banners.manager.transaction(async (manager) => {
      if (scope === 'product' && !await manager.existsBy(Product, { id })) {
        throw new NotFoundException('Product not found');
      }
      const reset: { id: string }[] = await manager.query(
        `UPDATE banners SET impressions = 0, uniqueImpressions = 0, clicks = 0 WHERE ${filter} RETURNING id`,
        [id],
      );
      if (scope === 'banner' && !reset.length) throw new NotFoundException('Banner not found');
      for (const table of ['banner_deliveries', 'banner_history', 'banner_viewers', 'banner_source_impressions']) {
        await manager.query(`DELETE FROM ${table} WHERE bannerId IN (SELECT id FROM banners WHERE ${filter})`, [id]);
      }
      return reset.map(({ id }) => id);
    }));
  }

  @Post(':id/translations')
  @HttpCode(200)
  async generateTranslations(@Param('id') id: string, @Body() body: unknown) {
    const { locale } = record(body);
    const banner = await this.banners.findOneBy({ id });
    if (!banner) throw new NotFoundException('Banner not found');
    const { draft } = banner;
    if (!draft.layers && draft.template === 'image-only') throw new BadRequestException('Image-only banners do not use translations');
    const targets = supportedLocales.filter(({ code }) => code !== draft.sourceLocale && (locale === undefined || code === locale))
      .map(({ code }) => code);
    if (!targets.length) throw new BadRequestException('Choose a supported translation language other than the source language');
    const copy = draft.translations[draft.sourceLocale];
    const textLayers = draft.layers?.filter((layer) => (layer.kind === 'text' || layer.kind === 'button') && !layer.copyField && layer.text.trim()) ?? [];
    const needsLegacyCopy = !draft.layers || draft.layers.some((layer) => layer.copyField);
    if (!textLayers.length && !(needsLegacyCopy && copy?.title && copy.buttonText)) {
      throw new BadRequestException(draft.layers ? 'Enter layer text in the source language' : 'Enter a headline and button text in the source language');
    }
    const [translations, translatedLayers] = await Promise.all([
      needsLegacyCopy && copy?.title && copy.buttonText ? this.translator.translate(copy, draft.sourceLocale, targets) : {},
      textLayers.length ? this.translator.translateLayers(textLayers.map(({ name, text, kind }) => ({ name: name?.trim() || (kind === 'button' ? 'buttonText' : 'text'), value: text })), draft.sourceLocale, targets) : null,
    ]);
    const layerTranslations = new Map(textLayers.map((layer, index) => [
      layer.id, Object.fromEntries(targets.map((target) => [target, translatedLayers?.[target][index]])),
    ]));
    return this.writes.run(async () => {
      const latest = await this.banners.findOneBy({ id });
      if (!latest) throw new NotFoundException('Banner not found');
      if (JSON.stringify(latest.draft) !== JSON.stringify(draft)) {
        throw new ConflictException('The draft changed during translation. Try again with the latest draft.');
      }
      latest.draft.translations = { ...latest.draft.translations, ...translations };
      if (latest.draft.layers && translatedLayers) {
        latest.draft.layers = latest.draft.layers.map((layer) => {
          const localizedText = layerTranslations.get(layer.id);
          return localizedText ? { ...layer, localizedText: { ...layer.localizedText, ...localizedText } } : layer;
        });
      }
      await this.banners.update(id, { draft: latest.draft });
      return latest;
    });
  }

  @Post('publish')
  publishNewBanner(@Body() body: unknown) {
    return this.saveBanner(null, body, true);
  }

  @Post(':id/publish')
  publishBanner(@Param('id') id: string, @Body() body: unknown) {
    return this.saveBanner(id, body, true);
  }

  private saveBanner(id: string | null, body: unknown, publish: boolean) {
    const input = bannerInput(body);
    return this.writes.run(() => this.banners.manager.transaction(async (manager) => {
      const repository = manager.getRepository(Banner);
      const existing = id ? await repository.findOneBy({ id }) : null;
      if (id && !existing) throw new NotFoundException('Banner not found');
      const product = await manager.findOneBy(Product, { id: input.targetProductId });
      if (!product) throw new BadRequestException('Choose an existing product');
      const { draft, format, targetProductId } = input;
      const assetIds = [...new Set([draft.logoId, draft.imageId, ...(draft.layers ?? []).map((layer) => layer.assetId)].filter((asset): asset is string => asset !== null))];
      if (assetIds.length && await manager.countBy(Asset, { id: In(assetIds) }) !== assetIds.length) {
        throw new BadRequestException('An image is no longer available');
      }
      draft.destinationUrl ||= product.url;
      if (publish) {
        const copy = draft.translations[draft.sourceLocale];
        if (draft.layers) {
          if (!draft.layers.length) throw new BadRequestException('Add at least one layer');
          for (const layer of draft.layers) {
            if (layer.kind === 'image' && (!layer.assetId || (layer.href && !layer.alt))) {
              throw new BadRequestException('Choose an image for every image layer and describe linked images');
            }
            if (layer.kind === 'button' && (!layer.href || !layerText(layer, copy).trim())) {
              throw new BadRequestException('Set a label and URL for every button');
            }
            if (layer.kind === 'text' && layer.href && !layerText(layer, copy).trim()) {
              throw new BadRequestException('Enter text for linked text layers');
            }
          }
        } else if (draft.template === 'image-only') {
          if (!draft.imageId || !draft.imageAlt) throw new BadRequestException('Choose an image and enter its description');
        } else {
          if (!copy?.title || !copy.buttonText) throw new BadRequestException('Enter a headline and button text in the source language');
          if (draft.template === 'image-text' && !draft.imageId) throw new BadRequestException('Choose an image');
        }
      }
      const banner = repository.create({
        id: existing?.id ?? randomUUID(),
        ...input,
        published: publish ? { ...draft, format, targetProductId } : existing?.published ?? null,
        publishedFormat: publish ? format : existing?.publishedFormat ?? null,
        publishedTargetProductId: publish ? targetProductId : existing?.publishedTargetProductId ?? null,
      });
      await repository.save(banner);
      return repository.findOneByOrFail({ id: banner.id });
    }));
  }
}
