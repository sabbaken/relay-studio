import { BadRequestException } from '@nestjs/common';
import { bannerFormats, bannerTemplates, supportedLocales, type BannerCopy, type StudioDraft, type SupportedLocale } from '@relay/contracts';
import { record, string, webUrl } from '../../common/validation';

function color(value: unknown) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new BadRequestException('Use six-digit hex colors');
  return value;
}

function assetId(value: unknown) {
  return value === null ? null : string(value, 'Image ID', 100);
}

export function bannerInput(value: unknown): StudioDraft {
  const input = record(value);
  const draft = record(input.draft);
  const format = bannerFormats.find((candidate) => candidate === input.format);
  const template = bannerTemplates.find((candidate) => candidate === draft.template);
  const sourceLocale = supportedLocales.find(({ code }) => code === draft.sourceLocale)?.code;
  if (!format || !template || !sourceLocale) throw new BadRequestException('Choose a format, template and source language');
  const translations: Partial<Record<SupportedLocale, BannerCopy>> = {};
  const copy = record(draft.translations);
  for (const { code } of supportedLocales) {
    if (!Object.hasOwn(copy, code)) continue;
    const entry = record(copy[code]);
    translations[code] = {
      title: string(entry.title, 'Headline', 100, true),
      description: string(entry.description, 'Description', 240, true),
      buttonText: string(entry.buttonText, 'Button text', 45, true),
    };
  }
  return {
    targetProductId: string(input.targetProductId, 'Product ID', 100),
    format,
    draft: {
      template, sourceLocale, translations,
      backgroundColor: color(draft.backgroundColor), textColor: color(draft.textColor),
      buttonColor: color(draft.buttonColor), buttonTextColor: color(draft.buttonTextColor),
      destinationUrl: webUrl(draft.destinationUrl, 'Destination URL', true),
      logoId: assetId(draft.logoId), imageId: assetId(draft.imageId),
      imageAlt: string(draft.imageAlt, 'Image description', 240, true),
    },
  };
}
