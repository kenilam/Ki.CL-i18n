import path from 'node:path';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env')
  );
} catch {
  // Cloud Run sets the environment itself.
}

const read = (...names: string[]) => {
  const value = names
    .map((name) => {
      return process.env[name];
    })
    .find(Boolean);

  if (!value) {
    throw new Error(`${names[0]} is not set in .env`);
  }

  return value;
};

// PORT in .env is the standalone page's, so the service has its own; Cloud Run sets only PORT.
export const PORT = Number(read('I18N_SERVER_PORT', 'PORT'));

export const MONGODB_ATLAS_URI = read('MONGODB_ATLAS_URI');

export const MONGODB_DATABASE = read('MONGODB_DATABASE');

export const KICL_CLIENT_KEY = read('KICL_CLIENT_KEY');

// Optional: the key of the i18n at TRANSLATIONS_FROM, which production copies dev's translations from.
export const TRANSLATIONS_FROM_CLIENT_KEY =
  process.env.TRANSLATIONS_FROM_CLIENT_KEY || undefined;
