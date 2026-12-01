import mongoose from 'mongoose';

import * as counts from './counts.js';
import * as statuses from './statuses.js';
import * as strings from './strings.js';

const TTL_MS = 60_000;
const CACHED = process.env.NODE_ENV !== 'development';

let syncedAt = 0;
let running: Promise<void> | null = null;
let queued: Promise<void> | null = null;

function run(): Promise<void> {
  syncedAt = Date.now();
  running = strings
    .readChanged()
    .then(counts.reconcile)
    .then(statuses.compute)
    .finally(() => {
      running = null;
    });

  return running;
}

/**
 * Reads what changed since the last read. A read already running may have
 * started before the caller's write, so the caller waits for the next one,
 * which every caller in the meantime shares.
 */
export function refresh(): Promise<void> {
  if (!running) {
    return run();
  }

  queued ??= running
    .catch(() => {
      return undefined;
    })
    .then(() => {
      queued = null;
      return refresh();
    });

  return queued;
}

/** Before each answer: reads at once in development or before the first read, and otherwise starts a read in the background once a minute. */
export async function onRead(): Promise<void> {
  if (!CACHED || !strings.byLanguage.size) {
    return refresh();
  }

  if (
    !running &&
    Date.now() - syncedAt > TTL_MS &&
    mongoose.connection.readyState === mongoose.ConnectionStates.connected
  ) {
    refresh().catch((error: unknown) => {
      console.error('Translations did not reload:', error);
    });
  }
}
