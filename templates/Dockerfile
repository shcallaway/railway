# Bun service on Railway. Bump the version and digest together (docker buildx imagetools inspect <tag>).
FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY . .

ENV NODE_ENV=production PORT=8080
EXPOSE 8080
USER bun
CMD ["bun", "src/index.ts"]
