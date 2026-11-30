import {
  createGatewayRuntime,
  getGraphQLWSOptions,
} from '@graphql-hive/gateway-runtime';
import { composeServices } from '@theguild/federation-composition';
import { parse } from 'graphql';
import { useServer, type Extra } from 'graphql-ws/use/ws';
import type { Plugin } from 'vite';
import { WebSocketServer } from 'ws';

const COOKIES = ['access_token', 'refresh_token', 'aud'] as const;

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

const expires = (token: string) => {
  const { exp } = JSON.parse(
    Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()
  ) as { exp?: number };

  return exp ? `; Expires=${new Date(exp * 1000).toUTCString()}` : '';
};

const session = async ({
  identity,
  key,
  cookie = '',
}: {
  identity: string;
  key: string;
  cookie?: string;
}) => {
  if (/(?:^|;\s*)access_token=/.test(cookie)) {
    return [];
  }

  const response = await fetch(new URL('/internal/sessions', identity), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-key': key },
    body: '{}',
  });
  const tokens = (await response.json()) as Record<
    (typeof COOKIES)[number],
    string
  >;

  return COOKIES.map((name) => {
    return `${name}=${encodeURIComponent(tokens[name])}; Path=/; SameSite=Lax${name === 'aud' ? '' : '; HttpOnly'}${name === 'access_token' ? expires(tokens[name]) : ''}`;
  });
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
            };
          },
          fromSubgraphsToClient: ({ response }) => {
            return {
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
            cookie: request.headers.cookie,
          })
            .then((cookies) => {
              response.setHeader('Set-Cookie', cookies);
              response.setHeader('Content-Type', 'application/json');
              response.end(JSON.stringify({ changed: cookies.length > 0 }));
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
