# CLAUDE.md

Ki.CL-i18n owns everything about the site's languages: a GraphQL subgraph behind [Ki.CL-api](https://github.com/kenilam/Ki.CL-api), and the `i18n` remote, with the language switcher and the i18next backend. The rules in `Ki.CL/CLAUDE.md` apply here too. The design is under "Languages" in `federation-plan.md` at the root of the workspace.

## Commands

```bash
make start            # first run: copies .env.template to .env and stops for you to fill it in; then installs and runs the page
make run              # the page on PORT, with this service (`yarn serve`) and the remote's watch build (`yarn build:watch`)
make run.server       # the service on I18N_SERVER_PORT
make words           # this repo's English to KICL_I18N_URL, as the deploy sends it; words.prune a release later
make translations.translate LANGUAGES="fr ja"          # translate what's missing; copy does the same from TRANSLATIONS_FROM, drop NAMESPACE= removes one
make translations.review LANGUAGES="fr ja"             # the second model's review the nightly run does, now
make translations.drop NAMESPACE=ns FIELD=field LANGUAGES="ru"   # one string's translations, for the next translate or copy to make again
make translations.reuse FROM=ns:field TO=ns:field     # a string moved to a new key: copy its translations made from the same English; nest rewrites the strings that nest it
make locales.list     # also locales.add TAG= PROMPT= and locales.remove TAG=
make review.check      # score the reviewer on translations known to be good and bad, before changing its model or its instructions; MODELS= names others
make test             # the review's rules, without a model
make typecheck
make lint
```

## Environment

Every value that changes between machines or deployments comes from `.env`, and `.env.template` lists the names, each to be filled in or, where it's optional below, left empty. The dev server and the build (`Client/vite.config.ts`), the service and its scripts (`Server/environment.ts`) and `scripts/words.mjs` each read what they need, and stop at startup with `<NAME> is not set in .env` when one is missing. A build needs only `KICL_HOST_URL`. On Cloud Run the service's values are set on the service.

- `PORT` is the page's port. `I18N_SERVER_PORT` is this service's, since the page holds `PORT` locally. Cloud Run sets only `PORT`, and the service takes it there.
- `KICL_IDENTITY_URL` is Ki.CL-identity's root, dev's by default, which the page's api composes and asks for sessions.
- `KICL_CLIENT_KEY` is the key every service checks first, this one included. The deploy's `Words` step reads it from the secret named in the `_CLIENT_KEY_SECRET` substitution. The page's proxy and its own api send it as `x-client-key` on everything they forward or call, so a browser never sees it. It is the key of the environment the URLs point at.
- `KICL_HOST_URL` is the host the build reads the types of the api, the design system and the bell through, at `/api/client/@mf-types.zip`, `/design/client/@mf-types.zip` and `/notification/client/@mf-types.zip`, since the host adds the client key and the build never holds it. Locally it's dev's, `https://dev.ki-cl.com`; the deploy passes the `_HOST_URL` substitution as a build argument, dev's or production's. The image stops when the build made no `@mf-types.zip` of its own, because the federation plugin only logs a failed type build.
- `KICL_API_URL`, `KICL_DESIGN_URL` and `KICL_NOTIFICATION_URL` are the roots of the units the page places at `/api/client`, `/design` and `/notification`, the last for the bell, whose service the page's api composes too. `KICL_CORE_URL` is core, for `/assets`. `KICL_I18N_URL` is this repo's own service, for `/i18n`. `make words` sends this repo's English to `KICL_I18N_URL` too.
- `MONGODB_ATLAS_URI` and `MONGODB_DATABASE` hold the `locales`, `translations` and `translation_runs` collections, as this service's own database user, `ki-cl-i18n` (the secret `mongodb-atlas-uri-i18n`); locally it's the same database as core.
- Optional: `TRANSLATIONS_FROM` is the dev service that production copies translations from, since production never translates, and where `make translations.copy` copies from; `TRANSLATIONS_FROM_CLIENT_KEY` is that service's key. Left empty, the service translates. `GRAPHQL_INTROSPECTION=true` opens the schema. The model keys, `GEMINI_API_KEY`, `OPENAI_API_KEY` and `GROQ_API_KEY` with `GROQ_TEXT_MODEL`, make the chain that translates, Gemini first, and a provider without its key is skipped. `GEMINI_TEXT_MODEL`, `GEMINI_TEXT_MODELS` and, for the reviewer, `GEMINI_REVIEW_MODELS` keep the defaults in code when they're empty.

