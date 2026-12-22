export const bannerFormats = ['square', 'wide', 'strip'] as const;
export type BannerFormat = (typeof bannerFormats)[number];

export const bannerSizes = {
  square: { width: 250, height: 250 },
  wide: { width: 320, height: 100 },
  strip: { width: 300, height: 25 },
} as const satisfies Record<BannerFormat, { width: number; height: number }>;

export const bannerAspectRatios: Record<BannerFormat, number> = {
  square: bannerSizes.square.width / bannerSizes.square.height,
  wide: bannerSizes.wide.width / bannerSizes.wide.height,
  strip: bannerSizes.strip.width / bannerSizes.strip.height,
};

export const bannerTemplates = ['color-logo', 'image-text', 'image-only'] as const;
export type BannerTemplate = (typeof bannerTemplates)[number];

export const supportedLocales = [
  { code: 'en', name: 'English' },
  { code: 'pl', name: 'Polski' },
  { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'ru', name: 'Русский' },
  { code: 'uk', name: 'Українська' },
] as const;
export type SupportedLocale = (typeof supportedLocales)[number]['code'];

export interface BannerCopy {
  title: string;
  description: string;
  buttonText: string;
}

export interface BannerLayer {
  id: string;
  kind: 'text' | 'button' | 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  href: string;
  text: string;
  copyField?: keyof BannerCopy;
  localizedText?: Partial<Record<SupportedLocale, string>>;
  assetId: string | null;
  alt: string;
  color: string;
  fill: string;
  fontFamily: 'sans-serif' | 'serif' | 'monospace';
  fontSize: number;
  bold: boolean;
  padding: number;
  radius: number;
  align: 'left' | 'center' | 'right';
  fit: 'contain' | 'cover' | 'fill';
}

export function layerText(layer: BannerLayer, copy: BannerCopy | null | undefined, locale?: SupportedLocale) {
  return (locale && layer.localizedText?.[locale]) || (layer.copyField && copy?.[layer.copyField]) || layer.text;
}

export function localizeLayers(content: BannerContent, locale: SupportedLocale) {
  const copy = content.translations[locale] ?? content.translations[content.sourceLocale];
  return content.layers?.map(({ localizedText, copyField, ...layer }) => ({
    ...layer,
    text: layerText({ ...layer, localizedText, copyField }, copy, locale === content.sourceLocale ? undefined : locale),
  }));
}

export interface BannerDesign {
  template: BannerTemplate;
  layers?: BannerLayer[];
  backgroundColor: string;
  textColor: string;
  buttonColor: string;
  buttonTextColor: string;
  destinationUrl: string;
  imageAlt: string;
}

export interface BannerContent extends BannerDesign {
  sourceLocale: SupportedLocale;
  translations: Partial<Record<SupportedLocale, BannerCopy>>;
  logoId: string | null;
  imageId: string | null;
}

export interface PublishedBanner extends BannerDesign {
  id: string;
  targetProductId: string;
  format: BannerFormat;
  locale: SupportedLocale;
  copy: BannerCopy | null;
  logoUrl: string | null;
  imageUrl: string | null;
  layerAssets?: Record<string, string>;
}

export interface BannerResponse {
  banner: PublishedBanner | null;
  deliveryId?: string;
}

export type BannerEvent = 'impression' | 'click';

export interface StudioProduct {
  id: string;
  name: string;
  url: string;
}

export interface StudioAsset {
  id: string;
  name: string;
  mimeType: string;
  revision?: string | null;
}

export interface StudioDraft {
  targetProductId: string;
  format: BannerFormat;
  draft: BannerContent;
}

export interface StudioBanner extends StudioDraft {
  id: string;
  impressions: number;
  clicks: number;
  published: (BannerContent & { targetProductId: string; format: BannerFormat }) | null;
}
