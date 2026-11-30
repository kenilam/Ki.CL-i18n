import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.resolve(root, '../.env');

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const read = (name: string) => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is not set in .env`);
  }

  return value;
};

const folder = path.resolve(root, '@mf-types');
const headers = { 'x-client-key': read('KICL_CLIENT_KEY') };
const UNITS = {
  api: { root: read('KICL_API_URL'), file: 'types' },
  design: { root: read('KICL_DESIGN_URL'), file: 'types' },
};

for (const [alias, unit] of Object.entries(UNITS)) {
  const urls = {
    zip: `${unit.root}/client/${unit.file}.zip`,
    api: `${unit.root}/client/${unit.file}.d.ts`,
  };
  const [zip, api] = await Promise.all(
    [urls.zip, urls.api].map((url) => {
      return fetch(url, { headers });
    })
  );

  if (!zip.ok) {
    console.warn(`Types for ${alias}: ${zip.status} from ${urls.zip}`);
    process.exitCode = 1;

    continue;
  }

  const archive = path.join(tmpdir(), `kicl-i18n-${alias}.zip`);
  const target = path.join(folder, alias);

  writeFileSync(archive, Buffer.from(await zip.arrayBuffer()));
  rmSync(target, { force: true, recursive: true });
  mkdirSync(target, { recursive: true });
  execFileSync('unzip', ['-q', '-o', archive, '-d', target]);

  if (api.ok) {
    writeFileSync(
      path.join(folder, `${alias}/apis.d.ts`),
      (await api.text()).replaceAll('REMOTE_ALIAS_IDENTIFIER', alias)
    );
  }

  console.log(`Types for ${alias} from ${urls.zip}`);
}
