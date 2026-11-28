import type { ProxyOptions } from 'vite';

/**
 * Where the API and the design system come from, for the dev proxy and the type download. The API is a
 * Ki.CL deployment by default; the design system is the root `.env` gives, so the browser only ever talks to localhost.
 */

type Env = Record<string, string | undefined>;

/** Checked by Ki.CL's proxy. Without it the deployment asks for a password. */
const TOKEN_HEADER = 'x-kicl-client-token';

/** The dev deployment: the default host, and where files kept in the buckets come from, so a page runs locally without Google Cloud credentials. */
const DEV_URL = 'https://dev.ki-cl.com';

const getTargets = (env: Env) => {
  const host = env.KICL_HOST_URL || DEV_URL;

  return {
    api: env.KICL_BACKEND_URL || host,
    design: env.KICL_DESIGN_URL,
    host,
  };
};

/**
 * Why requests to the Ki.CL deployment will be refused, or null. Without a
 * token they get its password page, which shows up in the browser as a
 * failed remote rather than as a missing token.
 */
const getTokenWarning = (env: Env) => {
  const { api, design, host } = getTargets(env);

  return (api === host || design?.startsWith(host)) && !env.KICL_CLIENT_TOKEN
    ? `No KICL_CLIENT_TOKEN in .env, so ${host} will refuse the requests sent there. Add the token you were sent, or set KICL_BACKEND_URL and KICL_DESIGN_URL to services on this machine.`
    : null;
};

const getHeaders = (env: Env): Record<string, string> => {
  return env.KICL_CLIENT_TOKEN ? { [TOKEN_HEADER]: env.KICL_CLIENT_TOKEN } : {};
};

const getProxy = (env: Env): Record<string, ProxyOptions> => {
  const { api, design } = getTargets(env);
  const headers = getHeaders(env);

  const route = (target: string, extra?: ProxyOptions): ProxyOptions => {
    return {
      changeOrigin: true,
      headers,
      secure: true,
      target,
      ...extra,
    };
  };

  return {
    // The gateway: the session, and the graph over HTTP and WebSocket.
    '/api': route(api, { ws: true }),
    ...(design
      ? {
          '/design': route(design, {
            rewrite: (requested) => {
              return requested.replace(/^\/design/, '/client');
            },
          }),
        }
      : {}),
    '/assets/': route(DEV_URL),
  };
};

const getTypeUrls = (env: Env) => {
  const { design } = getTargets(env);

  return {
    design: {
      api: `${design}/client/types.d.ts`,
      zip: `${design}/client/types.zip`,
    },
  };
};

export { getHeaders, getProxy, getTokenWarning, getTypeUrls };
