# Runbook: first soap deploy

Owner steps, in order. Each needs root or a Portainer login, which the agents do not
have. The staging site is `soap.pozderca.com`, served by the `personal-website-staging` stack on host
port 8081. Production is untouched until the cutover section is written in phase 4.

## Before you start

- `free -m` on the droplet shows at least 250 MB available. The droplet now has 1,962 MB, so
  no swap is needed; section 1 is for the old 1 GB size only.
- Steps 1 and 2 (swap, packages) can be done anytime. Steps 3 to 6 (stack, Watchtower
  label, nginx block, smoke) belong to the phase 1 deploy below, which replaces the old site
  on `soap.pozderca.com`.

## Phase 1 deploy

Owner steps only; agents never merge, push `develop` or touch the droplet's nginx.

1. Confirm CI is green on `rewrite` at the commit the lead names.
2. Take the rewrite tree wholesale into `develop`: `develop` has an extra legacy commit
   (`dbd6ea1`), so a plain merge conflicts and leaves PHP-era files behind. From a clean
   checkout:

   ```sh
   git fetch origin && git switch rewrite && git pull --ff-only
   git checkout develop && git merge --no-ff --no-commit -s ours rewrite && git read-tree -u --reset rewrite && git commit -m "Take the rewrite tree"
   git diff rewrite develop
   ```

   `git diff rewrite develop` must print nothing. Then `git push origin develop`.
3. Watch CI on `develop` publish `ghcr.io/bogderp/site-web:develop` and
   `ghcr.io/bogderp/site-api:develop`. `develop` only publishes images; nothing deploys it.
4. Push the CI-green rewrite commit to `staging` (`git push origin <sha>:staging`) and watch
   CI publish the `:staging` images, built with the real content set.
5. Do sections 1 to 6 below: swap, packages, stack, Watchtower label, nginx block, smoke.
6. Review `https://soap.pozderca.com` by hand:
   - Every page at phone and desktop widths.
   - System dark mode.
   - JavaScript off in the browser.
   - `/resume.pdf` opens as one page.
   - The status light turns green.
   - The response carries `X-Robots-Tag: noindex` (`curl -sI https://soap.pozderca.com`).

## Staging (real content)

`soap.pozderca.com` is the staging site: the `staging` branch builds the real content set
so you can preview it before production. There is no separate staging hostname.

- Stack `personal-website-staging` from `deploy/site.compose.yml` with `IMAGE_TAG=staging`,
  `WEB_PORT=8081`, `SITE_ENV=dev` (the api accepts only local, dev or prod) and
  `PUBLIC_HOST=soap.pozderca.com`. Sections 3 to 6 below create it.
- Updating staging: `git push origin <ci-green-sha>:staging`, a fast-forward only
  (no merges, no force). CI pushes `:staging`, plus the SHA tag.
- Watchtower on the droplet (`--label-enable`, schedule `0 0 4 * * 1-5`) redeploys
  containers labelled `com.centurylinklabs.watchtower.enable=true` at 04:00 UTC on
  weekdays. Both services in `deploy/site.compose.yml` carry that label.
- For an immediate update, in the stack directory run
  `docker compose -p personal-website-staging pull && docker compose -p personal-website-staging up -d`, or use
  Portainer's "pull and redeploy".
- Memory: about 260 MB is free and the droplet has no swap. Add the swap file from
  section 1 before the stack starts; the two site containers add about 160 MB of limits.

## 1. Add a swap file

The droplet has 1 GB RAM and no swap. Two stacks plus Portainer leave little headroom.

```sh
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
sudo sysctl vm.swappiness=10
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf
```

Check: `swapon --show` lists `/swapfile` at 1G.

## 2. Confirm both GHCR packages are public

Both packages were already public after the first CI push from `rewrite`. Confirm
`docker pull ghcr.io/bogderp/site-web:staging` works on the droplet while logged out
of ghcr.io. If it is denied: GitHub, your profile, Packages, open `site-web`, Package
settings, Change visibility, Public; repeat for `site-api`.

