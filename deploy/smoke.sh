#!/usr/bin/env bash
# Usage: smoke.sh <base-url>. Exits non-zero on the first failed check.
set -euo pipefail

base="${1:?usage: smoke.sh <base-url>}"
base="${base%/}"

fail() { echo "FAIL $1" >&2; exit 1; }
pass() { echo "ok   $1"; }

code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
# Bodies are buffered before grepping: under pipefail, `curl | grep -q` fails
# at random when grep exits early and curl dies of SIGPIPE.
fetch() { curl -fsS "$@"; }

[ "$(code "$base/")" = 200 ] || fail "/ is not 200"
home="$(fetch "$base/")"
grep -q '<h1' <<<"$home" || fail "/ has no <h1"
pass "/ is 200 and contains <h1"
grep -q 'id="story"' <<<"$home" || fail '/ lacks id="story"'
pass '/ contains id="story"'

for p in /about /agents; do
  [ "$(code "$base$p")" = 200 ] || fail "$p is not 200"
  grep -q '<h1' <<<"$(fetch "$base$p")" || fail "$p has no <h1"
  pass "$p is 200 and contains <h1"
done

[ "$(code "$base/healthz")" = 200 ] || fail "/healthz is not 200"
pass "/healthz is 200"

[ "$(code "$base/api/status")" = 200 ] || fail "/api/status is not 200"
grep -q '"status":"ok"' <<<"$(fetch "$base/api/status")" || fail '/api/status lacks "status":"ok"'
pass '/api/status is 200 with "status":"ok"'

# Honeypot-filled, so it answers like a success but mails nobody.
contact="$(curl -s -w '\n%{http_code}' -X POST "$base/api/contact" \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  -d '{"name":"Smoke","email":"smoke@example.com","message":"Honeypot smoke check.","website":"x"}')"
[ "${contact##*$'\n'}" = 200 ] || fail "/api/contact honeypot post is not 200"
grep -q '"status":"sent"' <<<"$contact" || fail '/api/contact lacks "status":"sent"'
case "$contact" in *@*) fail "/api/contact response contains @" ;; esac
pass "/api/contact honeypot post is 200 sent"

[ "$(code "$base/no-such-page")" = 404 ] || fail "/no-such-page is not 404"
grep -q 'off-piste' <<<"$(curl -s "$base/no-such-page")" || fail "404 body lacks off-piste"
pass "/no-such-page is 404 with off-piste body"

# The real set ships no PDF until the owner adds one; redirects follow whichever applies.
resume_target=/about
if [ "$(code "$base/resume.pdf")" = 200 ]; then
  grep -qiE '^content-type:.*application/pdf' <<<"$(curl -sI "$base/resume.pdf")" \
    || fail "/resume.pdf is not application/pdf"
  pass "/resume.pdf is 200 application/pdf"
  resume_target=/resume.pdf
else
  [ "$(code "$base/resume.pdf")" = 404 ] || fail "/resume.pdf is neither 200 nor 404"
  pass "/resume.pdf is 404 (no PDF in this set)"
fi

# Behind the host proxy an absolute Location would carry the internal port.
for pair in "/resume.html:$resume_target" "/Bogdan-Pozderca-Resume.pdf:$resume_target" /index.php:/ "/resume:$resume_target"; do
  p="${pair%%:*}"; want="${pair#*:}"
  [ "$(code "$base$p")" = 301 ] || fail "$p is not 301"
  loc="$(curl -sI "$base$p" | tr -d '\r' | sed -n 's/^[Ll]ocation: //p')"
  case "$loc" in *:8080*) fail "$p redirects to internal port: $loc" ;; esac
  [ "$(printf '%s' "$loc" | sed -E 's#^https?://[^/]+##')" = "$want" ] || fail "$p Location is $loc, want $want"
  pass "$p is 301 to $want"
done

