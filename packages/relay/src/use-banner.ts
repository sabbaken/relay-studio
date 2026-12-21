import { useEffect, useState } from 'react';
import type { BannerEvent, BannerFormat, BannerResponse, PublishedBanner } from '../../contracts/src';

export const clientIdKey = 'relay.clientId';

export interface RelayBannerRequest {
  apiUrl: string;
  productId: string;
  locale: string;
  format: BannerFormat;
}

export type TrackBannerEvent = (event: BannerEvent) => void;

interface Delivery {
  banner: PublishedBanner;
  deliveryId?: string;
  track: TrackBannerEvent;
}

export function useBanner({ apiUrl, productId, locale, format }: RelayBannerRequest, getClientId: () => Promise<string>) {
  const endpoint = `${apiUrl.replace(/\/+$/, '')}/v1/banners`;
  const query = new URLSearchParams({ productId, locale, format }).toString();
  const url = `${endpoint}?${query}`;
  const [result, setResult] = useState<{ url: string; delivery: Delivery | null }>();

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const clientId = await getClientId();
        if (controller.signal.aborted) return;
        const response = await fetch(`${url}&clientId=${encodeURIComponent(clientId)}`, { signal: controller.signal });
        if (!response.ok) return;
        const { banner, deliveryId } = await response.json() as BannerResponse;
        const sent = new Set<BannerEvent>();
        const track: TrackBannerEvent = (event) => {
          if (!deliveryId || sent.has(event)) return;
          sent.add(event);
          void fetch(`${endpoint}/events`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clientId, deliveryId, event }),
            keepalive: true,
          }).catch(() => undefined);
        };
        if (!controller.signal.aborted) setResult({ url, delivery: banner ? { banner, deliveryId, track } : null });
      } catch {
        // Network failures leave the placement empty.
      }
    })();
    return () => controller.abort();
  }, [url, endpoint, getClientId]);

  return result?.url === url ? result.delivery : null;
}
