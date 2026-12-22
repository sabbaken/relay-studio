import { useEffect, useMemo, useState } from 'react';
import { v5 as nameUuid } from 'uuid';
import { maxBannerSourceLength, type BannerEvent, type BannerFormat, type BannerResponse, type PublishedBanner } from '../../contracts/src';

export const clientIdKey = 'relay.clientId';

export interface RelayBannerRequest {
  /** Base URL of the Relay API. Defaults to https://relay.doublesubs.com. */
  apiUrl?: string;
  /** Stable account identifier, shared across devices. Omit for anonymous viewers. */
  userId?: string | null;
  /** Product name for impression analytics, limited to 64 characters. */
  source?: string;
  productId: string;
  locale: string;
  format: BannerFormat;
}

export function relayApiBaseUrl(apiUrl = 'https://relay.doublesubs.com') {
  return apiUrl.replace(/\/+$/, '');
}

export type TrackBannerEvent = (event: BannerEvent) => void;

interface Delivery {
  banner: PublishedBanner;
  deliveryId?: string;
  track: TrackBannerEvent;
}

export function useBanner({ apiUrl, productId, locale, format, userId, source }: RelayBannerRequest, getInstallationId: () => Promise<string>) {
  const accountId = useMemo(() => userId?.trim()
    ? nameUuid(`relay:viewer:${JSON.stringify(userId)}`, nameUuid.URL)
    : null, [userId]);
  const impressionSource = useMemo(() => Array.from(source?.trim() ?? '').slice(0, maxBannerSourceLength).join('').trimEnd(), [source]);
  const endpoint = `${relayApiBaseUrl(apiUrl)}/v1/banners`;
  const query = new URLSearchParams({ productId, locale, format }).toString();
  const url = `${endpoint}?${query}`;
  const [result, setResult] = useState<{ url: string; accountId: string | null; impressionSource: string; delivery: Delivery | null }>();

  useEffect(() => {
    setResult(undefined);
    const controller = new AbortController();
    void (async () => {
      try {
        const clientId = accountId ?? await getInstallationId();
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
            body: JSON.stringify({
              clientId, deliveryId, event,
              ...(event === 'impression' && impressionSource && { source: impressionSource }),
            }),
            keepalive: true,
          }).catch(() => undefined);
        };
        if (!controller.signal.aborted) setResult({ url, accountId, impressionSource, delivery: banner ? { banner, deliveryId, track } : null });
      } catch {
        // Network failures leave the placement empty.
      }
    })();
    return () => controller.abort();
  }, [url, endpoint, accountId, getInstallationId, impressionSource]);

  return result?.url === url && result.accountId === accountId && result.impressionSource === impressionSource ? result.delivery : null;
}
