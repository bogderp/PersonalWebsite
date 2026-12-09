#!/usr/bin/env bash
# Usage: smoke.sh <base-url>. Exits non-zero on the first failed check.
set -euo pipefail

base="${1:?usage: smoke.sh <base-url>}"
base="${base%/}"

fail() { echo "FAIL $1" >&2; exit 1; }
pass() { echo "ok   $1"; }

code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

[ "$(code "$base/")" = 200 ] || fail "/ is not 200"
curl -fsS "$base/" | grep -q '<h1' || fail "/ has no <h1"
pass "/ is 200 and contains <h1"
curl -fsS "$base/" | grep -q 'data-scene="signal"' || fail '/ lacks data-scene="signal"'
pass '/ contains data-scene="signal"'

for p in /about /agents; do
  [ "$(code "$base$p")" = 200 ] || fail "$p is not 200"
  curl -fsS "$base$p" | grep -q '<h1' || fail "$p has no <h1"
  pass "$p is 200 and contains <h1"
done

[ "$(code "$base/print/resume")" = 200 ] || fail "/print/resume is not 200"
curl -fsS "$base/print/resume" | grep -qi 'noindex' || fail "/print/resume lacks noindex"
pass "/print/resume is 200 with noindex"

[ "$(code "$base/healthz")" = 200 ] || fail "/healthz is not 200"
pass "/healthz is 200"

[ "$(code "$base/api/status")" = 200 ] || fail "/api/status is not 200"
curl -fsS "$base/api/status" | grep -q '"status":"ok"' || fail '/api/status lacks "status":"ok"'
pass '/api/status is 200 with "status":"ok"'

[ "$(code "$base/no-such-page")" = 404 ] || fail "/no-such-page is not 404"
curl -s "$base/no-such-page" | grep -q 'off-piste' || fail "404 body lacks off-piste"
pass "/no-such-page is 404 with off-piste body"

[ "$(code "$base/resume.pdf")" = 200 ] || fail "/resume.pdf is not 200"
curl -sI "$base/resume.pdf" | grep -i '^content-type:' | grep -qi 'application/pdf' \
  || fail "/resume.pdf is not application/pdf"
pass "/resume.pdf is 200 application/pdf"

# Behind the host proxy an absolute Location would carry the internal port.
for pair in /resume.html:/resume.pdf /Bogdan-Pozderca-Resume.pdf:/resume.pdf /index.php:/ /resume:/resume.pdf; do
  p="${pair%%:*}"; want="${pair#*:}"
  [ "$(code "$base$p")" = 301 ] || fail "$p is not 301"
  loc="$(curl -sI "$base$p" | tr -d '\r' | sed -n 's/^[Ll]ocation: //p')"
  case "$loc" in *:8080*) fail "$p redirects to internal port: $loc" ;; esac
  [ "$(printf '%s' "$loc" | sed -E 's#^https?://[^/]+##')" = "$want" ] || fail "$p Location is $loc, want $want"
  pass "$p is 301 to $want"
done

asset="$(curl -fsS "$base/" | grep -oE '/_astro/[^"'"'"' )]+\.(css|js|woff2)' | head -n1 || true)"
[ -n "$asset" ] || fail "no /_astro asset found on /"
curl -sI "$base$asset" | grep -i '^cache-control:' | grep -qi immutable \
  || fail "$asset lacks immutable"
pass "$asset is immutable"
curl -sI "$base/" | grep -i '^cache-control:' | grep -qi no-cache || fail "/ lacks no-cache"
pass "/ is no-cache"

curl -sI -H 'Accept-Encoding: gzip' "$base/" | grep -i '^content-encoding:' | grep -qi gzip \
  || fail "/ is not gzip-encoded"
pass "/ is gzip-encoded"