## Server

- It owns the `locales`, `translations` and `translation_runs` collections (`Server/models.ts`), and only its own database user, `ki-cl-i18n`, writes them: the service, and the repair scripts run from here with this repo's `.env`. A row of `translations` is one string in one language: `accept-language`, `namespace`, `field` (its dotted path) and `value`, and for a translation, `source`, the English it was made from. A row whose `source` still matches the English is left alone, so a value fixed by hand stays until the English changes. A row a model wrote also has `written`, the hash of that text, and once it's reviewed, `reviewedAt`. When `value` no longer matches `written`, a person changed it. Rows from before the review have neither mark.
- `Server/schema.graphql`: `i18nTranslations` (`@public` and `@sessionless`, since the site needs its words before it has a session) and `i18nAcceptLanguagesUpdated`. Every root field starts with `i18n`, so none clashes with another service's in the api's graph. `Server/federation.ts` adds Apollo Federation's `_service` field: `{ _service { sdl } }` on `/api` answers this schema, behind the client key, and an api composes i18n from it.
- `Server/store` keeps every string in memory, by language, namespace and field. It reads the whole collection once at startup.

  After that, once a minute while the instance has traffic, and straight after this service writes, it reads only the rows whose `updatedAt` is later than the start of its previous read, less a minute, since a row is stamped by its writer's clock before it commits. Then it counts the rows of each language and namespace, and reads again any namespace whose count differs from memory, which is how it sees a deleted row. A read after a write waits for one already running, since that one may have started before the write. Several instances run at once, each with its own copy, and repair scripts write from outside the service, so this read is how every copy hears of every write.

  A language is complete when it has every `en-US` field of every namespace, compared without plural endings. The first time it's complete, the store sets `liveAt` on its `locales` row, and from then on it's live: requests are answered in it, each string from it or, while a new one waits for its translation, from `en-US`. Requests aren't answered in a new language until then.
- The image bundles the server with esbuild (`yarn build:server`, into `Server/dist/index.js`) and starts it with `node` alone. Starting it through `yarn serve` kept two yarn processes, tsx's CLI and esbuild running beside it, about 140 MiB in a 512 MiB container. Every server script runs from the repo root, and the server opens its files by paths from there (`Server/schema.graphql`, `Client/dist`, `.env`), because inside the bundle every module's `import.meta.url` is the bundle's own.
- `Server/language.ts` matches an `Accept-Language` header against the live languages: highest `q` first, the exact region first, then the same language and script (`zh-TW` is `zh-Hant`, `es-AR` is `es`), and `en-US` last. The api passes the header through as the browser sent it; each service reads it as it needs.
- Each repo sends its own `en-US` files to `POST /internal/english` with its own `scripts/words.mjs`, the same in every repo: its Cloud Build's `Words` step runs it before the deploy, and `make words` runs it against `KICL_I18N_URL`, the local service. This service never reads another repo's files. `?prune=true`, from `make words.prune`, also removes what the sent namespaces no longer have, and leaves every other namespace alone. The service writes the English, then fills in the other languages (`Server/words.ts`): dev translates what's new or changed with the model chain; production, which has `TRANSLATIONS_FROM` set to dev's service, asks dev's `POST /internal/translations` for exactly the English it has. Either one stops quietly at a failure or the model quota.
- Other services don't read the collections. They ask `GET /internal/locales` (every language, live or not) and `GET /internal/accept-language` (the visitor's `Accept-Language` header, passed on as it came, answered with the languages to use, best first, `en-US` last), and cache each answer for 60 seconds.
- Cloud Scheduler calls `POST /internal/runs/nightly` every day: dev's at 08:30 UTC, just after Gemini's daily quota resets, and production's at 11:30 UTC, after dev's can finish. Dev translates what's missing, then reviews; production copies. Dev never calls production.
- Dev's review (`Server/review`) has another Gemini model score each translation from 1 to 10. One below 9 goes back to the translator with the reviewer's reason, at most twice, and the best-scoring version stays and gets `reviewedAt`. Only rows whose text still matches `written` are reviewed, so the ones a person changed, and the ones from before the review, are left alone. It runs in the nightly call because a deploy's `Words` step waits for `/internal/english`, and Cloud Run gives the service no CPU once it has answered. The report in the logs lists every translation it replaced and every one kept below 9. The reviewer is told to read the whole namespace first and score each string against it, so a word with two meanings is judged by its page. It can't catch a wrong word that the page uses everywhere: "thread" in `image-agent` was a processor's thread in four strings, and those were fixed by hand. Only Gemini reviews: a model may send translations back once it passes `make review.check`, which scores the ones in `Server/review/cases.json`, each good one beside the same one broken on purpose.
- Production takes a translation at once, reviewed or not, so readers don't wait for the review. Each later copy asks dev again for the rows without `reviewedAt`, and takes dev's text once it's reviewed there or a person changed it there. A row a person changed in production stays until its English changes.
- English that links the site by its address (`https://dev.ki-cl.com/...`) is refused, and so is a copied translation that does: copy links a page by its path.
- The service checks one thing first: every request and WebSocket upgrade must carry `x-client-key` matching `KICL_CLIENT_KEY` (`Server/client-key.ts`). Cloud Run lets anyone reach it, so the key is what keeps it closed. The api, the services that ask for their words and languages, every repo's `Words` step, Cloud Scheduler (with the key as a header on the nightly job) and production's service are the callers, and each sends the key.

