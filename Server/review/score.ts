import { askForJson } from '@/ai/ask-for-json.js';
import { ProviderLimitError } from '@/ai/provider-limit-error.js';

/** The lowest score a translation passes with, out of 10. */
export const PASS = 9;

export type Pair = { english: string; translation: string };
export type Verdict = { score: number; reason: string };

function system(
  acceptLanguage: string,
  namespace: string,
  prompt = ''
): string {
  const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(
    acceptLanguage
  );

  return [
    `You review translations of the website ki-cl.com from English into ${name} (${acceptLanguage}). Another model wrote them. The site is a front-end engineer's portfolio, with articles about software.`,
    `You get a JSON object of the "${namespace}" namespace: field names, each with its English and its translation. A field's name says where the string appears, for example action_ is a button, label_ a form label and error_ an error message.`,
    'Answer with one JSON object with exactly the same field names, and nothing else. Each value is {"score": a whole number from 1 to 10, "reason": what is wrong and how to fix it, in one English sentence, or "" when nothing is}.',
    'Score 9 or 10 when a native speaker would accept it as it is, even if you would word it differently.',
    'Score 8 when only the style of a sentence could be better.',
    'Score 5 to 7 for a wrong term for the context, a missing detail, a grammar mistake, a wrong character, or a label much longer than its English.',
    'Score 1 to 4 when it says something else than the English, leaves out part of it, is not translated, or is in another language, script or a spoken register.',
    'Judge the meaning first: compare each negation, direction, number and action with the English.',
    'Read every string before you score one. Together they are a page, and the page and the field names say which sense of an English word is meant: on a page about a warehouse, "case" is a box and not a lawsuit. For every noun, ask which sense the page means, and give 5 or less to a translation with another sense, even where the word alone could be translated that way. When most of the page translates a term one way, a string that uses another word for the same thing scores 7 or less.',
    'A label, button or title has to be what an interface in that language says. One that sounds unnatural or reads as a word-for-word fragment scores 7 or less, even when its meaning is clear.',
    'Names of products, people and code stay in English, and so do {{name}} placeholders, $t(key) references, `code`, links and tags. A field ending in _zero, _one, _two, _few, _many or _other is one plural form.',
    prompt && `The translator was also told: ${prompt}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function isVerdict(value: unknown): value is Verdict {
  const { score, reason } = (value ?? {}) as Partial<Verdict>;

  return (
    typeof score === 'number' &&
    score >= 1 &&
    score <= 10 &&
    typeof reason === 'string'
  );
}

/** A second model's score for each translation. A field it left out, or answered in another shape, has none. */
export async function score({
  acceptLanguage,
  models,
  namespace,
  pairs,
  prompt,
}: {
  acceptLanguage: string;
  models: string[];
  namespace: string;
  pairs: Map<string, Pair>;
  prompt?: string;
}): Promise<Map<string, Verdict>> {
  let answer: Record<string, unknown> = {};

  try {
    answer = await askForJson({
      kind: 'review',
      models,
      system: system(acceptLanguage, namespace, prompt),
      user: JSON.stringify(Object.fromEntries(pairs), null, 2),
    });
  } catch (error) {
    if (error instanceof ProviderLimitError) {
      throw error;
    }

    console.warn(
      `${acceptLanguage}/${namespace}: no review: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return new Map(
    [...pairs.keys()].flatMap((field) => {
      const verdict = answer[field];

      return isVerdict(verdict) ? [[field, verdict] as const] : [];
    })
  );
}
