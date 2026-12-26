# API: маршруты и коды ошибок

Создаётся командой `npm run openapi -w backend` вместе с `openapi.json`, вручную не редактируется: e2e-тест документа OpenAPI сверяет файл с кодом.

Пути — без префикса `/api/v1`. Доступ — правило маршрута (§6 плана): `public` — без входа, `authenticated` — любой вошедший, иначе — разрешение из `access/policy`. Форматы, страницы и ошибки — [api.md](api.md), схемы ответов — Swagger `/api/docs` и `backend/openapi.json`.

Всего маршрутов: 405.

## analytics

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /analytics/adwave-finance/projects/summary` | `analytics.read` | Экономика проектов AdWave: итоги, охват, план и факт, версия |
| `GET /analytics/adwave-finance/projects` | `analytics.read` | Экономика проектов AdWave: договорные периоды |
| `GET /analytics/adwave-finance/projects/export` | `accrual.export` | Выгрузить экономику проектов AdWave в Excel |
| `GET /analytics/adwave-finance/projects/metrics/:metric` | `analytics.read` | Состав показателя: вошедшие и исключённые периоды с причинами |
| `GET /analytics/adwave-finance/projects/:periodId` | `analytics.read` | Период отчёта: статьи затрат, план, версии источников и правки |
| `GET /analytics/adwave-finance/accruals/summary` | `analytics.read` | Начисления AdWave за месяц: итоги и версия |
| `GET /analytics/adwave-finance/accruals` | `analytics.read` | Начисления AdWave за месяц: сотрудники |
| `GET /analytics/adwave-finance/accruals/export` | `accrual.export` | Выгрузить начисления AdWave в Excel |
| `GET /analytics/adwave-finance/accruals/:employeeId` | `analytics.read` | Начисления сотрудника: проекты, роли, компоненты и переносы |
| `GET /analytics/production-finance/projects/summary` | `analytics.read` | Экономика Production: итоги, охват, план и факт, версия |
| `GET /analytics/production-finance/projects` | `analytics.read` | Экономика Production: договорные периоды |
| `GET /analytics/production-finance/projects/export` | `accrual.export` | Выгрузить экономику Production в Excel |
| `GET /analytics/production-finance/projects/metrics/:metric` | `analytics.read` | Состав показателя: вошедшие и исключённые периоды с причинами |
| `GET /analytics/consolidated-finance/projects/summary` | `analytics.read` | Сводная экономика: итоги вместе и по направлениям, охват, версия |
| `GET /analytics/consolidated-finance/projects` | `analytics.read` | Сводная экономика: договорные периоды |
| `GET /analytics/consolidated-finance/projects/export` | `accrual.export` | Выгрузить сводную экономику в Excel |
| `GET /analytics/consolidated-finance/projects/metrics/:metric` | `analytics.read` | Состав показателя: вошедшие и исключённые периоды с причинами |
| `GET /analytics/consolidated-finance/projects/:periodId/metrics/:metric` | `analytics.read` | Состав суммы периода: статьи и основания до округления |
| `GET /analytics/consolidated-finance/accruals/summary` | `analytics.read` | Сводные начисления месяца: итоги, ведомости и версия |
| `GET /analytics/consolidated-finance/accruals` | `analytics.read` | Сводные начисления месяца: сотрудники или партнёры |
| `GET /analytics/consolidated-finance/accruals/export` | `accrual.export` | Выгрузить сводные начисления в Excel |
| `GET /analytics/consolidated-finance/accruals/:employeeId` | `analytics.read` | Получатель за месяц: части начислений со ссылками на источник |
| `GET /analytics/overview` | `analytics.read` | Управленческий обзор: продажи, проекты, команда, финансы и пролонгация в области прав |

## audit

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /access-log` | `access_log.read` | Access log: account events without financial values |
| `GET /audit` | `audit.read` | History of one record, including financial values |

## auth

| Маршрут | Доступ | Назначение |
|---|---|---|
| `POST /auth/login` | `public` | Sign in: access token in the body, refresh token in a cookie |
| `POST /auth/refresh` | `public` | New access token by the refresh cookie |
| `POST /auth/logout` | `authenticated` | End the current session immediately |
| `POST /auth/logout-all` | `authenticated` | End all sessions of the current user |
| `POST /auth/change-password` | `authenticated` | Change own password, end other sessions and start a new one |
| `GET /auth/me` | `authenticated` | Current user: roles, linked employee and permissions |

## calculations

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /deals/:dealId/calculation-context` | `deal.finance.read` | Доступные роли, наличие ставок и финансового профиля |
| `POST /deals/:dealId/calculations/preview` | `deal.finance.read` | Пересчитать без сохранения |
| `GET /deals/:dealId/calculations` | `deal.finance.read` | История версий расчёта, новые первыми |
| `POST /deals/:dealId/calculations` | `deal.write` | Создать черновик версии расчёта |
| `GET /calculations/:id` | `deal.finance.read` | Версия расчёта |
| `PUT /calculations/:id` | `deal.write` | Заменить состав черновика расчёта |
| `POST /calculations/:id/fix` | `deal.write` | Зафиксировать версию: неизменяемый снимок ставок и итогов |

## capacity

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /capacity-norms` | `workload.read` | List capacity norms |
| `POST /capacity-norms` | `references.write` | Set capacity norm from a date |
| `GET /capacity-norms/applicable` | `workload.read` | Resolve applicable capacity norm |
| `GET /capacity-norms/:id` | `workload.read` | Get capacity norm version by ID |
| `GET /capacity-norms/:id/history` | `workload.read` | List versions of the same capacity scope |
| `POST /capacity-norms/:id/versions` | `references.write` | Create a new capacity norm version |
| `POST /capacity-norms/:id/archive` | `references.write` | Archive capacity norm version |
| `POST /capacity-norms/:id/restore` | `references.write` | Restore capacity norm version |
| `GET /role-rate-cards` | `base_rates.read` | List base rates of project roles |
| `POST /role-rate-cards` | `base_rates.write` |  |
| `GET /role-rate-cards/:id` | `base_rates.read` |  |
| `GET /role-rate-cards/:id/history` | `base_rates.read` |  |
| `POST /role-rate-cards/:id/versions` | `base_rates.write` |  |
| `POST /role-rate-cards/:id/archive` | `base_rates.write` |  |
| `POST /role-rate-cards/:id/restore` | `base_rates.write` |  |

## catalog-packages

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /catalog/packages` | `catalog.read` | List packages |
| `POST /catalog/packages` | `catalog.write` | Create package with items |
| `GET /catalog/packages/:id/prices` | `catalog.read` | Price history and selection on a business date |
| `GET /catalog/packages/:id/prices/:priceId` | `catalog.read` | Get a saved catalog price version |
| `GET /catalog/packages/:id` | `catalog.read` | Get package with items |
| `PATCH /catalog/packages/:id` | `catalog.write` | Update package |
| `POST /catalog/packages/:id/archive` | `catalog.write` | Archive package |
| `POST /catalog/packages/:id/restore` | `catalog.write` | Restore package from archive |

## catalog-services

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /catalog/services` | `catalog.read` | List services |
| `POST /catalog/services` | `catalog.write` | Create service |
| `GET /catalog/services/:id/prices` | `catalog.read` | Price history and selection on a business date |
| `GET /catalog/services/:id/prices/:priceId` | `catalog.read` | Get a saved catalog price version |
| `GET /catalog/services/:id` | `catalog.read` | Get service by id |
| `PATCH /catalog/services/:id` | `catalog.write` | Update service |
| `POST /catalog/services/:id/archive` | `catalog.write` | Archive service |
| `POST /catalog/services/:id/restore` | `catalog.write` | Restore service from archive |

## client-contacts

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /clients/:clientId/contacts` | `client.read` | Контакты клиента |
| `POST /clients/:clientId/contacts` | `client.write` | Добавить контакт |
| `PATCH /client-contacts/:id` | `client.write` | Изменить контакт; isActive — архив |
| `POST /client-contacts/:id/anonymize` | `personal_data.erase` | Обезличить архивный контакт и очистить его аудит |

## clients

| Маршрут | Доступ | Назначение |
|---|---|---|
| `POST /clients/duplicates` | `client.write` | Проверить дубли перед созданием или правкой клиента |
| `GET /clients` | `client.minimal.read` | Клиенты с учётом области и набора полей |
| `POST /clients` | `client.write` | Создать клиента |
| `GET /clients/:id` | `client.minimal.read` | Карточка клиента |
| `PATCH /clients/:id` | `client.write` | Изменить клиента; isActive — архив или восстановление |

## communication-channels

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /projects/:id/communication-channels` | `project.read` | Ссылки на чаты доступного проекта |
| `GET /deals/:id/communication-channels` | `deal.read` | Ссылки на чаты доступной сделки |
| `PUT /projects/:id/communication-channels/:provider` | `project.write` | Сохранить ссылку проекта без интеграции с мессенджером |
| `PUT /deals/:id/communication-channels/:provider` | `deal.write` | Сохранить ссылку своей сделки |

## contract-launch

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /contracts/:id/launch` | `authenticated` |  |
| `POST /contracts/:id/launch/retry` | `authenticated` |  |

## contract-versions

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /contracts/:id/versions` | `contract.scope.read` | История версий договора |
| `POST /contracts/:id/versions` | `contract.write` | Создать новую версию после решения по прежней; version — договора |
| `GET /contract-versions/:id` | `contract.scope.read` | Зафиксированные условия и объёмы версии |
| `PUT /contract-versions/:id` | `contract.write` | Полностью заменить содержимое черновика, не меняя исходное КП |
| `POST /contract-versions/:id/submit` | `contract.write` | Передать версию на согласование и зафиксировать содержимое |
| `GET /contract-versions/:id/approvals` | `contract.read` | Решения по версии: кто, когда и с каким комментарием |
| `POST /contract-versions/:id/approvals` | `contract.approve` | CEO или опер. директор: согласовать или отклонить версию |

