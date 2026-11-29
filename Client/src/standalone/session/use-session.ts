import { useEffect, useState } from 'react';

// API
import { onUnauthenticated } from 'api/client';

// Constants
import { SITE_KEY } from './constants';

// Session
import { exchange, hasSession, type Outcome } from './exchange';

// Hooks
import { useTurnstile } from './use-turnstile';

type Stage = 'probe' | 'challenge' | Outcome;

const PROBED: Record<Outcome, Stage> = {
  ready: 'ready',
  rejected: SITE_KEY ? 'challenge' : 'failed',
  failed: 'failed',
};

function useSession() {
  const [stage, setStage] = useState<Stage>(() => {
    return hasSession() ? 'ready' : 'probe';
  });
  const turnstile = useTurnstile(stage === 'challenge' ? SITE_KEY : undefined);
  const { token } = turnstile;

  useEffect(() => {
    return onUnauthenticated(async () => {
      const outcome = await exchange();

      if (outcome === 'ready') {
        return true;
      }

      setStage(PROBED[outcome]);
      return false;
    });
  }, []);

  useEffect(() => {
    if (stage !== 'probe') {
      return;
    }

    let cancelled = false;

    void exchange().then((outcome) => {
      if (!cancelled) {
        setStage(PROBED[outcome]);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [stage]);

  useEffect(() => {
    if (stage !== 'challenge' || !token) {
      return;
    }

    let cancelled = false;

    void exchange(token).then((outcome) => {
      if (!cancelled) {
        setStage(outcome === 'ready' ? 'ready' : 'failed');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [stage, token]);

  return {
    container: turnstile.container,
    interactive: turnstile.interactive,
    stage: turnstile.failed ? 'failed' : stage,
  };
}

export { useSession };
