import { Translations } from '@/models.js';
import * as strings from './strings.js';

type Count = {
  _id: { acceptLanguage: string; namespace: string };
  count: number;
};

// A deleted row leaves nothing for a read of changed rows to find, so a namespace whose count differs from the database's is read again whole.
export async function reconcile(): Promise<void> {
  const counts = await Translations.aggregate<Count>([
    { $sort: { 'accept-language': 1, namespace: 1 } },
    {
      $group: {
        _id: { acceptLanguage: '$accept-language', namespace: '$namespace' },
        count: { $sum: 1 },
      },
    },
  ]);
  const stored = new Set(
    counts.map(({ _id }) => {
      return `${_id.acceptLanguage}:${_id.namespace}`;
    })
  );

  for (const [acceptLanguage, namespaces] of strings.byLanguage) {
    for (const namespace of namespaces.keys()) {
      if (!stored.has(`${acceptLanguage}:${namespace}`)) {
        namespaces.delete(namespace);
      }
    }
  }

  for (const { _id, count } of counts) {
    if (
      strings.byLanguage.get(_id.acceptLanguage)?.get(_id.namespace)?.size ===
      count
    ) {
      continue;
    }

    const rows = await Translations.find(
      { 'accept-language': _id.acceptLanguage, namespace: _id.namespace },
      '-_id field value'
    ).lean();

    strings.namespacesIn(_id.acceptLanguage).set(
      _id.namespace,
      new Map(
        rows.map(({ field, value }) => {
          return [field, value];
        })
      )
    );
  }
}
