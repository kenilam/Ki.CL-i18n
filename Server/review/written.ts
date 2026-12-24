import { createHash } from 'node:crypto';

/** What a row's `written` holds: the hash of the text a model wrote. */
export function hashOf(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

/**
 * Whether the text is still the model's. One a person changed no longer
 * matches its hash, and one written before rows had a hash can't be told
 * apart; both are left alone.
 */
export function isModels({
  value,
  written,
}: {
  value: string;
  written?: string;
}): boolean {
  return written !== undefined && written === hashOf(value);
}

/** Writes a translation with its marks, and clears the ones it doesn't have, so a row never keeps the marks of its earlier text. */
export function updateTo({
  value,
  source,
  written,
  reviewedAt,
}: {
  value: string;
  source?: string;
  written?: string;
  reviewedAt?: Date;
}) {
  return {
    $set: {
      value,
      source,
      ...(written && { written }),
      ...(reviewedAt && { reviewedAt }),
    },
    $unset: {
      ...(!written && { written: 1 as const }),
      ...(!reviewedAt && { reviewedAt: 1 as const }),
    },
  };
}
