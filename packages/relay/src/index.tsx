import { BannerLayers } from './layers';
import { useEffect, useRef, type Ref } from 'react';
import { v4 as randomUUID } from 'uuid';
import { bannerAspectRatios, type PublishedBanner } from '../../contracts/src';
import { clientIdKey, useBanner, type RelayBannerRequest, type TrackBannerEvent } from './use-banner';
import { useBannerDismissal, type RelayBannerDismissal } from './use-banner-dismissal';

export type { RelayBannerDismissal } from './use-banner-dismissal';

export interface RelayBannerProps extends RelayBannerRequest {
  dismissal?: RelayBannerDismissal;
  className?: string;
}

export interface BannerViewProps {
  banner: PublishedBanner;
  className?: string;
}

export function BannerView({ banner, className }: BannerViewProps) {
  return banner.layers ? <BannerLayers banner={banner} className={className} /> : <BannerLink banner={banner} className={className} />;
}

function BannerLink({ banner, className, element, onClick }: BannerViewProps & {
  element?: Ref<HTMLAnchorElement>;
  onClick?: () => void;
}) {
  const strip = banner.format === 'strip';
  const square = banner.format === 'square';
  const onlyImage = banner.template === 'image-only';
  const image = banner.template === 'color-logo' ? banner.logoUrl : banner.imageUrl;
  if (onlyImage && !image) return null;

  return (
    <a ref={element} onClick={onClick} className={className} href={banner.destinationUrl} style={{
      aspectRatio: bannerAspectRatios[banner.format], width: '100%', display: 'flex',
      alignItems: 'center', justifyContent: 'center', flexDirection: square ? 'column' : 'row',
      gap: onlyImage ? 0 : '0.5rem', padding: onlyImage ? 0 : strip ? '0 3%' : '4%',
      boxSizing: 'border-box', overflow: 'hidden', textDecoration: 'none',
      background: banner.backgroundColor, color: banner.textColor,
      ...(strip && { fontSize: 12, lineHeight: 1.2 }),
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
          ...(strip && { maxWidth: '50%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
          background: banner.buttonColor, color: banner.buttonTextColor,
        }}>{banner.copy.buttonText}</span>
      </div>}
    </a>
  );
}

let clientId: string | undefined;

async function getInstallationId() {
  if (clientId) return clientId;
  try {
    clientId = globalThis.localStorage.getItem(clientIdKey) || randomUUID();
    globalThis.localStorage.setItem(clientIdKey, clientId);
  } catch {
    clientId ??= randomUUID();
  }
  return clientId;
}

function TrackedBanner({ track, ...props }: BannerViewProps & { track: TrackBannerEvent }) {
  const element = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!element.current || typeof IntersectionObserver === 'undefined') return;
    let inViewport = false;
    const record = () => {
      const anchor = element.current;
      if (inViewport && anchor && document.visibilityState === 'visible' &&
          getComputedStyle(anchor).visibility === 'visible') {
        track('impression');
        observer.disconnect();
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      inViewport = entry.isIntersecting && entry.intersectionRatio > 0;
      record();
    });
    observer.observe(element.current);
    document.addEventListener('visibilitychange', record);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', record);
    };
  }, [track]);
  const onClick = () => track('click');
  if (props.banner.layers) return <BannerLayers {...props} element={element} onClick={onClick} />;
  return <BannerLink {...props} element={(node) => { element.current = node; }} onClick={onClick} />;
}

const dismissalStorage = {
  read: async (key: string) => globalThis.localStorage.getItem(key),
  write: async (key: string, value: string) => globalThis.localStorage.setItem(key, value),
};

export function RelayBanner({ className, dismissal, ...request }: RelayBannerProps) {
  const delivery = useBanner(request, getInstallationId);
  const { hidden, dismiss } = useBannerDismissal(request, delivery?.banner.id, dismissal?.hours, dismissalStorage);
  if (!delivery || hidden) return null;
  const { banner } = delivery;
  const content = <TrackedBanner key={delivery.deliveryId} {...delivery} className={dismiss ? undefined : className} />;
  if (!dismiss) return content;
  if (!banner.layers && banner.template === 'image-only' && !banner.imageUrl) return null;

  const strip = banner.format === 'strip';
  const size = strip ? 18 : 24;
  return <div className={className} style={{ width: '100%', position: 'relative', isolation: 'isolate' }}>
    {content}
    <button type="button" aria-label={dismissal?.label ?? 'Close advertisement'} onClick={dismiss} style={{
      position: 'absolute', top: strip ? 1 : 4, right: strip ? 2 : 4, zIndex: 1,
      width: size, height: size, border: 0, borderRadius: '50%', padding: 0,
      display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,0.6)',
      color: '#fff', cursor: 'pointer',
    }}>
      <svg aria-hidden="true" width={strip ? 10 : 12} height={strip ? 10 : 12} viewBox="0 0 12 12">
        <path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
  </div>;
}
