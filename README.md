# AERO

React, FastAPI и PostgreSQL для маркетплейса аренды оборудования. Начальная миграция создаёт таблицы и добавляет роли `renter` и `owner`.

## Запуск через Docker Compose

1. Скопируйте `.env.example` в `.env`.
2. Задайте случайный `SECRET_KEY` в `.env`. Ключ можно сгенерировать командой `python3 -c 'import secrets; print(secrets.token_hex(32))'`.
3. Запустите `docker compose up --build`. После запуска PostgreSQL Compose применит миграции, заполнит демо-каталог и дождётся готовности API перед запуском фронтенда.

[Сайт](http://127.0.0.1:5173) · [Документация API](http://127.0.0.1:8000/docs)

Сид добавляет 30 демо-объявлений в 10 категориях и тестовые аккаунты с адресами `@aero.ru`. Иллюстрации берутся из `backend/seed_images` без скачивания из Интернета. При повторном запуске сид обновляет иллюстрации без создания дубликатов. Чтобы отключить автозаполнение, добавьте `AERO_SEED_DEMO=0` в корневой `.env`. Вручную сид можно запустить командой `docker compose exec backend uv run python seed.py`. Загруженные фотографии хранятся в `backend/uploads`.

## Авторизация

- `POST /auth/register` принимает `email`, `name`, `password` (8–128 символов) и `role` (`renter` или `owner`).
- `POST /auth/login` принимает `email` и `password` и возвращает Bearer-токен.
- `GET /auth/me` принимает заголовок `Authorization: Bearer <токен>` и возвращает профиль с ролью.

## Тесты

В каталоге `backend` выполните `uv sync --locked` и `uv run --locked python -m pytest`. Для интеграционных тестов укажите `TEST_DATABASE_URL` для PostgreSQL с применёнными миграциями. Тестовые записи откатываются после каждого теста.

С настройками из `.env.example` интеграционные тесты можно запустить в Compose:

```sh
docker compose exec -e TEST_DATABASE_URL=postgresql+psycopg://rent:rent@db:5432/rent backend uv run python -m pytest
```
