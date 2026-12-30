# Ai

## Gateway hardening

Worker и Node API должны использовать один случайный `GATEWAY_API_KEY`.

- Node API: добавить ключ в `/etc/quasar-api.env` перед перезапуском `quasar-api`.
- Cloudflare Worker: выполнить `wrangler secret put GATEWAY_API_KEY`.
- По умолчанию Worker использует `https://myquasar.ru/api/user/me` и `https://myquasar.ru/api/user/consume`; адреса можно переопределить через `GATEWAY_PROFILE_URL` и `GATEWAY_CONSUME_URL`.

## Email authentication

Email code verification is enabled by default. To temporarily allow direct registration and login without email codes, set `EMAIL_AUTH_ENABLED=false` in the server environment. Confirmation endpoints return `EMAIL_AUTH_DISABLED` while it is false. Set it back to `true` to re-enable email verification.

## Site reader

Website source text is compressed to at most 25% of its original size when truncation is needed. The final source context is capped at 8000 estimated tokens (25,600 characters at 3.2 characters per token). Existing lower plan-specific character limits remain in effect. Short public pages are accepted when the extracted text contains at least 80 characters; authorization, paywall, and CAPTCHA pages are not bypassed.
