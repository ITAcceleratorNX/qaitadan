# Глоссарий

## КП из расчёта и подтверждение клиента

| Термин | Что значит | В коде | Таблица | API |
|---|---|---|---|---|
| Расчётное КП | Версия КП с общей ценой проекта и составом из конкретного зафиксированного расчёта; цены по услугам не распределяются автоматически | `Proposal.sourceCalculationId` | `proposals` | `POST /deals/:dealId/proposals/from-calculation` |
| Подтверждение финального КП | Неизменяемая запись даты, комментария клиента и автора фиксации для конкретной отправленной финальной версии на 1.7 | `ProposalConfirmation` | `proposal_confirmations` | `POST /proposals/:id/confirm` |
| Клиентский просмотр КП | Ответ по белому списку полей: состав и общая цена, без внутренней экономики, ставок и комментариев | `ProposalPreviewResponse` | — | `GET /proposals/:id/preview` |

Один термин — одно понятие в разговоре с ПМ, в ТЗ, в коде, в API и в интерфейсе (§16.1 [плана](TZ01_ARCHITECTURE_AND_PLAN.md)). Новый термин добавляется в том же PR, где он появился в коде. Пути API — без префикса `/api/v1`, полный список — [api-routes.md](api-routes.md). Подписи значений enum для интерфейса отдаёт `GET /references/enums`.

## Агентство и справочники

| Термин | Что значит | В коде | Таблица | API |
|---|---|---|---|---|
| Направление | Бизнес-линия агентства: Qaitadan — комплексный маркетинг, Adwave — таргет. Правила направления (сроки пролонгации, кто назначает команду) — данные, а не код | `Direction`, `TeamAssignmentMode` | `directions` | `/references/directions` |
| Единица работ | То, в чём измеряют работу: пост, ролик, креатив. Точность количества 0 означает целые объёмы, 1–3 допускают дробные | `WorkUnit` | `work_units` | `/references/work-units` |
| Шкала сложности | 3 уровня сложности проекта для каждого направления: низкая, средняя, высокая; «Не определена» — уровень не выставлен | `ProjectComplexityLevel` | `project_complexity_levels` | `/references/directions/:id/complexity-levels` |
| Причина отказа, причина непродления | Справочники, которые бизнес меняет сам | `DealLossReason`, `ProlongationRefusalReason` | `deal_loss_reasons`, `prolongation_refusal_reasons` | `/references/deal-loss-reasons`, `/references/prolongation-refusal-reasons` |
| Курс валюты | Курс к тенге на дату. В КП, договоре и начислении хранится снимок курса, а не ссылка | `ExchangeRate` | `exchange_rates` | `/references/exchange-rates` |
| Услуга, пакет | Позиции каталога с ценой, единицей работ и объёмом | `Service`, `Package` | `services`, `packages`, `package_items` | `/catalog/services`, `/catalog/packages` |
| Архив | Запись больше нельзя выбрать в новой карточке, но прежние ссылки на неё остаются. Справочники физически не удаляются | `isActive`, `assertSelectable()` | — | `…/archive`, `…/restore` |

## Люди и доступ

