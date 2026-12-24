import { SOURCE } from '@/language.js';
import { Translations } from '@/models.js';
import { updateTo } from '@/review/written.js';
import * as words from '@/words.js';

const FORM = /^(.+)_(zero|one|two|few|many|other)$/;

type Key = { namespace: string; field: string };

type Forms = Record<string, string>;

// Forms compared by category, so a plural that moved to a differently named base still matches its English.
const byCategory = (forms: Forms) => {
  return JSON.stringify(
    Object.entries(forms)
      .map(([field, value]) => {
        return [FORM.exec(field)?.[2], value];
      })
      .sort()
  );
};

/** The base of a plural form whose English has every form under one `_other`, or undefined for a plain string. */
export function baseOf({
  english,
  field,
}: {
  english: Map<string, string>;
  field: Key['field'];
}): string | undefined {
  const base = FORM.exec(field)?.[1];

  return base !== undefined && english.has(`${base}_other`) ? base : undefined;
}

/**
 * A plural's translations record every English form of it as their source,
 * so they move together: each stored form made from the same English forms is
 * copied under the new base, with the source the service computes for it.
 */
export async function reuse({
  english,
  from,
  to,
}: {
  english: Map<string, string>;
  from: Key;
  to: Key;
}): Promise<number> {
  const [fromBase, toBase] = [from.field, to.field].map((field) => {
    return FORM.exec(field)?.[1] ?? field;
  }) as [string, string];
  const forms = byCategory(
    Object.fromEntries(
      [...english].filter(([field]) => {
        return FORM.exec(field)?.[1] === toBase;
      })
    )
  );
  const rows = await Translations.find(
    {
      'accept-language': { $ne: SOURCE },
      namespace: from.namespace,
      field: { $regex: `^${fromBase}_(zero|one|two|few|many|other)$` },
    },
    'accept-language field value source written reviewedAt'
  ).lean();
  const matching = rows.filter((row) => {
    return (
      row.source !== undefined && byCategory(JSON.parse(row.source)) === forms
    );
  });

  if (matching.length) {
    await Translations.bulkWrite(
      matching.map((row) => {
        const field = `${toBase}_${FORM.exec(row.field)?.[2]}`;

        return {
          updateOne: {
            filter: {
              'accept-language': row['accept-language'],
              namespace: to.namespace,
              field,
            },
            update: updateTo({
              ...row,
              source: words.wanted(english, row['accept-language']).get(field)
                ?.source,
            }),
            upsert: true,
          },
        };
      })
    );
  }

  return matching.length;
}
