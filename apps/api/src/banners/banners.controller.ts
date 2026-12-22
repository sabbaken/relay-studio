import { BadRequestException, Body, Controller, Get, Header, HttpCode, Post, Query, Req } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { bannerFormats, localizeLayers, maxBannerSourceLength, supportedLocales, type BannerFormat, type BannerResponse } from '@relay/contracts';
import { BannerDelivery } from './banner-delivery.service';

const deliveryUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const viewerUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseUuid(value: unknown, pattern: RegExp) {
  if (typeof value !== 'string' || value.length !== 36 || !pattern.test(value)) throw new BadRequestException('A valid UUID is required');
  return value.toLowerCase();
}

@Controller('v1/banners')
export class BannersController {
  constructor(
    private readonly delivery: BannerDelivery,
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
  ) {}

  @Post('events')
  @HttpCode(204)
  async event(@Body() body: { clientId?: unknown; deliveryId?: unknown; event?: unknown; source?: unknown } | null) {
    if (body?.event !== 'impression' && body?.event !== 'click') throw new BadRequestException('A valid banner event is required');
    if (body.source !== undefined && (
      typeof body.source !== 'string' || Array.from(body.source).length > maxBannerSourceLength
    )) {
      throw new BadRequestException(`Source must be a string of at most ${maxBannerSourceLength} characters`);
    }
    await this.delivery.record(
      parseUuid(body.clientId, viewerUuid), parseUuid(body.deliveryId, deliveryUuid), body.event, body.source?.trim(),
    );
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(
    @Query('productId') productId: unknown,
    @Query('format') format: unknown,
    @Query('locale') locale: unknown,
    @Query('clientId') clientId: unknown,
    @Req() request: { protocol: string; get(name: string): string | undefined },
  ): Promise<BannerResponse> {
    if (typeof productId !== 'string' || !productId.trim() || !bannerFormats.includes(format as BannerFormat)) {
      throw new BadRequestException('A productId and a valid format are required');
    }

    const { banner, deliveryId } = await this.delivery.select(
      clientId === undefined ? null : parseUuid(clientId, viewerUuid), productId, format as BannerFormat,
    );
    const published = banner?.published;
    if (!banner || !published) return { banner: null };

    const requestedLocale = typeof locale === 'string' ? locale.toLowerCase() : '';
    const localeCandidate = supportedLocales.find(({ code }) => code === requestedLocale.split('-')[0])?.code;
    const selectedLocale = localeCandidate && (
      Object.hasOwn(published.translations, localeCandidate) ||
      published.layers?.some((layer) => !!layer.localizedText?.[localeCandidate])
    ) ? localeCandidate : published.sourceLocale;
    const { sourceLocale, translations, imageId, logoId, layers, ...design } = published;
    const origin = process.env.RELAY_PUBLIC_ORIGIN?.replace(/\/$/, '') || `${request.protocol}://${request.get('host')}`;
    const ids = [imageId, logoId, ...(layers ?? []).map((layer) => layer.assetId)].filter((id): id is string => id !== null);
    const assets = ids.length ? await this.assets.find({
      select: { id: true, revision: true },
      where: { id: In(ids) },
    }) : [];
    const mediaUrl = (id: string | null) => {
      if (!id) return null;
      const revision = assets.find((asset) => asset.id === id)?.revision;
      const version = revision ? `?v=${encodeURIComponent(revision)}` : '';
      return `${origin}/media/${encodeURIComponent(id)}${version}`;
    };
    return {
      ...(deliveryId && { deliveryId }),
      banner: {
        ...design,
        id: banner.id,
        locale: selectedLocale,
        copy: !layers && design.template === 'image-only' ? null : translations[selectedLocale] ?? null,
        ...(layers && { layers: localizeLayers(published, selectedLocale), layerAssets: Object.fromEntries(assets.map(({ id }) => [id, mediaUrl(id)!])) }),
        imageUrl: mediaUrl(imageId),
        logoUrl: mediaUrl(logoId),
      },
    };
  }
}
