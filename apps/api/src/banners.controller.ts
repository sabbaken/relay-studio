import { BadRequestException, Controller, Get, Query, Req } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { bannerFormats, type BannerFormat, type BannerResponse, type SupportedLocale } from '@relay/contracts';
import { Banner } from './entities';

@Controller('v1/banners')
export class BannersController {
  constructor(@InjectRepository(Banner) private readonly banners: Repository<Banner>) {}

  @Get()
  async list(
    @Query('productId') productId: unknown,
    @Query('format') format: unknown,
    @Query('locale') locale: unknown,
    @Req() request: { protocol: string; get(name: string): string | undefined },
  ): Promise<BannerResponse> {
    if (typeof productId !== 'string' || !productId.trim() || !bannerFormats.includes(format as BannerFormat)) {
      throw new BadRequestException('A productId and a valid format are required');
    }

    const banner = await this.banners.findOne({
      where: { publishedFormat: format as BannerFormat, publishedTargetProductId: Not(productId) },
      order: { id: 'ASC' },
    });
    const published = banner?.published;
    if (!banner || !published) return { banner: null };

    const requestedLocale = typeof locale === 'string' ? locale.toLowerCase() : '';
    const locales = [requestedLocale, requestedLocale.split('-')[0], published.sourceLocale] as SupportedLocale[];
    const selectedLocale = locales.find((candidate) => Object.hasOwn(published.translations, candidate)) ?? published.sourceLocale;
    const { sourceLocale, translations, imageId, logoId, ...design } = published;
    const origin = `${request.protocol}://${request.get('host')}`;
    const mediaUrl = (id: string | null) => id ? `${origin}/media/${encodeURIComponent(id)}` : null;
    return {
      banner: {
        ...design,
        id: banner.id,
        locale: selectedLocale,
        copy: design.template === 'image-only' ? null : translations[selectedLocale] ?? null,
        imageUrl: mediaUrl(imageId),
        logoUrl: mediaUrl(logoId),
      },
    };
  }
}
