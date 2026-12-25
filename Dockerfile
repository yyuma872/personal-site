# Образ сайта для своего сервера (deploy/compose.yml). Секретов внутри нет: они приходят из deploy/.env при запуске.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
# Эти два значения Next вписывает в страницы при сборке. Они и так видны посетителям.
ARG NEXT_PUBLIC_SITE_URL=
ARG NEXT_PUBLIC_TG_USERNAME=
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_TG_USERNAME=$NEXT_PUBLIC_TG_USERNAME NEXT_TELEMETRY_DISABLED=1 STORAGE_DRIVER=fs
RUN npm run build && rm -rf .next/cache && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ARG GIT_SHA=
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 GIT_SHA=$GIT_SHA
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json /app/next.config.ts /app/tsconfig.json ./
COPY --from=build /app/public ./public
COPY --from=build /app/messages ./messages
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
RUN mkdir -p /data/files && chown -R node:node /data
USER node
EXPOSE 3000
# Без npm: сигнал остановки доходит до сервера, и он успевает дослать уведомления (after).
CMD ["node", "node_modules/next/dist/bin/next", "start", "--port", "3000"]
