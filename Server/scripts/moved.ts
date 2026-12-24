import { SOURCE } from '@/language.js';
import { Translations } from '@/models.js';
import { hashOf, isModels, updateTo } from '@/review/written.js';
import * as words from '@/words.js';

import * as plurals from './plurals.js';

type Key = { namespace: string; field: string };

const keyOf = (text: string): Key => {
  const [namespace, field] = text.split(':');

  if (!namespace || !field) {
    throw new Error(`${text} is not <namespace>:<field>.`);
  }

  return { namespace, field };
};

/**
 * For a string that moved to a new key: its translations, copied to the new
 * key in every language. Only a translation made from the new key's English is
 * copied, so one of older English stays behind for the model to redo.
 */
export async function reuse(from: string, to: string): Promise<string> {
  const target = keyOf(to);
  const forms =
    (await words.englishOf([target.namespace])).get(target.namespace) ??
    new Map<string, string>();

  if (plurals.baseOf({ english: forms, field: target.field })) {
    const copied = await plurals.reuse({
      english: forms,
      from: keyOf(from),
      to: target,
    });

    return `${from} to ${to}, every form: ${copied} copied.`;
  }

  const english = await Translations.findOne(
    { 'accept-language': SOURCE, ...target },
    'value'
  ).lean();

  if (!english) {
    throw new Error(`${to} has no English yet. Send it with make words first.`);
  }

  const rows = await Translations.find(
    {
      'accept-language': { $ne: SOURCE },
      ...keyOf(from),
      source: english.value,
    },
    'accept-language value source written reviewedAt'
  ).lean();

  if (rows.length) {
    await Translations.bulkWrite(
      rows.map((row) => {
        return {
          updateOne: {
            filter: { 'accept-language': row['accept-language'], ...target },
            update: updateTo(row),
            upsert: true,
          },
        };
      })
    );
  }

  return `${from} to ${to}: ${rows.length} copied.`;
}

/**
 * For a string that moved to a new key while other strings nest it: each
 * `$t(<from>)` written into a stored string, and into the English it was made
 * from, now names the new key. Done before the repo sends its new English, the
 * translations still match it, so none goes back to the model.
 */
export async function nest(from: string, to: string): Promise<string> {
  keyOf(from);
  keyOf(to);

  const before = `$t(${from})`;
  const after = `$t(${to})`;
  const rows = await Translations.find(
    { value: { $regex: before.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') } },
    'value source written'
  ).lean();

  if (rows.length) {
    await Translations.bulkWrite(
      rows.map((row) => {
        const value = row.value.replaceAll(before, after);

        return {
          updateOne: {
            filter: { _id: row._id },
            update: {
              $set: {
                value,
                ...(isModels(row) && { written: hashOf(value) }),
                ...(row.source && {
                  source: row.source.replaceAll(before, after),
                }),
              },
            },
          },
        };
      })
    );
  }

  return `${before} to ${after}: ${rows.length} rewritten.`;
}