| Термин | Что значит | В коде | Таблица | API |
|---|---|---|---|---|
| Сотрудник, исполнитель | Человек, который работает на проектах: штатный или фрилансер. Может не иметь учётной записи | `Employee`, `EmployeeCategory` (`STAFF` / `FREELANCER`) | `employees` | `/employees` |
| Специализация | Профессия сотрудника (дизайнер, таргетолог). Может быть общей или действовать в выбранных направлениях. Права учётной записи задаются ролями CRM | `Specialization` | `specializations`, `specialization_directions` | `/specializations` |
| Роль в проекте | Кем человек работает в проекте: таргетолог, SMM, дизайнер | `ProjectRole` | `project_roles` | `/references/project-roles` |
| Роль в CRM | Набор прав: РОП, тимлид, бухгалтер, CEO и т. д. Одной учётной записи можно выдать несколько. Роли настраивает компания, в архиве роль нельзя выдать, но у кого она есть, у того остаётся (ADR-26) | `RoleDefinition` | `roles`, `user_roles` | `GET /roles`, `PUT /users/:id/roles` |
| Системная роль | Администратор, CEO, опер. директор. Права заданы в коде, в CRM не меняются; только у них учётные записи, роли, направления и персональные данные | `SYSTEM_ROLE_GRANTS` | `roles.is_system` | — |
| Роль по умолчанию | Роль, с которой компания начинает: РОП, тимлид, финансист и др. Её права можно изменить в CRM | — | `roles.code`, `role_grants` | — |
| Каталог доступа | Что вообще можно разрешить роли: ресурсы, уровни доступа к ним и области. Задан в коде | `ACCESS_CATALOG` | — | `GET /access-catalog` |
| Предпросмотр роли («Что изменится») | Список изменений прав и направлений, новый уровень учётной записи, число затронутых держателей и препятствия для сохранения | `RoleDiff`, `diffRole()` | — | `POST /roles/preview`, `POST /roles/:id/preview` |
| Держатели роли | Пользователи, у которых есть роль, включая отключённых. Уровень роли с держателями не повышается, режим направлений не меняется | `RoleRecord.holders` | `user_roles` | `GET /roles` |
| Ресурс, уровень доступа | То, о чём говорит бизнес («Сделки и КП»), и сколько к нему доступа («сумма / чтение / запись»). Каждый следующий уровень включает предыдущий | `AccessResource`, `AccessLevel` | `role_grants.resource`, `role_grants.level` | — |
| Чувствительный доступ | Чужие деньги, маржа, ставки, личные данные, изменения справочников. Роль с таким доступом — уровня `MANAGEMENT` | `AccessLevel.sensitive` | — | — |
| Направления роли, режим направлений | Где действует роль: во всех направлениях (`ALL`), в заданных в самой роли (`FIXED`) или в выбранных при выдаче (`ON_ASSIGNMENT`: по умолчанию РОП, тимлид, опер. маркетолог, исполнитель) | `DirectionMode`, `needsDirections()` | `roles.direction_mode`, `role_directions`, `user_role_directions` | `GET /roles`, `PUT /users/:id/roles` |
| Уровень учётной записи | Кто ею управляет: `STANDARD` — администратор, `MANAGEMENT` — CEO и опер. директор, `SERVER` — только команды на сервере. Вычисляется по правам ролей | `roleLevel()`, `accountLevel()` | — | `GET /roles`, `GET /users` |
| Разрешение | Право на действие, например `deal.read`. Роль получает его через уровень доступа каталога, системная — из кода | `Permission` | — | `GET /auth/me` |
| Область видимости | Какие записи видит роль: всё в своих направлениях, где участвует, или только своё | `scopeWhere()`, `access.allows()` | — | — |
| Одноразовый пароль | Пароль, который создаёт система. Действует 72 часа, при первом входе его нужно сменить | `issueTemporaryPassword()` | `users.temporary_password_expires_at` | `POST /users`, `POST /users/:id/reset-password` |
| Сессия | Вход с одного устройства. Её можно отозвать сразу | `AuthSession` | `auth_sessions` | `/auth/*` |
| Основание | Кто согласовал действие и почему. Обязательно для команд на сервере и изменений ролей | `reason` | `audit_log.reason` | — |
| Журнал изменений | Кто, когда и что изменил в значимой записи | `AuditWriter` | `audit_log` | `GET /audit` |
| Журнал доступов | События учётных записей и изменения ролей с основанием, без финансовых значений | — | `audit_log` | `GET /access-log` |
| Обезличивание | Стирание личных данных сотрудника или контакта, включая журнал. Записи о работе и деньгах сохраняются | `anonymize` | — | `POST /employees/:id/anonymize`, `POST /client-contacts/:id/anonymize` |

## Продажи и документы

