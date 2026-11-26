# CatShop Mini: small, non-root, versioned image
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# 1) dependencies first, so this layer stays cached when only code changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 2) then the code
COPY server.js ./

# CI passes the commit SHA: docker build --build-arg APP_VERSION=$GITHUB_SHA .
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

# never run as root (the node image ships a "node" user)
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:${PORT:-3000}/health || exit 1
CMD ["node", "server.js"]