## contracts

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /contracts` | `contract.scope.read` | Договоры и приложения с доступными наборами полей |
| `POST /contracts` | `contract.write` | Создать договор из согласованного КП или приложение к подписанному договору |
| `GET /contracts/:id` | `contract.scope.read` | Карточка договора и согласованная версия |
| `PATCH /contracts/:id` | `contract.write` | Изменить название неподписанного договора |
| `GET /deals/:id/contracts` | `contract.read` | Связанные договоры и приложения сделки |
| `PUT /contracts/:id/number` | `contract.number.write` | Бухгалтер: исправить номер до подписания |
| `POST /contracts/:id/sign` | `contract.sign` | Бухгалтер: подписать согласованный договор и перевести сделку в WON |

## deals

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /deals` | `deal.amount.read` | Сделки |
| `POST /deals` | `deal.write` | Создать свою сделку |
| `GET /deals/:id` | `deal.amount.read` | Сделка: полная карточка или только сумма |
| `PATCH /deals/:id` | `deal.write` | Изменить свою сделку на 1.1–1.7 |
| `GET /deals/:id/history` | `deal.read` | История этапов сделки, новые первыми |
| `POST /deals/with-client` | `deal.write` | Создать клиента и сделку одной операцией |
| `POST /deals/:id/stage` | `deal.write` | Следующий этап до согласования договора |
| `POST /deals/:id/lose` | `deal.write` | Отказ с причиной на 1.1–1.7 |
| `PUT /deals/:id/responsible` | `deal.reassign` | Сменить ответственного РОП с проверкой направления |
| `GET /deals/:id/changes` | `deal.read` | История изменений сделки, новые первыми |
| `GET /deals/:id/notes` | `deal.read` | Потребности и коммуникации, новые первыми |
| `POST /deals/:id/notes` | `deal.write` | Записать потребность, коммуникацию или внешние данные |
| `POST /deals/:id/return` | `deal.write` | Вернуть на 1.7 с закрытием договоров и снятием предподбора (§19.1 №26) |

## document-workflow

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /document-templates` | `document_templates.read` |  |
| `POST /document-templates` | `document_templates.write` |  |
| `POST /document-templates/:id/archive` | `document_templates.write` |  |
| `GET /contract-versions/:id/reviews` | `contract.read` |  |
| `POST /contract-versions/:id/reviews` | `contract.write` |  |

## documents

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /documents` | `contract.read` | Метаданные файлов доступных сделок и договоров |

## employees

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /employees` | `employees.read` | List employees and external performers |
| `POST /employees` | `employees.write` | Create employee |
| `GET /employees/:id` | `employees.read` | Get employee by id |
| `PATCH /employees/:id` | `employees.write` | Update employee |
| `POST /employees/:id/archive` | `employees.write` | Archive employee |
| `POST /employees/:id/restore` | `employees.write` | Restore employee from archive |
| `PUT /employees/:id/account` | `compensation.write` | Link employee to a CRM account or remove the link |
| `POST /employees/:id/anonymize` | `personal_data.erase` | Erase personal data of an archived employee (irreversible) |
| `GET /employees/:employeeId/adwave-terms` | `compensation.read` | Условия оплаты AdWave сотрудника: все версии по ролям |
| `POST /employees/:employeeId/adwave-terms` | `compensation.write` | Сохранить условия: новая версия с даты, прежняя закрывается |
| `GET /employees/:employeeId/adwave-terms/proposal` | `compensation.read` | Предложенные значения: шаблон роли и грейда на дату |
| `GET /employees/:employeeId/salary-directions` | `compensation.read` | Направление, в чьей ведомости учитывается общий оклад |
| `POST /employees/:employeeId/salary-directions` | `compensation.write` | Выбрать направление для общего оклада с начала месяца |
| `GET /employees/:employeeId/payment-terms` | `compensation.read` | List payment terms of an employee |
| `POST /employees/:employeeId/payment-terms` | `compensation.write` | Set payment terms from a date |
| `GET /employees/:employeeId/payment-terms/applicable` | `compensation.read` | Resolve the applicable variable payment term |
| `GET /employees/:employeeId/payment-terms/:id` | `compensation.read` |  |
| `PUT /employees/:employeeId/payment-terms/:id` | `compensation.write` | Correct a payment term with a new version |
| `GET /employees/:employeeId/payment-terms/:id/history` | `compensation.read` |  |
| `POST /employees/:employeeId/payment-terms/:id/versions` | `compensation.write` | Create a new payment term version |

## events

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /events` | `event.read` | Календарь доступных проектов и собственных событий |
| `POST /events` | `strategy_session.write` | Предложить дату стратсессии проекта |
| `GET /events/:id` | `event.read` | Событие и его участники без открытия карточки проекта |
| `PATCH /events/:id` | `strategy_session.write` | Перенести стратсессию и сбросить прежнее согласование |
| `POST /events/:id/approve` | `strategy_session.write` | Согласовать дату стратсессии |
| `POST /events/:id/complete` | `strategy_session.write` | Отметить согласованную стратсессию проведённой |
| `POST /events/:id/cancel` | `strategy_session.write` | Отменить стратсессию с причиной |
| `POST /events/:id/participants` | `strategy_session.write` | Добавить участника стратсессии |
| `POST /events/:id/participants/:participantId/remove` | `strategy_session.write` | Снять участника незавершённого события |

