# Build context is the repo root; web/ and content/ must stay siblings.
FROM node:26-bookworm-slim AS build
ARG CONTENT_SET=example
ENV CONTENT_SET=${CONTENT_SET}
# Both empty = no analytics in the build.
ARG PUBLIC_UMAMI_SRC=
ARG PUBLIC_UMAMI_WEBSITE_ID=
ARG PUBLIC_UMAMI_RECORDER=
ENV PUBLIC_UMAMI_SRC=${PUBLIC_UMAMI_SRC} PUBLIC_UMAMI_WEBSITE_ID=${PUBLIC_UMAMI_WEBSITE_ID} PUBLIC_UMAMI_RECORDER=${PUBLIC_UMAMI_RECORDER}
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
COPY content/ ../content/
RUN npm run build
RUN node scripts/build-security-headers.mjs dist nginx/security-headers.conf /tmp/security-headers.conf \
 && find dist -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.svg' -o -name '*.json' \
      -o -name '*.xml' -o -name '*.txt' -o -name '*.webmanifest' -o -name '*.bin' -o -name '*.wasm' \) \
      -exec gzip -9 -k {} +

FROM nginxinc/nginx-unprivileged:alpine
COPY web/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /tmp/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /src/web/dist /usr/share/nginx/html
EXPOSE 8080
