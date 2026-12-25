# Ai

## Серверная конфигурация

Перед развёртыванием `worker.js` задайте в Cloudflare следующие переменные:

- `UPSTREAM_API_URL` — адрес upstream API;
- `UPSTREAM_API_KEY` — ключ upstream API;
- `UPSTREAM_DEFAULT_MODEL` — модель для сложных запросов;
- `UPSTREAM_FALLBACK_MODEL` — резервная модель;
- `UPSTREAM_FAST_MODEL_CHAIN` — модели для быстрых запросов через запятую в порядке попыток.

Значения моделей и ключа не хранятся в репозитории.