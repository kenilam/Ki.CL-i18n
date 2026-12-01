# i18n image for Cloud Run: the subgraph at /api, the internal routes each
# repo's build and the nightly run call, and the built remote at /i18n.
# The gateway, the builds, Cloud Scheduler and Ki.CL's server are the only callers.

FROM node:24-slim

WORKDIR /src

RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/patches ./.yarn/patches
COPY Client/package.json ./Client/
COPY Server/package.json ./Server/

RUN yarn install --immutable

COPY . .

ARG KICL_HOST_URL

# The federation plugin only logs a failed type build, so a missing archive stops the image here.
RUN yarn build && test -s Client/dist/@mf-types.zip

RUN yarn build:server

ENV NODE_ENV=production

EXPOSE 8080

CMD ["node", "Server/dist/index.js"]
