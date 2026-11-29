import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  defineConfig,
  loadEnv,
  type ProxyOptions,
  type ServerOptions,
} from 'vite';
import react from '@vitejs/plugin-react';
import { federation } from '@module-federation/vite';
import { compression } from 'vite-plugin-compression2';

import { api } from './src/standalone/api';
import { UNITS } from './src/standalone/units';

const root = path.dirname(fileURLToPath(import.meta.url));
const envDir = path.resolve(root, '..');

const route = (
  address: string,
  target: string,
  to = ''
): Record<string, ProxyOptions> => {
  return {
    [address]: {
      changeOrigin: true,
      target,
      ws: true,
      rewrite: (requested) => {
        return `${to}${requested.slice(address.length)}`;
      },
    },
  };
};

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, envDir, '');
  const read = (name: string) => {
    const value = env[name];

    if (!value) {
      throw new Error(`${name} is not set in .env`);
    }

    return value;
  };
  const apiUrl = env.KICL_API_URL;
  // The dev server's values are read only when it serves, so a build runs without them, as in CI and the image.
  const serve = command === 'serve';
  const server = (): ServerOptions => {
    const service = read(UNITS.i18n.env);

    return {
      port: Number(read('PORT')),
      strictPort: true,
      proxy: {
        ...route('/api/client', read(UNITS.api.env), '/client'),
        ...(apiUrl ? route('/api', apiUrl) : {}),
        ...route(UNITS.i18n.address, service),
        ...route(UNITS.design.address, read(UNITS.design.env)),
        ...route('/assets', read('KICL_CORE_URL'), '/assets'),
      },
    };
  };

  return {
    base: './',
    define: {
      'import.meta.env.TURNSTILE_SITE_KEY': JSON.stringify(
        apiUrl ? read('TURNSTILE_SITE_KEY') : ''
      ),
    },
    envDir,
    plugins: [
      // A .gz and a .br beside each built file, which the server sends as they are.
      compression({ algorithms: ['gzip', 'brotliCompress'] }),
      serve && !apiUrl ? api(read('REGISTRY')) : null,
      react(),
      federation({
        name: 'i18n',
        moduleParseIdleTimeout: 60,
        filename: 'remoteEntry.js',
        // The views' CSS ships with the remote, so Ki.CL gets it too.
        bundleAllCSS: true,
        runtimePlugins: serve
          ? [path.resolve(root, 'src/standalone/remotes.ts')]
          : [],
        // A consumer plugs in `backend` and places `LanguageSelect`: `import { LanguageSelect } from 'i18n'`.
        exposes: {
          '.': './src/index.ts',
        },
        // Where the standalone page mounts them; inside Ki.CL, Ki.CL points them at its own addresses.
        remotes: {
          api: {
            type: 'module',
            name: 'api',
            entry: '/api/client/remoteEntry.js',
          },
          design: {
            type: 'module',
            name: 'design',
            entry: '/design/client/remoteEntry.js',
          },
        },
        // The singletons Ki.CL shares that this module uses, at Ki.CL's versions.
        shared: {
          react: { singleton: true, requiredVersion: '^19.0.0' },
          'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
          'react-router-dom': { singleton: true, requiredVersion: '^7.0.0' },
          // The switcher subscribes through the consumer's client.
          '@apollo/client': { singleton: true, requiredVersion: '^4.0.0' },
          // Ki.CL's instance holds the translations, read from the database.
          i18next: { singleton: true, requiredVersion: '^26.0.0' },
          'react-i18next': { singleton: true, requiredVersion: '^17.0.0' },
        },
        dts: {
          // `scripts/types.ts` downloads them.
          consumeTypes: false,
          generateTypes: { compileInChildProcess: true },
        },
        dev: {
          disableDynamicRemoteTypeHints: true,
        },
      }),
    ],
    resolve: {
      // The remote's own name, so the types Ki.CL downloads keep paths it can resolve.
      alias: [
        { find: /^i18n\//, replacement: `${path.resolve(root, 'src')}/` },
      ],
    },
    server: serve ? server() : {},
    build: {
      modulePreload: false,
      outDir: 'dist',
      target: 'esnext',
    },
  };
});