## finance

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /finance/adwave-schemes` | `base_rates.read` | Схемы оплаты AdWave |
| `POST /finance/adwave-schemes` | `base_rates.write` | Создать черновик схемы AdWave |
| `PUT /finance/adwave-schemes/:id` | `base_rates.write` | Изменить черновик схемы AdWave |
| `POST /finance/adwave-schemes/:id/publish` | `base_rates.write` | Опубликовать версию схемы AdWave |
| `POST /finance/adwave-schemes/:id/archive` | `base_rates.write` | Архивировать схему AdWave |
| `GET /project-assignments/:id/adwave-rate` | `compensation.read` | Ставка назначения AdWave по периодам: источник, параметры, пропуски |
| `POST /project-assignments/:id/adwave-rate/check` | `compensation.write` | Проверить повторно: закрепить ставку, если условия уже согласованы |
| `GET /projects/:id/adwave-rates` | `compensation.read` | Ставки AdWave команды проекта |
| `GET /finance/adwave-rates/issues` | `compensation.read` | Назначения AdWave, которые требуют уточнения |
| `GET /project-periods/:id/adwave-calculation-input` | `compensation.read` | Данные периода для расчёта AdWave (без итоговых сумм зарплаты) |
| `GET /adwave-payroll/check` | `accrual.calculate` | Проверить данные месяца |
| `POST /adwave-payroll/runs` | `accrual.calculate` | Рассчитать или пересчитать месяц |
| `GET /adwave-payroll/months/:month` | `accrual.basis.read` | Действующий черновик месяца и история запусков |
| `GET /adwave-payroll/refresh` | `accrual.basis.read` | Состояние автоматического обновления месяца |
| `POST /adwave-payroll/refresh/retry` | `accrual.calculate` | Повторить обновление после сбоя |
| `GET /adwave-payroll/runs/:id/employees` | `accrual.basis.read` | Свод запуска: строка на сотрудника |
| `GET /adwave-payroll/runs/:id/employees/:employeeId` | `accrual.basis.read` | Расшифровка сотрудника: компоненты, формулы, части и поправки |
| `GET /adwave-payroll/adjustments` | `accrual.basis.read` | Поправки и штрафы месяца |
| `POST /adwave-payroll/adjustments` | `accrual.adjust` | Поправка, штраф или перенос между сотрудниками |
| `PUT /adwave-payroll/opening-balances` | `accrual.adjust` | Входящий остаток прежнего реестра на месяц |
| `GET /adwave-payroll/statements/months/:month` | `accrual.basis.read` | Ведомость месяца |
| `POST /adwave-payroll/statements` | `accrual.calculate` | Сформировать или обновить ведомость из расчёта 2.2 |
| `GET /adwave-payroll/statements/:id` | `accrual.basis.read` | Ведомость: заголовок, итоги, замечания, журнал |
| `GET /adwave-payroll/statements/:id/rows` | `accrual.basis.read` | Строки ведомости с разворотом по ролям и проектам |
| `GET /adwave-payroll/statements/:id/changes` | `accrual.basis.read` | Изменения версии относительно предыдущей |
| `GET /adwave-payroll/statements/:id/discrepancies` | `accrual.basis.read` | Расхождение защищённой ведомости с текущими данными |
| `POST /adwave-payroll/statements/:id/submit` | `accrual.calculate` | Передать на проверку |
| `POST /adwave-payroll/statements/:id/return` | `accrual.approve` | Вернуть на доработку с комментарием |
| `POST /adwave-payroll/statements/:id/approve` | `accrual.approve` | Утвердить ведомость целиком |
| `POST /adwave-payroll/statements/:id/close` | `accrual.period.close` | Закрыть месяц |
| `GET /adwave-payroll/statements/:id/export` | `accrual.export` | Выгрузить ведомость в Excel (XLSX) |
| `GET /finance/payroll-rules` | `finance.parameters.read` | Версии правил зарплаты направления |
| `POST /finance/payroll-rules` | `finance.parameters.write` | Создать черновик правил зарплаты |
| `GET /finance/payroll-rules/effective` | `finance.parameters.read` | Правила зарплаты месяца и черновик направления |
| `PUT /finance/payroll-rules/:id` | `finance.parameters.write` | Изменить черновик правил зарплаты |
| `POST /finance/payroll-rules/:id/publish` | `finance.parameters.activate` | Опубликовать правила зарплаты с выбранного месяца |
| `GET /finance/payroll-inputs` | `accrual.basis.read` | Участия в проектах направления: условия по отрезкам, объёмы, процент и готовность |
| `GET /finance/payroll-inputs/employees` | `accrual.basis.read` | Оклад и комиссия сотрудников направления: один раз на человека |
| `GET /finance/production-payroll/months/:month` | `accrual.read` | Состояние расчёта месяца |
| `GET /finance/production-payroll/runs` | `accrual.read` | Версии расчёта месяца, новые сверху |
| `POST /finance/production-payroll/runs` | `accrual.calculate` | Рассчитать или пересчитать месяц направления |
| `GET /finance/production-payroll/runs/:id` | `accrual.read` | Версия расчёта |
| `GET /finance/production-payroll/runs/:id/recipients` | `accrual.read` | Реестр начислений: одна строка на получателя |
| `GET /finance/production-payroll/runs/:id/totals` | `accrual.read` | Итоги по всей выборке реестра |
| `GET /finance/production-payroll/runs/:id/options` | `accrual.read` | Проекты и получатели версии для фильтров |
| `GET /finance/production-payroll/runs/:id/lines` | `accrual.basis.read` | Расшифровка: строки версии с основаниями |
| `POST /finance/production-payroll/adjustments` | `accrual.adjust` | Поправка сотрудника или его начисления в открытом месяце |
| `POST /finance/production-payroll/adjustments/:id/cancel` | `accrual.adjust` | Снять поправку, пока месяц открыт |
| `GET /finance/production-payroll/commissions/:periodId` | `accrual.basis.read` | Оплата клиента и база комиссии договора |
| `PUT /finance/production-payroll/commissions/:periodId` | `accrual.calculate` | Подтвердить оплату клиента и базу комиссии |
| `GET /finance/production-payroll/salaries/:employeeId/:month` | `accrual.basis.read` | Внесённый оклад за неполный месяц |
| `PUT /finance/production-payroll/salaries/:employeeId/:month` | `accrual.calculate` | Внести или отменить оклад за неполный месяц |
| `GET /finance/production-payroll/statements/months/:month` | `accrual.read` | Ведомость месяца и расчёт, из которого её формируют |
| `POST /finance/production-payroll/statements` | `accrual.calculate` | Сформировать ведомость или обновить черновик |
| `GET /finance/production-payroll/statements/:id` | `accrual.read` | Статус, актуальность, итоги и доступные действия |
| `GET /finance/production-payroll/statements/:id/versions` | `accrual.read` | Версии ведомости, новые сверху |
| `GET /finance/production-payroll/statements/:id/events` | `accrual.read` | История решений: кто, когда, какая версия, причина |
| `GET /finance/production-payroll/statements/:id/recipients` | `accrual.read` | Одна строка на получателя |
| `GET /finance/production-payroll/statements/:id/totals` | `accrual.read` | Итоги выборки по тем же фильтрам, что у списка |
| `GET /finance/production-payroll/statements/:id/options` | `accrual.read` | Проекты и получатели версии для фильтров |
| `GET /finance/production-payroll/statements/:id/lines` | `accrual.basis.read` | Расшифровка: строки версии с основаниями и переносами |
| `GET /finance/production-payroll/statements/:id/changes` | `accrual.basis.read` | Построчная разница с прежней версией или действующим расчётом |
| `POST /finance/production-payroll/statements/:id/submit` | `accrual.statement.submit` | Отправить ведомость на проверку |
| `POST /finance/production-payroll/statements/:id/return` | `accrual.statement.return` | Вернуть ведомость в черновик с комментарием |
| `POST /finance/production-payroll/statements/:id/approve` | `accrual.approve` | Утвердить ведомость и её начисления |
| `POST /finance/production-payroll/statements/:id/close` | `accrual.period.close` | Закрыть месяц и передать остатки |
| `GET /finance/production-payroll/statements/:id/carryovers` | `accrual.basis.read` | Остатки следующих месяцев и что с ними сделает закрытие |
| `GET /finance/production-payroll/statements/:id/discrepancies` | `accrual.basis.read` | Чем утверждённая ведомость отличается от новых данных |
| `POST /finance/production-payroll/statements/:id/corrections` | `accrual.adjust` | Оформить поправку ровно на расхождение |
| `POST /finance/production-payroll/statements/:id/corrections/existing` | `accrual.adjust` | Связать расхождение с уже оформленной поправкой |
| `GET /finance/production-payroll/statements/:id/export` | `accrual.export` | Выгрузить версию ведомости в Excel (XLSX) |
| `GET /finance/production-payroll/parts` | `accrual.basis.read` | Части расхода из ведомостей направления для экономики проектов |
| `GET /finance/invoices` | `invoice.read` | Счета клиентов |
| `GET /finance/payments` | `invoice.read` | Оплаты клиентов |
| `GET /finance/schedule` | `invoice.read` | График оплат клиентов |
| `GET /finance/accruals/comparison` | `accrual.read` | Сравнение месяцев по видам начислений: те же фильтры и область, что у реестра |
| `GET /finance/accruals/export` | `accrual.export` | Выгрузка реестра в CSV (UTF-8, «;»): колонки расчёта — с правом на основания |
| `GET /finance/accruals` | `accrual.read` | Начисления в разрешённой области |
| `GET /finance/accruals/totals` | `accrual.read` | Итог реестра по тем же фильтрам и области, что и список |
| `GET /finance/accruals/:id` | `accrual.read` | Детализация начисления: корректировки; основание, расчёт и история — с правом на основания |
| `GET /finance/parameter-sets` | `finance.parameters.read` | Версии плановых финансовых параметров, KZT |
| `POST /finance/parameter-sets` | `finance.parameters.write` | Создать черновик финансового профиля |
| `GET /finance/parameter-sets/on-date` | `finance.parameters.read` | Финансовый профиль агентства на дату |
| `GET /finance/parameter-sets/:id/history` | `finance.parameters.read` | История версий финансового профиля |
| `GET /finance/parameter-sets/:id` | `finance.parameters.read` | Финансовый профиль по ID |
| `PATCH /finance/parameter-sets/:id` | `finance.parameters.write` | Изменить черновик финансового профиля |
| `POST /finance/parameter-sets/:id/activate` | `finance.parameters.activate` | Активировать финансовый профиль |
| `GET /finance/accrual-periods` | `accrual.read` | Расчётные месяцы; итоги строк — в разрешённой области |
| `GET /finance/accrual-periods/:month` | `accrual.read` | Расчётный месяц: итоги по видам и блокеры |
| `POST /finance/accrual-periods/:month/preview` | `accrual.calculate` | Предпросмотр расчёта окладов и проектных ставок без записи |
| `POST /finance/accrual-periods/:month/calculate` | `accrual.calculate` | Расчёт месяца: создаёт и пересчитывает черновики, повтор безопасен |
| `POST /finance/accrual-periods/:month/confirm` | `accrual.approve` | Подтвердить месяц: после его окончания, без блокеров |
| `POST /finance/accrual-periods/:month/reopen` | `accrual.approve` | Вернуть подтверждённый месяц в работу с причиной |
| `POST /finance/accrual-periods/:month/close` | `accrual.period.close` | Закрыть подтверждённый месяц окончательно |
| `POST /finance/accruals/:id/confirm-basis` | `accrual.approve` | Подтвердить основание проектной ставки |
| `POST /finance/accruals/:id/adjustments` | `accrual.adjust` | Корректировка подтверждённого начисления: черновик текущего открытого месяца |
| `GET /finance/calendar/:year` | `finance.calendar.read` | Месяцы и исключения года |
| `PUT /finance/calendar/days/:date` | `finance.calendar.write` | Исключение дня: праздник или рабочий выходной |
| `POST /finance/calendar/months/:month/confirm` | `finance.calendar.write` | Подтвердить рабочие дни месяца |
| `POST /finance/calendar/months/:month/unconfirm` | `finance.calendar.write` | Снять подтверждение месяца, пока расчётный месяц открыт |
| `GET /employees/:employeeId/accruals` | `accrual.read` | Начисления сотрудника по месяцам, проектам, видам и статусам; со своей областью — только свои |
| `GET /finance/project-economics` | `project.finance.read` | План и расчётный факт по договорным периодам проектов |
| `GET /finance/project-economics/:periodId` | `project.finance.read` | Экономика периода; сотрудники в причинах — с правом на основания начислений |
| `GET /finance/project-economics/:periodId/breakdown` | `accrual.basis.read` | Расшифровка ФОТ периода AdWave до сотрудника, роли и месяца |
| `GET /finance/project-economics/:periodId/costs` | `project.finance.read` | Расшифровка затрат периода Production до начисления 3.2 |
| `GET /finance/accrual-summary` | `accrual.read` | Сводка начислений: месяц × направление × вид × статус |

## health

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /health/live` | `public` | Liveness: процесс отвечает (перезапуск контейнера) |
| `GET /health/ready` | `public` | Readiness: БД доступна, миграции применены, экземпляр не останавливается; иначе 503 |

## preliminary-team

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /preliminary-teams` | `preliminary_team.read` | Сделки на согласовании договора: подбор команды до подписания и число кандидатов |
| `GET /deals/:id/assignments` | `preliminary_team.read` | Предподбор команды на этапе согласования договора |
| `POST /deals/:id/assignments` | `preliminary_team.write` | Опер. директор: предподбор; version — сделки |
| `POST /preliminary-assignments/:id/replace` | `preliminary_team.write` | Опер. директор: заменить предподобранного участника |
| `POST /preliminary-assignments/:id/end` | `preliminary_team.write` | Опер. директор: снять предподобранного участника |

## private-files

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /private-files` | `authenticated` |  |
| `POST /private-files` | `authenticated` |  |
| `GET /private-files/:id/download` | `authenticated` |  |

## project-periods

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /projects/:id/periods` | `project.scope.read` | Периоды проекта, условия и доступные объёмы |
| `GET /project-periods/:id` | `project.scope.read` | Период проекта с доступным набором полей |
| `PATCH /project-periods/:id` | `project.period.write` | Ответственный за проект: исправить даты периода с аудитом |
| `POST /project-periods/:id/prolongation` | `prolongation.write` | Ответственный направления: итог пролонгации и следующий период |

## project-scope

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /projects/:id/scope-items` | `project.scope.read` | План и факт по объёмам; исполнитель видит только свои позиции |
| `GET /projects/:id/volumes` | `project.scope.read` | Объёмы по назначениям: план, принято, в работе, остаток и доступное; исполнитель видит свои |
| `PUT /projects/:id/scope-assignments` | `project.scope.assign` | Опер. директор: связать объём с назначением своего проекта |
| `PUT /projects/:id/target-scope-assignments` | `project.target.assign` | Тимлид: распределить объём своему таргетологу |

