# Ki.CL-i18n

The languages of [ki-cl.com](https://ki-cl.com): a GraphQL subgraph that keeps every translation of the site, and a federated language switcher and [i18next](https://www.i18next.com) backend.

## What it does

- Keeps the languages the site is translated into, and every string in each of them.
- Takes each repo's English when that repo deploys, or when it runs `make words` locally. On dev it translates what's new with a model chain (Gemini, then OpenAI, then Groq); production copies dev's translations and never translates itself.
- Has a second model review each new translation on dev at night. One that scores too low is made again with the reviewer's reason, at most twice, and the best version replaces it, on dev and then in production.
- Answers `i18nTranslations` in the first live language the visitor's `Accept-Language` asks for, with English only for a string still waiting for its translation, and streams each language's state on `i18nAcceptLanguagesUpdated`.
- Serves the `i18n` remote: `LanguageSelect`, and a `backend` a page plugs into its own i18next.

## Using it in a page

```tsx
import i18next from 'i18next';
import { backend, LanguageSelect } from 'i18n';

i18next.use(backend).init({
  backend: {
    fallback: async (_language, namespace) => bundledEnglish[namespace],
  },
});

<LanguageSelect />;
```

The page owns its i18next setup and its English fallback. `LanguageSelect` shows and changes the page's language unless it's given a `value` and an `onValueChange`.

## Running it

```bash
make start   # first run: copies .env.template to .env and stops; fill in every value, then run it again
make run.server   # the service on I18N_SERVER_PORT
```

`make start` runs the page on `PORT` once `.env` is filled in. `.env.template` lists every name, and `CLAUDE.md` says what each one is.

## Release

A merge into `develop` runs `cloudbuild.yaml` on the `ki-cl-i18n-develop` trigger, which deploys `ki-cl-i18n-dev`. The Release workflow fast-forwards `main` to `develop`, and `ki-cl-i18n-main` deploys `ki-cl-i18n`. Each build sends its English (`Words`), then deploys. Its own words go to itself, at `_I18N_URL` like any other repo's.

The `Words` step runs `scripts/words.mjs`, which sends `Client/src/locales` to Ki.CL-i18n before the deploy. Dev's Ki.CL-i18n translates what's new at once, and production's copies dev's translations, so a change reaches dev first. A failed send doesn't stop the deploy, and the nightly run fills in what's missing. Locally, `make words` sends the same files to `KICL_I18N_URL` in `.env`, and `make words.prune` removes keys a release after the code stops reading them.

## License

MIT
