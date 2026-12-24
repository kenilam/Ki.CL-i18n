import {
  isCreditExhaustedError,
  ProviderLimitError,
} from '@/ai/provider-limit-error.js';

export type ProviderAttempt<T> = {
  name: string;
  isConfigured: () => boolean;
  run: () => Promise<T>;
};

/**
 * How long one call may take before it counts as hung. Without this a
 * provider that accepts the request and never answers holds the whole turn
 * open - the platform's own fetch limits are minutes long. A timeout moves
 * straight to the next provider: one that hung once tends to hang again.
 */
const TIMEOUT_MS = {
  description: 30_000,
  translation: 300_000,
  review: 300_000,
  vision: 45_000,
  image: 90_000,
  chords: 120_000,
  arrangement: 60_000,
  video: 240_000,
} as const;

class ProviderTimeoutError extends Error {}

export class UnusableReplyError extends Error {}

/**
 * Stops waiting on `promise` after `ms`. The request itself is not cancelled,
 * since the providers do not take a signal; its answer is ignored if it comes.
 */
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  provider: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      return reject(
        new ProviderTimeoutError(
          `${provider} did not answer within ${ms / 1000}s`
        )
      );
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    return clearTimeout(timer);
  });
}

/** Transient / network-style failures before moving to the next agent. */
const DEFAULT_MAX_RETRIES = 3;
/** Rate-limit (retryable) - one short retry, then next agent’s quota. */
const RATE_LIMIT_MAX_RETRIES = 2;
/** The longest a per-minute limit takes to refill. */
const RATE_LIMIT_WINDOW_MS = 65_000;

/** Skip agents that already hit non-retryable budget this process. */
const exhaustedUntilMs = new Map<string, number>();
const BUDGET_COOLDOWN_MS = 30 * 60 * 1000;

/**
 * How long a spent account is left alone.
 *
 * Long, because nothing this process does can end it - an empty balance lifts
 * when someone tops it up, not when a timer expires. Half an hour is the right
 * patience for a refilling quota and the wrong patience for this.
 */
const CREDIT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function markProviderExhausted(provider: string, untilMs?: number): void {
  exhaustedUntilMs.set(provider, untilMs ?? Date.now() + BUDGET_COOLDOWN_MS);
}

export function isProviderCoolingDown(provider: string): boolean {
  const until = exhaustedUntilMs.get(provider);
  if (until == null) {
    return false;
  }
  if (Date.now() >= until) {
    exhaustedUntilMs.delete(provider);
    return false;
  }
  return true;
}

/** True if at least one configured provider is not in budget cooldown. */
export function anyProviderAvailable(
  providers: Pick<ProviderAttempt<unknown>, 'name' | 'isConfigured'>[]
): boolean {
  return providers.some((provider) => {
    return provider.isConfigured() && !isProviderCoolingDown(provider.name);
  });
}

/** How long until the first of these providers can be tried again. */
function soonestRetryMs(
  providers: Pick<ProviderAttempt<unknown>, 'name'>[]
): number {
  return Math.min(
    ...providers.map((provider) => {
      return (exhaustedUntilMs.get(provider.name) ?? 0) - Date.now();
    })
  );
}

/** Parse "Please retry in 48.4s" and "try again in 1m12.5s" style hints when present. */
function retryAfterMsFromMessage(message: string): number | null {
  const match = message.match(
    /(?:retry|try again) in\s+(?:(\d+)m)?(\d+(?:\.\d+)?)\s*s/i
  );
  if (!match) {
    return null;
  }
  const seconds = Number(match[1] ?? 0) * 60 + Number(match[2]);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  return Math.ceil(seconds * 1000) + 1000;
}

