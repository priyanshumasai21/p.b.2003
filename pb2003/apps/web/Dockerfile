# Build context: repo root (needs packages/shared)
FROM node:20-alpine AS deps
WORKDIR /repo
COPY package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
# only the web + shared workspaces are needed in this image
RUN node -e "const f='package.json',p=require('./'+f);p.workspaces=['packages/shared','apps/web'];require('fs').writeFileSync(f,JSON.stringify(p))" \
 && npm install --no-audit --no-fund

FROM node:20-alpine AS build
WORKDIR /repo
ARG NEXT_PUBLIC_API_URL=http://localhost:8000
ARG NEXT_PUBLIC_WS_URL=ws://localhost:8000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/package.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build -w @pb2003/web

FROM node:20-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S pb && adduser -S pb -G pb
COPY --from=build --chown=pb:pb /repo/apps/web/.next/standalone ./
COPY --from=build --chown=pb:pb /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=pb:pb /repo/apps/web/public ./apps/web/public
USER pb
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
