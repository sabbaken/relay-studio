import { BadRequestException } from '@nestjs/common';

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Expected an object');
  return value as Record<string, unknown>;
}

export function string(value: unknown, label: string, limit: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > limit || (!allowEmpty && !value.trim())) {
    throw new BadRequestException(`${label} must contain ${allowEmpty ? 'at most' : '1 to'} ${limit} characters`);
  }
  return value.trim();
}

export function webUrl(value: unknown, label: string, allowEmpty = false) {
  const input = string(value, label, 2048, allowEmpty);
  if (!input && allowEmpty) return input;
  try {
    const url = new URL(input);
    if (['http:', 'https:'].includes(url.protocol)) return input;
  } catch {
    // Invalid URLs receive the same validation message.
  }
  throw new BadRequestException(`${label} must be an HTTP or HTTPS URL`);
}
