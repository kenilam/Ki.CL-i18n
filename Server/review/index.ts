import { resolveGeminiReviewModels } from '@/ai/text/gemini.js';
import { ProviderLimitError } from '@/ai/provider-limit-error.js';
import { Translations } from '@/models.js';
import { translateWithModel } from '@/translate-with-model.js';
import { englishOf, wanted } from '@/words.js';

import { improve } from './improve.js';
import { PASS, score, type Pair } from './score.js';
import { waitingIn } from './waiting.js';
import { hashOf } from './written.js';

type Locale = { tag: string; prompt?: string };

// Kept small, so a reply that's cut off or malformed costs few strings their review.
const STRINGS = 100;

// Languages reviewed side by side.
const LANES = 4;

function chunk<T>(items: T[]): T[][] {
  return Array.from(
    { length: Math.ceil(items.length / STRINGS) },
    (_, index) => {
      return items.slice(index * STRINGS, (index + 1) * STRINGS);
    }
  );
}

async function reviewLanguage(
  { tag: acceptLanguage, prompt }: Locale,
  english: Map<string, Map<string, string>>
): Promise<{ report: string[]; limited: boolean }> {
  const report: string[] = [];
  const waiting = Map.groupBy(
    await waitingIn(acceptLanguage),
    ({ namespace }) => {
      return namespace;
    }
  );

  for (const [namespace, all] of waiting) {
    const fields = wanted(english.get(namespace) ?? new Map(), acceptLanguage);
    // One whose English has changed since is translated again first.
    const current = all.filter(({ field, source }) => {
      return source !== undefined && fields.get(field)?.source === source;
    });

    for (const rows of chunk(current)) {
      const pairs = new Map<string, Pair>(
        rows.map(({ field, value }) => {
          return [
            field,
            { english: fields.get(field)?.english ?? '', translation: value },
          ];
        })
      );

      const { settled, limited } = await improve(pairs, {
        score: (asked) => {
          return score({
            acceptLanguage,
            models: resolveGeminiReviewModels(),
            namespace,
            pairs: asked,
            prompt,
          });
        },
        redo: async (strings, notes) => {
          const { translated, limited: out } = await translateWithModel(
            acceptLanguage,
            namespace,
            strings,
            [
              prompt,
              'A reviewer sent back an earlier translation of each of these. Write a better one that fixes what the reviewer found:',
              JSON.stringify(Object.fromEntries(notes), null, 2),
            ]
              .filter(Boolean)
              .join('\n')
          );

          if (out) {
            throw new ProviderLimitError('No model left to redo with.', false);
          }

          return translated;
        },
      });

      const answered = rows.flatMap((row) => {
        const improved = settled.get(row.field);

        return improved ? [{ row, ...improved }] : [];
      });

      if (answered.length) {
        await Translations.bulkWrite(
          answered.map(({ row, value }) => {
            return {
              updateOne: {
                // The value too, so a fix made by hand during the review stays.
                filter: { _id: row._id, value: row.value },
                update: {
                  $set: {
                    value,
                    written: hashOf(value),
                    reviewedAt: new Date(),
                  },
                },
              },
            };
          })
        );
      }

      const replaced = answered.filter(({ row, value }) => {
        return value !== row.value;
      });
      const low = answered.filter((item) => {
        return item.score < PASS;
      });

      report.push(
        `${acceptLanguage}/${namespace}: ${answered.length} reviewed, ${replaced.length} replaced, ${low.length} kept below ${PASS}, ${rows.length - answered.length} left for the next run`,
        ...replaced.map(({ row, value }) => {
          return `  ${row.field}: ${row.value} -> ${value}`;
        }),
        ...low.map(({ row, score: given }) => {
          return `  ${row.field}: best score ${given}`;
        })
      );

      if (limited) {
        return { report, limited };
      }
    }
  }

  return { report, limited: false };
}

/**
 * Has a second model read what the first one wrote. It runs apart from the
 * translating, so nothing waits for it, and each row keeps its own mark, so a
 * run that stops early is carried on by the next.
 */
export async function review(locales: Locale[]): Promise<string[]> {
  const english = await englishOf();
  const queue = [...locales];
  const report: string[] = [];
  let stopped = false;

  await Promise.all(
    Array.from({ length: LANES }, async () => {
      for (let next = queue.shift(); next && !stopped; next = queue.shift()) {
        try {
          const { report: lines, limited } = await reviewLanguage(
            next,
            english
          );

          report.push(...lines);
          stopped ||= limited;
        } catch (error) {
          report.push(
            `${next.tag}: not reviewed: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }
    })
  );

  if (stopped) {
    report.push(
      'The review stopped at the model quota. The next run carries on from here.'
    );
  }

  return report;
}
