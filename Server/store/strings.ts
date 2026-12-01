import { Translations } from '@/models.js';

type Fields = Map<string, string>;

/** Every string, by language, namespace and field. */
export const byLanguage = new Map<string, Map<string, Fields>>();

// A row is stamped by its writer's clock when the write is sent, so it can commit after a read that started later. Each read goes this far back before the previous one.
const OVERLAP_MS = 60_000;

let previous: Date | undefined;

export function namespacesIn(acceptLanguage: string): Map<string, Fields> {
  const namespaces =
    byLanguage.get(acceptLanguage) ?? new Map<string, Fields>();

  byLanguage.set(acceptLanguage, namespaces);
  return namespaces;
}

export async function readChanged(): Promise<void> {
  const started = new Date();
  // Row by row from the cursor, so a full read never holds every decoded row at once.
  const rows = Translations.find(
    previous
      ? { updatedAt: { $gt: new Date(previous.getTime() - OVERLAP_MS) } }
      : {},
    '-_id accept-language namespace field value'
  )
    .lean()
    .cursor({ batchSize: 1_000 });

  for await (const row of rows) {
    const namespaces = namespacesIn(row['accept-language']);

    namespaces.set(
      row.namespace,
      (namespaces.get(row.namespace) ?? new Map()).set(row.field, row.value)
    );
  }

  previous = started;
}
