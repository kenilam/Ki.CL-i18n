import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ProviderLimitError } from '@/ai/provider-limit-error.js';

import { improve } from './improve.js';

/** A reviewer that gives each translation the score written in it, and a translator that answers from a list. */
const models = (versions: string[] = []) => {
  const rounds: string[][] = [];

  return {
    rounds,
    score: async (pairs: Map<string, { translation: string }>) => {
      rounds.push([...pairs.keys()]);

      return new Map(
        [...pairs].flatMap(([field, { translation }]) => {
          const score = Number(translation.split(' ')[1]);

          return Number.isNaN(score)
            ? []
            : [[field, { score, reason: 'because' }] as const];
        })
      );
    },
    redo: async (strings: Map<string, string>) => {
      const next = versions.shift();

      return new Map(
        [...strings.keys()].flatMap((field) => {
          return next === undefined ? [] : [[field, next] as const];
        })
      );
    },
  };
};

const pairs = (...translations: string[]) => {
  return new Map(
    translations.map((translation, index) => {
      return [`f${index}`, { english: 'x', translation }] as const;
    })
  );
};

test('a translation that passes is settled as it is', async () => {
  const { settled } = await improve(pairs('a 9'), models());

  assert.deepEqual(settled.get('f0'), { value: 'a 9', score: 9 });
});

test('only the ones that scored too low are made again', async () => {
  const fake = models(['b 9']);
  const { settled } = await improve(pairs('a 9', 'a 4'), fake);

  assert.deepEqual(fake.rounds, [['f0', 'f1'], ['f1']]);
  assert.equal(settled.get('f1')?.value, 'b 9');
});

test('after two redos the best score stays, not the last', async () => {
  const fake = models(['b 4', 'c 5', 'd 10']);
  const { settled } = await improve(pairs('a 6'), fake);

  assert.equal(fake.rounds.length, 3);
  assert.deepEqual(settled.get('f0'), { value: 'a 6', score: 6 });
});

test('a redo that failed the checks leaves the earlier version', async () => {
  const { settled } = await improve(pairs('a 6'), models());

  assert.equal(settled.get('f0')?.value, 'a 6');
});

test('a string without a score waits for the next run', async () => {
  const { settled } = await improve(pairs('a 9', 'none'), models());

  assert.deepEqual([...settled.keys()], ['f0']);
});

test('at the quota, what passed is kept and what was being redone waits', async () => {
  const { settled, limited } = await improve(pairs('a 9', 'a 4'), {
    ...models(),
    redo: async () => {
      throw new ProviderLimitError('spent', false);
    },
  });

  assert.equal(limited, true);
  assert.deepEqual([...settled.keys()], ['f0']);
});
