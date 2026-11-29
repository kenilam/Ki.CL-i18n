import { TOKEN_HEADER } from './constants';

type Outcome = 'ready' | 'rejected' | 'failed';

const hasSession = () => {
  return /(?:^|;\s*)aud=(anon|user)(?:;|$)/.test(document.cookie);
};

async function exchange(token: string | null = null): Promise<Outcome> {
  try {
    const response = await fetch('/api/session', {
      credentials: 'include',
      headers: token ? { [TOKEN_HEADER]: token } : {},
      method: 'POST',
    });

    if (response.ok) {
      return hasSession() ? 'ready' : 'failed';
    }

    const body = (await response.json().catch(() => {
      return null;
    })) as { code?: string } | null;

    return body?.code === 'CAPTCHA_REQUIRED' ? 'rejected' : 'failed';
  } catch (error) {
    console.error('Session: bootstrap failed', error);
    return 'failed';
  }
}

export { exchange, hasSession };
export type { Outcome };
