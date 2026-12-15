# syntax=docker/dockerfile:1
#
# Relay of Miccia Corta's online play (server/), without the game: the game is published
# elsewhere (Vercel) and finds the relay through VITE_NET_URL. Used by render.yaml.
# Build context: the root of the monorepo.
#
#   docker build -f apps/brm-game/Dockerfile -t miccia-corta-relay .
#   docker run --rm -p 10000:10000 miccia-corta-relay
#
# Node runs the server's TypeScript by stripping its types: there is no build step. What
# the image copies is listed in Dockerfile.dockerignore too.

FROM node:24-alpine AS deps
WORKDIR /repo
# The version of "packageManager" in the root package.json. npm warns that it skips the
# install scripts of pnpm: pnpm works without them, from its native binary package.
RUN npm install --global pnpm@12.29.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/brm-game/package.json apps/brm-game/
# Only the game's runtime dependencies (ws among them), as the lockfile pins them; no
# lifecycle scripts (the root's would install Husky).
RUN pnpm install --frozen-lockfile --prod --filter brm-game --ignore-scripts

FROM node:24-alpine
# RELAY_ONLY: only the relay, no files. Render sets PORT (10000 by default) and wants
# the server on 0.0.0.0.
ENV NODE_ENV=production RELAY_ONLY=1 HOST=0.0.0.0 PORT=10000
WORKDIR /repo
COPY --from=deps /repo/node_modules node_modules
COPY --from=deps /repo/apps/brm-game/node_modules apps/brm-game/node_modules
COPY apps/brm-game/package.json apps/brm-game/
COPY apps/brm-game/server apps/brm-game/server
COPY apps/brm-game/src apps/brm-game/src
USER node
EXPOSE 10000
CMD ["node", "apps/brm-game/server/start.mjs"]
