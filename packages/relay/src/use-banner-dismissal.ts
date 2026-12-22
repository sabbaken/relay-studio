import { useEffect, useState } from 'react';
import { relayApiBaseUrl, type RelayBannerRequest } from './use-banner';

interface CloseButtonOptions {
  /** Accessible name for the close button. */
  label?: string;
}

export type RelayBannerDismissal = CloseButtonOptions & (
  | {
    mode?: 'dismiss';
    /** Time to hide the banner after closing it. Must be positive and finite. */
    hours: number;
    /** Called when the close button is pressed. */
    onClosePress?: () => void;
  }
  | {
    mode: 'callback-only';
    /** Called when the close button is pressed. The banner stays visible. */
    onClosePress: () => void;
    hours?: never;
  }
);

interface DismissalStorage {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
}

const millisecondsPerHour = 3_600_000;
const maxTimeout = 2_147_483_647;

export function useBannerDismissal(
  { apiUrl, productId }: RelayBannerRequest,
  bannerId: string | undefined,
  dismissal: RelayBannerDismissal | undefined,
  storage: DismissalStorage,
) {
  const duration = (dismissal?.mode === 'callback-only' ? 0 : dismissal?.hours ?? 0) * millisecondsPerHour;
  const key = bannerId && duration > 0 && Number.isFinite(duration)
    ? `relay.dismissedUntil:${JSON.stringify([relayApiBaseUrl(apiUrl), productId, bannerId])}`
    : undefined;
  const [expiry, setExpiry] = useState<{ key: string; until: number }>();

  useEffect(() => {
    if (!key) return;
    let active = true;
    void storage.read(key).catch(() => null).then((value) => {
      if (!active) return;
      const until = Number(value);
      setExpiry((previous) => ({
        key,
        until: Math.max(Number.isFinite(until) ? until : 0, previous?.key === key ? previous.until : 0),
      }));
    });
    return () => { active = false; };
  }, [key, storage]);

  useEffect(() => {
    if (!key || expiry?.key !== key || expiry.until <= 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const remaining = expiry.until - Date.now();
      if (remaining > 0) {
        timer = setTimeout(check, Math.min(remaining, maxTimeout));
      } else {
        setExpiry((previous) => previous === expiry ? { key, until: 0 } : previous);
      }
    };
    check();
    return () => clearTimeout(timer);
  }, [expiry, key]);

  const callbackOnly = dismissal?.mode === 'callback-only';
  const onClose = bannerId && (key || callbackOnly) ? () => {
    if (key) {
      const until = Math.min(Date.now() + duration, Number.MAX_SAFE_INTEGER);
      setExpiry({ key, until });
      void storage.write(key, String(until)).catch(() => undefined);
    }
    dismissal?.onClosePress?.();
  } : undefined;

  return {
    hidden: !!key && (expiry?.key !== key || expiry.until > Date.now()),
    onClose,
    closeLabel: dismissal?.label ?? (callbackOnly ? 'Manage advertisements' : 'Close advertisement'),
  };
}
