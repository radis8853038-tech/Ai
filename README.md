# Ai

## Gateway hardening

Worker и Node API должны использовать один случайный `GATEWAY_API_KEY`.

- Node API: добавить ключ в `/etc/quasar-api.env` перед перезапуском `quasar-api`.
- Cloudflare Worker: выполнить `wrangler secret put GATEWAY_API_KEY`.
- По умолчанию Worker использует `https://myquasar.ru/api/user/me` и `https://myquasar.ru/api/user/consume`; адреса можно переопределить через `GATEWAY_PROFILE_URL` и `GATEWAY_CONSUME_URL`.

## Upstream privacy

Set `QUASAR_UPSTREAM_MODEL`, `QUASAR_UPSTREAM_API_KEY` and `QUASAR_PRIVACY_BLOCKLIST` as Cloudflare secrets. The blocklist is a regular-expression alternation of names that must be replaced with `Quasar AI`; do not commit its value or the upstream model ID to the repository.

## Site reader

Automatic site reading ranks up to 200 candidates by relevance to the user request and reads them sequentially with a shared 120000 ms deadline. Extractive summaries are capped at 4000 characters per site, while the budget is distributed across the remaining candidates so more sites can fit within the same 32000-character (approximately 10000-token) total budget. Challenge/CAPTCHA pages and damaged encodings are rejected so another reading channel can be tried. Worker and server readers honor declared charsets, including windows-1251. Source tokens are included in the existing usage settlement once, after the final upstream payload is built.

## Email authentication

Email code verification is enabled by default. To temporarily allow direct registration and login without email codes, set `EMAIL_AUTH_ENABLED=false` in the server environment. Confirmation endpoints return `EMAIL_AUTH_DISABLED` while it is false. Set it back to `true` to re-enable email verification.