async function withRetries<T>(
  provider: string,
  run: () => Promise<T>,
  timeoutMs: number
): Promise<T> {
  let lastError: Error | null = null;
  let attempt = 0;

  while (attempt < DEFAULT_MAX_RETRIES) {
    attempt += 1;
    try {
      return await withTimeout(run(), timeoutMs, provider);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (
        lastError instanceof ProviderTimeoutError ||
        lastError instanceof UnusableReplyError
      ) {
        throw lastError;
      }

      if (lastError.message.toLowerCase().includes('content_policy')) {
        throw lastError;
      }

      if (lastError instanceof ProviderLimitError) {
        if (!lastError.retryable) {
          if (isCreditExhaustedError(lastError.message)) {
            console.warn(
              `[AI] "${provider}" is out of credit; standing down for ` +
                `${CREDIT_COOLDOWN_MS / 3_600_000}h`
            );
            markProviderExhausted(provider, Date.now() + CREDIT_COOLDOWN_MS);
            throw lastError;
          }

          const retryAfter = retryAfterMsFromMessage(lastError.message);
          markProviderExhausted(
            provider,
            retryAfter != null
              ? Date.now() + Math.max(retryAfter, BUDGET_COOLDOWN_MS)
              : undefined
          );
          throw lastError;
        }

        // Retryable rate limit: brief wait, then leave this agent’s quota.
        if (attempt >= RATE_LIMIT_MAX_RETRIES) {
          const retryAfter = retryAfterMsFromMessage(lastError.message);
          if (retryAfter != null && retryAfter <= RATE_LIMIT_WINDOW_MS) {
            markProviderExhausted(provider, Date.now() + retryAfter);
          }
          throw lastError;
        }

        const retryAfter = retryAfterMsFromMessage(lastError.message);
        const delayMs =
          retryAfter != null && retryAfter <= 10_000
            ? retryAfter
            : 2 ** (attempt - 1) * 1000;
        console.warn(
          `[AI] "${provider}" rate-limited; retry ${attempt}/${RATE_LIMIT_MAX_RETRIES} in ${delayMs}ms`
        );
        await new Promise((resolve) => {
          setTimeout(resolve, delayMs);
        });
        continue;
      }

      if (attempt < DEFAULT_MAX_RETRIES) {
        const delayMs = 2 ** (attempt - 1) * 1000;
        console.warn(
          `[AI] "${provider}" failed (${lastError.message}); ` +
            `retry ${attempt}/${DEFAULT_MAX_RETRIES} in ${delayMs}ms`
        );
        await new Promise((resolve) => {
          setTimeout(resolve, delayMs);
        });
        continue;
      }
    }
  }

  throw lastError ?? new Error(`${provider} failed`);
}

/**
 * Walk the agent pipeline in order. Each agent gets its own retries;
 * limit/budget errors move on so later agents can use their quotas.
 * EXHAUSTED only if every attempt is a non-retryable limit error.
 */
export async function runProviderFailover<T>(
  providers: ProviderAttempt<T>[],
  kind: keyof typeof TIMEOUT_MS
): Promise<T> {
  const configured = providers.filter((provider) => {
    return provider.isConfigured();
  });
  if (configured.length === 0) {
    throw new Error(`No ${kind} providers configured`);
  }

  const available = configured.filter((provider) => {
    if (!isProviderCoolingDown(provider.name)) {
      return true;
    }
    console.warn(`[AI] ${kind} skipping "${provider.name}" (budget cooldown)`);
    return false;
  });

  if (available.length === 0) {
    throw new ProviderLimitError(
      `All ${kind} providers exhausted quota`,
      soonestRetryMs(configured) <= RATE_LIMIT_WINDOW_MS,
      configured
        .map((provider) => {
          return provider.name;
        })
        .join('|'),
      // Nothing was attempted, so nothing is known about why. Treat it as the
      // recoverable case: a cooldown is what put us here, and cooldowns end.
      false
    );
  }

  console.log(
    `[AI] ${kind} pipeline: ${available
      .map((p) => {
        return p.name;
      })
      .join(' → ')}`
  );

  const errors: Error[] = [];

  for (const provider of available) {
    console.log(`[AI] ${kind} trying "${provider.name}"…`);
    try {
      const result = await withRetries(
        provider.name,
        provider.run,
        TIMEOUT_MS[kind]
      );
      console.log(`[AI] ${kind} using "${provider.name}"`);
      return result;
    } catch (error) {
      const next = error instanceof Error ? error : new Error(String(error));
      errors.push(next);
      console.warn(
        `[AI] ${kind} agent "${provider.name}" failed → next: ${next.message}`
      );
    }
  }

  const allBudget = errors.every((error) => {
    return error instanceof ProviderLimitError && !error.retryable;
  });
  if (allBudget) {
    /*
     * Only "needs billing" if every one of them does. A single provider whose
     * allowance refills tomorrow is enough for the wait to be worth it, and
     * saying otherwise would send someone to a billing page they do not need.
     */
    const everyOneNeedsBilling = errors.every((error) => {
      return error instanceof ProviderLimitError && error.needsBilling;
    });

    throw new ProviderLimitError(
      `All ${kind} providers exhausted quota`,
      false,
      available
        .map((provider) => {
          return provider.name;
        })
        .join('|'),
      everyOneNeedsBilling
    );
  }

  const refilling = errors.find((error) => {
    return error instanceof ProviderLimitError && error.retryable;
  });

  throw (
    refilling ??
    errors[errors.length - 1] ??
    new Error(`${kind} generation failed`)
  );
}
