# Runbook: first dev deploy

Owner steps, in order. Each needs root or a Portainer login, which the agents do not
have. The dev site is `soap.pozderca.com`, served by the `site-dev` stack on host port
8081. Production is untouched until the cutover section is written in phase 4.

## Before you start

- CI is green on `rewrite`, and `rewrite` has been merged into `develop` and pushed, so
  CI has pushed `ghcr.io/bogderp/site-web:develop` and `ghcr.io/bogderp/site-api:develop`.
- `free -m` on the droplet shows at least 250 MB available.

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
`docker pull ghcr.io/bogderp/site-web:develop` works on the droplet while logged out
of ghcr.io. If it is denied: GitHub, your profile, Packages, open `site-web`, Package
settings, Change visibility, Public; repeat for `site-api`.

## 3. Create the `site-dev` stack in Portainer

Stacks, Add stack, name `site-dev`, build method Repository:

- Repository URL: this repo. Reference: `refs/heads/develop`.
- Compose path: `deploy/site.compose.yml`.
- Environment variables:

| Variable | Value |
| --- | --- |
| `IMAGE_TAG` | `develop` |
| `WEB_PORT` | `8081` |
| `SITE_ENV` | `dev` |
| `PUBLIC_HOST` | `soap.pozderca.com` |
| `ANTHROPIC_API_KEY` | leave unset in phase 0 |
| `ASK_DAILY_SPEND_CAP` | leave unset in phase 0 |

- Turn on the stack webhook and enable re-pull image on redeploy. Copy the webhook URL.
- Deploy the stack.

Check: `curl -s http://127.0.0.1:8081/healthz` on the droplet answers 200, and
`docker ps` shows both containers healthy.

## 4. Add the webhook as a repository secret

GitHub repo, Settings, Secrets and variables, Actions, New repository secret:
name `PORTAINER_WEBHOOK_DEVELOP`, value the URL from step 3.

Check: the next push to `develop` ends with a successful webhook call in the `images`
job, and the stack's containers restart with the new image. If the redeploy does not
re-pull, switch the stack to Portainer's polling with re-pull enabled.

## 5. Replace the soap nginx block

The live block is `/etc/nginx/sites-available/pozderca-develop`, linked from
`sites-enabled`. From a checkout of this repo on the droplet:

```sh
sudo cp /etc/nginx/sites-available/pozderca-develop ~/pozderca-develop.bak
sudo cp deploy/nginx/site-proxy.conf /etc/nginx/snippets/site-proxy.conf
sudo cp deploy/nginx/soap.pozderca.com.conf /etc/nginx/sites-available/pozderca-develop
sudo nginx -t && sudo systemctl reload nginx
```

If `nginx -t` fails, do not reload; restore the backup (see Rollback).

## 6. Smoke test

```sh
deploy/smoke.sh https://soap.pozderca.com
```

Every line passes. Also open the site in a browser: the status light turns green.

## Rollback

- Bad image: in the `site-dev` stack set `IMAGE_TAG` to an earlier commit SHA (CI
  tags every image with its SHA) and update the stack. Set it back to `develop` once
  fixed.
- Bad nginx block:

  ```sh
  sudo cp ~/pozderca-develop.bak /etc/nginx/sites-available/pozderca-develop
  sudo nginx -t && sudo systemctl reload nginx
  ```

- Out of memory: stop the `site-dev` stack in Portainer. Nothing else depends on it.

## Production cutover

Phase 4 writes this section. It will cover the `site-prod` stack on port 8080, copying
the PHP tree aside, installing `bogdan.pozderca.com.conf` with `/keybase.txt` and
`/lowly-worm/` copied to `/var/www/pozderca-static/`, keeping PHP-FPM running, and the
final PostgreSQL dump before it is stopped.
