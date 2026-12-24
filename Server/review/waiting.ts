import { Translations } from '@/models.js';

import { isModels } from './written.js';

/** Rows a model wrote that nobody has reviewed yet, in one language. */
export async function waitingIn(acceptLanguage: string, only?: string[]) {
  const rows = await Translations.find(
    {
      'accept-language': acceptLanguage,
      written: { $exists: true },
      reviewedAt: { $exists: false },
      ...(only ? { namespace: { $in: only } } : {}),
    },
    'namespace field value source written'
  )
    .sort({ namespace: 1, field: 1 })
    .lean();

  return rows.filter(isModels);
}