## project-team

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /projects/:id/candidates` | `project.team.write` | Опер. директор: доступные специалисты для роли, их текущие проекты и норматив |
| `GET /projects/:id/target-candidates` | `project.target.assign` | Тимлид: таргетологи своей команды для переданного проекта |
| `GET /projects/:id/assignments` | `team.read` | Команда проекта с историей назначений; условия оплаты — только при compensation.read |
| `POST /projects/:id/assignments` | `project.team.write` | Опер. директор: назначить участника; version — проекта |
| `PUT /project-assignments/:id/payment-term` | `compensation.write` | Опер. директор: выбрать условия оплаты участника (базовые или ручная ставка назначения) с даты |
| `POST /projects/:id/target-assignments` | `project.target.assign` | Тимлид: взять переданный проект и назначить своего таргетолога |
| `POST /project-assignments/:id/replace` | `project.team.write` | Опер. директор: заменить участника, сохранив прежнее назначение |
| `POST /project-assignments/:id/replace-target` | `project.target.assign` | Тимлид: заменить только своего таргетолога |
| `POST /project-assignments/:id/transfer` | `project.team.write` | Передать участие с даты: вся доля или её часть, с причиной |
| `POST /project-assignments/:id/transfer-target` | `project.target.assign` | Тимлид: передать участие своего таргетолога другому из своей команды |
| `POST /project-assignments/:id/end` | `project.team.write` | Опер. директор: закрыть назначение с причиной |
| `POST /project-assignments/:id/end-target` | `project.target.assign` | Тимлид: снять своего таргетолога, сохранив историю |
| `GET /project-assignments/:id/pay-percents` | `compensation.read` | Процент для оплаты: решения по договорным периодам, новые первыми |
| `PUT /project-assignments/:id/pay-percent` | `compensation.write` | Выбрать источник процента или ввести его вручную за период |

## projects

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /project-periods/:id/adwave-facts` | `project.finance.read` | Данные периода AdWave: услуга, суммы договора, завершение |
| `PUT /project-periods/:id/adwave-facts` | `project.period.write` | Сохранить данные периода AdWave |
| `GET /project-periods/:id/adwave-quality` | `project.quality.read` | Оценки качества участников периода AdWave |
| `PUT /project-periods/:id/adwave-quality` | `project.quality.write` | Сохранить оценку качества участника за период |
| `GET /project-launches` | `project.create` | Опер. директор: подписанные договоры без проекта («Ожидают запуска») и чего не хватает |
| `GET /project-responsibles` | `project.link.read` | Ответственные проектов, видимых читателю полностью: варианты фильтра реестра |
| `GET /projects` | `project.link.read` | Проекты: полная карточка, распределение или ссылка для учёта |
| `GET /projects/:id` | `project.link.read` | Проект с доступными наборами полей |
| `PATCH /projects/:id` | `project.write` | Опер. директор: изменить карточку и ответственного проекта |
| `POST /deals/:id/project` | `project.create` | Опер. директор: запустить проект из подписанной сделки вручную (повтор после исправления данных) |
| `GET /projects/:id/responsible-candidates` | `project.write` | Опер. директор: кого можно назначить ответственным проекта (роль и направление) |
| `POST /projects/:id/status` | `project.write` | Опер. директор: изменить статус проекта |
| `POST /projects/:id/handover` | `project.handover` | Опер. директор: передать проект тимлидам на распределение |
| `PUT /projects/:id/complexity` | `project.write` | Опер. директор: оценить сложность проекта с комментарием |
| `POST /projects/:id/team/confirm` | `project.team.write` | Опер. директор: утвердить состав команды |
| `GET /projects/:id/history` | `project.read` | Журнал проекта: карточка, периоды и назначения, новые первыми |

## prolongations

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /prolongations` | `prolongation.read` | Реестр пролонгаций: дата, ответственный, подготовка, просрочка, блокер и итог |
| `GET /prolongations/:periodId` | `prolongation.read` | Карточка пролонгации периода: отчёт, созвон, итог и история |
| `PUT /prolongations/:periodId/report` | `prolongation.write` | Ответственный: готовность предварительного отчёта, комментарий, ссылка |
| `PUT /prolongations/:periodId/call` | `prolongation.write` | Ответственный: дата созвона (событие в календаре), итоги, обратная связь и план |

## proposal-documents

| Маршрут | Доступ | Назначение |
|---|---|---|
| `POST /deals/:dealId/general-proposals` | `deal.write` |  |
| `POST /proposals/:id/revisions` | `deal.write` |  |
| `PATCH /proposals/:id/general` | `deal.write` |  |
| `GET /proposals/:id/pdf` | `deal.read` |  |

## proposals

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /deals/:dealId/proposals` | `deal.read` | Версии КП своей или доступной сделки |
| `POST /deals/:dealId/proposals` | `deal.write` | Создать очередную версию КП |
| `GET /proposals/:id` | `deal.read` | Зафиксированная версия или черновик КП |
| `PUT /proposals/:id` | `deal.write` | Заменить содержимое черновика КП |
| `GET /proposals/:id/preview` | `deal.read` | Клиентский просмотр КП без внутренней экономики |
| `POST /deals/:dealId/proposals/from-calculation` | `deal.write` | Создать КП из зафиксированной версии расчёта |
| `POST /proposals/:id/send` | `deal.write` | Зафиксировать отправленное КП |
| `POST /proposals/:id/approve` | `deal.write` | Согласовать КП с клиентом и сохранить его сумму в сделке |
| `POST /proposals/:id/reject` | `deal.write` | Зафиксировать отказ по отправленной версии КП |
| `POST /proposals/:id/confirm` | `deal.write` | Подтвердить клиентом финальную версию КП на этапе 1.7 |

## references

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /references/directions` | `references.read` | List directions |
| `POST /references/directions` | `directions.manage` | Create direction |
| `GET /references/directions/:id` | `references.read` | Get direction by id |
| `PATCH /references/directions/:id` | `directions.manage` | Update direction (code never changes) |
| `GET /references/directions/:id/complexity-levels` | `references.read` | Complexity scale of a direction (5 levels) |
| `POST /references/directions/:id/archive` | `directions.manage` | Archive direction |
| `POST /references/directions/:id/restore` | `directions.manage` | Restore direction from archive |
| `PATCH /references/complexity-levels/:id` | `references.write` | Update name, criteria or coefficient of a level |
| `GET /references/exchange-rates` | `references.read` | List exchange rates to KZT, newest first |
| `POST /references/exchange-rates` | `references.write` | Add a rate for a currency and date |
| `PATCH /references/exchange-rates/:id` | `references.write` | Correct a rate value |
| `GET /references/enums` | `references.read` | Labels of fixed values: { name: [{ code, labelRu }] } |
| `GET /references/work-units` | `references.read` | List work units |
| `POST /references/work-units` | `references.write` | Create a work unit |
| `GET /references/work-units/:id` | `references.read` | Get a work unit |
| `PATCH /references/work-units/:id` | `references.write` | Update a work unit |
| `POST /references/work-units/:id/archive` | `references.write` | Archive a work unit |
| `POST /references/work-units/:id/restore` | `references.write` | Restore a work unit |
| `GET /references/project-roles` | `references.read` | List project-roles |
| `POST /references/project-roles` | `references.write` | Add to project-roles |
| `GET /references/project-roles/:id` | `references.read` | Get one of project-roles |
| `PATCH /references/project-roles/:id` | `references.write` | Rename or reorder (project-roles) |
| `POST /references/project-roles/:id/archive` | `references.write` | Archive (project-roles) |
| `POST /references/project-roles/:id/restore` | `references.write` | Restore from archive (project-roles) |
| `GET /references/deal-loss-reasons` | `references.read` | List deal-loss-reasons |
| `POST /references/deal-loss-reasons` | `references.write` | Add to deal-loss-reasons |
| `GET /references/deal-loss-reasons/:id` | `references.read` | Get one of deal-loss-reasons |
| `PATCH /references/deal-loss-reasons/:id` | `references.write` | Rename or reorder (deal-loss-reasons) |
| `POST /references/deal-loss-reasons/:id/archive` | `references.write` | Archive (deal-loss-reasons) |
| `POST /references/deal-loss-reasons/:id/restore` | `references.write` | Restore from archive (deal-loss-reasons) |
| `GET /references/prolongation-refusal-reasons` | `references.read` | List prolongation-refusal-reasons |
| `POST /references/prolongation-refusal-reasons` | `references.write` | Add to prolongation-refusal-reasons |
| `GET /references/prolongation-refusal-reasons/:id` | `references.read` | Get one of prolongation-refusal-reasons |
| `PATCH /references/prolongation-refusal-reasons/:id` | `references.write` | Rename or reorder (prolongation-refusal-reasons) |
| `POST /references/prolongation-refusal-reasons/:id/archive` | `references.write` | Archive (prolongation-refusal-reasons) |
| `POST /references/prolongation-refusal-reasons/:id/restore` | `references.write` | Restore from archive (prolongation-refusal-reasons) |

## reporting

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /reporting/periods` | `project.read` | List reporting periods (stub) |

## roles

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /access-catalog` | `roles.read` | Access catalog: what a role can be allowed |
| `GET /roles` | `roles.read` | Roles with level, direction mode, holders and archive flag |
| `POST /roles` | `roles.manage` | Create a role |
| `POST /roles/preview` | `roles.manage` | Preview a new role: level and problems |
| `GET /roles/:id` | `roles.read` | Role with grants, directions and permissions |
| `PATCH /roles/:id` | `roles.manage` | Change a role (not a system one) |
| `POST /roles/:id/preview` | `roles.manage` | Preview role changes: grants, level, holders, problems |
| `POST /roles/:id/archive` | `roles.manage` | Archive a role: it can no longer be granted |
| `POST /roles/:id/restore` | `roles.manage` | Restore an archived role |

## specializations

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /specializations` | `employees.read` | List specializations |
| `POST /specializations` | `references.write` | Create a specialization |
| `PATCH /specializations/:id` | `references.write` | Update specialization |
| `POST /specializations/:id/archive` | `references.write` | Archive specialization |
| `POST /specializations/:id/restore` | `references.write` | Restore specialization from archive |

