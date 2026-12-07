import {
  createGatewayRuntime,
  getGraphQLWSOptions,
} from '@graphql-hive/gateway-runtime';
import { composeServices } from '@theguild/federation-composition';
import { parse } from 'graphql';
import { useServer, type Extra } from 'graphql-ws/use/ws';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import type { Plugin } from 'vite';
import { WebSocketServer } from 'ws';

type Keys = ReturnType<typeof createRemoteJWKSet>;

/** Each service the page composes, by name, at its own root. */
type Services = { identity: string } & Record<string, string>;

const schema = async ({
  name,
  root,
  key,
}: {
  name: string;
  root: string;
  key: string;
}) => {
  const url = new URL('/api', root);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-key': key },
    body: JSON.stringify({ query: '{ _service { sdl } }' }),
  });
  const { data } = (await response.json()) as {
    data: { _service: { sdl: string } };
  };

  return { name, url: url.href, typeDefs: parse(data._service.sdl) };
};

const supergraph = async ({
  services,
  key,
}: {
  services: Services;
  key: string;
}) => {
  const result = composeServices(
    await Promise.all(
      Object.entries(services).map(([name, root]) => {
        return schema({ name, root, key });
      })
    )
  );

  if (result.errors) {
    throw new Error(
      result.errors
        .map(({ message }) => {
          return message;
        })
        .join('\n')
    );
  }

  return result.supergraphSdl;
};

const live = async ({ keys, cookie = '' }: { keys: Keys; cookie?: string }) => {
  const token = /(?:^|;\s*)access_token=([^;]*)/.exec(cookie)?.[1];

  if (!token) {
    return undefined;
  }

  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ['EdDSA'],
      typ: 'at+jwt',
      requiredClaims: ['sub', 'iat', 'exp'],
    });

    return payload.sub;
  } catch (error) {
    if (
      error instanceof errors.JWKSTimeout ||
      !(error instanceof errors.JOSEError)
    ) {
      throw error;
    }

    return undefined;
  }
};

const post = async ({
  identity,
  key,
  path,
  body,
  cookie,
  forwarded,
}: {
  identity: string;
  key: string;
  path: string;
  body: Record<string, string>;
  cookie?: string;
  forwarded: string;
}) => {
  const response = await fetch(new URL(path, identity), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-client-key': key,
      forwarded,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(`Identity answered ${response.status} to ${path}.`);
  }

  return response;
};

const session = async ({
  identity,
  key,
  keys,
  cookie,
  forwarded,
}: {
  identity: string;
  key: string;
  keys: Keys;
  cookie?: string;
  forwarded: string;
}) => {
  const sub = await live({ keys, cookie });
  const browser = { identity, key, cookie, forwarded };
  const repaired = await post({
    ...browser,
    path: '/internal/sessions',
    body: sub ? { sub } : {},
  });
  const { needed, ended } = (await repaired.json()) as {
    needed: boolean;
    ended: boolean;
  };

  if (!needed) {
    return { ended, cookies: repaired.headers.getSetCookie() };
  }

  const issued = await post({
    ...browser,
    path: '/internal/sessions/new',
    body: {},
  });

  return { ended, cookies: issued.headers.getSetCookie() };
};

const api = ({
  services,
  key,
}: {
  services: Services;
  key: string;
}): Plugin => {
  return {
    name: 'api',
    apply: 'serve',
    configureServer(server) {
      const keys = createRemoteJWKSet(
        new URL('/.well-known/jwks.json', services.identity),
        { headers: { 'x-client-key': key } }
      );
      const runtime = createGatewayRuntime({
        graphqlEndpoint: '/api',
        landingPage: false,
        graphiql: false,
        pollingInterval: 30_000,
        supergraph: () => {
          return supergraph({ services, key });
        },
        transportEntries: {
          '*.http': {
            headers: [['x-client-key', key]],
            options: {
              subscriptions: {
                kind: 'ws',
                headers: [['x-client-key', key]],
                options: {
                  connectionParams: { cookie: '{context.upgrade.cookie}' },
                },
              },
            },
          },
        },
        propagateHeaders: {
          fromClientToSubgraphs: ({ request }) => {
            return {
              cookie: request.headers.get('cookie') ?? undefined,
              'accept-language':
                request.headers.get('accept-language') ?? undefined,
              forwarded: `proto=${new URL(request.url).protocol.slice(0, -1)}`,
            };
          },
          fromSubgraphsToClient: ({ response, subgraphName }) => {
            return {
              'set-cookie':
                subgraphName === 'identity'
                  ? response.headers.getSetCookie()
                  : undefined,
              'content-language':
                response.headers.get('content-language') ?? undefined,
            };
          },
        },
      });
      const sockets = new WebSocketServer({ noServer: true });

      useServer(
        getGraphQLWSOptions<Record<string, unknown>, Extra>(
          runtime,
          (context) => {
            return {
              req: context.extra.request,
              socket: context.extra.socket,
              upgrade: { cookie: context.extra.request.headers.cookie },
            };
          }
        ),
        sockets
      );

      server.httpServer?.on('upgrade', (request, socket, head) => {
        if (
          new URL(request.url ?? '/', 'http://localhost').pathname !== '/api'
        ) {
          return;
        }

        sockets.handleUpgrade(request, socket, head, (client) => {
          sockets.emit('connection', client, request);
        });
      });

      server.middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost');

        if (pathname === '/api/session' && request.method === 'POST') {
          session({
            identity: services.identity,
            key,
            keys,
            cookie: request.headers.cookie,
            forwarded: `proto=${'encrypted' in request.socket ? 'https' : 'http'}`,
          })
            .then(({ ended, cookies }) => {
              response.setHeader('Set-Cookie', cookies);
              response.setHeader('Content-Type', 'application/json');
              response.end(JSON.stringify({ ended }));
            })
            .catch(next);
          return;
        }

        if (pathname !== '/api') {
          next();
          return;
        }

        void runtime(request, response);
      });

      void runtime.fetch('http://localhost/api', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: '{ __typename }' }),
      });
    },
  };
};

export { api };
