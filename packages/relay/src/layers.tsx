import { useId, type Ref } from 'react';
import { bannerSizes, buttonContentLayout, layerText, type PublishedBanner } from '../../contracts/src';

export function BannerLayers({ banner, className, element, onClick }: {
  banner: PublishedBanner;
  className?: string;
  element?: Ref<HTMLElement>;
  onClick?: () => void;
}) {
  const scope = `relay-${useId().replace(/[^a-z0-9_-]/gi, '')}`;
  const size = bannerSizes[banner.format];
  const pct = (value: number, axis: keyof typeof size) => `${value / size[axis] * 100}%`;
  const px = (value: number) => `${value / size.width * 100}cqw`;
  return <section ref={element} className={className} aria-label="Advertisement" style={{
    width: '100%', aspectRatio: size.width / size.height, position: 'relative',
    overflow: 'hidden', containerType: 'inline-size', background: banner.backgroundColor,
  }}>
    <style>{`
      .${scope} { display: block; width: 100%; height: 100%; color: inherit; text-decoration: none; touch-action: manipulation; transition: transform 120ms ease, filter 120ms ease; }
      @media (hover: hover) { .${scope}:hover { filter: brightness(1.12); } }
      .${scope}:active { transform: scale(.96); filter: brightness(.9); }
      .${scope}:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
      @media (prefers-reduced-motion: reduce) { .${scope} { transition: none; } .${scope}:active { transform: none; } }
    `}</style>
    {banner.destinationUrl && <a href={banner.destinationUrl} onClick={onClick}
      aria-label={banner.copy?.title || banner.imageAlt || 'Advertisement'}
      style={{ position: 'absolute', inset: 0, outlineOffset: -2 }} />}
    {banner.layers?.map((layer) => {
      const url = layer.assetId ? banner.layerAssets?.[layer.assetId] : undefined;
      const text = layerText(layer, banner.copy);
      const layout = buttonContentLayout(layer);
      const content = layer.kind === 'rectangle' || layer.kind === 'ellipse' ?
        <div aria-hidden="true" style={{
          width: '100%', height: '100%', background: layer.fill,
          borderRadius: layer.kind === 'ellipse' ? '50%' : px(layer.radius),
        }} /> : layer.kind === 'image' ?
        (url && <img src={url} alt={layer.alt} draggable={false} style={{
          display: 'block', width: '100%', height: '100%', objectFit: layer.fit, borderRadius: px(layer.radius),
        }} />) :
        <span style={{
          display: 'flex', alignItems: layer.kind === 'button' ? 'center' : 'flex-start',
          boxSizing: 'border-box', width: '100%', height: '100%', overflow: 'hidden',
          padding: layout ? `${px(layout.paddingY)} ${px(layout.paddingX)}` : px(layer.padding), background: layer.kind === 'button' ? layer.fill : undefined,
          borderRadius: px(layer.radius), color: layer.color,
          font: `${layer.bold ? 700 : 400} ${px(layer.fontSize)}/1.15 ${layer.fontFamily}`,
        }}><span style={{ width: '100%', textAlign: layer.align, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{layout && !text ? '\u00a0' : text}</span></span>;
      return <div key={layer.id} style={{
        position: 'absolute', left: pct(layer.x, 'width'), top: pct(layer.y, 'height'),
        ...(layout ? { width: 'max-content', maxWidth: '100cqw' } :
          { width: pct(layer.width, 'width'), height: pct(layer.height, 'height') }),
        transformOrigin: 'top left',
        transform: layout
          ? `rotate(${layer.rotation}deg) translate(${-layout.anchorX * 100}%, ${-layout.anchorY * 100}%)`
          : `rotate(${layer.rotation}deg)`,
        pointerEvents: layer.href ? 'auto' : 'none',
      }}>
        {layer.href ? <a href={layer.href} className={scope} onClick={onClick}>{content}</a> : content}
      </div>;
    })}
  </section>;
}
