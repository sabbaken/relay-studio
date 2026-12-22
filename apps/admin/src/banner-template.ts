import { bannerSizes, type BannerFormat, type BannerLayer, type StudioProduct } from '@relay/contracts';
import { makeLayer } from './banner-canvas';

export const productNameLayerId = 'template-product';
export const productLogoLayerId = 'template-logo';

type Placement = Pick<BannerLayer, 'x' | 'y' | 'width' | 'height'>;
type TextPlacement = Placement & Pick<BannerLayer, 'fontSize'>;

const layouts: Record<BannerFormat, {
  product: TextPlacement; title: TextPlacement; description: TextPlacement; action: TextPlacement; logo: Placement;
}> = {
  wide: {
    product:     { x: 12,  y: 11, width: 218, height: 12, fontSize: 10 },
    title:       { x: 12,  y: 26, width: 218, height: 20, fontSize: 17 },
    description: { x: 12,  y: 49, width: 218, height: 13, fontSize: 10 },
    action:      { x: 12,  y: 67, width: 80,  height: 19, fontSize: 10 },
    logo:        { x: 242, y: 16, width: 66,  height: 68 },
  },
  square: {
    product:     { x: 18,  y: 45,  width: 117, height: 15, fontSize: 12 },
    title:       { x: 18,  y: 69,  width: 117, height: 49, fontSize: 21 },
    description: { x: 18,  y: 125, width: 117, height: 43, fontSize: 12 },
    action:      { x: 18,  y: 177, width: 96,  height: 26, fontSize: 11 },
    logo:        { x: 147, y: 79,  width: 85,  height: 92 },
  },
  strip: {
    product:     { x: 6,   y: 2,  width: 73,  height: 11, fontSize: 9 },
    title:       { x: 83,  y: 2,  width: 119, height: 12, fontSize: 10 },
    description: { x: 6,   y: 14, width: 196, height: 10, fontSize: 8 },
    action:      { x: 207, y: 5,  width: 66,  height: 15, fontSize: 9 },
    logo:        { x: 278, y: 3,  width: 16,  height: 19 },
  },
};

export function productLogoLayer(format: BannerFormat, product?: StudioProduct) {
  if (!product?.logoId) return undefined;
  return makeLayer('image', {
    id: productLogoLayerId, name: 'Product logo', ...layouts[format].logo,
    assetId: product.logoId, fit: 'contain',
  });
}

export function templateLayers(format: BannerFormat, product?: StudioProduct) {
  const layout = layouts[format];
  const logo = productLogoLayer(format, product);
  const textWidth = (placement: Placement) => logo || format === 'strip'
    ? placement.width : bannerSizes[format].width - placement.x * 2;
  const layers = [
    makeLayer('text', {
      id: productNameLayerId, name: 'Product name', text: product?.name ?? 'Product name',
      ...layout.product, width: textWidth(layout.product), color: '#475569', bold: true,
    }),
    makeLayer('text', {
      id: 'template-title', name: 'Title', text: 'Your headline',
      ...layout.title, width: textWidth(layout.title), color: '#18181b', bold: true,
    }),
    makeLayer('text', {
      id: 'template-description', name: 'Description', text: 'A short description',
      ...layout.description, width: textWidth(layout.description), color: '#475569',
    }),
    makeLayer('button', {
      id: 'template-action', name: 'Call to action', text: 'Learn more',
      ...layout.action, href: product?.url ?? '', fill: '#27272a', radius: 5,
      padding: format === 'strip' ? 2 : format === 'square' ? 6 : 3,
      paddingX: format === 'strip' ? 6 : 9,
    }),
  ];
  if (logo) layers.push(logo);
  return layers;
}

// Reflow the default layout after copy edits while respecting custom canvas geometry.
export function reflowTemplate(layers: BannerLayer[], before: BannerLayer[], after: BannerLayer[]) {
  const geometry = ['x', 'y', 'width', 'height', 'fontSize', 'padding', 'paddingX', 'radius'] as const;
  if (layers.length !== before.length || layers.some((layer, index) => {
    const original = before[index];
    return layer.id !== original.id || layer.rotation !== original.rotation ||
      layer.contentAnchor !== original.contentAnchor || geometry.some((key) => layer[key] !== original[key]);
  })) return undefined;

  const existing = new Map(layers.map((layer) => [layer.id, layer]));
  return after.map((next) => {
    const layer = existing.get(next.id);
    return layer ? {
      ...layer, x: next.x, y: next.y, width: next.width, height: next.height,
      fontSize: next.fontSize, padding: next.padding, paddingX: next.paddingX, radius: next.radius,
    } : next;
  });
}
