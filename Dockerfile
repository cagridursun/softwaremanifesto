# Build:  docker build -t manifesto .      Run it with deploy/compose.yml.
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The editor tool becomes one file, so the final image needs neither tsx nor the development packages.
# esbuild is installed with tsx.
RUN NEXT_OUTPUT=standalone npm run build \
 && npx esbuild scripts/editor.ts --bundle --platform=node --target=node24 --format=cjs --outfile=editor.cjs \
 && mkdir -p public

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 DATA_DIR=/data
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/content ./content
COPY --from=build /app/config ./config
COPY --from=build /app/editor.cjs ./
# The data directory is the only place the application writes to.
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
