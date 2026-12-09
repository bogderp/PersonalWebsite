# Build context is the repo root; web/ and content/ must stay siblings.
FROM node:24-bookworm-slim AS build
ARG CONTENT_SET=example
ENV CONTENT_SET=${CONTENT_SET}
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci && npx playwright install --with-deps --only-shell chromium
COPY web/ ./
COPY content/ ../content/
RUN npm run build

FROM nginxinc/nginx-unprivileged:alpine
COPY web/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/web/dist /usr/share/nginx/html
EXPOSE 8080
