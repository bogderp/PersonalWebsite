#!/usr/bin/env bash
# Static checks that the chat service, its nginx routes and limits are all wired. Run from anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "FAIL $1" >&2; exit 1; }
pass() { echo "ok   $1"; }
has() { grep -qE -- "$2" "$1" || fail "$1 lacks: $2"; }

compose=deploy/site.compose.yml
tmpl=web/nginx/default.conf.template
limits=deploy/nginx/chat-limits.conf
sites=(deploy/nginx/bogdan.pozderca.com.conf deploy/nginx/soap.pozderca.com.conf)

# Dummy values only satisfy the required-variable guards.
export IMAGE_TAG=check WEB_PORT=8081 SITE_ENV=local
docker compose -f "$compose" config -q || fail "$compose does not validate"
cfg="$(docker compose -f "$compose" config --format json)"
py() { python3 -c "import json,sys; c=json.load(sys.stdin)['services']; $1" <<<"$cfg"; }

py "sys.exit('chat' not in c)" || fail "no chat service"
py "e=c['api'].get('environment',{}); sys.exit('ANTHROPIC_API_KEY' in e or 'ASK_DAILY_SPEND_CAP' in e)" \
  || fail "api still carries ANTHROPIC_API_KEY or ASK_DAILY_SPEND_CAP"
py "sys.exit('ANTHROPIC_API_KEY' not in c['chat']['environment'])" || fail "chat lacks ANTHROPIC_API_KEY"
py "sys.exit(c['web'].get('environment',{}).get('ANTHROPIC_API_KEY') is not None)" || fail "web has the key"
py "i=c['chat']['image']; sys.exit('/site-chat:' not in i or i==c['api']['image'])" || fail "chat is not its own site-chat image"
py "sys.exit(c['chat'].get('mem_limit') not in (256*1024*1024, '256m', '268435456'))" || fail "chat mem_limit is not 256m"
py "sys.exit(c['chat'].get('command') is not None)" || fail "chat sets a command; the image runs app.main:app"
py "sys.exit(c['chat']['restart']!='unless-stopped' or 'com.centurylinklabs.watchtower.enable' not in c['chat']['labels'])" \
  || fail "chat restart policy or watchtower label"
py "sys.exit('api/chat/status' not in str(c['chat']['healthcheck']))" || fail "chat healthcheck is not /api/chat/status"
py "v=c['chat']['volumes']; sys.exit(not any(x.get('source')=='chat-data' and x['target']=='/data' for x in v))" \
  || fail "chat-data is not mounted at /data"
py "v=c['chat']['volumes']; sys.exit(not any(x.get('source')=='knowledge-sync-data' and x['target']=='/knowledge' and x.get('read_only') for x in v))" \
  || fail "chat does not mount the knowledge-sync volume read-only at /knowledge"
py "sys.exit('knowledge-sync' not in c['chat']['depends_on'] or 'knowledge-sync' not in c)" || fail "chat does not depend on knowledge-sync"
py "e=c['knowledge-sync']['environment']; sys.exit(not e['GITSYNC_REPO'].startswith('git@') or 'GITSYNC_SSH_KNOWN_HOSTS_FILE' not in e or '@sha256:' not in c['knowledge-sync']['image'])" \
  || fail "knowledge-sync repo, known_hosts or image digest"
grep -q CHAT_KNOWLEDGE_HOST_DIR "$compose" && fail "compose still needs CHAT_KNOWLEDGE_HOST_DIR"
env_need='SITE_ENV PUBLIC_HOST CHAT_MODEL CHAT_DAILY_SPEND_CAP CHAT_MONTHLY_SPEND_CAP CHAT_KNOWLEDGE_DIR LANGFUSE_PUBLIC_KEY LANGFUSE_SECRET_KEY LANGFUSE_BASE_URL CHAT_SECRET CHAT_POW_BITS CONTACT_TO SMTP_HOST'
for v in $env_need; do py "sys.exit('$v' not in c['chat']['environment'])" || fail "chat lacks env $v"; done
pass "compose: chat service, key moved off api, knowledge-sync sidecar"

grep -qE 'chat:[[:space:]]*$' compose.dev.yml || fail "compose.dev.yml has no chat service"
docker compose -f compose.dev.yml config --services | grep -qx chat || fail "compose.dev.yml does not list chat"
has compose.dev.yml 'CHAT_PROXY_TARGET: http://chat:8000'
has web/astro.config.ts '/api/chat'
has web/astro.config.ts 'CHAT_PROXY_TARGET'
pass "dev compose and proxy"

has "$tmpl" 'location = /api/chat \{'
has "$tmpl" 'location /api/chat/ \{'
has "$tmpl" 'http://chat:8000'
has "$tmpl" 'client_max_body_size 4k'
has "$tmpl" 'proxy_read_timeout 120s'
grep -q 'location = /api/ask' "$tmpl" "${sites[@]}" && fail "placeholder /api/ask block remains"
grep -A12 'location = /api/chat {' "$tmpl" | grep -q 'proxy_buffering off' || fail "$tmpl: /api/chat buffers"
pass "container nginx routes"

has "$limits" 'limit_req_zone \$binary_remote_addr zone=chat:10m rate=6r/m;'
has "$limits" 'limit_conn_zone .* zone=chatconn:'
for s in "${sites[@]}"; do
  for loc in /api/chat /api/chat/challenge /api/chat/conversation; do
    blk="$(awk -v l="location = $loc {" '$0 ~ "^ *"l {f=1} f{print} f&&/^    }/{exit}' "$s")"
    [ -n "$blk" ] || fail "$s lacks location = $loc"
    for d in 'limit_req zone=chat burst=3 nodelay;' 'limit_req_status 429;' 'limit_conn chatconn 2;' 'proxy_buffering off;'; do
      grep -qF "$d" <<<"$blk" || fail "$s $loc lacks $d"
    done
  done
  has "$s" 'location /api/chat/ \{'
  awk '/location \/api\/chat\/ \{/{f=1} f&&/limit_(req|conn)/{bad=1} f&&/^    }/{exit} END{exit bad}' "$s" \
    || fail "$s limits status or page routes"
done
pass "host nginx limits"
