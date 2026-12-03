# AERO — аренда оборудования

Учебный маркетплейс аренды оборудования. В каталоге можно найти технику по названию, категории, цене и датам. Арендатор отправляет заявку и следит за её статусом. Владелец публикует объявления с фотографиями, подтверждает заявки и отмечает выдачу и возврат техники.

Фронтенд написан на React и TypeScript, API — на FastAPI. PostgreSQL хранит объявления, аккаунты и заявки. Миграции выполняет Alembic.

## Быстрый запуск

Нужны запущенный Docker и команда `docker compose`. Все команды этого раздела выполняются из корня репозитория.

1. Скопируйте настройки для локального запуска.

   ```sh
   cp .env.example .env
   ```

2. Задайте случайный `SECRET_KEY` в файле `.env`. Сгенерировать ключ можно командой `openssl rand -hex 32`.
3. Соберите и запустите сервисы.

   ```sh
   docker compose up -d --build --wait
   ```

Compose запускает PostgreSQL, применяет миграции и заполняет демо-данные. Фронтенд запускается после проверки готовности API.

| Что открыть | Адрес при стандартных портах |
| --- | --- |
| Каталог | [http://127.0.0.1:5173/](http://127.0.0.1:5173/) |
| Swagger UI | [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) |
| Проверка API | [http://127.0.0.1:8000/health](http://127.0.0.1:8000/health) |

Если порт `5173` уже занят, остановите прежний dev-сервер или укажите свободный внешний порт фронтенда в [docker-compose.yaml](docker-compose.yaml). При сопоставлении `5174:5173` каталог откроется на `http://127.0.0.1:5174/`.

Если браузер не подключается сразу после запуска, проверьте готовность Vite командой `docker compose logs frontend`. Логи API доступны через `docker compose logs -f backend`.

Команда `docker compose down` останавливает сервисы. Данные PostgreSQL сохраняются в томе `pgdata`, фотографии — в каталоге `backend/uploads`.

## Демо-данные и аккаунты

При запуске создаются 30 объявлений в 10 категориях. Для них используются 33 иллюстрации из [backend/seed_images](backend/seed_images), поэтому сид работает без скачивания картинок. При перезапуске сид обновляет свои иллюстрации и переиспользует существующие объявления и аккаунты.

| Роль | Email | Куда ведёт вход |
| --- | --- | --- |
| Арендатор | `renter@aero.ru` | «Мои заявки» |
| Владелец | `owner1@aero.ru`, `owner2@aero.ru` | «Входящие заявки» |
| Администратор | `admin@aero.ru` | Каталог с ролью «Администратор» в меню аккаунта |

Пароль всех локальных демо-аккаунтов — `Test1234!`. При обычной регистрации пользователь выбирает роль арендатора или владельца.

Чтобы проверить бронирование, войдите как арендатор, найдите «Перфоратор Bosch GBH 2-26 DRE», выберите свободные даты и отправьте заявку. Затем откройте «Входящие заявки» под аккаунтом `owner1@aero.ru` и подтвердите её. Арендатор увидит новый статус и историю изменений в своём кабинете.

Чтобы пропустить автозаполнение, добавьте `AERO_SEED_DEMO=0` в корневой `.env` перед запуском. Вручную сид можно запустить командой `docker compose exec backend uv run python seed.py`.

## API

Ниже указаны пути FastAPI. Фронтенд отправляет эти запросы через прокси Vite с префиксом `/api`. Защищённые маршруты принимают заголовок `Authorization: Bearer <токен>`. Полные схемы запросов и ответов доступны в Swagger UI.

| Функция | Основные маршруты |
| --- | --- |
| Авторизация | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Каталог и календарь | `GET /categories`, `GET /equipment`, `GET /equipment/{id}`, `GET /equipment/{id}/busy-ranges` |
| Объявления владельца | `GET /owner/equipment`, `POST /owner/equipment`, `PATCH /owner/equipment/{id}` |
| Фотографии | `POST /equipment/{id}/images` с файлом в поле `file` формы `multipart/form-data`, `DELETE /equipment/{id}/images/{image_id}` |
| Заявки | `POST /bookings`, `GET /bookings`, `GET /owner/requests`, `GET /bookings/{id}`, `PATCH /bookings/{id}/status` |

## Тесты

**Бэкенд.** После запуска Compose выполните модульные и интеграционные тесты из корня репозитория. Интеграционные тесты используют PostgreSQL и откатывают свои изменения после каждого сценария.

```sh
docker compose exec backend sh -c 'TEST_DATABASE_URL="$DATABASE_URL" uv run python -m pytest -q'
```

**Фронтенд.** Нужны Node.js 22.12+ и pnpm 11. Тесты Playwright подменяют API и проверяют авторизацию, каталог, бронирование и кабинеты.

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm test:auth
pnpm build
pnpm exec playwright test --config playwright.catalog.config.ts --workers=2
```

## Структура репозитория

- [frontend/](frontend) — приложение React, компоненты интерфейса и тесты Playwright. [Документация фронтенда](frontend/README.md)
- [backend/app/](backend/app) — приложение FastAPI, модели и логика бронирования.
- [backend/alembic/](backend/alembic) — миграции PostgreSQL.
- [backend/seed.py](backend/seed.py) — загрузка демо-аккаунтов, объявлений и изображений.
