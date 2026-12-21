import { bannerAspectRatios, type PublishedBanner } from '@relay/contracts';
import { useBanner, type RelayBannerRequest } from './use-banner';

export interface RelayBannerProps extends RelayBannerRequest {
  className?: string;
}

export interface BannerViewProps {
  banner: PublishedBanner;
  className?: string;
}

export function BannerView({ banner, className }: BannerViewProps) {
  const strip = banner.format === 'strip';
  const square = banner.format === 'square';
  const onlyImage = banner.template === 'image-only';
  const image = banner.template === 'color-logo' ? banner.logoUrl : banner.imageUrl;
  if (onlyImage && !image) return null;

  return (
    <a className={className} href={banner.destinationUrl} style={{
      aspectRatio: bannerAspectRatios[banner.format], width: '100%', display: 'flex',
      alignItems: 'center', justifyContent: 'center', flexDirection: square ? 'column' : 'row',
      gap: onlyImage ? 0 : '0.5rem', padding: onlyImage ? 0 : strip ? '0 3%' : '4%',
      boxSizing: 'border-box', overflow: 'hidden', textDecoration: 'none',
      background: banner.backgroundColor, color: banner.textColor,
    }}>
      {image && <img src={image} alt={onlyImage ? banner.imageAlt : ''} style={{
        width: onlyImage ? '100%' : square ? '55%' : strip ? '8%' : '28%',
        height: onlyImage ? '100%' : square ? '42%' : '100%',
        objectFit: onlyImage || banner.template === 'image-text' ? 'cover' : 'contain',
      }} />}
      {banner.copy && <div style={{
        display: 'flex', alignItems: strip ? 'center' : 'flex-start',
        flexDirection: strip ? 'row' : 'column', justifyContent: 'space-between',
        minWidth: 0, gap: '0.35em', flex: strip ? 1 : undefined,
      }}>
        <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: strip ? 'nowrap' : 'normal' }}>
          {banner.copy.title}
        </strong>
        {!strip && banner.copy.description && <span>{banner.copy.description}</span>}
        <span style={{
          flexShrink: 0, borderRadius: '0.3em', padding: '0.2em 0.6em',
          background: banner.buttonColor, color: banner.buttonTextColor,
        }}>{banner.copy.buttonText}</span>
      </div>}
    </a>
  );
}

export function RelayBanner({ className, ...request }: RelayBannerProps) {
  const banner = useBanner(request);
  return banner ? <BannerView banner={banner} className={className} /> : null;
}
