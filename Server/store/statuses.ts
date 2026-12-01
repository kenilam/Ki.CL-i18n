import { SOURCE } from '@/language.js';
import { Locales, TranslationRuns } from '@/models.js';
import * as strings from './strings.js';

export type AcceptLanguageStatus = {
  acceptLanguage: string;
  live: boolean;
  translating: boolean;
};

// A run that hasn't touched its row for this long stopped without clearing it.
const RUN_STALE_MS = 5 * 60_000;

const PLURAL = /_(zero|one|two|few|many|other)$/;

let latest: AcceptLanguageStatus[] = [];

function fieldsOf(acceptLanguage: string, namespace: string): Set<string> {
  return new Set(
    [
      ...(strings.byLanguage.get(acceptLanguage)?.get(namespace)?.keys() ?? []),
    ].map((field) => {
      return field.replace(PLURAL, '');
    })
  );
}

// Compared without plural endings: Chinese has only `_other` where English has `_one` and `_other`.
function isComplete(acceptLanguage: string): boolean {
  return [...(strings.byLanguage.get(SOURCE)?.keys() ?? [])].every(
    (namespace) => {
      const translated = fieldsOf(acceptLanguage, namespace);

      return [...fieldsOf(SOURCE, namespace)].every((field) => {
        return translated.has(field);
      });
    }
  );
}

// A language goes live the first time it's complete, and stays live: a string a deploy adds is then answered in English until it's translated.
function markLive(tags: string[]): void {
  if (!tags.length) {
    return;
  }

  Locales.updateMany(
    { tag: { $in: tags }, liveAt: { $exists: false } },
    { $set: { liveAt: new Date() } }
  ).catch((error: unknown) => {
    console.error('Languages were not marked live:', error);
  });
}

export function all(): AcceptLanguageStatus[] {
  return latest;
}

export async function compute(): Promise<void> {
  const [runs, locales] = await Promise.all([
    TranslationRuns.find(
      { updatedAt: { $gt: new Date(Date.now() - RUN_STALE_MS) } },
      'accept-language'
    ).lean(),
    Locales.find({}, 'tag liveAt').sort({ tag: 1 }).lean(),
  ]);
  const running = new Set(
    runs.map((run) => {
      return run['accept-language'];
    })
  );

  markLive(
    locales.flatMap(({ tag, liveAt }) => {
      return liveAt === undefined && isComplete(tag) ? [tag] : [];
    })
  );

  latest = locales.map(({ tag, liveAt }) => {
    return {
      acceptLanguage: tag,
      live: liveAt !== undefined || isComplete(tag),
      translating: running.has(tag),
    };
  });
}
