# Ai

## Gateway hardening

Worker и Node API должны использовать один случайный `GATEWAY_API_KEY`.

- Node API: добавить ключ в `/etc/quasar-api.env` перед перезапуском `quasar-api`.
- Cloudflare Worker: выполнить `wrangler secret put GATEWAY_API_KEY`.
- По умолчанию Worker использует `https://myquasar.ru/api/user/me` и `https://myquasar.ru/api/user/consume`; адреса можно переопределить через `GATEWAY_PROFILE_URL` и `GATEWAY_CONSUME_URL`.
