# The dev server's port, from .env; whatever already holds it is stopped first.
DEV_PORT := $(or $(shell grep -E '^PORT=' .env 2>/dev/null | cut -d= -f2),3500)
SERVER_PORT := $(or $(shell grep -E '^I18N_SERVER_PORT=' .env 2>/dev/null | cut -d= -f2),3501)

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

run:
	@scripts/free-port.sh $(DEV_PORT)
	@scripts/free-port.sh $(SERVER_PORT)
	@echo ⌛ running development...
	yarn run types; yarn run serve & yarn run build:watch & yarn run development

run.production:
	@scripts/free-port.sh $(DEV_PORT)
	@echo ⌛ running production...
	yarn run build && NODE_ENV=production yarn run serve

run.server:
	@echo ⌛ running the server...
	yarn run serve

start:
	@echo ⌛ starting...
	@test -f .env || cp .env.template .env
	yarn install
	@$(MAKE) run

typecheck:
	@echo ⌛ type checking...
	yarn run typecheck
	@echo done

types:
	@echo ⌛ fetching remote types...
	yarn run types
	@echo done

# This service's record for a local gateway, in the registry folder outside every repo that the gateway reads.
REGISTRY ?= $(HOME)/.kicl/registry

registry.local:
	@mkdir -p $(REGISTRY)/services
	@yarn run registry record http://localhost:3501/api > $(REGISTRY)/services/i18n.json
	@echo "wrote $(REGISTRY)/services/i18n.json"

# This repo's English, sent to I18N_URL in .env the way each deploy's Words step sends it. A release later, words.prune also removes the keys the files no longer have.
words:
	@node --env-file-if-exists=.env scripts/words.mjs Client/src/locales

words.prune:
	@node --env-file-if-exists=.env scripts/words.mjs Client/src/locales prune

# Repairs, against MONGODB_DATABASE with this service's own database user. Each repo sends its own English and the nightly run fills in the rest.
#   make translations.translate LANGUAGES="fr ja"
translations.drop:
	@yarn run translations drop "$(NAMESPACE)"

translations.translate:
	@yarn run translations translate $$LANGUAGES

translations.copy:
	@yarn run translations copy $$LANGUAGES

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
