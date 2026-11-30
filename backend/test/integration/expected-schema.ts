/**
 * Ожидаемые объекты БД, которых не видит проверка дрейфа Prisma (спайк PR-0b).
 * Миграция, которая добавляет или удаляет такой объект, обновляет этот файл в том же PR —
 * так изменение видно на ревью, а случайное удаление ограничения роняет CI.
 */

/** CHECK и EXCLUDE ограничения, «таблица.имя». Каталог инвариантов — §5.4 плана. */
export const EXPECTED_CHECK_AND_EXCLUSION_CONSTRAINTS: readonly string[] = [
  'auth_sessions.ck_auth_sessions_expires_after_created',
  'auth_sessions.ck_auth_sessions_revocation',
  'auth_sessions.ck_auth_sessions_rotation',
  'auth_throttles.ck_auth_throttles_attempts',
  'deal_loss_reasons.ck_deal_loss_reasons_code',
  'directions.ck_directions_code',
  'directions.ck_directions_color',
  'directions.ck_directions_contract_number_prefix',
  'directions.ck_directions_prolongation_lead_days',
  'exchange_rates.ck_exchange_rates_currency',
  'exchange_rates.ck_exchange_rates_rate_positive',
  'project_complexity_levels.ck_complexity_coefficient_positive',
  'project_complexity_levels.ck_complexity_level_range',
  'project_roles.ck_project_roles_code',
  'prolongation_refusal_reasons.ck_prolongation_refusal_reasons_code',
  'users.ck_users_email_normalized',
  'work_units.ck_work_units_code',
];

/** Пользовательские триггеры, «таблица.имя» (например, запрет правки зафиксированных версий). */
export const EXPECTED_TRIGGERS: readonly string[] = [];

/**
 * DATA-7: внешние ключи, у которых пока нет индекса. Список может только уменьшаться:
 * индексы добавляются в PR-2…PR-7 при эволюции этих таблиц. Добавили индекс — удалите строку.
 */
export const KNOWN_UNINDEXED_FOREIGN_KEYS: readonly string[] = [
  'accruals.accruals_period_id_fkey',
  'clients.clients_created_by_id_fkey',
  'documents.documents_client_id_fkey',
  'documents.documents_contract_id_fkey',
  'employee_specializations.employee_specializations_specialization_id_fkey',
  'package_items.package_items_service_id_fkey',
  'payments.payments_period_id_fkey',
  'project_packages.project_packages_package_id_fkey',
  'project_services.project_services_service_id_fkey',
  'projects.projects_created_by_id_fkey',
  'report_confirmations.report_confirmations_confirmed_by_id_fkey',
];

export const REQUIRED_EXTENSIONS: readonly string[] = ['btree_gist', 'pg_trgm'];
