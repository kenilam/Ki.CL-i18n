import { ProviderLimitError } from '@/ai/provider-limit-error.js';

import { PASS, type Pair, type Verdict } from './score.js';

/** How often a translation that scored too low is made again before the best one stays. */
export const REDOS = 2;

type Note = { translation: string; reason: string };

type Models = {
  score: (pairs: Map<string, Pair>) => Promise<Map<string, Verdict>>;
  /** Translates the strings again, with what was wrong the last time. A string whose answer fails the checks is left out. */
  redo: (
    strings: Map<string, string>,
    notes: Map<string, Note>
  ) => Promise<Map<string, string>>;
};

export type Improved = { value: string; score: number };

/**
 * Scores each translation, has the ones below `PASS` made again with the
 * reason, and settles on the best-scoring version of each. A string is only
 * in the answer once it's settled: one the reviewer gave no score, or that was
 * waiting for its next version when the quota ran out, is reviewed next time.
 */
export async function improve(
  pairs: Map<string, Pair>,
  { score, redo }: Models
): Promise<{ settled: Map<string, Improved>; limited: boolean }> {
  const best = new Map<string, Improved>();
  let round = pairs;
  let failing = new Map<string, Pair>();

  try {
    for (let redone = 0; round.size > 0; redone += 1) {
      const verdicts = await score(round);
      const notes = new Map<string, Note>();

      failing = new Map();

      for (const [field, pair] of round) {
        const verdict = verdicts.get(field);

        if (!verdict) {
          best.delete(field);
          continue;
        }

        if (verdict.score > (best.get(field)?.score ?? 0)) {
          best.set(field, { value: pair.translation, score: verdict.score });
        }

        if (verdict.score < PASS && redone < REDOS) {
          failing.set(field, pair);
          notes.set(field, {
            translation: pair.translation,
            reason: verdict.reason,
          });
        }
      }

      if (!failing.size) {
        break;
      }

      const again = await redo(
        new Map(
          [...failing].map(([field, { english }]) => {
            return [field, english];
          })
        ),
        notes
      );

      round = new Map(
        [...failing].flatMap(([field, { english }]) => {
          const translation = again.get(field);

          return translation === undefined
            ? []
            : [[field, { english, translation }] as const];
        })
      );
    }
  } catch (error) {
    if (!(error instanceof ProviderLimitError)) {
      throw error;
    }

    for (const field of failing.keys()) {
      best.delete(field);
    }

    return { settled: best, limited: true };
  }

  return { settled: best, limited: false };
}
