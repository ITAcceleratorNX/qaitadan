# QA: Справочники MVP

## Backend

- [x] Создание / просмотр / изменение услуги
- [x] Архив услуги скрывает из `status=active`, доступна в `archived`, restore работает
- [x] Пакет с CATALOG + MANUAL позициями; локальные name/price независимы от услуги
- [x] `price` пакета ≠ `estimatedItemsTotal`
- [x] Сотрудник STAFF/FREELANCER с несколькими специализациями и rateUnit
- [x] Архив/restore сотрудника
- [x] JWT обязателен; write только OPERATIONS_DIRECTOR (с PR-1b); SALES_HEAD — 403 на write, read OK
- [x] Миграции применены; ERD/API обновлены

## Frontend

- [x] Login → раздел «Справочники» с 3 вкладками
- [x] Услуги: список, поиск, фильтр, форма, архив/restore
- [x] Пакеты: состав каталог+вручную, ориентировочная сумма отдельно от цены
- [x] Сотрудники: штатные/фрилансеры, специализации, ставка+единица
- [x] Кнопки изменения только для OPERATIONS_DIRECTOR (с PR-1b)
- [x] Состояния loading / empty / error
- [x] Адаптив базовый (toolbar/tabs wrap, modal scroll)

## Регрессия фундамента

- [x] `/api/health`
- [x] `/api/auth/login` + `/api/auth/me`