## tasks

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /tasks` | `task.read` | Доступные задачи, включая личные без доступа к родителю |
| `POST /tasks` | `task.create` | Поставить задачу по проекту или сделке |
| `GET /tasks/:id` | `task.read` | Задача и минимальный контекст |
| `PATCH /tasks/:id` | `task.review` | Изменить название, описание, срок или план открытой задачи (постановщик) |
| `DELETE /tasks/:id` | `task.delete` | Удалить ошибочную неначатую задачу с сохранением аудита |
| `POST /tasks/:id/reassign-assignee` | `task.create` | Заменить исполнителя незавершённой задачи: статус ASSIGNED, причина в истории |
| `POST /tasks/:id/start` | `task.execute` | Начать свою задачу или вернуться к ней после доработки |
| `POST /tasks/:id/submit` | `task.execute` | Сдать новую версию результата: описание, ссылки, файлы, количество и длительности |
| `POST /tasks/:id/submit-on-behalf` | `task.review` | Сдать версию за исполнителя без учётной записи |
| `POST /tasks/:id/rework` | `task.review` | Вернуть на доработку как текущий постановщик |
| `POST /tasks/:id/accept` | `task.review` | Принять текущую версию результата; объём — её количество, повтор возвращает ту же приёмку |
| `POST /tasks/:id/cancel` | `task.cancel` | Отменить начатую задачу с причиной |
| `POST /tasks/:id/reassign-assigner` | `task.reassign` | Передать задачу постановщика, который уволен, отключён или не участвует в проекте |
| `GET /tasks/options` | `task.create` | Форма постановки: кому можно поставить задачу и доступный объём их распределений |
| `GET /tasks/:id/history` | `task.read` | История статусов задачи |
| `GET /tasks/:id/acceptance` | `task.read` | Зафиксированная приёмка задачи |
| `GET /tasks/:id/submissions` | `task.read` | Версии результата задачи, новые сначала |
| `POST /tasks/:id/files` | `task.execute` | Приложить файл результата до сдачи (исполнитель, до 5 МБ); id передаётся в fileIds сдачи |
| `GET /tasks/:id/files/:fileId` | `task.read` | Скачать файл задачи |
| `GET /tasks/:id/timeline` | `task.read` | Лента задачи по времени: переходы с причинами и версиями, комментарии, правки полей |
| `GET /tasks/:id/comments` | `task.read` | Комментарии задачи по времени |
| `POST /tasks/:id/comments` | `task.read` | Добавить комментарий; статус задачи не меняется |
| `PUT /tasks/:id/shoot` | `task.read` | Назначить или перенести выезд задачи |
| `POST /tasks/:id/shoot/cancel` | `task.read` | Отменить выезд задачи с причиной |
| `POST /events/:id/approve-shoot` | `event.read` | Согласовать выезд: только его согласующий |

## users

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /users` | `users.manage` | List users, optionally only holders of a role |
| `POST /users` | `users.manage` | Create user with one or more roles |
| `GET /users/assignees` | `employees.write` | Active users for responsible/manager assignment |
| `GET /users/:id` | `users.manage` | Get user by id |
| `PUT /users/:id/roles` | `users.manage` | Replace all roles of a user (not your own) |
| `POST /users/:id/reset-password` | `users.manage` | Reset password and end all sessions of a user (not your own) |
| `POST /users/:id/deactivate` | `users.manage` | Block a user and end all their sessions |
| `POST /users/:id/activate` | `users.manage` | Unblock a user |

## workload

| Маршрут | Доступ | Назначение |
|---|---|---|
| `GET /workload` | `workload.read` | Загрузка сотрудников: активные проекты против норматива, предупреждения |
| `GET /workload/employees/:employeeId` | `workload.read` | Загрузка сотрудника по проектам и периодам: план, факт, остаток и нормативы |
| `GET /accrual-bases` | `accrual.basis.read` | Основания начислений: принятые работы со снимком условий оплаты, без сумм |

## Коды ошибок

Ответ: `{ "success": false, "error": { "code", "message", "details?", "requestId" } }`. Код стабилен, текст — для пользователя. Источник — `src/platform/errors/error-catalog.ts` и файлы модулей рядом с ним; ошибки ограничений БД переводит `constraint-errors.ts`.

Всего кодов: 298.

