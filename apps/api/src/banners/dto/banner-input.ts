import { BadRequestException } from '@nestjs/common';
import { bannerFormats, bannerTemplates, layerAnchors, supportedLocales, type BannerCopy, type BannerLayer, type LayerAnchor, type StudioDraft, type SupportedLocale } from '@relay/contracts';
import { record, string, webUrl } from '../../common/validation';

function color(value: unknown) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new BadRequestException('Use six-digit hex colors');
  return value;
}

function assetId(value: unknown) {
  return value === null ? null : string(value, 'Image ID', 100);
}

function choice<const T extends string>(value: unknown, options: readonly T[], label: string): T {
  const match = options.find((option) => option === value);
  if (!match) throw new BadRequestException(`Invalid ${label}`);
  return match;
}

function number(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new BadRequestException(`Invalid ${label}`);
  }
  return value;
}

function localizedText(value: unknown) {
  const input = record(value);
  return Object.fromEntries(supportedLocales.flatMap(({ code }) => {
    if (!Object.hasOwn(input, code)) return [];
    const text = string(input[code], 'Translated layer text', 500, true);
    return [[code, text]];
  }));
}

function layers(value: unknown): BannerLayer[] {
  if (!Array.isArray(value) || value.length > 50) throw new BadRequestException('Use up to 50 layers');
  const ids = new Set<string>();
  return value.map((raw) => {
    const layer = record(raw);
    const id = string(layer.id, 'Layer ID', 100);
    if (ids.has(id)) throw new BadRequestException('Layer IDs must be unique');
    ids.add(id);
    return {
      id,
      ...(layer.name === undefined ? {} : { name: string(layer.name, 'Layer name', 100, true) }),
      kind: choice(layer.kind, ['image', 'button', 'text', 'rectangle', 'ellipse'], 'layer type'),
      x: number(layer.x, -10000, 10000, 'X position'),
      y: number(layer.y, -10000, 10000, 'Y position'),
      width: number(layer.width, 1, 2000, 'width'),
      height: number(layer.height, 1, 2000, 'height'),
      rotation: number(layer.rotation, -360, 360, 'rotation'),
      href: layer.kind === 'rectangle' || layer.kind === 'ellipse' ? '' : webUrl(layer.href, 'Layer URL', true),
      text: string(layer.text, 'Layer text', 500, true),
      ...(layer.localizedText === undefined ? {} : { localizedText: localizedText(layer.localizedText) }),
      ...(layer.copyField === undefined ? {} : {
        copyField: choice(layer.copyField, ['title', 'description', 'buttonText'], 'copy field'),
      }),
      assetId: assetId(layer.assetId),
      alt: string(layer.alt, 'Image description', 240, true),
      color: color(layer.color),
      fill: color(layer.fill),
      fontFamily: choice(layer.fontFamily, ['sans-serif', 'serif', 'monospace'], 'font'),
      fontSize: number(layer.fontSize, 1, 200, 'font size'),
      bold: layer.bold === true,
      padding: number(layer.padding, 0, 100, 'padding'),
      ...(layer.paddingX === undefined ? {} : { paddingX: number(layer.paddingX, 0, 100, 'horizontal padding') }),
      ...(layer.contentAnchor === undefined ? {} : {
        contentAnchor: choice(layer.contentAnchor, Object.keys(layerAnchors) as LayerAnchor[], 'content anchor'),
      }),
      radius: number(layer.radius, 0, 100, 'corner radius'),
      align: choice(layer.align, ['left', 'center', 'right'], 'alignment'),
      fit: choice(layer.fit, ['contain', 'cover', 'fill'], 'image fit'),
    };
  });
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
      ...(draft.layers === undefined ? {} : { layers: layers(draft.layers) }),
      backgroundColor: color(draft.backgroundColor), textColor: color(draft.textColor),
      buttonColor: color(draft.buttonColor), buttonTextColor: color(draft.buttonTextColor),
      destinationUrl: webUrl(draft.destinationUrl, 'Destination URL', true),
      logoId: assetId(draft.logoId), imageId: assetId(draft.imageId),
      imageAlt: string(draft.imageAlt, 'Image description', 240, true),
    },
  };
}
