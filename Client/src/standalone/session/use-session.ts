import { useEffect, useState } from 'react';

// API
import { onUnauthenticated } from 'api/client';

// Session
import { exchange, hasSession, type Outcome } from './exchange';

type Stage = 'probe' | Outcome;

function useSession() {
  const [stage, setStage] = useState<Stage>(() => {
    return hasSession() ? 'ready' : 'probe';
  });

  useEffect(() => {
    return onUnauthenticated(async () => {
      const outcome = await exchange();

      if (outcome === 'ready') {
        return true;
      }

      setStage(outcome);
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
        setStage(outcome);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [stage]);

  return stage;
}

export { useSession };