| Термин | Что значит | В коде | Таблица | API |
|---|---|---|---|---|
| Клиент, контакт | Компания или человек и его контактные лица. БИН/ИИН — 12 цифр с контрольной суммой | `Client`, `ClientContact` | `clients`, `client_contacts` | `/clients`, `/client-contacts/:id` |
| Сделка, этап воронки | Продажа от заявки до подписанного договора; этапы 1.1–1.9 | `Deal`, `DealStage` | `deals`, `deal_stage_history` | `/deals` |
| Журнал сделки | Потребности клиента, коммуникации и комментарии с датой, автором и этапом; записи только добавляются | `DealNote`, `DealNoteKind` | `deal_notes` | `/deals/:id/notes` |
| Внешние данные | Расчёт или КП, сделанные вне CRM на этапах 1.4–1.7; в журнале отмечены отдельно и не считаются расчётом системы | `DealNoteKind.EXTERNAL_DATA` | `deal_notes` | `/deals/:id/notes` |
| Возможный дубль клиента | Совпадение названия без формы собственности, БИН/ИИН, телефона или e-mail. Только предупреждение; совпадение с недоступным клиентом — нейтральный отказ `CLIENT_DUPLICATE_HIDDEN` | `ClientDuplicates` | `clients`, `client_contacts` | `/clients/duplicates` |
| Расчёт проекта, версия расчёта | Себестоимость и маржа проекта по модели Excel «Юнит-экономика» на этапах 1.4–1.6. Черновик меняется; зафиксированная версия — неизменяемый снимок ставок, профиля и итогов; новая фиксация заменяет прежнюю | `CalculationsService`, `ProposalKind.CALCULATION`, `EconomicsCalculation` | `proposals`, `proposal_items`, `calculation_resources`, `economics_calculations`, `economics_fot_lines` | `/deals/:dealId/calculations`, `/calculations/:id` |
| Плановая команда | Роли и количество ресурсов в расчёте: потребность, а не назначение сотрудников | `CalculationResource` | `calculation_resources` | `/deals/:dealId/calculations` |
| Неполный расчёт | Нет цены, услуг, команды, действующей ставки или финансового профиля. Недостающее не заменяется нулём; такую версию нельзя зафиксировать | `CALCULATION_PROBLEMS` | — | `CALCULATION_INCOMPLETE` |
| Цена без убытка | Ориентир: ФОТ / (1 − налог − адм. расходы / плановая выручка). Не подменяет цену, выбранную РОП | `CalculationTotals.breakEvenPrice` | — | — |
| КП | Коммерческое предложение: расчёт, индивидуальное, финальное. Отправленная версия не меняется | `Proposal`, `ProposalKind` | `proposals`, `proposal_items` | `/deals/:dealId/proposals`, `/proposals/:id` |
| Снимок | Цена, название, объём и курс, сохранённые в документе. Изменение каталога их не меняет | — | `*_items` | — |
| Договор, приложение | Договор со сделкой и приложения к нему. У каждого — версии; подписанная не меняется | `Contract` (`CONTRACT` / `APPENDIX`), `ContractVersion` | `contracts`, `contract_versions`, `contract_items` | `/contracts`, `/contract-versions/:id` |
| Согласование договора | Решение руководства по версии договора. Решения только добавляются | `ContractApproval` | `contract_approvals` | `/contracts` |
| Файл | Скан или документ, привязанный к одной записи | `Document` | `documents` | `/documents` |

## Проекты и работа

