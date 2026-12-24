/**
 * Whether the reviewer's scores can be trusted: it scores translations known to
 * be good, and the same ones broken on purpose, without being told which is
 * which. Run it before changing the reviewer's model or its instructions.
 *
 * Run:
 *   npx tsx Server/scripts/review-check.ts [gemini-model...]
 */
import '@/environment.js';

import { readFileSync } from 'node:fs';

import { resolveGeminiReviewModels } from '@/ai/text/gemini.js';
import { PASS, score } from '@/review/score.js';

type Case = {
  acceptLanguage: string;
  namespace: string;
  field: string;
  english: string;
  good: string;
  broken: string;
  fault: string;
  /** Strings from the same page, shown but not counted, for a word whose sense the page decides. */
  page?: { field: string; english: string; translation: string }[];
};

const CASES = JSON.parse(
  readFileSync('Server/review/cases.json', 'utf8')
) as Case[];

async function run(model: string): Promise<boolean> {
  const groups = Map.groupBy(CASES, ({ acceptLanguage, namespace }) => {
    return `${acceptLanguage}/${namespace}`;
  });

  // Two rounds, so the good and the broken version of a string are never side by side.
  const results = await Promise.all(
    [...groups.values()].flatMap((cases) => {
      return [0, 1].map(async (round) => {
        const shown = cases.map((item, index) => {
          const good = index % 2 === round;

          return {
            ...item,
            isGood: good,
            shown: good ? item.good : item.broken,
          };
        });
        const [{ acceptLanguage, namespace }] = cases as [Case];
        const verdicts = await score({
          acceptLanguage,
          models: [model],
          namespace,
          pairs: new Map(
            [
              ...cases.flatMap(({ page }) => {
                return page ?? [];
              }),
              ...shown.map(({ english, field, shown: translation }) => {
                return { english, field, translation };
              }),
            ].map(({ english, field, translation }) => {
              return [field, { english, translation }];
            })
          ),
        });

        return shown.map((item) => {
          return { ...item, verdict: verdicts.get(item.field) };
        });
      });
    })
  );

  const wrong = results.flat().filter(({ isGood, verdict }) => {
    return verdict === undefined || verdict.score >= PASS !== isGood;
  });

  const missed = wrong.filter(({ isGood }) => {
    return !isGood;
  }).length;

  console.log(
    `${model}: caught ${CASES.length - missed} of ${CASES.length} broken, sent back ${wrong.length - missed} of ${CASES.length} good`
  );

  for (const {
    acceptLanguage,
    fault,
    field,
    isGood,
    shown,
    verdict,
  } of wrong) {
    console.log(
      `  ${acceptLanguage}/${field} ${isGood ? 'good' : `broken (${fault})`}: ${shown} - ${verdict?.score ?? 'no score'} ${verdict?.reason ?? ''}`
    );
  }

  return wrong.length <= CASES.length * 0.1;
}

const asked = process.argv.slice(2);
const passed: boolean[] = [];

for (const model of asked.length
  ? asked
  : resolveGeminiReviewModels().slice(0, 1)) {
  passed.push(await run(model));
}

process.exitCode = passed.every(Boolean) ? 0 : 1;