| Код | HTTP | Сообщение |
|---|---|---|
| `ACCOUNT_ALREADY_LINKED` | 409 | Эта учётная запись уже связана с другим сотрудником |
| `ACCOUNT_MANAGED_IN_APP` | 403 | Этой учётной записью управляют в разделе «Пользователи», а не командой на сервере |
| `ACCRUAL_ADJUSTMENT_INVALID` | 422 | Корректировка относится к подтверждённому начислению, повторяет его основание, требует причину и не делает итог отрицательным |
| `ACCRUAL_BASIS_INVALID` | 422 | Основание начисления должно соответствовать сотруднику, проекту, периоду и валюте |
| `ACCRUAL_BASIS_NOT_CONFIRMED` | 409 | Сначала подтвердите основание проектной ставки |
| `ACCRUAL_EXPORT_TOO_LARGE` | 422 | В выгрузку попадает больше 10 000 строк: сузьте фильтры, например по месяцу |
| `ACCRUAL_NOT_APPROVED` | 409 | Корректировать можно только подтверждённое начисление |
| `ACCRUAL_PERIOD_CLOSED` | 409 | Расчётный месяц подтверждён или закрыт: начисления в нём не меняются, исправление — корректировкой в открытом месяце |
| `ACCRUAL_PERIOD_HAS_BLOCKERS` | 409 | В месяце есть черновики или строки «Требует уточнения»: подтвердите или уточните их |
| `ACCRUAL_PERIOD_HAS_STATEMENT` | 409 | За этот месяц есть ведомость Production. Утвердите и закройте его в разделе «Зарплата → Production → Ведомости» |
| `ACCRUAL_PERIOD_NOT_ENDED` | 409 | Месяц ещё не закончился: подтвердить его можно со следующего дня |
| `ACCRUAL_PERIOD_STATUS_INVALID` | 409 | Такой переход статуса расчётного месяца недоступен |
| `ACCRUAL_STATUS_INVALID` | 409 | Действие недоступно в текущем статусе начисления |
| `ADWAVE_ADJUSTMENT_INVALID` | 422 | Проверьте поправку: месяц, сумму (штраф — положительное число) и основание |
| `ADWAVE_DIRECTION_UNAVAILABLE` | 422 | Направление со схемами оплаты AdWave не найдено или выключено |
| `ADWAVE_PAYROLL_CONFLICT` | 409 | Расчёт этого месяца уже обновил другой пользователь. Обновите страницу и проверьте результат |
| `ADWAVE_PAYROLL_KEY_REUSED` | 422 | Ключ повтора уже использован для другого запроса |
| `ADWAVE_PAYROLL_MONTH_LOCKED` | 409 | Месяц подтверждён или закрыт: расчёт доступен только для чтения. Изменение оформляется отдельной корректировкой |
| `ADWAVE_PERIOD_CONFLICT` | 409 | Для этой роли уже есть версия с пересекающимся сроком |
| `ADWAVE_QUALITY_INVALID` | 422 | Каждый критерий оценки — целое число от 0 до 3 |
| `ADWAVE_QUALITY_NOT_ASSIGNED` | 422 | Сотрудник не участвует в этом периоде проекта в указанной роли |
| `ADWAVE_ROLE_NOT_ALLOWED` | 422 | В проекте AdWave участвуют только таргетолог, тимлид и копирайтер: оплату других ролей AdWave не считает |
| `ADWAVE_SCHEME_INVALID` | 422 | Проверьте указанное поле схемы AdWave |
| `ADWAVE_STATEMENT_BLOCKED` | 409 | Ведомость нельзя передать или утвердить: есть замечания. Исправьте источник в расчёте, пересчитайте и сформируйте новую версию |
| `ADWAVE_STATEMENT_CONFLICT` | 409 | Ведомость уже изменил другой пользователь: версия устарела. Обновите страницу и проверьте изменения |
| `ADWAVE_STATEMENT_LOCKED` | 409 | Ведомость утверждена или закрыта: новую версию сформировать нельзя. Исправление — поправкой в открытом месяце |
| `ADWAVE_STATEMENT_NO_RUN` | 409 | Для месяца нет действующего расчёта. Сначала рассчитайте месяц |
| `ADWAVE_STATEMENT_REASON_REQUIRED` | 422 | Укажите причину возврата на доработку |
| `ADWAVE_STATEMENT_TARGET_LOCKED` | 409 | Месяц переноса уже утверждён или закрыт с другой суммой. Нужна поправка на разницу в открытом месяце со ссылкой на перенос |
| `ADWAVE_STATEMENT_TRANSITION` | 409 | Это действие недоступно в текущем статусе ведомости. Обновите страницу |
| `ADWAVE_TERMS_INVALID` | 422 | Проверьте указанное поле условий оплаты AdWave |
| `ADWAVE_TERMS_ONLY` | 422 | Обычные условия оплаты в AdWave не действуют. Заполните «Условия оплаты AdWave» в карточке сотрудника |
| `ADWAVE_TERMS_PERIOD_CONFLICT` | 409 | С этой даты у сотрудника уже есть условия для этой роли. Выберите другую дату начала |
| `ANALYTICS_RANGE_INVALID` | 422 | Период обзора: дата «с» не позже даты «по», не длиннее года |
| `ASSIGNMENT_CLOSED` | 422 | Назначение уже закрыто. Его история не изменяется |
| `ASSIGNMENT_EMPLOYEE_INVALID` | 422 | Выберите действующего сотрудника нужного направления и специализации |
| `ASSIGNMENT_HANDOVER_OVER_REMAINDER` | 422 | Передать можно только остаток плана: без принятых работ и незакрытых задач прежнего исполнителя |
| `ASSIGNMENT_OUTSIDE_PERIOD` | 422 | Даты участия должны лежать внутри периода проекта |
| `ASSIGNMENT_OVERLAP` | 409 | У сотрудника уже есть назначение на эту роль в указанный срок |
| `ASSIGNMENT_PAYMENT_TERM_INVALID` | 422 | Выберите условия оплаты этого сотрудника, действующие на дату назначения |
| `ASSIGNMENT_PAY_PERCENT_INVALID` | 422 | Значение процента нужно только при ручном вводе: число от 0, до четырёх знаков после точки |
| `ASSIGNMENT_PAY_PERCENT_NOT_USED` | 422 | Зарплата этого направления считается по схемам AdWave: процент назначения не используется |
| `ASSIGNMENT_PAY_PERCENT_PERIOD_INVALID` | 422 | Выберите договорный период, в котором сотрудник участвует в проекте |
| `ASSIGNMENT_PERIOD_INVALID` | 422 | Проверьте срок назначения |
| `ASSIGNMENT_REPLACEMENT_REASON_REQUIRED` | 422 | Укажите причину замены |
| `ASSIGNMENT_SHARE_EXCEEDED` | 409 | Сумма долей по роли превышает 100 %. Уменьшите долю или измените даты |
| `ASSIGNMENT_SHARE_INVALID` | 422 | Доля участия — больше 0 и не выше 100 %, до четырёх знаков после запятой |
| `ASSIGNMENT_TERM_DATE_INVALID` | 422 | Дата смены условий — не раньше последней смены и до конца участия в проекте |
| `BAD_REQUEST` | 400 | Некорректный запрос |
| `BASE_RATE_EXISTS` | 409 | Базовая ставка с этой даты уже существует в этой области |
| `BASE_RATE_FIELDS_INVALID` | 422 | Суммы и плановое число проектов не соответствуют выбранной схеме |
| `BASE_RATE_SCOPE_INVALID` | 422 | У старой ставки не указана специализация |
| `BASE_RATE_TIERS_INVALID` | 422 | Тарифные интервалы допускаются только для сдельной схемы |
| `BASE_RATE_TIERS_REQUIRED` | 422 | Для сдельной ставки задайте тарифные интервалы |
| `BUSINESS_RULE_VIOLATION` | 422 | Действие нарушает правило системы |
| `CALCULATION_INCOMPLETE` | 422 | Расчёт неполный: заполните цену, команду и проверьте ставки и финансовый профиль |
| `CALCULATION_REQUIRED` | 422 | Сначала зафиксируйте расчёт проекта |
| `CALCULATION_RESOURCE_INVALID` | 422 | Проверьте команду: количество 1–100, объём больше нуля, сумма не отрицательная |
| `CALCULATION_STAGE_INVALID` | 422 | Расчёт проекта меняют только на этапах 1.4–1.6 открытой сделки |
| `CALENDAR_DAY_INVALID` | 422 | Исключение календаря — праздник в будний день или рабочий выходной с названием |
| `CALENDAR_MONTH_CONFIRMED` | 409 | Месяц производственного календаря подтверждён или используется подтверждённым расчётом |
| `CAPACITY_NORM_CONTEXT_INVALID` | 422 | Проверьте контекст, уровень и период норматива |
| `CAPACITY_NORM_EXISTS` | 409 | Такой норматив с этой даты уже есть. Укажите другую дату |
| `CAPACITY_NORM_SCOPE_INVALID` | 422 | Специализация норматива должна соответствовать роли и выбранному направлению |
| `CAPACITY_NORM_SUBJECT_REQUIRED` | 422 | Укажите специализацию, роль в проекте или сотрудника |
| `CAPACITY_NORM_UNIT_INVALID` | 422 | Для числового объёма нужна единица работ; для количества проектов она не указывается |
| `CAPACITY_NORM_VALUE_INVALID` | 422 | Задайте положительный ориентир, полный диапазон или только комментарий; число проектов должно быть целым |
| `CATALOG_DIRECTION_MISMATCH` | 422 | Выбранная услуга или пакет не подходит направлению сделки |
| `CATALOG_PRICE_PERIOD_EXISTS` | 409 | На эту дату уже задана версия цены |
| `CHANNEL_ADDRESS_REQUIRED` | 422 | Укажите ссылку или внешний идентификатор чата |
| `CHECK_VIOLATION` | 422 | Данные нарушают правило системы |
| `CLIENT_DUPLICATE_HIDDEN` | 409 | Похожий клиент уже есть в системе, но недоступен вам. Обратитесь к руководителю |
| `CLIENT_IDENTIFIER_EXISTS` | 409 | Клиент с таким БИН уже существует |
| `CLIENT_IDENTIFIER_INVALID` | 422 | Проверьте БИН/ИИН: нужны 12 цифр с верной контрольной суммой |
| `CLIENT_NOT_AVAILABLE` | 422 | Выберите действующего клиента, к которому у вас есть доступ |
| `COMMISSION_PAID_IN_FUTURE` | 422 | Оплату клиента отмечают, когда она уже поступила |
| `CONCURRENT_MODIFICATION` | 409 | Запись изменил другой пользователь. Обновите страницу |
| `CONFLICT` | 409 | Действие конфликтует с текущими данными |
| `CONTACT_ACTIVE` | 422 | Сначала отправьте контакт в архив |
| `CONTACT_ANONYMIZED` | 422 | Данные контакта обезличены, карточку нельзя изменить |
| `CONTACT_NOT_AVAILABLE` | 422 | Выберите действующий контакт этого клиента |
| `CONTACT_PRIMARY_EXISTS` | 409 | У клиента уже есть основной контакт. Сначала уберите прежнюю отметку |
| `CONTRACT_AMOUNT_TOO_LARGE` | 422 | Сумма договора превышает допустимый размер. Проверьте цены, количество и курс |
| `CONTRACT_APPROVAL_REQUIRED` | 422 | Перед подписанием согласуйте актуальную версию договора |
| `CONTRACT_COMMERCIAL_MISMATCH` | 422 | Цена или состав договора расходятся с подтверждённым КП. Сначала согласуйте коммерческие изменения |
| `CONTRACT_DEAL_STAGE_INVALID` | 422 | Договор создаётся на этапе согласования, приложение — к подписанному договору |
| `CONTRACT_DISCOUNT_INVALID` | 422 | Скидка не может превышать сумму позиций договора |
| `CONTRACT_ITEMS_REQUIRED` | 422 | Добавьте хотя бы одну позицию договора |
| `CONTRACT_ITEM_INVALID` | 422 | Проверьте источник, количество и единицу объёма позиции договора |
| `CONTRACT_NUMBER_EXISTS` | 409 | Договор с таким номером уже есть. Укажите другой номер |
| `CONTRACT_NUMBER_TOO_LONG` | 422 | Номер приложения слишком длинный. Проверьте номер основного договора |
| `CONTRACT_PARENT_INVALID` | 422 | Выберите подписанный основной договор этой сделки |
| `CONTRACT_PERIOD_INVALID` | 422 | Проверьте даты и длительность периода сотрудничества |
| `CONTRACT_REJECTION_REASON_REQUIRED` | 422 | Укажите причину отклонения версии |
| `CONTRACT_SIGNED` | 422 | Подписанный договор изменить нельзя. Оформите приложение |
| `CONTRACT_SIGNING_INCOMPLETE` | 422 | Нужны согласованная редакция, приложение, подписанный файл и сроки проекта |
| `CONTRACT_STATE_INVALID` | 422 | Действие недоступно в текущем статусе договора |
| `CONTRACT_TEMPLATE_INVALID` | 422 | Выберите действующую версию шаблона |
| `CONTRACT_VERSION_LOCKED` | 422 | Эта версия зафиксирована. Создайте новую версию договора |
| `CONTRACT_VERSION_STATE_INVALID` | 422 | Действие недоступно в текущем статусе версии договора |
| `CURRENCY_MISMATCH` | 422 | Нельзя складывать или сравнивать суммы в разных валютах |
| `CURRENT_PASSWORD_INVALID` | 422 | Текущий пароль указан неверно |
| `DEAL_AMOUNT_FROM_PROPOSAL` | 422 | Сумма сделки взята из согласованного КП. Создайте и согласуйте новую версию |
| `DEAL_CLOSED` | 422 | Сделка закрыта, изменить её нельзя |
| `DEAL_DIRECTION_REQUIRED` | 422 | С этапа расчёта проекта нужно выбрать направление |
| `DEAL_LOSS_NOT_ALLOWED` | 422 | Отказ возможен только на этапах 1.1–1.7. На согласовании и после подписания договора отказ недоступен |
| `DEAL_LOSS_REASON_REQUIRED` | 422 | Укажите причину отказа и комментарий |
| `DEAL_NOTE_EXTERNAL_STAGE` | 422 | Внешние данные отмечаются только на этапах 1.4–1.7 |
| `DEAL_RESPONSIBLE_INVALID` | 422 | Ответственным должен быть действующий РОП с доступом к направлению сделки |
| `DEAL_STAGE_INVALID` | 422 | Этот переход недоступен. Обновите карточку и проверьте текущий этап |
| `DIRECTION_NOT_AVAILABLE` | 422 | Такого направления нет или оно в архиве. Выберите действующее направление |
| `DOCUMENT_BINDING_INVALID` | 422 | Файл не соответствует сделке, версии или её статусу |
| `DOCUMENT_BINDING_REQUIRED` | 422 | Укажите запись, к которой относится файл |
| `DOCUMENT_FILES_REQUIRED` | 422 | Прикрепите редакцию договора и приложение с объёмами |
| `DOCUMENT_FILE_INVALID` | 422 | Разрешены безопасные PDF и DOCX до 5 МБ. Проверьте содержимое файла |
| `DOCUMENT_RETURN_NOT_APPROVED` | 422 | Возврат с согласования договора на 1.7 не утверждён |
| `EMPLOYEE_ACTIVE` | 422 | Обезличить можно только архивную карточку. Сначала отправьте сотрудника в архив |
| `EMPLOYEE_ANONYMIZED` | 422 | Данные сотрудника обезличены, поэтому карточку нельзя изменить |
| `EMPLOYEE_HAS_ASSIGNMENTS` | 409 | У сотрудника есть открытые назначения. Перед архивированием передайте или закройте их |
| `EMPLOYEE_NOT_AVAILABLE` | 422 | Такого сотрудника нет или он в архиве. Выберите действующего сотрудника |
| `EMPLOYEE_PROJECT_QUALIFICATION_REQUIRED` | 422 | Для проектного исполнителя укажите хотя бы одно направление и специализацию |
| `EMPLOYEE_SPECIALIZATION_DIRECTION_INVALID` | 422 | Специализация не подходит направлениям сотрудника или его открытым назначениям |
| `EMPLOYEE_SPECIALIZATION_DUPLICATE` | 422 | Одна и та же специализация сотрудника указана несколько раз |
| `EVENT_APPROVAL_REQUIRED` | 422 | Сначала согласуйте дату события |
| `EVENT_CLOSED` | 422 | Событие уже завершено или отменено |
| `EVENT_DATES_INVALID` | 422 | Время события указано неверно: окончание раньше начала, нет начала или указаны и время, и дни целиком |
| `EVENT_PARTICIPANT_INVALID` | 422 | Выберите одного действующего участника; контакт должен относиться к клиенту события |
| `EXCHANGE_RATE_EXISTS` | 409 | Курс этой валюты на эту дату уже есть. Исправьте его |
| `EXCHANGE_RATE_REQUIRED` | 422 | Для валютного КП выберите дату с курсом из справочника |
| `EXCLUSION_VIOLATION` | 409 | Запись пересекается по срокам с существующей |
| `EXTERNAL_EMPLOYEE_ACCOUNT_FORBIDDEN` | 422 | У внешнего исполнителя не может быть учётной записи. Если сотрудник стал внешним, сначала уберите связь с его учётной записью |
| `FINAL_PROPOSAL_REQUIRED` | 422 | Перед согласованием договора согласуйте финальное КП |
| `FINANCE_INPUT_INVALID` | 422 | Проверьте суммы, плановую выручку и ставку налога |
| `FINANCE_REPORT_CHANGED` | 409 | Данные отчёта изменились. Обновите отчёт |
| `FINANCE_REPORT_OUTDATED` | 409 | Данные отчёта обновляются или устарели: выгрузка станет доступна после обновления |
| `FINANCE_REPORT_SOURCE_UNAVAILABLE` | 409 | Одно из направлений сейчас не отвечает: полный сводный файл не выдаётся. Повторите позже |
| `FINANCIAL_RECORD_IMMUTABLE` | 409 | Зафиксированную финансовую запись нельзя изменить; оформите новую версию или корректировку |
| `FORBIDDEN` | 403 | Недостаточно прав для этого действия |
| `IDEMPOTENCY_KEY_REUSED` | 409 | Этот ключ повтора уже использован для другого запроса. Обновите страницу и повторите действие |
| `INTERNAL_ERROR` | 500 | Внутренняя ошибка сервера. Сообщите requestId в поддержку |
| `INVALID_CREDENTIALS` | 401 | Неверный email или пароль |
| `MANAGEMENT_ACCOUNT_FORBIDDEN` | 403 | Учётными записями с доступом к деньгам, ставкам и личным данным управляют только CEO и операционный директор |
| `NOT_FOUND` | 404 | Запись не найдена |
| `ORGANIZATION_MUST_BE_EXTERNAL` | 422 | Организация может быть только внешним исполнителем |
| `OWN_ACCOUNT_CHANGE_FORBIDDEN` | 422 | Это действие нельзя выполнить со своей учётной записью |
| `OWN_ROLES_CHANGE_FORBIDDEN` | 422 | Нельзя менять собственные роли. Попросите другого администратора |
| `PACKAGE_CATALOG_ITEM_REQUIRED` | 400 | Добавьте хотя бы одну услугу из каталога |
| `PACKAGE_ITEM_SERVICE_INVALID` | 422 | Для позиции из каталога выберите услугу. У ручной позиции услуги быть не может |
| `PACKAGE_NOT_AVAILABLE` | 422 | Выберите действующий пакет |
| `PACKAGE_SERVICE_DUPLICATE` | 409 | Услуга повторяется в составе пакета |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Сначала смените одноразовый пароль |
| `PASSWORD_LENGTH_INVALID` | 422 | Пароль должен быть не короче 10 символов и не длиннее 72 байт (около 36 русских букв) |
| `PASSWORD_REUSED` | 422 | Новый пароль должен отличаться от текущего |
| `PASSWORD_TOO_WEAK` | 422 | Пароль слишком простой. Придумайте фразу из нескольких случайных слов, не связанных с вами и компанией |
| `PAYLOAD_TOO_LARGE` | 413 | Слишком большой запрос |
| `PAYMENT_SCHEME_NOT_SUPPORTED` | 422 | Схема оплаты пока не поддерживается |
| `PAYMENT_TERMS_ASSIGNMENT_INVALID` | 422 | Индивидуальную ставку можно задать только действующему назначению этого сотрудника, с даты в пределах назначения и без области |
| `PAYMENT_TERMS_EXIST` | 409 | Оклад или тариф этой области уже действует в указанном периоде. Выберите другую дату или область |
| `PAYMENT_TERMS_FIELDS_INVALID` | 422 | Заполните только поля выбранной схемы оплаты. Если расчёт ручной, нужен комментарий |
| `PAYROLL_CARRYOVER_TARGET_LOCKED` | 409 | Следующий месяц уже утверждён с другой суммой остатка. Оформите поправку на разницу и закройте месяц снова |
| `PAYROLL_CORRECTION_CHANGED` | 409 | Расхождение изменилось или его уже исправили. Обновите список и проверьте сумму |
| `PAYROLL_CORRECTION_MISMATCH` | 422 | Эта поправка не подходит: получатель, проект и сумма должны совпадать с расхождением |
| `PAYROLL_CORRECTION_MONTH_INVALID` | 422 | Поправку проводят в открытом месяце после месяца расхождения |
| `PAYROLL_CORRECTION_USED` | 409 | Эта поправка уже закрыла другое расхождение. Выберите другую |
| `PAYROLL_PART_ALREADY_COUNTED` | 409 | Часть начислений уже учтена в другой ведомости. Обновите ведомость и проверьте, где учтён оклад |
| `PAYROLL_RECIPIENT_UNAVAILABLE` | 422 | Этот человек не относится к выбранному направлению |
| `PAYROLL_RULES_DRAFT_EXISTS` | 409 | У направления уже есть черновик правил. Измените или опубликуйте его |
| `PAYROLL_RULES_MONTH_LOCKED` | 409 | Этот или более поздний месяц уже подтверждён или закрыт. Выберите месяц после него |
| `PAYROLL_RULES_PUBLISHED` | 409 | Опубликованные правила не меняются. Создайте новую версию с нужного месяца |
| `PAYROLL_RUN_OUTDATED` | 409 | Расчёт уже обновили. Посмотрите новую версию и при необходимости пересчитайте |
| `PAYROLL_STATEMENT_BLOCKED` | 409 | В ведомости есть строки, которые нужно исправить до отправки и утверждения |
| `PAYROLL_STATEMENT_EMPTY` | 409 | В расчёте месяца нет ни одной строки: формировать нечего |
| `PAYROLL_STATEMENT_LOCKED` | 409 | Ведомость за этот месяц утверждена: суммы в ней не меняются. Оформите поправку в открытом месяце |
| `PAYROLL_STATEMENT_NO_RUN` | 409 | Месяц ещё не рассчитан. Сначала рассчитайте его в «Начислениях» |
| `PAYROLL_STATEMENT_OUTDATED` | 409 | Данные расчёта изменились. Обновите ведомость и проверьте разницу |
| `PAYROLL_STATEMENT_SELF_APPROVAL` | 409 | В ведомости есть ваша строка. По правилам направления её утверждает другой сотрудник |
| `PAYROLL_STATEMENT_TRANSITION` | 409 | Это действие недоступно в текущем статусе ведомости. Обновите страницу |
| `PERIOD_FACTS_INVALID` | 422 | Проверьте указанное поле данных периода |
| `PERIOD_TERMINATION_OUTSIDE` | 422 | Дата расторжения должна быть внутри периода проекта. Исправьте дату |
| `PRODUCTION_DIRECTION_UNAVAILABLE` | 422 | Выберите действующее направление Production |
| `PROJECT_ALREADY_CLAIMED` | 409 | Проект уже взял в работу другой тимлид |
| `PROJECT_ALREADY_EXISTS_FOR_DEAL` | 409 | По этой сделке проект уже создан |
| `PROJECT_CLOSED` | 422 | Проект завершён: изменения недоступны |
| `PROJECT_COMPLEXITY_INVALID` | 422 | Выберите уровень сложности из шкалы направления проекта |
| `PROJECT_DIRECTION_MISMATCH` | 422 | Проект и его документы должны относиться к одной сделке и направлению |
| `PROJECT_DISTRIBUTION_FORBIDDEN` | 403 | Тимлид назначает только таргетолога своей команды в переданный проект |
| `PROJECT_LAUNCH_BLOCKED` | 422 | Проект нельзя запустить: в договоре не хватает данных (список — в details.problems) |
| `PROJECT_LAUNCH_SCOPE_EMPTY` | 422 | В согласованной версии договора нет позиций работ |
| `PROJECT_LAUNCH_START_MISSING` | 422 | В договоре нет даты начала и даты подписания |
| `PROJECT_LAUNCH_UNIT_MISSING` | 422 | У позиции договора с объёмом не указана единица работ |
| `PROJECT_PERIOD_DECIDED` | 422 | По этому периоду уже записано решение о продлении |
| `PROJECT_PERIOD_INVALID` | 422 | Дата окончания периода не может быть раньше начала |
| `PROJECT_PERIOD_NOT_STARTED` | 422 | Период ещё не начался: итог пролонгации записывается по идущему периоду |
| `PROJECT_PERIOD_OVERLAP` | 409 | Период пересекается с другим периодом проекта |
| `PROJECT_PERIOD_REQUIRED` | 422 | Укажите даты периода или длительность в версии договора |
| `PROJECT_RESPONSIBLE_INVALID` | 422 | Выберите действующего ответственного с нужной ролью в направлении проекта |
| `PROJECT_RESPONSIBLE_REQUIRED` | 422 | Сначала назначьте ответственного за проект |
| `PROJECT_ROLE_NOT_AVAILABLE` | 422 | Такой роли в проекте нет или она в архиве. Выберите действующую роль |
| `PROJECT_SCOPE_BELOW_COMMITTED` | 422 | Нельзя распределить меньше, чем уже принято и поставлено в работу по задачам |
| `PROJECT_SCOPE_INVALID` | 422 | Позиция и назначение должны принадлежать этому проекту |
| `PROJECT_SCOPE_VOLUME_INVALID` | 422 | Проверьте распределённый объём и единицу работ |
| `PROJECT_SIGNED_CONTRACT_REQUIRED` | 422 | Создайте проект из выигранной сделки с подписанным основным договором |
| `PROJECT_STATUS_INVALID` | 422 | Такой переход статуса проекта недоступен |
| `PROJECT_STRATEGY_SESSION_REQUIRED` | 422 | Сначала проведите стратсессию |
| `PROJECT_TEAM_EMPTY` | 422 | Утвердить можно только состав хотя бы из одного участника |
| `PROJECT_TEAM_NOT_CONFIRMED` | 422 | Сначала утвердите состав команды |
| `PROJECT_TEAM_UNDECIDED` | 422 | Примите решение по каждому кандидату из подбора |
| `PROLONGATION_CALL_INCOMPLETE` | 422 | Для проведённого созвона укажите дату и итоги |
| `PROLONGATION_CALL_REQUIRED` | 422 | «Продлён» записывается после проведённого созвона с клиентом |
| `PROLONGATION_OWNER_REQUIRED` | 403 | Итог пролонгации записывает назначенный ответственный направления |
| `PROLONGATION_REASON_REQUIRED` | 422 | Выберите причину непродления проекта |
| `PROLONGATION_REPORT_URL_INVALID` | 422 | Ссылка на отчёт должна начинаться с http:// или https:// |
| `PROPOSAL_AMOUNT_TOO_LARGE` | 422 | Сумма КП превышает допустимый размер. Проверьте количество, цены и курс |
| `PROPOSAL_CALCULATION_IMMUTABLE` | 422 | Цена и состав взяты из расчёта. Для изменений создайте новую версию расчёта и КП |
| `PROPOSAL_CALCULATION_REPLACED` | 422 | Расчёт заменён новой версией. Создайте КП на основе актуального расчёта |
| `PROPOSAL_CONFIRMATION_INVALID` | 422 | Нужны комментарий клиента и дата подтверждения не позднее сегодняшней |
| `PROPOSAL_CONFIRMATION_REQUIRED` | 422 | На этапе 1.7 выберите отправленное финальное КП из расчёта и укажите подтверждение клиента |
| `PROPOSAL_DISCOUNT_INVALID` | 422 | Скидка не может превышать сумму позиций |
| `PROPOSAL_ITEMS_REQUIRED` | 422 | Добавьте хотя бы одну позицию КП |
| `PROPOSAL_ITEM_INVALID` | 422 | Проверьте источник, количество и единицу объёма позиции КП |
| `PROPOSAL_LOCKED` | 422 | Эта версия КП зафиксирована. Создайте новую версию |
| `PROPOSAL_STATE_INVALID` | 422 | Действие недоступно в текущем статусе КП |
| `REFERENCE_VIOLATION` | 409 | Связанная запись не найдена или используется в других данных |
| `ROLE_ARCHIVED` | 422 | Роль в архиве, выдать её нельзя. У кого она уже есть, у тех она остаётся, пока её не снимут |
| `ROLE_DIRECTIONS_INVALID` | 422 | Направления указывают только в режиме «Направления заданы в роли», и тогда — хотя бы одно |
| `ROLE_DIRECTIONS_NOT_ALLOWED` | 422 | У этой роли направления при выдаче не выбирают: где она действует, задано в самой роли |
| `ROLE_DIRECTIONS_REQUIRED` | 422 | Укажите хотя бы одно направление: у этой роли их выбирают при выдаче |
| `ROLE_DIRECTION_MODE_HAS_HOLDERS` | 422 | Режим направлений нельзя сменить, пока роль выдана. Создайте новую роль с нужным режимом |
| `ROLE_LEVEL_RAISE_HAS_HOLDERS` | 422 | Уровень роли повысится, а она уже выдана. Создайте новую роль и выдайте её по одному человеку |
| `ROLE_NAME_TAKEN` | 409 | Роль с таким названием уже есть. Выберите другое название |
| `ROLE_NOT_FOUND` | 422 | Такой роли нет. Выберите роль из списка |
| `ROLE_REQUIRES_RESOURCE` | 422 | Этому праву нужно ещё одно право роли: добавьте его с теми же записями или со всеми |
| `ROLE_RESOURCE_UNKNOWN` | 422 | Такого права нет в каталоге доступа. Обновите страницу и выберите право из списка |
| `ROLE_SCOPE_NOT_ALLOWED` | 422 | Это право нельзя выдать с такими записями. Выберите записи из предложенных |
| `ROLE_SYSTEM_READONLY` | 422 | Системные роли (администратор, CEO, операционный директор) не меняются. Создайте новую роль |
| `SALARY_DIRECTION_INVALID` | 422 | Оклад учитывает одно из направлений сотрудника. Выберите его |
| `SALARY_DIRECTION_MONTH_LOCKED` | 409 | Оклад за этот месяц уже в утверждённой ведомости. Выберите более поздний месяц |
| `SENT_PROPOSAL_REQUIRED` | 422 | Отправьте клиенту индивидуальное КП или отметьте «КП подготовлено вне CRM» |
| `SERVER_ACCOUNT_FORBIDDEN` | 403 | Учётными записями администратора, CEO и операционного директора управляют только командой на сервере |
| `SERVICE_NOT_AVAILABLE` | 422 | Такой услуги нет или она в архиве. Выберите действующую услугу |
| `SERVICE_UNAVAILABLE` | 503 | Сервис временно недоступен. Повторите позже |
| `SESSION_EXPIRED` | 401 | Сессия завершена. Войдите снова |
| `SHOOT_APPROVER_REQUIRED` | 422 | В проекте нет SMM с учётной записью: выберите согласующего выезда |
| `SHOOT_APPROVE_FORBIDDEN` | 403 | Согласовать выезд может только его согласующий |
| `SHOOT_FORBIDDEN` | 403 | Выезд назначают постановщик или исполнитель задачи |
| `SHOOT_PROJECT_REQUIRED` | 422 | Выезд назначают только у открытой задачи проекта |
| `SPECIALIZATION_NOT_AVAILABLE` | 422 | Одна из специализаций в архиве. Восстановите её или укажите другую |
| `STANDARD_ACCOUNT_FORBIDDEN` | 403 | Учётными записями без доступа к деньгам, ставкам и личным данным управляет только администратор |
| `STRATEGY_SESSION_EXISTS` | 409 | У проекта уже есть событие стратсессии: перенесите его, а не создавайте новое |
| `STRATEGY_SESSION_FORBIDDEN` | 403 | Дату согласует CEO или назначенный операционный маркетолог |
| `STRATEGY_SESSION_NOT_REQUIRED` | 422 | В этом направлении стратсессия не предусмотрена |
| `STRATEGY_SESSION_OWNER_REQUIRED` | 422 | Стратсессию назначают после того, как у проекта появился ответственный |
| `STRATEGY_SESSION_STATE_INVALID` | 422 | Состояние стратсессии не согласуется с её событием |
| `SYSTEM_REFERENCE_PROTECTED` | 422 | На эту запись опираются правила системы, поэтому её нельзя отправить в архив. Изменить можно название и порядок |
| `SYSTEM_SPECIALIZATION_PROTECTED` | 422 | На эту специализацию опираются правила задач, поэтому изменить её нельзя |
| `TASK_ACCEPTANCE_IMMUTABLE` | 409 | Приёмка и история задачи неизменяемы |
| `TASK_ALLOCATION_REQUIRED` | 422 | Сначала распределите объём позиции на назначение исполнителя |
| `TASK_ASSIGNER_AVAILABLE` | 422 | Постановщик работает и участвует в проекте: проверить задачу может только он |
| `TASK_ASSIGNMENT_FORBIDDEN` | 403 | Нельзя поставить задачу этому исполнителю в выбранном контексте |
| `TASK_ASSIGNMENT_INACTIVE` | 422 | Назначение исполнителя не действует на эту дату: переназначьте задачу |
| `TASK_ASSIGNMENT_INVALID` | 422 | Назначение должно принадлежать исполнителю задачи в этом проекте |
| `TASK_CLOSED` | 422 | Задача уже завершена или отменена |
| `TASK_DELETE_FORBIDDEN` | 422 | Удалить можно только неначатую задачу |
| `TASK_DURATIONS_REQUIRED` | 422 | Укажите длительность каждого ролика в секундах: столько строк, сколько сдано |
| `TASK_EXECUTION_FORBIDDEN` | 403 | Только действующий исполнитель может изменить полученную задачу |
| `TASK_FIELDS_LOCKED` | 409 | Задачу на проверке не меняют: сначала примите или верните её |
| `TASK_ON_BEHALF_FORBIDDEN` | 403 | За исполнителя сдаёт только постановщик и только если у исполнителя нет учётной записи |
| `TASK_PERIOD_INVALID` | 422 | Период позиции не действует на эту дату |
| `TASK_REASON_REQUIRED` | 422 | Укажите причину действия |
| `TASK_REASSIGN_ON_REVIEW` | 409 | Сначала примите или верните сданную версию |
| `TASK_RESULT_REQUIRED` | 422 | Опишите результат или добавьте ссылку |
| `TASK_REVIEW_FORBIDDEN` | 403 | Только текущий постановщик может принять задачу или вернуть на доработку |
| `TASK_SOURCE_INVALID` | 422 | Период, позиция и единица работы должны принадлежать проекту задачи |
| `TASK_SUBMISSION_IMMUTABLE` | 409 | Сданные версии результата и комментарии не меняются |
| `TASK_SUBMISSION_REQUIRED` | 422 | Нет сданной версии результата |
| `TASK_SYSTEM_MANAGED` | 422 | Задачу стратсессии ведёт пункт проекта: назначьте, перенесите или проведите стратсессию |
| `TASK_TRANSITION_INVALID` | 422 | Недопустимый переход статуса задачи |
| `TASK_VOLUME_INVALID` | 422 | Укажите положительный объём в единице работы задачи |
| `TASK_VOLUME_OVER_ALLOCATION` | 422 | План больше доступного остатка персонального плана исполнителя |
| `TASK_VOLUME_OVER_CONTRACT` | 422 | План больше договорного остатка позиции |
| `TASK_VOLUME_OVER_PLAN` | 422 | Сдано больше плана задачи: увеличьте план в пределах остатка или согласуйте изменение распределения |
| `TEMPORARY_PASSWORD_EXPIRED` | 401 | Срок одноразового пароля истёк. Попросите выдать новый |
| `TIER_DURATION_UNIT_INVALID` | 422 | Тариф по длительности задают только для единицы работ, у которой при сдаче вводят длительность |
| `TOO_MANY_ATTEMPTS` | 429 | Слишком много попыток. Подождите и попробуйте снова |
| `TOO_MANY_REQUESTS` | 429 | Слишком много запросов. Повторите позже |
| `TRANSFER_INVALID` | 422 | Передать можно действующее участие с даты после его начала и не больше его доли |
| `TRANSFER_KEY_REUSED` | 409 | Этот ключ повтора уже использован для другой передачи. Обновите форму и повторите |
| `UNAUTHORIZED` | 401 | Требуется вход в систему |
| `UNIQUE_VIOLATION` | 409 | Такая запись уже существует |
| `UNTRUSTED_ORIGIN` | 403 | Запрос отправлен с неизвестного сайта |
| `USER_NOT_AVAILABLE` | 422 | Такого пользователя нет или он отключён. Выберите действующего пользователя |
| `VALIDATION_FAILED` | 400 | Проверьте заполнение полей |
| `VALID_PERIOD_INVALID` | 422 | Дата начала не может быть позже даты окончания |
| `VOLUME_UNIT_REQUIRED` | 422 | Чтобы указать объём, выберите единицу работ |
| `WORK_BINDING_INVALID` | 422 | Укажите либо сделку, либо проект; позиция объёма требует период проекта |
| `WORK_QUANTITY_PRECISION_INVALID` | 422 | Объём превышает допустимую точность единицы работ |
| `WORK_SOURCE_CLOSED` | 422 | Рабочий контекст завершён или передан на согласование |
| `WORK_UNIT_NOT_AVAILABLE` | 422 | Такой единицы работ нет или она в архиве. Выберите действующую единицу |
