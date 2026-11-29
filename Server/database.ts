import mongoose from 'mongoose';

import * as environment from '@/environment.js';

export async function connect(): Promise<void> {
  await mongoose.connect(environment.MONGODB_ATLAS_URI, {
    dbName: environment.MONGODB_DATABASE,
    retryWrites: true,
    w: 'majority',
  });
}
