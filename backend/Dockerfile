# EntreSkill Hub API image.
#
# Build:   docker build -t entreskill-hub-api backend
# Migrate: docker run --rm -e DATABASE_URL=... entreskill-hub-api npx prisma migrate deploy
# Run:     docker run -p 5000:5000 --env-file backend/.env entreskill-hub-api
#
# The image never contains .env (see .dockerignore): pass configuration at run time. The database schema is NOT
# migrated on start; run the migrate command above once per release, before starting the new version.

# ---- Build stage ----
FROM node:20-alpine AS builder
# Prisma's engines need OpenSSL, which the alpine image does not include.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate

# ---- Production stage ----
FROM node:20-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY prisma ./prisma
# prisma is a production dependency, so `npm ci --omit=dev` can run its postinstall (prisma generate).
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY . .

# Run as the unprivileged user that ships with the node image.
RUN chown -R node:node /app
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "require('http').get('http://localhost:' + (process.env.PORT || 5000) + '/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "src/server.js"]
