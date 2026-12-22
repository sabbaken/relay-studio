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
  { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' },
  { code: 'fil', name: 'Filipino' },
  { code: 'fr', name: 'Français' },
  { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'it', name: 'Italiano' },
  { code: 'ms', name: 'Bahasa Melayu' },
  { code: 'no', name: 'Norsk' },
  { code: 'pl', name: 'Polski' },
  { code: 'pt', name: 'Português' },
  { code: 'ro', name: 'Română' },
  { code: 'fi', name: 'Suomi' },
  { code: 'sv', name: 'Svenska' },
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'ru', name: 'Русский' },
  { code: 'uk', name: 'Українська' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'bn', name: 'বাংলা' },
  { code: 'th', name: 'ไทย' },
  { code: 'ko', name: '한국어' },
  { code: 'zh', name: '中文' },
  { code: 'ja', name: '日本語' },
] as const;
export type SupportedLocale = (typeof supportedLocales)[number]['code'];

export interface BannerCopy {
  title: string;
  description: string;
  buttonText: string;
}

export const layerAnchors = {
  'top-left': [0, 0],
  'top-center': [0.5, 0],
  'top-right': [1, 0],
  'center-left': [0, 0.5],
  center: [0.5, 0.5],
  'center-right': [1, 0.5],
  'bottom-left': [0, 1],
  'bottom-center': [0.5, 1],
  'bottom-right': [1, 1],
} as const;

export type LayerAnchor = keyof typeof layerAnchors;

export interface BannerLayer {
  id: string;
  name?: string;
  kind: 'text' | 'button' | 'image' | 'rectangle' | 'ellipse';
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
  paddingX?: number;
  /** When set on a button, x/y are the position of this anchor and size follows its text. */
  contentAnchor?: LayerAnchor;
  radius: number;
  align: 'left' | 'center' | 'right';
  fit: 'contain' | 'cover' | 'fill';
}

export function buttonContentLayout(layer: BannerLayer) {
  if (layer.kind !== 'button' || !layer.contentAnchor) return undefined;
  const [anchorX, anchorY] = layerAnchors[layer.contentAnchor];
  return { anchorX, anchorY, paddingX: layer.paddingX ?? layer.padding, paddingY: layer.padding };
}

export function layerText(layer: BannerLayer, copy: BannerCopy | null | undefined, locale?: SupportedLocale) {
  const localized = locale ? layer.localizedText?.[locale] : undefined;
  return localized ?? ((layer.copyField && copy?.[layer.copyField]) || layer.text);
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

export const maxBannerSourceLength = 64;

export interface BannerSourceImpressions {
  source: string;
  impressions: number;
}

export type BannerEvent = 'impression' | 'click';

export interface StudioProduct {
  id: string;
  name: string;
  url: string;
  logoId?: string | null;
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
  uniqueImpressions: number;
  sourceImpressions?: BannerSourceImpressions[];
  clicks: number;
  published: (BannerContent & { targetProductId: string; format: BannerFormat }) | null;
}
