-- Права ролей на таблицы (§12.4 плана, SEC-10). Выполняет app_migrator после каждой
-- миграции: образ migrator делает это сам.
--
-- Здесь описаны все права, а не их изменения. Сначала права снимаются, потом выдаются
-- заново, поэтому новая таблица сразу получает нужные, а правки вручную не накапливаются.
-- Всё в одной транзакции: работающее приложение не остаётся без прав.
-- Проверяет db-roles.int-spec.ts.

BEGIN;

-- Вместе с правами на таблицу снимаются и права на её колонки
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, app_runtime, app_backup, app_readonly;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, app_runtime, app_backup, app_readonly;
REVOKE ALL ON SCHEMA public FROM PUBLIC, app_runtime, app_backup, app_readonly;

GRANT USAGE ON SCHEMA public TO app_runtime, app_backup, app_readonly;

-- Внешние ключи PostgreSQL проверяет от имени владельца таблиц. Обычно app_migrator владеет
-- и базой, но у восстановленной копии владелец может быть другим: без этого права в ней
-- не сохранилась бы ни одна запись с внешним ключом
GRANT USAGE, CREATE ON SCHEMA public TO app_migrator;

-- ─── Приложение: данные без изменения структуры ─────────────────────────────

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO app_runtime;

-- Историю миграций приложение только читает: её проверяет /health/ready
REVOKE INSERT, UPDATE, DELETE ON "_prisma_migrations" FROM app_runtime;

-- Журнал только пополняется. Исключение — обезличивание: оно стирает данные в changes,
-- но не может изменить остальное или удалить событие
REVOKE UPDATE, DELETE ON "audit_log" FROM app_runtime;
GRANT UPDATE ("changes") ON "audit_log" TO app_runtime;

-- Версии цен неизменяемы; разрешено лишь закрыть период при новой версии.
REVOKE UPDATE, DELETE ON catalog_price_versions FROM app_runtime;
GRANT UPDATE (valid_to) ON catalog_price_versions TO app_runtime;

-- Нормативы версионируются; приложение меняет только границу и статус.
REVOKE UPDATE, DELETE ON capacity_norms FROM app_runtime;
GRANT UPDATE (valid_to, is_active, version, updated_at) ON capacity_norms TO app_runtime;

-- Базовые ставки являются неизменяемыми версиями; меняются только граница и архив.
REVOKE UPDATE, DELETE ON role_rate_cards, role_rate_card_tiers FROM app_runtime;
GRANT UPDATE (valid_to, is_active, version, updated_at) ON role_rate_cards TO app_runtime;

-- Индивидуальные тарифы и диапазоны сохраняются вместе с историей.
REVOKE UPDATE, DELETE ON payment_terms, payment_term_tiers FROM app_runtime;
GRANT UPDATE (valid_to, version, updated_at) ON payment_terms TO app_runtime;

-- AdWave (ТЗ 2.1): версии условий сотрудника не переписываются, меняется только граница.
-- Закреплённая ставка назначения и ключ повтора передачи пишутся один раз.
REVOKE DELETE ON adwave_pay_schemes, adwave_period_facts FROM app_runtime;
REVOKE UPDATE, DELETE ON adwave_employee_terms, adwave_employee_term_values FROM app_runtime;
GRANT UPDATE (valid_to, version) ON adwave_employee_terms TO app_runtime;
REVOKE UPDATE, DELETE ON adwave_assignment_rates, adwave_transfers FROM app_runtime;

-- AdWave (ТЗ 2.2): поправки не переписываются — отмена встречной записью. Результат запуска
-- пишется один раз; у запуска меняются только статус, отметка «Нужен пересчёт» и замена.
REVOKE DELETE ON adwave_quality_evaluations, adwave_opening_balances FROM app_runtime;
REVOKE UPDATE, DELETE ON adwave_pay_adjustments FROM app_runtime;
REVOKE UPDATE, DELETE ON adwave_payroll_runs, adwave_payroll_employees, adwave_payroll_items, adwave_payroll_parts FROM app_runtime;
GRANT UPDATE (status, stale_at, superseded_by_id, version) ON adwave_payroll_runs TO app_runtime;
-- Ведомость AdWave (ТЗ 2.3–2.4): версии, журнал переходов и переносы пишутся один раз;
-- у ведомости меняются только статус, действующая версия и отметки утверждения и закрытия.
REVOKE UPDATE, DELETE ON adwave_payroll_statement_versions, adwave_payroll_statement_events, adwave_payroll_carryovers FROM app_runtime;
REVOKE UPDATE, DELETE ON adwave_payroll_statements FROM app_runtime;
GRANT UPDATE (status, revision, run_id, approved_by_id, approved_at, closed_by_id, closed_at, version) ON adwave_payroll_statements TO app_runtime;
-- Автоматический перерасчёт AdWave (ТЗ 2.5): журнал причин пишется один раз, дополняется
-- только ссылкой на запуск, в котором изменение учтено.
REVOKE DELETE ON adwave_payroll_refreshes FROM app_runtime;
REVOKE UPDATE, DELETE ON adwave_payroll_changes FROM app_runtime;
GRANT UPDATE (run_id) ON adwave_payroll_changes TO app_runtime;

