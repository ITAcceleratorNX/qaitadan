import type { ErrorCode } from './error-catalog';

/**
 * Нарушенное ограничение БД → доменный код ошибки (§9.3 плана). Доменные PR добавляют сюда
 * строку вместе с миграцией, которая создаёт ограничение. Ключ:
 *   - CHECK, внешний ключ, EXCLUDE, триггер — имя: fk_projects_deal_direction;
 *   - UNIQUE и первичный ключ — «Модель(колонки)»: 'Project(deal_id)'. Имени такого
 *     ограничения Prisma не сообщает. При вложенном создании модель в ключе — внешняя.
 * Если ключа нет в реестре, используется общий код по типу нарушения (UNIQUE_VIOLATION и т.д.).
 */
export const CONSTRAINT_ERRORS: Readonly<Record<string, ErrorCode>> = {
  'Client(bin_iin)': 'CLIENT_IDENTIFIER_EXISTS',
  'ClientContact(client_id)': 'CONTACT_PRIMARY_EXISTS',
  'Proposal(deal_id,version_no)': 'CONCURRENT_MODIFICATION',
  ck_clients_bin_iin: 'CLIENT_IDENTIFIER_INVALID',
  ck_client_contacts_consent: 'CHECK_VIOLATION',
  ck_client_contacts_anonymized: 'CONTACT_ANONYMIZED',
  ck_deals_direction_from_calculation: 'DEAL_DIRECTION_REQUIRED',
  ck_deals_loss_rules: 'DEAL_LOSS_NOT_ALLOWED',
  ck_deals_won_stage: 'DEAL_STAGE_INVALID',
  ck_deals_amount_non_negative: 'VALIDATION_FAILED',
  ck_proposals_currency: 'VALIDATION_FAILED',
  ck_proposals_fx_rate: 'EXCHANGE_RATE_REQUIRED',
  ck_proposals_amounts_non_negative: 'PROPOSAL_DISCOUNT_INVALID',
  ck_proposals_version_no: 'VALIDATION_FAILED',
  ck_proposals_lock_state: 'PROPOSAL_STATE_INVALID',
  ck_proposal_items_source: 'PROPOSAL_ITEM_INVALID',
  ck_proposal_items_volume: 'VOLUME_UNIT_REQUIRED',
  ck_proposal_items_amounts: 'PROPOSAL_ITEM_INVALID',
  ck_proposal_items_parent: 'PROPOSAL_ITEM_INVALID',
  fk_deals_approved_proposal: 'PROPOSAL_STATE_INVALID',
  fk_deals_contact_client: 'CONTACT_NOT_AVAILABLE',
  trg_proposals_locked: 'PROPOSAL_LOCKED',
  trg_proposal_items_locked: 'PROPOSAL_LOCKED',
  'Employee(user_id)': 'ACCOUNT_ALREADY_LINKED',
  'ExchangeRate(currency,rate_date)': 'EXCHANGE_RATE_EXISTS',
  ck_capacity_norms_subject: 'CAPACITY_NORM_SUBJECT_REQUIRED',
  ck_capacity_norms_unit: 'CAPACITY_NORM_UNIT_INVALID',
  ck_capacity_norms_value: 'CAPACITY_NORM_VALUE_INVALID',
  ck_employees_anonymized: 'EMPLOYEE_ANONYMIZED',
  ck_employees_external_no_account: 'EXTERNAL_EMPLOYEE_ACCOUNT_FORBIDDEN',
  ck_employees_organization_external: 'ORGANIZATION_MUST_BE_EXTERNAL',
  ck_package_items_source: 'PACKAGE_ITEM_SERVICE_INVALID',
  ck_package_items_volume: 'VOLUME_UNIT_REQUIRED',
  ck_packages_valid_period: 'VALID_PERIOD_INVALID',
  ck_payment_terms_scheme_fields: 'PAYMENT_TERMS_FIELDS_INVALID',
  ck_services_base_volume: 'VOLUME_UNIT_REQUIRED',
  ck_services_valid_period: 'VALID_PERIOD_INVALID',
  ex_capacity_norms_no_overlap: 'CAPACITY_NORM_EXISTS',
  ex_payment_terms_base_no_overlap: 'PAYMENT_TERMS_EXIST',
  fk_directions_prolongation_owner_project_role_id:
    'PROJECT_ROLE_NOT_AVAILABLE',
};
