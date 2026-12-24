# A value from .env, read when a target needs it.
env = $(or $(shell grep -E '^$(1)=' .env 2>/dev/null | cut -d= -f2-),$(error $(1) is not set in .env))

build:
	@echo ⌛ building...
	yarn run build
	@echo done

install:
	@echo ⌛ installing...
	yarn
	@echo done

lint:
	@echo ⌛ linting...
	yarn run lint
	@echo done

# Whatever already holds a port is stopped first. The page's api composes this service, so the page starts once the service answers.
run:
	@scripts/free-port.sh $(call env,PORT)
	@scripts/free-port.sh $(call env,I18N_SERVER_PORT)
	@echo ⌛ running development...
	yarn run serve & yarn run build:watch & curl -s --retry 60 --retry-connrefused --retry-delay 1 -o /dev/null http://localhost:$(call env,I18N_SERVER_PORT)/health; yarn run development

run.production:
	@scripts/free-port.sh $(call env,PORT)
	@echo ⌛ running production...
	yarn run build && yarn run build:server && NODE_ENV=production node Server/dist/index.js

run.server:
	@echo ⌛ running the server...
	yarn run serve

start:
	@echo ⌛ starting...
	@test -f .env || { cp .env.template .env; echo "Fill in every value in .env, then run make start again."; exit 1; }
	yarn install
	@$(MAKE) run

typecheck:
	@echo ⌛ type checking...
	yarn run typecheck
	@echo done

# This repo's English, sent to KICL_I18N_URL in .env the way each deploy's Words step sends it. A release later, words.prune also removes the keys the files no longer have.
words:
	@node --env-file-if-exists=.env scripts/words.mjs Client/src/locales

words.prune:
	@node --env-file-if-exists=.env scripts/words.mjs Client/src/locales prune

# Repairs, against MONGODB_DATABASE with this service's own database user. Each repo sends its own English and the nightly run fills in the rest.
#   make translations.translate LANGUAGES="fr ja"
# drop removes a whole namespace, English included, or with FIELD one string's translations, in LANGUAGES or in every language.
#   make translations.drop NAMESPACE=resume FIELD=headline LANGUAGES="de de-CH"
translations.drop:
	@yarn run translations drop "$(NAMESPACE)$(if $(FIELD),:$(FIELD))" $$LANGUAGES

translations.translate:
	@yarn run translations translate $$LANGUAGES

translations.copy:
	@yarn run translations copy $$LANGUAGES

# What the nightly run does on dev: a second model scores what the first one wrote and has the bad ones made again.
translations.review:
	@yarn run translations review $$LANGUAGES

# Whether the reviewer can be trusted, on translations known to be good and bad. MODELS tries others than the ones in use.
review.check:
	@yarn run review:check $$MODELS

test:
	@yarn run test

# A string moved to a new key: its translations go with it where its English is the same.
#   make translations.reuse FROM=<namespace>:<field> TO=<namespace>:<field>
translations.reuse:
	@yarn run translations reuse "$(FROM)" "$(TO)"

# Strings that nest a moved one, `$$t(<FROM>)`, made to nest the new key in every language, before its repo sends its English.
translations.nest:
	@yarn run translations nest "$(FROM)" "$(TO)"

# The languages the site is translated into, one row of `locales` each. TAG and PROMPT reach the script through the environment, so nothing in them runs as shell.
#   make locales.add TAG=it-CH PROMPT="An optional note for the translation prompt."
locales.list:
	@yarn run locales list

locales.add:
	@yarn run locales add "$$TAG" "$$PROMPT"

locales.remove:
	@yarn run locales remove "$$TAG"
