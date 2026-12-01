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
