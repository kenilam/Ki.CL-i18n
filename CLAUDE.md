# CLAUDE.md

Ki.CL-i18n owns everything about the site's languages: a GraphQL subgraph behind [Ki.CL-api](https://github.com/kenilam/Ki.CL-api), and the `i18n` remote, with the language switcher and the i18next backend. The rules in `Ki.CL/CLAUDE.md` apply here too. The design is under "Languages" in `federation-plan.md` at the root of the workspace.

## Commands

```bash
make start            # first run: copies .env.template, installs, runs the standalone page
make run              # the standalone page on PORT (3500), with this service (`yarn serve`) and the remote's watch build (`yarn build:watch`)
make run.server       # the service on I18N_SERVER_PORT (3501)
make registry.local   # this service's record in the local registry, ~/.kicl/registry, for a local api
make words           # this repo's English to I18N_URL, as the deploy sends it; words.prune a release later
make translations.translate LANGUAGES="fr ja"          # translate what's missing; copy does the same from TRANSLATIONS_FROM, drop NAMESPACE= removes one
make translations.reuse FROM=ns:field TO=ns:field     # a string moved to a new key: copy its translations made from the same English; nest rewrites the strings that nest it
make locales.list     # also locales.add TAG= PROMPT= and locales.remove TAG=
make typecheck
make lint
```

## Server

- It owns the `locales`, `translations` and `translation_runs` collections (`Server/models.ts`), and only its own database user, `ki-cl-i18n`, writes them: the service, and the repair scripts run from here with this repo's `.env`. A row of `translations` is one string in one language: `accept-language`, `namespace`, `field` (its dotted path) and `value`, and for a translation, `source`, the English it was made from. A row whose `source` still matches the English is left alone, so a value fixed by hand stays until the English changes.
- `Server/schema.graphql`: `i18nTranslations` (`@public`, and in the api's `WHITE_LIST_OPERATION`, since the site needs its words before it has a session) and `i18nAcceptLanguagesUpdated`. Every root field starts with `i18n`, and `Server/scripts/registry.ts check` fails one that doesn't.
- `Server/store.ts` keeps every string in memory and reads the collections again after a minute, or at once after this service writes to them. A language is complete when it has every `en-US` field of every namespace, compared without plural endings.
- `Server/language.ts` matches an `Accept-Language` header against the complete languages: highest `q` first, the exact region first, then the same language and script (`zh-TW` is `zh-Hant`, `es-AR` is `es`), and `en-US` last. The api passes the header through as the browser sent it; each service reads it as it needs.
- Each repo sends its own `en-US` files to `POST /internal/english` with its own `scripts/words.mjs`, the same in every repo: its Cloud Build's `Words` step runs it before the deploy, and `make words` runs it against `I18N_URL`, the local service. This service never reads another repo's files. `?prune=true`, from `make words.prune`, also removes what the sent namespaces no longer have, and leaves every other namespace alone. The service writes the English, then fills in the other languages (`Server/words.ts`): dev translates what's new or changed with the model chain; production, which has `TRANSLATIONS_FROM` set to dev's service, asks dev's `POST /internal/translations` for exactly the English it has. Either one stops quietly at a failure or the model quota.
- Other services don't read the collections. They ask `GET /internal/locales` (every language, complete or not) and `GET /internal/accept-language` (the visitor's `Accept-Language` header, passed on as it came, answered with the languages to use, best first, `en-US` last), and cache each answer for 60 seconds.
- Cloud Scheduler calls `POST /internal/runs/nightly` every day: dev's at 08:30 UTC, just after Gemini's free quota resets, and production's at 11:30 UTC, after dev's can finish. Dev translates what's missing and production copies it. Dev never calls production.
- English that links the site by its address (`https://dev.ki-cl.com/...`) is refused, and so is a copied translation that does: copy links a page by its path.
- The service is private behind Cloud Run's invoker check, with the `ki-cl-subgraphs` audience, and `cloudbuild.yaml` stops a deploy that grants `allUsers`. The api, the builds' account, Cloud Scheduler and production's service (as `taxon-visual`) are the callers.

## Client

- `Client/src/index.ts` is the remote's one entry: `LanguageSelect`, `backend`, `loadTranslations`, `chooseLanguage` and `rememberedLanguage`.
- `backend` reads each namespace through `i18nTranslations` with `fetch`, so it works before the consumer has a session. The consumer plugs it into its own i18next and passes its English fallback in the backend options; the remote never calls `init`.
- `LanguageSelect` subscribes to `i18nAcceptLanguagesUpdated` through the consumer's Apollo client. An incomplete language shows as such and can't be picked, unless it is the page's language.
- Words: `Client/src/locales/en-US/i18n.json` holds the switcher's and the standalone page's.
- The service answers at its own root (`/api`, `/client`, `/internal/*`), and Ki.CL strips its own prefix before forwarding.

## Standalone

`Client/src/standalone` is the page this repo runs on its own, at the root of `Client/index.html`, so `yarn development` and the build both land on it. The same Vite config places the other units the way Ki.CL does (`Client/src/standalone/units.ts`). `/api/client` and `/design` go to the units at `KICL_API_CLIENT_URL` and `KICL_DESIGN_URL`, and `/i18n` goes to this repo's own service, so the remote's build loads from `/i18n/client` and its graph answers at `/i18n/api`. In development `Client/src/standalone/remotes.ts` points every remote registration, the remotes' own included, at those addresses.

The page imports the remote's own source, so it updates as it's edited, and sets up i18next the way any consumer would. `/api` is a slim api inside the dev server (`Client/src/standalone/api.ts`). It composes this service and identity from `~/.kicl/registry`, so each runs on this machine with `make registry.local` done, and `/api/session` asks identity for an anonymous session when the access token is missing. It runs none of the site api's checks, since nothing outside this machine reaches it. It only runs with an empty `KICL_API_URL`: by default `/api` goes to dev's api, and so do the API's client, the design system, the languages and `/assets`, while the page's code and this unit's own service stay on this machine. Point any of them at this machine while you work on it. Dev's api wants a Turnstile pass for a new session, so only then does the page get `TURNSTILE_SITE_KEY` and show the check. The page uses the API's client (`api/client`) for the switcher's subscription, as Ki.CL does. The page sits at `/`, since `/i18n` is this unit's address. `/assets` goes to core, at `KICL_CORE_URL`.
