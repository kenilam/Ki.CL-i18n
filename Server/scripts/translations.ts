/**
 * Repairs to the site's writing, against MONGODB_DATABASE with this service's
 * own database user. Each repo sends its own English (`make words`), and the
 * nightly run fills in what's missing, so none of this is part of a release.
 *
 * Run:
 *   npx tsx Server/scripts/translations.ts drop resume
 *   npx tsx Server/scripts/translations.ts drop resume:headline [accept-language...]
 *   npx tsx Server/scripts/translations.ts translate [accept-language...]
 *   npx tsx Server/scripts/translations.ts copy [accept-language...]
 *   npx tsx Server/scripts/translations.ts review [accept-language...]
 *   npx tsx Server/scripts/translations.ts reuse <namespace>:<field> <namespace>:<field>
 *   npx tsx Server/scripts/translations.ts nest <namespace>:<field> <namespace>:<field>
 *
 * `copy` takes translations from TRANSLATIONS_FROM instead of the model, as
 * production does. `drop` with a field removes that one string's translations
 * and keeps its English, so the next `translate` or `copy` makes it again.
 */
import '@/environment.js';

import mongoose from 'mongoose';

import { connect } from '@/database.js';
import { Translations } from '@/models.js';
import { review } from '@/review/index.js';
import { copy, translate, translatedLocales } from '@/words.js';

import { nest, reuse } from './moved.js';

const USAGE =
  'Usage: translations.ts drop <namespace> | drop <namespace:field> [accept-language...] | translate|copy|review [accept-language...] | reuse|nest <namespace:field> <namespace:field>';

async function localesNamed(tags: string[]) {
  const locales = await translatedLocales();
  const unknown = tags.find((tag) => {
    return !locales.some((locale) => {
      return locale.tag === tag;
    });
  });

  if (unknown) {
    throw new Error(
      `${unknown} is not one of ${locales
        .map((locale) => {
          return locale.tag;
        })
        .join(', ')}.`
    );
  }

  const asked = locales.filter((locale) => {
    return tags.includes(locale.tag);
  });

  return asked.length ? asked : locales;
}

async function run(): Promise<void> {
  const [command = '', target, ...rest] = process.argv.slice(2);
  const tags = [target, ...rest].filter((tag) => {
    return tag !== undefined;
  });

  if (command === 'translate') {
    await connect();

    const { report, failures } = await translate(await localesNamed(tags));

    console.log(report.join('\n') || 'Nothing to translate.');

    if (failures) {
      throw new Error(
        `${failures} string(s) were not translated. Run translate again to retry them.`
      );
    }

    return;
  }

  if (command === 'copy') {
    const from = process.env.TRANSLATIONS_FROM;

    if (!from) {
      throw new Error('Set TRANSLATIONS_FROM to the service to copy from.');
    }

    await connect();
    console.log(
      (await copy(from.replace(/\/$/, ''), await localesNamed(tags))).join(
        '\n'
      ) || 'Nothing to copy.'
    );
    return;
  }

  if (command === 'review') {
    await connect();
    console.log(
      (await review(await localesNamed(tags))).join('\n') ||
        'Nothing to review.'
    );
    return;
  }

  if ((command === 'reuse' || command === 'nest') && target && rest[0]) {
    await connect();
    console.log(await (command === 'reuse' ? reuse : nest)(target, rest[0]));
    return;
  }

  if (command !== 'drop' || !target) {
    throw new Error(USAGE);
  }

  const [namespace, field] = target.split(':');

  await connect();

  if (field) {
    const locales = await localesNamed(rest);
    const { deletedCount: removed } = await Translations.deleteMany({
      'accept-language': {
        $in: locales.map((locale) => {
          return locale.tag;
        }),
      },
      namespace,
      field,
    });

    console.log(
      `Removed ${removed} translation(s) of ${target} (${mongoose.connection.name}).`
    );
    return;
  }

  if (rest.length) {
    throw new Error(USAGE);
  }

  const { deletedCount } = await Translations.deleteMany({
    namespace: target,
  });

  console.log(
    `Removed ${deletedCount} string(s) of ${target} (${mongoose.connection.name}).`
  );
}

run()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => {
    return mongoose.disconnect();
  });