## 3. Create the `personal-website-staging` stack in Portainer

Stacks, Add stack, name `personal-website-staging`, build method Repository. In the
Source step:

- Repository URL: the public GitHub repo. Authentication off. Reference: `refs/heads/staging`.
- Compose path: `deploy/site.compose.yml`.
- Polling and webhook off. Watchtower pulls new images at 04:00 UTC on weekdays; for an
  immediate update use Portainer's "Pull and redeploy".
- Environment variables:

| Variable | Value |
| --- | --- |
| `IMAGE_TAG` | `staging` |
| `WEB_PORT` | `8081` |
| `SITE_ENV` | `dev` |
| `PUBLIC_HOST` | `soap.pozderca.com` |
| `ANTHROPIC_API_KEY` | leave unset in phase 0 |
| `ASK_DAILY_SPEND_CAP` | leave unset in phase 0 |
| `CONTACT_TO` | owner-only: set in Portainer, never in the repo |
| `SMTP_HOST` | owner-only: set in Portainer, never in the repo |
| `SMTP_PORT` | owner-only: set in Portainer, never in the repo (blank means 587) |
| `SMTP_USER` | owner-only: set in Portainer, never in the repo |
| `SMTP_PASSWORD` | owner-only: set in Portainer, never in the repo |
| `SMTP_FROM` | owner-only: set in Portainer, never in the repo |
| `CONTACT_DAILY_CAP` | optional (blank means 50) |
| `CONTACT_MIN_MS` | optional (blank means 3000) |

- Deploy the stack.

Check: `curl -s http://127.0.0.1:8081/healthz` on the droplet answers 200, and
`docker ps` shows both containers healthy.

## 4. Confirm Watchtower picks the stack up

Check: `docker inspect --format '{{ index .Config.Labels "com.centurylinklabs.watchtower.enable" }}'`
on a `personal-website-staging` container prints `true`. Watchtower then redeploys it at 04:00 UTC
on weekdays after a new `:staging` image is pushed; use the immediate update in the
Staging section to skip the wait.

## 5. Replace the soap nginx block

The live block is `/etc/nginx/sites-available/pozderca-develop`, linked from
`sites-enabled`; it keeps its existing Certbot certificate lines. The droplet has no repo checkout; the nginx
files are staged in `~/stacks/site-staging/nginx/`.

```sh
sudo cp /etc/nginx/sites-available/pozderca-develop ~/pozderca-develop.bak
sudo cp ~/stacks/site-staging/nginx/site-proxy.conf /etc/nginx/snippets/site-proxy.conf
sudo cp ~/stacks/site-staging/nginx/soap.pozderca.com.conf /etc/nginx/sites-available/pozderca-develop
sudo nginx -t && sudo systemctl reload nginx
```

If `nginx -t` fails, do not reload; restore the backup (see Rollback).

## 5b. HTTP/2 + HTTP/3 + headers

Run after section 5. The configs add HTTP/3 (QUIC), `Alt-Svc`, and HSTS (`max-age` only; no
`includeSubDomains` or `preload`, since other `pozderca.com` subdomains are not ours). The app
headers (CSP, COOP, Permissions-Policy) ship in the container image, not here.

1. Check this nginx has HTTP/3. If it prints nothing, keep HTTP/2 only: delete the `listen ... quic`
   lines from both conf files before copying, and skip the UDP and `Alt-Svc` steps.

   ```sh
   nginx -V 2>&1 | grep -o with-http_v3_module
   ```

2. Open UDP 443 in ufw and in the DigitalOcean cloud firewall (Networking, Firewalls, inbound
   rule UDP 443). Without the cloud rule browsers fall back to HTTP/2, which is harmless but silent.

   ```sh
   sudo ufw allow 443/udp
   ```

3. Back up, then copy from `~/stacks/site-staging/nginx/`. `reuseport` appears once per
   address:port across the whole droplet, on the soap block only; the prod block must never add it.

   ```sh
   sudo cp /etc/nginx/sites-available/pozderca-develop ~/pozderca-develop.bak
   sudo cp ~/stacks/site-staging/nginx/soap.pozderca.com.conf /etc/nginx/sites-available/pozderca-develop
   ```

   When the prod block goes live (Production cutover), back up and replace its file the same way.