| Термин | Что значит | В коде | Таблица | API |
|---|---|---|---|---|
| Проект | Работа с клиентом после подписания. Создаётся из сделки один раз | `Project` | `projects` | `/projects` |
| Период сотрудничества | Срок, за который клиент платит; периоды не пересекаются | `ProjectPeriod` | `project_periods` | `/projects/:id/periods`, `/project-periods/:id` |
| Пролонгация | Решение продлить или не продлить период; при отказе нужна причина | `ProlongationResult` | `project_periods` | `POST /project-periods/:id/prolongation` |
| Объём работ | Сколько единиц работ положено по договору в периоде | `ScopeItem` | `project_scope_items` | `/projects/:id/scope-items` |
| Назначение, команда | Сотрудник в роли на проекте с датами участия. История замен сохраняется | `ProjectAssignment` | `project_assignments`, `project_scope_item_assignments` | `/projects/:id/assignments`, `/project-assignments/:id` |
| Предподбор | Назначение по сделке до подписания договора. После запуска проекта это кандидат: участником он становится только при утверждении состава | `AssignmentStage.PRELIMINARY` | `project_assignments` | `/deals/:id/assignments`, `/preliminary-assignments/:id` |
| Запуск проекта | Создание проекта по подписанию основного договора: период, объёмы, кандидаты из предподбора. Если данных не хватает, подпись остаётся, а сделка попадает в «Ожидают запуска» | `LaunchProjectUseCase`, `ContractLaunchProcessor`, `ContractSignedHook`, `assessLaunchReadiness` | `projects` | `/contracts/:id/sign`, `/contracts/:id/launch`, `/deals/:id/project` |
| Ожидают запуска | Выигранные сделки с подписанным основным договором и без проекта, с перечнем недостающих данных. Это запрос к данным, а не очередь | `LaunchQueue` | — | `/project-launches` |
| Утверждение состава | Решение опер. директора по каждому кандидату и отметка «Состав утверждён». Условие перехода в «Подготовку» или «В работу» | `ConfirmTeamUseCase` | `projects.team_confirmed_at` | `/projects/:id/team/confirm` |
| Закреплённые условия оплаты | Версия условий оплаты сотрудника, действующая в назначении. Новые версии справочника её не меняют. Нет условий — «Не согласована», а не ноль | `PaymentTermPins`, `AssignmentRecord.paymentTermId` | `project_assignments.payment_term_id` | `/project-assignments/:id/payment-term` |
| Подбор команды | Открытые сделки на согласовании договора с числом кандидатов предподбора | `PreliminaryTeams` | `project_assignments` (`PRELIMINARY`) | `/preliminary-teams` |
| Остаток объёма | Договорный объём позиции минус максимум одновременно распределённого исполнителям | `scopeRemainder()` | `project_scope_item_assignments` | `/projects/:id/scope-items` (`allocatedVolume`, `unallocatedVolume`) |
| Пункт «Стратсессия» | Обязательный системный пункт проекта направления со стратсессией: требуется назначение, назначена, проведена. У пункта одно открытое событие, перенос его не дублирует | `StrategySessions`, `ProjectRecord.strategySession` | `project_strategy_sessions` | `/projects/:id` (`strategySession`), `/events` |
| Согласующий стратсессии | Пользователь с правом на стратсессии во всех проектах направления (по умолчанию CEO). Его приглашают по умолчанию, он согласует дату | `WorkDirectory.strategyApprovers()` | `role_grants` | `/events/:id/approve` |
| Событие на целый день | Событие без времени: хранится от полуночи первого дня до полуночи после последнего в поясе Asia/Almaty | `eventTiming()` | `events.all_day` | `/events` (`allDay`, `startsOn`, `endsOn`) |
| Норматив загрузки | Сколько проектов или единиц в месяц может вести роль или сотрудник | `CapacityNorm`, `CapacityMetric` | `capacity_norms` | `/capacity-norms` |
| Задача | Работа исполнителя по сделке или проекту | `Task`, `TaskType`, `TaskStatus` | `tasks`, `task_status_history` | `/tasks` |
| Сдача на проверку | Исполнитель закончил, постановщик проверяет | `TaskStatus.ON_REVIEW` | `tasks` | `/tasks/:id` |
| Приёмка | Подтверждение текущей версии результата постановщиком. Объём берётся из версии, приёмка одна на задачу и не меняется | `TaskAcceptance` | `task_acceptances` | `POST /tasks/:id/accept`, `GET /tasks/:id/acceptance` |
| Учитываемая задача | Задача с позицией объёма в единицах работ и назначением исполнителя: её принятые единицы попадают в факт. Организационная задача единиц не имеет | `ck_tasks_counted` | `tasks.scope_item_id`, `tasks.assignment_id` | `POST /tasks` |
| Версия результата | Неизменяемая сдача: описание, ссылки, файлы, количество и строки роликов. Возврат и повторная сдача создают следующую версию | `TaskSubmission` | `task_submissions`, `task_submission_items`, `task_submission_files` | `POST /tasks/:id/submit`, `GET /tasks/:id/submissions` |
| Сдача за исполнителя | Версию результата вносит постановщик за внешнего исполнителя без учётной записи: основание обязательно, файлы — ссылками. Версия помечена «сдал постановщик за исполнителя», приёмка обычная | `TaskActionsService.submitOnBehalf` | `task_submissions.on_behalf_reason` | `POST /tasks/:id/submit-on-behalf` |
| Выезд | Событие календаря задачи проекта: дата, место и согласующий (по умолчанию SMM проекта). Назначают и переносят постановщик или исполнитель, перенос сбрасывает согласование; согласует только согласующий. Действующий выезд у задачи один: отменённый остаётся в истории, вместо него назначают новый; отмена задачи отменяет её выезд | `TaskShootService`, `EventRecord.taskId` | `events` (`type = SHOOT`, `task_id`, `approver_user_id`) | `PUT /tasks/:id/shoot`, `POST /events/:id/approve-shoot`, `GET /events?taskId=` |
| Системная задача стратсессии | Задача организатора, которую ведёт пункт «Стратсессия»: поставлена, в работе после назначения даты, снова поставлена после отмены события, принята после проведения. Руками не меняется, одна на проект | `StrategySessionTasks`, `StrategySessionHook` | `tasks` (`type = STRATEGY_SESSION`, `uq_tasks_strategy_session`) | `GET /tasks`, `GET /tasks/:id` |
| Учёт длительности | Флаг единицы работ: при сдаче нужна длительность каждой штуки в секундах (например, ролика) | `WorkUnit.tracksDuration` | `work_units.tracks_duration` | `/references/work-units` |
| Лента задачи | Переходы статусов с причинами и версиями, комментарии и правки полей задачи по времени | `TaskTimeline` | `task_status_history`, `task_comments`, `audit_log` | `GET /tasks/:id/timeline` |
| Персональный план | Объём позиции, распределённый на назначение исполнителя | `ProjectScopeItemAssignment.plannedVolume` | `project_scope_item_assignments` | `/projects/:id/volumes` |
| Резерв, «в работе» | Сумма планов незакрытых задач по позиции и назначению. Факт не увеличивает | `volumeBalance()` | `tasks` | `/projects/:id/volumes` (`reservedVolume`) |
| Остаток исполнения | Персональный план минус принятый факт | `volumeBalance()` | — | `/workload/employees/:id` |
| Доступно для постановки | Персональный план минус принятое и резерв; не больше договорного остатка позиции | `volumeBalance()` | — | `/tasks/options` |
| Загрузка | Активные проекты сотрудника, план, факт и остаток по периодам и сравнение с совместимым нормативом. Превышение — предупреждение, не запрет | `WorkloadQuery` | — | `/workload`, `/workload/employees/:id` |
| Основание начисления | Снимок приёмки для финансов: исполнитель, назначение, период, единица, количество, длительности, версия условий оплаты. Без сумм; нет условий — «Не согласована» | `AccrualBasis` | `task_acceptances` | `/accrual-bases` |
| Выезд | Событие съёмки по задаче видеографа с согласующим (по умолчанию SMM проекта) | `EventType.SHOOT` | `events.task_id` | `/tasks/:id/shoot` |
| Событие, стратсессия | Встреча, созвон или стратегическая сессия с клиентом. Перенос даты стратсессии требует согласования | `Event`, `EventType.STRATEGY_SESSION` | `events`, `event_participants` | `/events` |
| Канал связи | Чат клиента в Telegram, WhatsApp или другом мессенджере у сделки или проекта | `CommunicationChannel` | `communication_channels` | `/deals/:id/communication-channels`, `/projects/:id/communication-channels` |
| Отчётный период | Месяц проекта для отчётов клиенту | `ReportingPeriod` | `reporting_periods` | `/reporting/periods` |

