import { useEffect, useState } from 'react';
import type { BannerFormat, BannerResponse, PublishedBanner } from '@relay/contracts';

export interface RelayBannerRequest {
  apiUrl: string;
  productId: string;
  locale: string;
  format: BannerFormat;
}

export function useBanner({ apiUrl, productId, locale, format }: RelayBannerRequest) {
  const query = new URLSearchParams({ productId, locale, format });
  const url = `${apiUrl.replace(/\/+$/, '')}/v1/banners?${query}`;
  const [result, setResult] = useState<{ url: string; banner: PublishedBanner | null }>();

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return;
        const { banner } = await response.json() as BannerResponse;
        if (!controller.signal.aborted) setResult({ url, banner });
      } catch {
        // Network failures leave the placement empty.
      }
    })();
    return () => controller.abort();
  }, [url]);

  return result?.url === url ? result.banner : null;
}
