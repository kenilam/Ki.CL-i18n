import { SOURCE } from '@/language.js';
import * as statuses from './statuses.js';
import * as strings from './strings.js';
import * as sync from './sync.js';

export type { AcceptLanguageStatus } from './statuses.js';
export { refresh } from './sync.js';

export type Translation = {
  namespace: string;
  field: string;
  value: string;
  acceptLanguage: string;
};

/**
 * Each field of the namespaces, from the first of the languages that has it,
 * and the languages the fields came from, in the same order. The query runs
 * without a session, so it answers from memory, never from a read per request.
 */
export async function findTranslations(
  acceptLanguages: string[],
  namespaces: string[]
): Promise<{ translations: Translation[]; contentLanguages: string[] }> {
  await sync.onRead();
  const used = new Set<string>();

  const translations = namespaces.flatMap((namespace) => {
    const fields = new Map<string, Translation>();

    for (const acceptLanguage of acceptLanguages) {
      for (const [field, value] of strings.byLanguage
        .get(acceptLanguage)
        ?.get(namespace) ?? []) {
        if (!fields.has(field)) {
          fields.set(field, { namespace, field, value, acceptLanguage });
          used.add(acceptLanguage);
        }
      }
    }

    return [...fields.values()];
  });

  return {
    translations,
    contentLanguages: acceptLanguages.filter((acceptLanguage) => {
      return used.has(acceptLanguage);
    }),
  };
}

export async function findAcceptLanguageStatuses(): Promise<
  statuses.AcceptLanguageStatus[]
> {
  await sync.onRead();
  return statuses.all();
}

/** Every language the site is translated into, live or not. */
export async function localeTags(): Promise<string[]> {
  await sync.onRead();
  return statuses.all().map(({ acceptLanguage }) => {
    return acceptLanguage;
  });
}

/** The languages a request may be answered in: each live one, and always `en-US`. */
export async function availableAcceptLanguages(): Promise<string[]> {
  await sync.onRead();

  return [
    SOURCE,
    ...statuses
      .all()
      .filter(({ live }) => {
        return live;
      })
      .map(({ acceptLanguage }) => {
        return acceptLanguage;
      }),
  ];
}