## Финансы

| Термин | Что значит | В коде | Таблица | API |
|---|---|---|---|---|
| Условия оплаты | Как платят сотруднику: оклад, за проект, за единицу, вручную. Действуют с даты, не переписываются | `PaymentTerm`, `PaymentScheme` | `payment_terms`, `payment_term_tiers` | `/employees/:employeeId/payment-terms` |
| Базовая ставка роли | Ставка роли в проекте по умолчанию на период | `RoleRateCard` | `role_rate_cards` | `/role-rate-cards` |
| Финансовые параметры | Налоги, комиссии и доли для расчёта экономики. Активная версия не меняется | `FinancialParameterSet` | `financial_parameter_sets`, `admin_expense_items` | `/finance/parameter-sets` |
| ФОТ, маржа, юнит-экономика | Плановый расчёт проекта: фонд оплаты труда, расходы и маржа, как в Excel агентства | `EconomicsCalculation`, `economics-formula.ts` | `economics_calculations`, `economics_fot_lines` | — |
| Расход | Фактический расход по проекту | `Expense` | `expenses` | — |
| Начисление | Сумма к выплате сотруднику: оклад, за проект, за единицу. Формируется автоматически, повтор не удваивает его (ключ идемпотентности). Отметки «Выплачено» нет | `Accrual`, `AccrualKind` | `accruals` | `/finance/accruals` |
| Требует уточнения | Строка начисления без суммы: ставка не согласована, нет длительности или тарифа, календарь не подтверждён или правило не утверждено. Утвердить её нельзя | `AccrualStatus.NEEDS_REVIEW`, `blocker_code` | `accruals` | `/finance/accruals` |
| Подтверждение основания | Отметка уполномоченного сотрудника, что проектная ставка за месяц заработана. Без неё ставку не утвердить | `basis_confirmed_at` | `accruals` | `POST /finance/accruals/:id/confirm-basis` |
| Корректировка | Исправление утверждённого начисления: сумма-дельта со ссылкой на исходную строку и причиной, в открытом месяце. Исходная сумма не меняется | `AccrualKind.ADJUSTMENT` | `accruals` | `POST /finance/accruals/:id/adjustments` |
| Расчётный период | Календарный месяц начислений: открыт, подтверждён, закрыт. Договорный период проекта хранится отдельно | `AccrualPeriod` | `accrual_periods` | `/finance/accrual-periods` |
| Производственный календарь | Рабочие дни: пн–пт с исключениями. Месяц используется в расчёте только после подтверждения | `WorkCalendarDay`, `WorkCalendarMonth` | `work_calendar_days`, `work_calendar_months` | `/finance/calendar` |
| Коэффициент неполного месяца | Рабочие дни с даты старта до конца месяца / рабочие дни месяца. Применяется к проектной ставке и плану первого месяца, не к сдельным единицам | `firstMonthFactor()` | `accruals.factor` | — |
| Расчётный факт, модельная маржа | Факт проекта за договорный период: начисления + доля оклада, модельные налоги и адм. доля. Это не прибыль по оплаченным счетам | `actualEconomics()` | — | `/finance/project-economics` |
| Счёт, оплата, график платежей | Деньги клиента по договору | `Invoice`, `Payment`, `PaymentScheduleItem` | `invoices`, `payments`, `payment_schedule_items` | `/finance/invoices`, `/finance/payments`, `/finance/schedule` |
| Деньги | Суммы, курсы и объёмы передаются строками и считаются без потери точности: `numeric` в базе, `platform/money` в backend, `shared/lib/decimal.ts` во фронтенде | `@IsMoney()`, `MoneyValue` | — | — |