## Client

- `Client/src/index.ts` is the remote's one entry: `LanguageSelect`, `backend`, `loadTranslations`, `chooseLanguage` and `rememberedLanguage`.
- `backend` reads each namespace through `i18nTranslations` with `fetch`, so it works before the consumer has a session. The consumer plugs it into its own i18next and passes its English fallback in the backend options; the remote never calls `init`.
- `LanguageSelect` subscribes to `i18nAcceptLanguagesUpdated` through the consumer's Apollo client. A language that isn't live yet shows as such and can't be picked, unless it is the page's language.
- Words: `Client/src/locales/en-US/i18n.json` holds the switcher's and the page's.
- The service answers at its own root (`/api`, `/client`, `/internal/*`), and Ki.CL strips its own prefix before forwarding.

## The page

`Client` is a Vite app: `index.html` loads `src/index.tsx`, and `src` holds the page beside the remote's own parts, which are all the federation config exposes, so `yarn development` and the build both land on it. `vite.config.ts` places the other units the way Ki.CL does, with Vite's own proxy. `/api/client`, `/design` and `/notification` go to the units at `KICL_API_URL`, `KICL_DESIGN_URL` and `KICL_NOTIFICATION_URL`, and `/i18n` goes to this repo's own service, so the remote's build loads from `/i18n/client` and its graph answers at `/i18n/api`.

The page imports the remote's own source, so it updates as it's edited, and sets up i18next the way any consumer would. `/api` is the page's own api, `api.ts`, a Vite plugin beside the config. It composes this service, identity and notifications from their `KICL_<NAME>_URL`, dev's or this machine's, through Apollo Federation's `{ _service { sdl } }`. The page always runs it, and it sends `KICL_CLIENT_KEY` to every service it calls.

`/api/session` verifies the access token and asks identity for what the browser's session lacks: its `aud`, a renewal, or a new anonymous session, with no Turnstile check here. Identity writes the cookies, and the page's api passes on `Set-Cookie` from identity alone. Beyond that token, the page's api runs none of Ki.CL-api's checks, since nothing outside this machine reaches it.

`KICL_API_URL` is only where Ki.CL-api's client comes from. That client, the design system and `/assets` come from wherever `.env` points them, dev's or this machine's, while the page's code and this unit's own service stay on this machine. The page uses Ki.CL-api's client (`api/client`) for the switcher's subscription, as Ki.CL does. The page sits at `/`, since `/i18n` is this unit's address. `/assets` goes to core, at `KICL_CORE_URL`.

The page's route is guarded by `checkSession` (`src/session`), which asks `/api/session` before the page shows. When the browser still has no session, the page shows a 401 with a Try again button. `Session` around the page repairs the session when the page's api refuses it, and tells the visitor in the bell when their signed-in session ended.
