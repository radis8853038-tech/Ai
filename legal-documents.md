# Правовые материалы Quasar AI

> Шаблоны для заполнения и проверки юристом. Перед публикацией необходимо указать ИНН, фактические реквизиты платёжного агрегатора и хостинг-провайдера, проверить локализацию и передачу данных, а также убедиться, что условия соответствуют запущенной версии Сервиса.

## Реквизиты оператора

- Вахитов Радис Ренатович
- Физическое лицо, плательщик налога на профессиональный доход (самозанятый), статус НПД с 22.12.2026
- ИНН: [УКАЗАТЬ ИНН]
- Город: г. Нижнекамск, Республика Татарстан
- E-mail: vakhitov.radisik@mail.ru
- Сайт: https://radis8853038-tech.github.io/Ai/

## 1. Блок реквизитов для подвала сайта

```html
<footer class="site-footer">
  <nav aria-label="Правовая информация">
    <a href="privacy.html">Политика конфиденциальности</a>
    <a href="consent.html">Согласие на обработку ПДн</a>
    <a href="offer.html">Пользовательское соглашение и оферта</a>
  </nav>
  <div class="site-footer-owner">
    <p>Вахитов Радис Ренатович · самозанятый (НПД)</p>
    <p>ИНН [УКАЗАТЬ ИНН] · г. Нижнекамск</p>
    <p>E-mail: <a href="mailto:vakhitov.radisik@mail.ru">vakhitov.radisik@mail.ru</a></p>
  </div>
  <p class="ai-disclaimer site-footer-disclaimer">Ответы ИИ могут содержать ошибки. Не используйте их как медицинскую, юридическую или финансовую консультацию без самостоятельной проверки.</p>
</footer>
```

## 2. Короткий дисклеймер под полем ввода и в подвале

```html
<p class="ai-disclaimer composer-disclaimer" role="note">Ответы ИИ могут содержать ошибки и неточности. Проверяйте важную информацию и не рассматривайте ответ как медицинскую, юридическую или финансовую консультацию.</p>
```

Тот же текст можно разместить в подвале с классом `site-footer-disclaimer`.

## 3. Текст чекбокса при регистрации

Галочка не проставляется автоматически и не отмечается по умолчанию. Поле обязательно для завершения регистрации, если регистрация требует согласия на обработку ПДн.

```html
<label class="consent-checkbox">
  <input type="checkbox" name="consent_registration" value="accepted" required>
  <span>Я соглашаюсь с <a href="privacy.html" target="_blank" rel="noopener">Политикой конфиденциальности</a> и даю согласие на обработку моих персональных данных в соответствии с <a href="consent.html" target="_blank" rel="noopener">Согласием на обработку ПДн</a>.</span>
</label>
```

## 4. Текст чекбокса при оплате тарифа

Рекомендуется использовать два независимых обязательных чекбокса: один для акцепта оферты, другой для согласия на обработку ПДн. Ни один из них не должен быть предустановлен.

```html
<div class="consent-checkboxes">
  <label class="consent-checkbox">
    <input type="checkbox" name="accept_offer" value="accepted" required>
    <span>Я принимаю <a href="offer.html" target="_blank" rel="noopener">Пользовательское соглашение и публичную оферту</a>, в том числе условия выбранного тарифа, лимитов и возврата средств.</span>
  </label>
  <label class="consent-checkbox">
    <input type="checkbox" name="consent_payment" value="accepted" required>
    <span>Я соглашаюсь с <a href="privacy.html" target="_blank" rel="noopener">Политикой конфиденциальности</a> и даю согласие на обработку моих персональных данных в соответствии с <a href="consent.html" target="_blank" rel="noopener">Согласием на обработку ПДн</a>.</span>
  </label>
</div>
```

## 5. SQL-схема таблицы `consent_logs`

Пример для PostgreSQL. `accepted_at` хранит момент времени с часовым поясом; при записи и отображении используется МСК (UTC+3).

```sql
CREATE TABLE consent_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id VARCHAR(128),
    email VARCHAR(254),
    ip_address INET,
    user_agent TEXT,
    consent_type VARCHAR(32) NOT NULL CHECK (consent_type IN ('registration', 'payment', 'other')),
    document_version VARCHAR(64) NOT NULL,
    consent_text TEXT NOT NULL,
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX consent_logs_user_id_idx ON consent_logs (user_id);
CREATE INDEX consent_logs_accepted_at_idx ON consent_logs (accepted_at);
```

Серверная часть должна самостоятельно определять IP-адрес и User-Agent из запроса, не доверяя произвольным значениям, переданным браузером.

## 6. Пример JSON-объекта лога согласия

Данные ниже вымышленные и приведены только в качестве примера.

```json
{
  "id": 1,
  "user_id": "user_123",
  "email": "user@example.com",
  "ip_address": "192.0.2.10",
  "user_agent": "ExampleBrowser/1.0",
  "consent_type": "registration",
  "document_version": "privacy-2.0-consent-2.0",
  "consent_text": "Я соглашаюсь с Политикой конфиденциальности и даю согласие на обработку моих персональных данных в соответствии с Согласием на обработку ПДн.",
  "accepted_at": "2026-12-23T10:35:57+03:00"
}
```

Для оплаты значением `consent_type` должно быть `payment`, а `document_version` должен содержать версии оферты, политики и согласия.

## Перед публикацией

- Заполнить `[УКАЗАТЬ ИНН]`.
- Указать фактического платёжного агрегатора и хостинг-провайдера.
- Проверить фактическую локализацию баз данных и отсутствие или законность трансграничной передачи.
- Реализовать серверную запись согласий и проверить её.
- Подключить обязательные чекбоксы к формам регистрации и оплаты без предустановленных галочек.
- Согласовать юридические тексты с квалифицированным юристом.
- Убедиться, что тарифы, списание лимитов, блокировка и возвраты соответствуют фактически запущенной версии Сервиса и императивным нормам закона.
