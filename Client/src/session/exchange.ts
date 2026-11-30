type Outcome = 'ready' | 'failed';

const hasSession = () => {
  return /(?:^|;\s*)aud=(anon|user)(?:;|$)/.test(document.cookie);
};

async function exchange(): Promise<Outcome> {
  try {
    const response = await fetch('/api/session', {
      credentials: 'include',
      method: 'POST',
    });

    return response.ok && hasSession() ? 'ready' : 'failed';
  } catch (error) {
    console.error('Session: bootstrap failed', error);
    return 'failed';
  }
}

export { exchange, hasSession };
export type { Outcome };