-- Ключ повтора запроса пишется один раз вместе с результатом (ADR-35).
REVOKE UPDATE, DELETE ON idempotent_requests FROM app_runtime;

-- История этапов неизменяема: исправления — новым событием.
REVOKE UPDATE, DELETE ON "deal_stage_history", "deal_notes", "contract_approvals", "proposal_confirmations" FROM app_runtime;

-- Условия периода и история назначений не удаляются приложением.
REVOKE UPDATE, DELETE ON project_scope_items FROM app_runtime;
REVOKE DELETE ON projects, project_periods, project_assignments, project_strategy_sessions FROM app_runtime;
-- Отрезок условий назначения: исправляются только условия, начало и назначение — нет (ADR-35).
REVOKE UPDATE, DELETE ON project_assignment_terms FROM app_runtime;
GRANT UPDATE (payment_term_id, updated_at) ON project_assignment_terms TO app_runtime;

-- Процент для оплаты: новая версия вместо исправления (ADR-35).
REVOKE UPDATE, DELETE ON assignment_pay_percents FROM app_runtime;

-- Запуски расчёта Production (ADR-36): строки версии — снимок. У запуска меняются только статус
-- и время проверки, у изменения источника — отметки обработки.
REVOKE UPDATE, DELETE ON payroll_runs, payroll_run_lines, payroll_changes FROM app_runtime;
GRANT UPDATE (status, superseded_at, refreshed_at) ON payroll_runs TO app_runtime;
GRANT UPDATE (handled_at, attempts, next_attempt_at, error_code) ON payroll_changes TO app_runtime;
-- Подтверждённые суммы — версии: исправление добавляет новую.
REVOKE UPDATE, DELETE ON commission_confirmations, salary_month_amounts FROM app_runtime;

-- Ведомости Production (ADR-37): версии, строки, история, переносы и связи поправок пишутся один
-- раз; у ведомости меняются статус, действующая версия и отметки решений.
REVOKE UPDATE, DELETE ON salary_statement_directions, payroll_statements, payroll_statement_versions, payroll_statement_lines, payroll_statement_events, payroll_carryovers, payroll_statement_corrections FROM app_runtime;
GRANT UPDATE (status, revision, approved_by_id, approved_at, closed_by_id, closed_at, version, updated_at) ON payroll_statements TO app_runtime;

-- Роли только архивируются: у их держателей и в журнале остаются ссылки (ADR-26).
-- Системные роли не меняются и через UPDATE — это запрещает триггер trg_roles_protected.
REVOKE DELETE ON roles FROM app_runtime;

-- ─── Бэкап: чтение всего, иначе копия будет неполной ────────────────────────

GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO app_backup;

-- ─── Аналитика и поддержка: чтение без секретов ─────────────────────────────

GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_readonly;
REVOKE SELECT ON "auth_sessions", "auth_throttles", "users" FROM app_readonly;

-- Все колонки users, кроме хеша пароля
DO $$
BEGIN
  EXECUTE (
    SELECT format(
      'GRANT SELECT (%s) ON users TO app_readonly',
      string_agg(quote_ident(column_name), ', ')
    )
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name <> 'password_hash'
  );
END $$;

COMMIT;

-- Источник факта и история задач неизменяемы; карточки сохраняются для аудита.
REVOKE UPDATE, DELETE ON task_status_history, task_acceptances FROM app_runtime;
-- Версии результата, их строки и файлы, комментарии только добавляются (ADR-28).
REVOKE UPDATE, DELETE ON task_submissions, task_submission_items, task_submission_files, task_comments FROM app_runtime;
REVOKE DELETE ON tasks, events, communication_channels FROM app_runtime;

-- Неизменяемые снимки экономики и журнал начислений (PR-7).
REVOKE UPDATE, DELETE ON economics_calculations, economics_fot_lines FROM app_runtime;
REVOKE DELETE ON accruals, financial_parameter_sets, payroll_rule_sets FROM app_runtime;
-- Расчётные месяцы и подтверждённые месяцы календаря не удаляются приложением (ADR-29);
-- подтверждение месяца календаря не меняется, его только снимают.
REVOKE DELETE ON accrual_periods FROM app_runtime;
REVOKE UPDATE ON work_calendar_months FROM app_runtime;

-- Private document bytes, metadata and history are append-only.
REVOKE UPDATE, DELETE ON documents, document_contents, proposal_document_info, contract_reviews, project_launch_events FROM app_runtime;
REVOKE UPDATE, DELETE ON contract_templates FROM app_runtime;
GRANT UPDATE (is_active, version) ON contract_templates TO app_runtime;

GRANT UPDATE (title, client_snapshot) ON proposal_document_info TO app_runtime;
