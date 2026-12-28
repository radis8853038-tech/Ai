# Правовые материалы Quasar AI

Редакция документов: 28 декабря 2026 г. (28.12.2026).

## Реквизиты оператора

Оператор и Исполнитель: плательщик налога на профессиональный доход (самозанятый) Вахитов Радис Ренатович.

- ИНН: 165130804891
- Регион и город: Республика Татарстан, г. Нижнекамск
- Сайт: https://myquasar.ru/
- Поддержка и обращения по персональным данным: support@myquasar.ru

Базы данных размещены в г. Москве у хостинг-провайдера Bitweb (bitweb.ru). Трансграничная передача персональных данных не осуществляется. Уведомление направлено в Роскомнадзор.

## Правовые документы

- Публичная оферта: offer.html
- Политика конфиденциальности: privacy.html
- Согласие на обработку персональных данных: consent.html

## Блок реквизитов в Центре настроек

```html
<section class="settings-legal">
  <h3>Юридическая информация и реквизиты</h3>
  <p class="settings-legal-owner">Оператор: плательщик налога на профессиональный доход (самозанятый) Вахитов Радис Ренатович</p>
  <p class="settings-legal-owner">ИНН: 165130804891 · Республика Татарстан, г. Нижнекамск · Сайт: https://myquasar.ru · Поддержка: support@myquasar.ru · Редакция документов: 28 декабря 2026 г. (28.12.2026)</p>
  <p class="settings-legal-owner">Базы данных размещены в г. Москве у хостинг-провайдера Bitweb (bitweb.ru). Трансграничная передача ПДн не осуществляется. Уведомление направлено в Роскомнадзор.</p>
  <p class="settings-legal-disclaimer">Ответы ИИ носят справочный характер и не являются медицинской, юридической или финансовой консультацией.</p>
  <nav class="settings-legal-links" aria-label="Правовые документы">
    <a href="offer.html" target="_blank" rel="noopener">Публичная оферта</a>
    <a href="privacy.html" target="_blank" rel="noopener">Политика конфиденциальности</a>
    <a href="consent.html" target="_blank" rel="noopener">Согласие на обработку ПДн</a>
  </nav>
</section>
```

## Компактный блок под полем ввода

```html
<footer class="site-legal-footer" aria-label="Правовая информация">
  <p>Quasar AI · Оператор/Исполнитель: плательщик налога на профессиональный доход (самозанятый) Вахитов Радис Ренатович · ИНН 165130804891 · Республика Татарстан, г. Нижнекамск</p>
  <p>Сайт: <a href="https://myquasar.ru/">https://myquasar.ru</a> · Поддержка: <a href="mailto:support@myquasar.ru">support@myquasar.ru</a> · Редакция: 28.12.2026</p>
  <p><a href="privacy.html" target="_blank" rel="noopener noreferrer">Конфиденциальность</a> · <a href="offer.html" target="_blank" rel="noopener noreferrer">Оферта</a> · <a href="consent.html" target="_blank" rel="noopener noreferrer">Согласие на ПДн</a></p>
</footer>
```

Под полем ввода также отображается дисклеймер: ответы ИИ могут содержать ошибки, важную информацию следует проверять.

## Согласие при регистрации

Галочка согласия не проставляется автоматически и не отмечается по умолчанию. Поле обязательно для завершения регистрации.

```html
<label class="auth-consent" id="register-consent-label" for="register-consent">
  <input class="auth-consent-checkbox" id="register-consent" name="consent" type="checkbox" required>
  <span class="auth-consent-text">Я принимаю условия <a href="offer.html" target="_blank" rel="noopener noreferrer">Публичной оферты</a>, <a href="privacy.html" target="_blank" rel="noopener noreferrer">Политики конфиденциальности</a> и даю <a href="consent.html" target="_blank" rel="noopener noreferrer">Согласие на обработку персональных данных</a></span>
</label>
```

Сервер независимо определяет IP-адрес и User-Agent из запроса и сохраняет факт согласия в журнале согласий. Исходный email пользователя сохраняется для входа; `normalized_email` используется только для проверки уникальности аккаунта.

## Хранение данных

Серверное приложение использует SQLite-базу `/var/lib/myquasar-data/quasar.db`. Оригинальные сообщения, файлы и данные пользователей не сокращаются в базе данных. Изменения юридических документов не затрагивают существующих пользователей и их тарифные лимиты.
