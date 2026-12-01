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
  'capacity_norms.ck_capacity_norms_subject',
  'capacity_norms.ck_capacity_norms_unit',
  'capacity_norms.ck_capacity_norms_valid_period',
  'capacity_norms.ck_capacity_norms_value',
  'capacity_norms.ex_capacity_norms_no_overlap',
  'deal_loss_reasons.ck_deal_loss_reasons_code',
  'directions.ck_directions_code',
  'directions.ck_directions_color',
  'directions.ck_directions_contract_number_prefix',
  'directions.ck_directions_prolongation_lead_days',
  'employees.ck_employees_anonymized',
  'employees.ck_employees_consent',
  'employees.ck_employees_external_no_account',
  'employees.ck_employees_organization_external',
  'exchange_rates.ck_exchange_rates_currency',
  'exchange_rates.ck_exchange_rates_rate_positive',
  'package_items.ck_package_items_quantity_non_negative',
  'package_items.ck_package_items_source',
  'package_items.ck_package_items_unit_price_non_negative',
  'package_items.ck_package_items_volume',
  'packages.ck_packages_price_non_negative',
  'packages.ck_packages_valid_period',
  'payment_term_tiers.ck_payment_term_tiers_rate_non_negative',
  'payment_term_tiers.ck_payment_term_tiers_volume',
  'payment_terms.ck_payment_terms_amounts_non_negative',
  'payment_terms.ck_payment_terms_currency',
  'payment_terms.ck_payment_terms_scheme_fields',
  'payment_terms.ck_payment_terms_valid_period',
  'payment_terms.ex_payment_terms_base_no_overlap',
  'payment_terms.ex_payment_terms_individual_no_overlap',
  'project_complexity_levels.ck_complexity_coefficient_positive',
  'project_complexity_levels.ck_complexity_level_range',
  'project_roles.ck_project_roles_code',
  'prolongation_refusal_reasons.ck_prolongation_refusal_reasons_code',
  'role_rate_cards.ck_role_rate_cards_amounts_non_negative',
  'role_rate_cards.ck_role_rate_cards_planned_projects',
  'role_rate_cards.ck_role_rate_cards_valid_period',
  'role_rate_cards.ex_role_rate_cards_no_overlap',
  'services.ck_services_base_volume',
  'services.ck_services_unit_price_non_negative',
  'services.ck_services_valid_period',
  'specializations.ck_specializations_code',
  'specializations.ck_specializations_system_active',
  'clients.ck_clients_bin_iin',
  'client_contacts.ck_client_contacts_consent',
  'client_contacts.ck_client_contacts_anonymized',
  'deals.ck_deals_direction_from_calculation',
  'deals.ck_deals_loss_rules',
  'deals.ck_deals_won_stage',
  'deals.ck_deals_amount_non_negative',
  'proposals.ck_proposals_currency',
  'proposals.ck_proposals_fx_rate',
  'proposals.ck_proposals_amounts_non_negative',
  'proposals.ck_proposals_version_no',
  'proposals.ck_proposals_lock_state',
  'proposal_items.ck_proposal_items_source',
  'proposal_items.ck_proposal_items_volume',
  'proposal_items.ck_proposal_items_amounts',
  'proposal_items.ck_proposal_items_parent',
  'users.ck_users_email_normalized',
  'work_units.ck_work_units_code',
];

/** Пользовательские триггеры, «таблица.имя» (например, запрет правки зафиксированных версий). */
export const EXPECTED_TRIGGERS: readonly string[] = [
  'proposals.trg_proposals_locked',
  'proposal_items.trg_proposal_items_locked',
];

/**
 * DATA-7: внешние ключи, у которых пока нет индекса. Список может только уменьшаться:
 * индексы добавляются в PR-2…PR-7 при эволюции этих таблиц. Добавили индекс — удалите строку.
 */
export const KNOWN_UNINDEXED_FOREIGN_KEYS: readonly string[] = [
  'accruals.accruals_period_id_fkey',
  'documents.documents_client_id_fkey',
  'documents.documents_contract_id_fkey',
  'payments.payments_period_id_fkey',
  'project_packages.project_packages_package_id_fkey',
  'project_services.project_services_service_id_fkey',
  'projects.projects_created_by_id_fkey',
  'report_confirmations.report_confirmations_confirmed_by_id_fkey',
];

export const REQUIRED_EXTENSIONS: readonly string[] = ['btree_gist', 'pg_trgm'];
