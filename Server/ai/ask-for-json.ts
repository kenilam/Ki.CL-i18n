import { runProviderFailover } from '@/ai/failover.js';
import { chatGemini, isGeminiTextConfigured } from '@/ai/text/gemini.js';
import {
  chatGroq,
  isGroqTextConfigured,
  resolveGroqTextModel,
} from '@/ai/text/groq.js';
import { chatOpenAi, isOpenAiTextConfigured } from '@/ai/text/openai.js';
import type { TextChatOptions } from '@/ai/types.js';

// gpt-4o-mini's most. Gemini and Groq allow 65,536, and Groq adds its reasoning headroom to what it's asked for.
const OPENAI_MAX_TOKENS = 16_384;

function parse(reply: string): Record<string, unknown> {
  const json = reply.replace(/^```(?:json)?\s*|\s*```$/g, '');
  const parsed: unknown = JSON.parse(json);

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('The model did not answer with a JSON object.');
  }

  return parsed as Record<string, unknown>;
}

/**
 * Asks the Gemini models in order for one JSON object. A translation goes on to
 * OpenAI and Groq when none answers. A review doesn't: only models that passed
 * `review-check` may send a translation back, and one that isn't reviewed
 * today is reviewed tomorrow.
 */
export async function askForJson({
  kind,
  models,
  system,
  user,
}: {
  kind: 'review' | 'translation';
  models: string[];
  system: string;
  user: string;
}): Promise<Record<string, unknown>> {
  const options: TextChatOptions = {
    system,
    user,
    maxTokens: 60_000,
    temperature: 0.2,
  };

  const reply = await runProviderFailover(
    [
      ...models.map((model) => {
        return {
          name: `gemini:${model}`,
          isConfigured: isGeminiTextConfigured,
          run: () => {
            return chatGemini({ ...options, model });
          },
        };
      }),
      {
        name: 'openai:gpt-4o-mini',
        isConfigured: () => {
          return kind === 'translation' && isOpenAiTextConfigured();
        },
        run: () => {
          return chatOpenAi({ ...options, maxTokens: OPENAI_MAX_TOKENS });
        },
      },
      {
        name: `groq:${resolveGroqTextModel()}`,
        isConfigured: () => {
          return kind === 'translation' && isGroqTextConfigured();
        },
        run: () => {
          return chatGroq(options);
        },
      },
    ],
    kind
  );

  return parse(reply);
}
