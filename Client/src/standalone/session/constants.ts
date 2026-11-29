const ACTION = 'exchange-token';

const TOKEN_HEADER = 'x-turnstile-token';

const SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

const SITE_KEY = import.meta.env.TURNSTILE_SITE_KEY as string | undefined;

export { ACTION, SCRIPT_SRC, SITE_KEY, TOKEN_HEADER };
