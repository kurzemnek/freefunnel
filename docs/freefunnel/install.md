# FreeFunnel v1.0: установка, эксплуатация и резервное копирование

FreeFunnel v1.0 — полностью открытая MIT-редакция self-hosted платформы мессенджер-воронок для Telegram, MAX, Webchat и API-каналов. В поставке отсутствуют проприетарные модули (`enterprise`), а первый владелец регистрируется сразу без обязательной настройки внешнего SMTP.

## Требования

- Linux amd64, Docker Engine 24+ с Docker Compose v2.
- Рекомендуемый VPS: от 2 vCPU / 4 ГБ RAM (для локальной сборки образов с нуля — от 8 ГБ RAM или подключённый swap 4 ГБ).
- Node.js `24.20.0` (для служебных скриптов `init.mjs`, `doctor.mjs`, `backup.mjs`, `restore.mjs`).

## Установка в 1 команду

Из корня репозитория:

```bash
bash deploy/freefunnel/install.sh "$HOME/freefunnel-prod" --domain https://bot.example.ru
```

Для локального запуска на `http://localhost:3123`:

```bash
bash deploy/freefunnel/install.sh "$HOME/freefunnel-local"
```

Что делает установщик:
1. Создаёт каталог экземпляра (`0700`) и файл `.env` (`0600`) со случайными 256-битными ключами (`POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY`, `REALTIME_API_KEY`, `JAVASCRIPT_EXECUTOR_TOKEN`, S3-ключи) и включает `FF_AUTO_VERIFY_FIRST_OWNER=true`, `FF_SINGLE_OWNER_MODE=true`, `FF_REQUIRE_EMAIL_VERIFICATION=false`. Существующий `.env` никогда не перезаписывается.
2. Собирает контейнеры `builder`, `worker`, `realtime`, `javascript-executor` с ограничением ротации логов (`max-size: 20m`, `max-file: 3`).
3. Поднимает PostgreSQL, Redis и S3-хранилище, применяет чистую цепочку миграций (`migrate` без демо-аккаунта `seed`).
4. Запускает приложение и воркеры и проверяет готовность через `scripts/freefunnel/doctor.mjs --workers`.
5. После запуска откройте `/auth/sign-up` и зарегистрируйте первого владельца. Все последующие самовольные регистрации автоматически закрываются (`FF_SINGLE_OWNER_MODE=true`).

## Подключение Telegram и MAX в РФ

- **Telegram (`/space/<id>/settings/channels/telegram`):** поддерживает прямой токен `@BotFather`, а также индивидуальный `SOCKS5 / socks5h / HTTP CONNECT` прокси на уровне конкретного бота и автоматический fallback отправки медиафайлов через `multipart/form-data`, если серверы Telegram не могут скачать файл по URL.
- **MAX (`/space/<id>/settings/channels/max`):** нативная поддержка `platform-api.max.ru` (с возможностью указать `platform-api2.max.ru` и прокси), проверка заголовка `X-Max-Bot-Api-Secret`, inline-кнопки, изображения и проверка подписки на канал.

## Резервное копирование и безопасное восстановление (FF-06)

Создание полной согласованной копии (PostgreSQL + S3-файлы + `.env.backup` + манифест с отпечатком `ENCRYPTION_KEY`):

```bash
node scripts/freefunnel/backup.mjs "$HOME/freefunnel-prod/.env" "$HOME/backups/ff-$(date +%F)"
```

Восстановление с проверкой совпадения `ENCRYPTION_KEY`, очисткой старых заданий Redis и удержанием активных вебинарных очередей до ручной проверки:

```bash
node scripts/freefunnel/restore.mjs "$HOME/freefunnel-prod/.env" "$HOME/backups/ff-2026-12-05" --hold-pending
```

После проверки данных в интерфейсе запустите воркеры:

```bash
docker compose --env-file "$HOME/freefunnel-prod/.env" -f deploy/freefunnel/compose.yml --profile workers up -d
```
