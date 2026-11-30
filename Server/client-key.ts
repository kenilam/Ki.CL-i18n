import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

import type { RequestHandler } from 'express';

import * as environment from './environment.js';

export const HEADER = 'x-client-key';

const expected = Buffer.from(environment.KICL_CLIENT_KEY);

export function matches(request: IncomingMessage): boolean {
  const given = Buffer.from(String(request.headers[HEADER] ?? ''));

  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const check: RequestHandler = (request, response, next) => {
  if (matches(request)) {
    next();

    return;
  }

  response
    .status(401)
    .set('Cache-Control', 'no-store')
    .json({ error: 'Unauthorized' });
};
