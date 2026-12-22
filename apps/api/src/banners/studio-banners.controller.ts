import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, Post, Put, UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { supportedLocales } from '@relay/contracts';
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
    return this.banners.find({ order: { id: 'ASC' } });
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

  @Post(':id/translations')
  @HttpCode(200)
  async generateTranslations(@Param('id') id: string, @Body() body: unknown) {
    const { locale } = record(body);
    const banner = await this.banners.findOneBy({ id });
    if (!banner) throw new NotFoundException('Banner not found');
    const { draft } = banner;
    if (draft.template === 'image-only') throw new BadRequestException('Image-only banners do not use translations');
    const targets = supportedLocales.filter(({ code }) => code !== draft.sourceLocale && (locale === undefined || code === locale))
      .map(({ code }) => code);
    if (!targets.length) throw new BadRequestException('Choose a supported translation language other than the source language');
    const copy = draft.translations[draft.sourceLocale];
    if (!copy?.title || !copy.buttonText) throw new BadRequestException('Enter a headline and button text in the source language');

    const translations = await this.translator.translate(copy, draft.sourceLocale, targets);
    return this.writes.run(async () => {
      const latest = await this.banners.findOneBy({ id });
      if (!latest) throw new NotFoundException('Banner not found');
      if (JSON.stringify(latest.draft) !== JSON.stringify(draft)) {
        throw new ConflictException('The draft changed during translation. Try again with the latest draft.');
      }
      latest.draft.translations = { ...latest.draft.translations, ...translations };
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
      const assetIds = [...new Set([draft.logoId, draft.imageId].filter((asset): asset is string => asset !== null))];
      if (assetIds.length && await manager.countBy(Asset, { id: In(assetIds) }) !== assetIds.length) {
        throw new BadRequestException('An image is no longer available');
      }
      draft.destinationUrl ||= product.url;
      if (publish) {
        const copy = draft.translations[draft.sourceLocale];
        if (draft.template === 'image-only') {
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