4. `sudo nginx -t && sudo systemctl reload nginx`. A restart is not needed. If `nginx -t` fails,
   restore the backup (see Rollback).

5. Verify from your laptop. HTTP/3 shows on the second request, after `Alt-Svc` is cached;
   `curl --http3` needs a curl built with it, otherwise use https://http3check.net.

   ```sh
   curl -sI --http2 https://soap.pozderca.com/ | grep -iE '^(HTTP/2|strict-transport|alt-svc)'
   curl -sI --http3 https://soap.pozderca.com/ | head -1
   ```

   Expect `HTTP/2 200`, `strict-transport-security: max-age=63072000`, and
   `alt-svc: h3=":443"; ma=86400`.

Not enabled on purpose: `ssl_early_data` (0-RTT can replay `POST /api/contact`) and OCSP stapling
(Let's Encrypt ended OCSP). Brotli would need `libnginx-mod-http-brotli-filter` and
`-static` from Ubuntu plus `load_module` lines; it is a possible later step, as the container
already serves pre-gzipped files.

Rollback: restore the backup as in Rollback, and `sudo ufw delete allow 443/udp` if wanted.
HSTS is cached by browsers for two years once seen, so removing the header does not unset it
(set `max-age=0` and let browsers see it once to clear).

## 6. Smoke test

Run it from your local clone against the URL, not on the droplet. A fresh clone needs
Node 26 and a Python 3.15 interpreter, both via mise.

```sh
deploy/smoke.sh https://soap.pozderca.com
```

Every line passes. Also open the site in a browser: the status light turns green.

## Rollback

- Bad image: in the `personal-website-staging` stack set `IMAGE_TAG` to an earlier commit SHA (CI
  tags every image with its SHA) and update the stack. Set it back to `staging` once
  fixed.
- Bad content: set `IMAGE_TAG` to the previous SHA.
- Bad nginx block:

  ```sh
  sudo cp ~/pozderca-develop.bak /etc/nginx/sites-available/pozderca-develop
  sudo nginx -t && sudo systemctl reload nginx
  ```

  If HTTP/3 misbehaves, delete the `listen ... quic` lines and the `Alt-Svc` header, reload,
  and clients fall back to HTTP/2 within the cached `ma` window (24 h).

- Out of memory: stop the `personal-website-staging` stack in Portainer. Nothing else depends on it.

## Ask agent (owner steps)

The "ask about my work" chat runs as its own `chat` service (image `ghcr.io/bogderp/site-chat`)
beside `web` and `api`. Nothing below is done by CI except the eval job. Keys are never written
in the repo, a chat, or this file.

1. Console workspace and keys. Workspace `personal-website-chat` ($20/month limit) with service
   account `personal-website-chat` (Developer role, only that workspace). Under it, keys
   `personal-website-staging` and `personal-website-production` (never expire). Locally keep them in
   `~/.config/site-chat/anthropic.staging.env` and `anthropic.production.env`; production goes into
   Portainer at deploy.
   Check: the Console shows both keys under that service account, and
   `test -s ~/.config/site-chat/anthropic.staging.env && echo ok`.
2. Eval credentials (no stored key; CI uses workload identity federation). In the Console, workspace
   `personal-website-evaluations` ($10) with a service account of the same name. Add a federation rule:
   issuer GitHub Actions; claims `repository_owner=bogderp`, `repository=bogderp/personal-website`,
   `repository_owner_id=9342394`; no `event_name` condition; workspace `personal-website-evaluations`;
   target that service account. Guide:
   https://platform.claude.com/docs/en/manage-claude/wif-providers/github-actions.
   Then set repo variables (GitHub, Settings, Variables) `ANTHROPIC_FEDERATION_RULE_ID`,
   `ANTHROPIC_ORGANIZATION_ID`, `ANTHROPIC_SERVICE_ACCOUNT_ID`, `ANTHROPIC_WORKSPACE_ID`, and
   `RUN_CHAT_EVAL=1` only when you want evals to spend.
   Check: Actions, CI, Run workflow; the `chat-eval` job passes. Editing notes in the knowledge repo
   does not start CI, so run it by hand after each edit.
3. Knowledge export on the droplet. The notes live in the private repo `bogderp/career-knowledge`
   (public export in `public/`, bundle `public/knowledge.md`, branch `main`). The `knowledge-sync`
   service (git-sync) pulls it every 60 s into a named volume over SSH, using the read-only deploy
   key `~/.ssh/career_knowledge_ro` (mode 600, uid 1000), which compose mounts into that service only;
   GitHub's host keys are pinned in the compose file. `chat` mounts the volume read-only, reads
   `CHAT_KNOWLEDGE_DIR=/knowledge/sync/current/public` and picks up changes within about 5 s, with
   no restart. A bad bundle is ignored (last good one kept, warning logged). Nothing to clone by hand.
   To use another key path set `CHAT_KNOWLEDGE_KEY_FILE`.
   Check: `docker logs <knowledge-sync container>` says `updated successfully`, and
   `docker exec <chat container> python -m app.knowledge --check` exits 0.
   After the first successful deploy, remove `CHAT_KNOWLEDGE_HOST_DIR` from the stack variables and
   delete the old clone `~/career-knowledge`; keep the key file. `ask.yaml` and the site copy still come
   from the image (`CHAT_CONTENT_DIR=/app/content`), so editing them needs a new image.
4. Portainer variables. Add to the `personal-website-staging` stack; every one below reaches `chat`
   through `deploy/site.compose.yml` or is read from the environment by `ChatSettings`. Blank means
   the default. Owner-only values are set in Portainer, never in the repo.

   | Variable | Value |
   | --- | --- |
   | `ANTHROPIC_API_KEY` | owner-only: the `personal-website-staging` key (production key at cutover) |
   | `CHAT_SECRET` | owner-only: `openssl rand -hex 32`; signs challenges and visitor ids |
   | `CHAT_KNOWLEDGE_KEY_FILE` | optional (blank means `/home/bogdan/.ssh/career_knowledge_ro`) |
   | `CHAT_KNOWLEDGE_DIR` | fixed by compose to the git-sync checkout; do not set |
   | `LANGFUSE_PUBLIC_KEY` | owner-only |
   | `LANGFUSE_SECRET_KEY` | owner-only |
   | `LANGFUSE_BASE_URL` | optional (blank means `https://us.cloud.langfuse.com`) |
   | `CHAT_MODEL` | optional (blank means `claude-haiku-5-5`) |
   | `CHAT_DAILY_SPEND_CAP` | optional (blank means 1.00) |
   | `CHAT_MONTHLY_SPEND_CAP` | optional (blank means 15.00) |
   | `CHAT_POW_BITS` | optional (blank means 18) |
   | `CHAT_MSG_MAX_CHARS` | optional, not in compose (600) |
   | `CHAT_TURNS_PER_CONV` | optional, not in compose (8) |
   | `CHAT_CONV_IDLE_S` | optional, not in compose (1800) |
   | `CHAT_CONV_LIFE_S` | optional, not in compose (7200) |
   | `CHAT_CONVS_PER_VISITOR_DAY` | optional, not in compose (3) |
   | `CHAT_MSGS_PER_VISITOR_DAY` | optional, not in compose (30) |
   | `CHAT_REQS_PER_VISITOR_HOUR` | optional, not in compose (20) |
   | `CHAT_STREAMS_PER_VISITOR` | optional, not in compose (1) |
   | `CHAT_STREAMS_GLOBAL` | optional, not in compose (4) |
   | `CHAT_REQS_GLOBAL_DAY` | optional, not in compose (300) |
   | `CHAT_CHAT_MAX_TOKENS` | optional, not in compose (600) |
   | `CHAT_PAGE_MAX_TOKENS` | optional, not in compose (4000) |
   | `CHAT_PAGES_PER_CONV` | optional, not in compose (1) |
   | `CHAT_PAGES_PER_VISITOR_DAY` | optional, not in compose (2) |
   | `CHAT_PAGES_GLOBAL_DAY` | optional, not in compose (10) |
   | `CHAT_FIRST_MESSAGE_MIN_MS` | optional, not in compose (1500) |
   | `CHAT_RETENTION_DAYS` | optional, not in compose (90) |
   | `CHAT_SDK_MAX_RETRIES` | optional, not in compose (0) |
   | `CHAT_EFFORT` | optional, not in compose (`low`) |
   | `CHAT_POLICY_FILE` | optional, not in compose; unset in production |
   | `CHAT_EVAL_FILE` | optional, not in compose; evals only |
   | `SITE_ENV`, `PUBLIC_HOST` | already set (section 3) |
   | `CONTACT_TO`, `SMTP_*` | already set (section 3); the digest mails through them |
   | `GIT_SHA`, `DATA_DIR` | set by the image; do not set |

   Settings marked "not in compose" only take effect if you add them under `chat.environment` in
   `deploy/site.compose.yml`.
   Check: after redeploy, `docker exec <chat container> printenv CHAT_SECRET | wc -c` is above 1,
   without printing the value.
5. First deploy of the `site-chat` image. CI publishes `ghcr.io/bogderp/site-chat:staging` with the
   other images; the first deploy pulls it, and `chat` carries the Watchtower label, so it updates
   and restarts apart from `api`. Make the package public like the others (section 2), then update
   the stack in Portainer.
   Check: `docker ps` shows `chat` healthy, and
   `docker inspect --format '{{ index .Config.Labels "com.centurylinklabs.watchtower.enable" }}' <chat container>`
   prints `true`.
6. Nginx limits. Install the shared zones before the site blocks load, then the site files:

   ```sh
   sudo cp ~/stacks/site-staging/nginx/chat-limits.conf /etc/nginx/conf.d/chat-limits.conf
   sudo cp /etc/nginx/sites-available/pozderca-develop ~/pozderca-develop.bak
   sudo cp ~/stacks/site-staging/nginx/soap.pozderca.com.conf /etc/nginx/sites-available/pozderca-develop
   sudo nginx -t && sudo systemctl reload nginx
   ```

   If `nginx -t` fails, do not reload; restore the backup (see Rollback). The same file goes to
   `bogdan.pozderca.com.conf` at cutover.
   Check: `sudo nginx -T | grep -c 'zone=chat'` prints at least 2, and
   `curl -s https://soap.pozderca.com/api/chat/status` returns JSON with `"state"`.
7. Host nginx version and `limit_conn`. The limits use `limit_req` (`zone=chat burst=3`, status
   429) and `limit_conn chatconn 2` on `/api/chat`, `/api/chat/challenge` and
   `/api/chat/conversation`; `/api/chat/` itself carries none.
   Check: `nginx -v` (note it; `nginx -t` in step 6 already proves the directives parse), then from
   your laptop fire a burst at the challenge route and expect a 429 after the burst:

   ```sh
   for i in $(seq 1 8); do curl -s -o /dev/null -w '%{http_code}\n' https://soap.pozderca.com/api/chat/challenge; done
   ```

   Expect 200s, then 429. Wait a minute before step 8. To check static wiring from your clone, run
   `deploy/check-chat-config.sh` (needs Docker); it ends with `ok   host nginx limits`.
8. Smoke. From your clone: `deploy/smoke.sh https://soap.pozderca.com`. For the streaming check, take
   a live conversation id (open the site, ask one question, copy the id from the
   `/api/chat/conversation` response) and run
   `SMOKE_CHAT_STREAM=<conversation id> deploy/smoke.sh https://soap.pozderca.com`.
   Check: every line passes, including `chat stream is unbuffered SSE with a first text event while open`.
9. Provider-limit drill. This shows what visitors see when the Console limit trips. In the Console,
   set the `personal-website-chat` workspace limit to a few cents (or revoke the staging key), ask a
   question on the site, and watch.
   Check: the answer fails with the site-limit or unavailable copy, `/api/chat/status` reads
   `site_limit` or `unavailable`, and every other page works. Restore the $20 limit or the key, then
   confirm `/api/chat/status` reads `available` again.
10. First digest. The `chat` service writes a weekly digest of the previous week's questions on
    Monday from 07:00 UTC, to `/data/digests/<YYYY>-W<NN>.md` and by email through the `SMTP_*` set.
    Read it: `docker exec <chat container> ls /data/digests`, then `cat` the newest file.
    Look at the topics, and at whether many visitors share one address (the per-address limits
    would then hit real people).
    Check: the file exists and the email arrived after the first Monday with traffic.

Rollback: stop the `chat` container in Portainer. The home line then reads unavailable and every
other page, `web` and `api` are unaffected. To go back to the previous image, set `IMAGE_TAG` to an
earlier SHA as in Rollback above. Nginx: restore `~/pozderca-develop.bak`; `chat-limits.conf` can
stay.

## Multiplayer helicopters (owner steps)

Visitors on the fly beat see each other's helicopters over `/api/sky/ws`. Nothing below is done
by CI; until step 2 the site works and the feature stays off (the probe at `/api/sky` still
answers, the WebSocket upgrade just fails and the client retries twice, then gives up).

1. Publish as usual. The API image now carries `websockets`.
2. Edge nginx on the droplet: back up, copy the updated `soap.pozderca.com.conf` (later
   `bogdan.pozderca.com.conf`), test and reload. The change is one block:

   ```nginx
   location = /api/sky/ws {
       proxy_pass http://127.0.0.1:8080;   # 8081 on soap
       include /etc/nginx/snippets/site-proxy.conf;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_read_timeout 3600s;
   }
   ```

   ```sh
   sudo cp /etc/nginx/sites-available/pozderca-develop ~/pozderca-develop.bak
   sudo cp ~/stacks/site-staging/nginx/soap.pozderca.com.conf /etc/nginx/sites-available/pozderca-develop
   sudo nginx -t && sudo systemctl reload nginx
   ```

3. The CSP ships in the web image (`connect-src 'self' wss://$host`). Check:
   `curl -sI https://soap.pozderca.com/ | grep -i content-security-policy`.
4. Env on the API container: `PUBLIC_HOST` turns on the Origin check (set it to the public host
   name); `SKY_PER_IP` and `SKY_MAX_CONN` are optional caps; `SKY_ENABLED=false` is the kill switch.
5. Verify: `curl -s https://soap.pozderca.com/api/sky` prints `{"v":1,"open":true}`, then open
   the site in two browsers, type `fly` on the helicopter beat, and each should see the other.
6. Rollback: restore the nginx backup, or set `SKY_ENABLED=false` and redeploy the API.

## Analytics: Umami (owner steps)

Self-hosted, cookie-free scroll-depth stats. The site code is done and off by default: with the
two build vars unset the HTML carries no analytics reference. Nothing below is done by CI.

Events (all honour Do Not Track; the tracker also sets `data-do-not-track`). Names read as a
story in Events, Journeys and Funnels:

- `Screen 03 · Side projects`: once per screen reached per page view. The number is the screen's
  order (grouped duo/trio beats share one), the label is the timeline rail's tick text. Properties
  `act`, `index`, `id`, `screen`; the first screen event of a view also carries `gl`, `motion`, `path`.
- `Reached the end` (the contact screen), `Contact click · rail` / `Contact click · header`.
- `Found the helicopter` (the fly egg starts), `Dragged the 3D model` (first drag per view),
  `Outbound · github.com` (any off-site link), `Stayed 1 min` / `Stayed 3 min` (visible-tab time).
- `No 3D (fallback)` / `Reduced motion (no 3D)`: only when the particle director did not run;
  normal visits send no environment event. Without WebGL or with reduced motion the screen events
  still fire from an IntersectionObserver.

1. Create a Portainer stack named `umami` (Web editor, paste the compose below, set
   `UMAMI_DB_PASSWORD` and `UMAMI_APP_SECRET` as stack env vars). It runs Umami and its own
   Postgres on the droplet, bound to loopback only (never publish 3000):

   ```yaml
   services:
     umami:
       image: ghcr.io/umami-software/umami:3.5.1
       restart: unless-stopped
       ports: ["127.0.0.1:3100:3000"]
       environment:
         DATABASE_URL: postgresql://umami:${UMAMI_DB_PASSWORD}@umami-db:5432/umami
         APP_SECRET: ${UMAMI_APP_SECRET}      # openssl rand -hex 32
         DISABLE_TELEMETRY: "1"
       depends_on: [umami-db]
     umami-db:
       image: postgres:17-alpine
       restart: unless-stopped
       environment:
         POSTGRES_DB: umami
         POSTGRES_USER: umami
         POSTGRES_PASSWORD: ${UMAMI_DB_PASSWORD}
       volumes: [umami-db:/var/lib/postgresql/data]
   volumes:
     umami-db:
   ```

   Log in once (default `admin` / `umami`), change the password, add the site, and copy its
   website id.
2. Edge nginx, inside the `server` block of each host that runs the new site (`soap.pozderca.com`
   in `pozderca-develop` now, `bogdan.pozderca.com` at cutover). The tracker posts to
   `/api/send` on its own origin, which does not collide with the site API's exact-match paths:

   ```nginx
   location = /u/script.js {
       proxy_pass http://127.0.0.1:3100/script.js;
       include /etc/nginx/snippets/site-proxy.conf;
       proxy_set_header Accept-Encoding "";
       # a location add_header drops the server-level ones, so repeat them
       add_header Cache-Control "public, max-age=3600" always;
       add_header Strict-Transport-Security "max-age=63072000" always;
       add_header Alt-Svc 'h3=":443"; ma=86400' always;
   }
   location = /api/send {
       proxy_pass http://127.0.0.1:3100/api/send;
       include /etc/nginx/snippets/site-proxy.conf;
       limit_except POST { deny all; }
   }
   ```

   Umami reads the client IP from `X-Forwarded-For`, which `site-proxy.conf` sets from
   `$remote_addr`. Keep the dashboard private: reach it over an SSH tunnel to port 3100, not
   through nginx.
3. CSP: no change. `script-src 'self'` allows `/u/script.js` and `/u/recorder.js`, and
   `connect-src 'self'` allows `/api/send` and `/api/record`. If a script is ever served from another host, that host must not be added.
4. Set the two repo variables in GitHub Settings > Variables; CI passes them as build args of
   the web image, and empty means analytics off:

   ```
   PUBLIC_UMAMI_SRC=/u/script.js
   PUBLIC_UMAMI_WEBSITE_ID=<production website id>          # used by master builds
   PUBLIC_UMAMI_WEBSITE_ID_STAGING=<staging website id>     # every other branch
   PUBLIC_UMAMI_RECORDER=1                                  # optional: session replays and heatmaps
   ```

   A value that does not start with `/` is ignored, so the tracker can never point off-site.
5. Verify: `curl -s https://<host>/u/script.js | head -c 80`, then load the site, scroll, and
   check Realtime shows `Screen 01 · ...` and the following screen events. With DNT on in the browser, nothing should arrive.
6. Rollback: clear the two build vars and redeploy; the nginx blocks can stay.

### Replays, heatmaps, funnels and goals (owner clicks)

Needs the three extra nginx blocks (`/u/recorder.js`, `/api/record`, and the recorder's config
route `/api/websites/<id>/recorder`, all in `deploy/nginx/*.conf`) and the repo variable
`PUBLIC_UMAMI_RECORDER=1`. The recorder ignores Do Not Track on its own, so the site only injects
it for visitors who allow tracking. The recorder is DOM only: replays show the page text and
layout but the WebGL city and particles appear as an empty canvas. The contact form carries
`rr-block`, so it is never recorded; inputs are masked by the mask level as well.

1. Website > Edit > Replays & Heatmaps (name may differ by version): turn on Replays and
   Heatmaps. On staging use sample rate 1.0 (every visit), mask level Moderate, and set the block
   selector to `.rr-block, #contact` as a belt-and-braces for the form. Save, then load the site;
   the recorder fetches this config on every page view, so no redeploy is needed.
2. Funnel (Funnels > Create): add steps of type Event in screen order, for example
   `Screen 01 · ...` through `Reached the end`, then `Contact click · rail`. Use the exact names
   from the Events list; copy them from there since the labels follow the content.
3. Goals (Goals > Create): `Reached the end` and `Contact click · rail` / `Contact click · header`
   as event goals; `Found the helicopter` as an engagement goal.
4. Journeys: set the start step to `Screen 01 ...`, steps 5 to 7, and the end step to
   `Reached the end`; the readable names make drop-off paths legible.
5. Verify: open the site in a normal window, scroll to the end, wait a minute, then check
   Realtime, Replays (a session appears within about a minute) and Heatmaps.

## Staging auto-deploy (owner steps)

Watchtower polls only at 04:00 on weekdays, so CI's publish job calls Watchtower's update API
right after pushing the `:staging` images. Without the `WATCHTOWER_TOKEN` secret the step only
warns and staging waits for the schedule.

1. Make a token (`openssl rand -hex 32`) and save it as the GitHub Actions secret
   `WATCHTOWER_TOKEN`.
2. In the Portainer `watchtower` stack add, keeping the existing command and env:

   ```yaml
       ports: ["127.0.0.1:8090:8080"]
       environment:
         - WATCHTOWER_HTTP_API_ENDPOINTS=update
         - WATCHTOWER_HTTP_API_TOKEN=<the token>
         - WATCHTOWER_HTTP_API_PERIODIC_POLLS=true   # keeps the 04:00 schedule
   ```

3. Edge nginx: the `location = /hooks/watchtower` block from `soap.pozderca.com.conf`
   (POST only, proxies to 127.0.0.1:8090/v1/update; Watchtower checks the token).
4. Verify: push to `staging`; the publish job's "Deploy staging" step ends green and
   `/api/status` reports the new sha.

## Production cutover

Phase 4 writes this section. It will cover the `site-prod` stack on port 8080, copying
the PHP tree aside, installing `bogdan.pozderca.com.conf` with `/keybase.txt` and
`/lowly-worm/` copied to `/var/www/pozderca-static/`, keeping PHP-FPM running, and the
final PostgreSQL dump before it is stopped.

### Short deploy notifications (owner steps)

CI sends "Staging deployed" with the sha and commit subject once the containers are swapped;
Watchtower only reports failures, since its report has no commit info and a fixed title.

1. Add the GitHub Actions secrets `PUSHOVER_TOKEN` and `PUSHOVER_USER` (same values as in
   `WATCHTOWER_NOTIFICATION_URL`). Unset, the CI step does nothing.
2. In the Portainer `watchtower` stack add under `environment` (map style, like the rest of that stack; drop any old
   `WATCHTOWER_NOTIFICATION_*` template/report lines; keep `WATCHTOWER_NOTIFICATION_URL`):

   ```yaml
         WATCHTOWER_NOTIFICATION_REPORT: "true"
         WATCHTOWER_NO_STARTUP_MESSAGE: "true"
         WATCHTOWER_NOTIFICATIONS_HOSTNAME: soap
         WATCHTOWER_NOTIFICATION_TEMPLATE: |
           {{- with .Report -}}
           {{- if .Failed -}}
           Deploy FAILED:{{range .Failed}} {{.ImageName}}{{end}}
           {{- end -}}
           {{- end -}}
   ```

   An empty render sends nothing, so successful updates of any watched container
   (staging, changedetection, authelia, rustdesk) stay silent. Full image names, because
   `slice` would break on short names like `redis:7-alpine`.
3. Redeploy the watchtower stack.