asset="$(grep -oE '/_astro/[^"'"'"' )]+\.(css|js|woff2)' <<<"$home" | head -n1 || true)"
[ -n "$asset" ] || fail "no /_astro asset found on /"
grep -qiE '^cache-control:.*immutable' <<<"$(curl -sI "$base$asset")" \
  || fail "$asset lacks immutable"
pass "$asset is immutable"
grep -qiE '^cache-control:.*no-cache' <<<"$(curl -sI "$base/")" || fail "/ lacks no-cache"
pass "/ is no-cache"

grep -qiE '^content-encoding:.*gzip' <<<"$(curl -sI -H 'Accept-Encoding: gzip' "$base/")" \
  || fail "/ is not gzip-encoded"
pass "/ is gzip-encoded"

hdrs="$(curl -sI "$base/")"
for h in 'x-content-type-options: nosniff' 'cross-origin-opener-policy: same-origin' \
  "content-security-policy:.*frame-ancestors 'none'" 'permissions-policy:.*accelerometer=\(self\)'; do
  grep -qiE "^$h" <<<"$hdrs" || fail "/ lacks header $h"
done
pass "/ carries nosniff, COOP, CSP frame-ancestors, Permissions-Policy"
# HSTS is set at the TLS edge, so only an https base can show it.
case "$base" in
  https://*)
    grep -qiE '^strict-transport-security: max-age=[0-9]+' <<<"$hdrs" || fail "/ lacks HSTS"
    pass "/ carries HSTS" ;;
esac

[ "$(code "$base/api/chat/status")" = 200 ] || fail "/api/chat/status is not 200"
grep -q '"state"' <<<"$(fetch "$base/api/chat/status")" || fail '/api/chat/status lacks "state"'
pass '/api/chat/status is 200 with "state"'

[ "$(code "$base/api/chat/challenge")" = 200 ] || fail "/api/chat/challenge is not 200"
grep -q '"nonce"' <<<"$(fetch "$base/api/chat/challenge")" || fail '/api/chat/challenge lacks "nonce"'
pass '/api/chat/challenge is 200 with "nonce"'

[ "$(code "$base/api/chat/page/x")" = 410 ] || fail "/api/chat/page/x is not 410"
pass "/api/chat/page/x is 410"

# An outcome body means nginx reached chat; a 502 or the api's 404 would not carry one.
chat_post="$(curl -s -X POST "$base/api/chat" -H 'Content-Type: application/json' \
  -d '{"conversation_id":"smoke","message":"hi","website":""}')"
grep -q '"outcome"' <<<"$chat_post" || fail '/api/chat POST lacks "outcome": '"$chat_post"
pass '/api/chat POST returns JSON with "outcome"'

# Needs a model-backed chat and a live conversation id, so it is opt-in:
# SMOKE_CHAT_STREAM=<conversation id>; the model must hold after its first delta.
# nginx consumes X-Accel-Buffering, so it never shows in the client headers.
if [ -n "${SMOKE_CHAT_STREAM:-}" ]; then
  sse="$(mktemp)"; trap 'rm -f "$sse"' EXIT
  curl -sN -D "$sse.h" -o "$sse" --max-time 4 -X POST "$base/api/chat" \
    -H 'Content-Type: application/json' -H 'Accept-Encoding: gzip' \
    -d "{\"conversation_id\":\"$SMOKE_CHAT_STREAM\",\"message\":\"hi\",\"website\":\"\"}" || true
  sh="$(tr -d '\r' <"$sse.h")"; rm -f "$sse.h"
  grep -qiE '^content-type: *text/event-stream' <<<"$sh" || fail "chat stream is not text/event-stream"
  grep -qiE '^(content-length|content-encoding):' <<<"$sh" && fail "chat stream carries Content-Length or Content-Encoding"
  grep -q '^event: text' "$sse" || fail "no text event arrived before the stream was cut"
  pass "chat stream is unbuffered SSE with a first text event while open"
fi
