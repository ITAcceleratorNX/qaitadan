# Ограничения базы данных

Создаётся из базы после всех миграций и вручную не редактируется: интеграционный тест схемы (`test/integration/db-schema.int-spec.ts`) сверяет файл с базой. Обновить: `UPDATE_DOCS=1 npm run test:e2e -w backend -- db-schema`.

Какие правила ТЗ закрывают ограничения — каталог инвариантов §5.4 [плана](TZ01_ARCHITECTURE_AND_PLAN.md) и [ADR-3](adr/0003-database-invariants.md). Понятный ответ API при нарушении — `src/platform/errors/constraint-errors.ts`. Права ролей базы на таблицы — `infra/db/grants.sql`. Первичные ключи и NOT NULL не перечислены: они видны в `schema.prisma`.

Таблиц с ограничениями: 120.

| Вид | Сколько |
|---|---|
| CHECK | 279 |
| EXCLUDE | 14 |
| UNIQUE | 2 |
| UNIQUE (индекс) | 93 |
| FK | 385 |
| Триггер | 42 |

## accrual_periods

| Имя | Вид | Определение |
|---|---|---|
| `ck_accrual_periods_month` | CHECK | `CHECK ((EXTRACT(day FROM month) = (1)::numeric))` |
| `ck_accrual_periods_reason` | CHECK | `CHECK (((reopen_reason IS NULL) OR (btrim((reopen_reason)::text) <> ''::text)))` |
| `ck_accrual_periods_state` | CHECK | `CHECK ((((status = 'OPEN'::"AccrualPeriodStatus") AND (confirmed_by_id IS NULL) AND (confirmed_at IS NULL) AND (closed_by_id IS NULL) AND (closed_at IS NULL)) OR ((status = 'CONFIRMED'::"AccrualPeriodStatus") AND (confirmed_by_id IS NOT NULL) AND (confirmed_at IS NOT NULL) AND (closed_by_id IS NULL) AND (closed_at IS NULL)) OR ((status = 'CLOSED'::"AccrualPeriodStatus") AND (confirmed_by_id IS NOT NULL) AND (confirmed_at IS NOT NULL) AND (closed_by_id IS NOT NULL) AND (closed_at IS NOT NULL))))` |
| `ck_accrual_periods_version` | CHECK | `CHECK ((version > 0))` |
| `fk_accrual_periods_closed_by` | FK | `FOREIGN KEY (closed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_accrual_periods_confirmed_by` | FK | `FOREIGN KEY (confirmed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_accrual_periods_lifecycle` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_accrual_period()` |

## accruals

| Имя | Вид | Определение |
|---|---|---|
| `ck_accruals_adjustment` | CHECK | `CHECK ((((kind = 'ADJUSTMENT'::"AccrualKind") AND (amount IS NOT NULL) AND (amount <> (0)::numeric) AND (comment IS NOT NULL) AND (btrim((comment)::text) <> ''::text) AND ((adjusts_accrual_id IS NOT NULL) OR ((payment_term_id IS NULL) AND (task_acceptance_id IS NULL) AND ((project_id IS NOT NULL) OR ((project_period_id IS NULL) AND (assignment_id IS NULL)))))) OR ((kind <> 'ADJUSTMENT'::"AccrualKind") AND (adjusts_accrual_id IS NULL) AND ((amount IS NULL) OR (amount >= (0)::numeric)))))` |
| `ck_accruals_amount_kzt` | CHECK | `CHECK (((amount_kzt = round((amount * COALESCE(fx_rate, (1)::numeric)), 2)) AND (amount <> 'NaN'::numeric)))` |
| `ck_accruals_approval` | CHECK | `CHECK ((((approved_by_id IS NULL) = (approved_at IS NULL)) AND ((status <> 'APPROVED'::"AccrualStatus") OR (approved_at IS NOT NULL))))` |
| `ck_accruals_basis` | CHECK | `CHECK ((((basis_confirmed_by_id IS NULL) = (basis_confirmed_at IS NULL)) AND ((basis_confirmed_at IS NULL) OR (kind = 'PROJECT_RATE'::"AccrualKind")) AND ((kind <> 'PROJECT_RATE'::"AccrualKind") OR (status <> 'APPROVED'::"AccrualStatus") OR (basis_confirmed_at IS NOT NULL))))` |
| `ck_accruals_binding` | CHECK | `CHECK ((((project_period_id IS NULL) AND (reporting_period_id IS NULL)) OR (project_id IS NOT NULL)))` |
| `ck_accruals_calculation` | CHECK | `CHECK ((((quantity IS NULL) OR ((quantity > (0)::numeric) AND (quantity <> 'NaN'::numeric))) AND ((unit_rate IS NULL) OR ((unit_rate >= (0)::numeric) AND (unit_rate <> 'NaN'::numeric))) AND ((factor IS NULL) OR ((factor >= (0)::numeric) AND (factor <= (1)::numeric))) AND ((working_days IS NULL) = (month_working_days IS NULL)) AND ((month_working_days IS NULL) OR ((month_working_days > 0) AND ((working_days >= 0) AND (working_days <= month_working_days)))) AND ((formula_version IS NULL) OR (btrim((formula_version)::text) <> ''::text))))` |
| `ck_accruals_commission` | CHECK | `CHECK (((kind <> 'COMMISSION'::"AccrualKind") OR ((project_id IS NOT NULL) AND (project_period_id IS NOT NULL) AND (assignment_id IS NULL) AND (task_acceptance_id IS NULL))))` |
| `ck_accruals_currency` | CHECK | `CHECK (((currency)::text ~ '^[A-Z]{3}$'::text))` |
| `ck_accruals_fx_rate` | CHECK | `CHECK (((((currency)::text = 'KZT'::text) AND (fx_rate IS NULL) AND (fx_rate_date IS NULL)) OR (((currency)::text <> 'KZT'::text) AND (fx_rate IS NOT NULL) AND (fx_rate > (0)::numeric) AND (fx_rate <> 'NaN'::numeric) AND (fx_rate_date IS NOT NULL)) OR (((currency)::text <> 'KZT'::text) AND (status = 'NEEDS_REVIEW'::"AccrualStatus") AND (fx_rate IS NULL) AND (fx_rate_date IS NULL))))` |
| `ck_accruals_key` | CHECK | `CHECK ((btrim((idempotency_key)::text) <> ''::text))` |
| `ck_accruals_month` | CHECK | `CHECK ((EXTRACT(day FROM accrual_month) = (1)::numeric))` |
| `ck_accruals_project_rate` | CHECK | `CHECK ((((kind = 'PROJECT_RATE'::"AccrualKind") = (segment_from IS NOT NULL)) AND ((kind <> 'PROJECT_RATE'::"AccrualKind") OR ((project_id IS NOT NULL) AND (project_period_id IS NOT NULL) AND (assignment_id IS NOT NULL)))))` |
| `ck_accruals_review` | CHECK | `CHECK ((((amount IS NULL) = (amount_kzt IS NULL)) AND ((amount IS NOT NULL) OR (status = ANY (ARRAY['NEEDS_REVIEW'::"AccrualStatus", 'CANCELLED'::"AccrualStatus"]))) AND ((status <> 'NEEDS_REVIEW'::"AccrualStatus") OR ((amount IS NULL) AND (blocker_code IS NOT NULL))) AND ((blocker_code IS NULL) OR (status = ANY (ARRAY['NEEDS_REVIEW'::"AccrualStatus", 'CANCELLED'::"AccrualStatus"])))))` |
| `ck_accruals_salary_not_project` | CHECK | `CHECK (((kind <> 'SALARY'::"AccrualKind") OR ((project_id IS NULL) AND (project_period_id IS NULL) AND (reporting_period_id IS NULL) AND (task_acceptance_id IS NULL) AND (assignment_id IS NULL))))` |
| `ck_accruals_statement` | CHECK | `CHECK (((statement_id IS NULL) OR (status = 'APPROVED'::"AccrualStatus")))` |
| `ck_accruals_unit_acceptance` | CHECK | `CHECK (((kind <> 'PER_UNIT'::"AccrualKind") OR ((task_acceptance_id IS NOT NULL) AND (project_id IS NOT NULL))))` |
| `ck_accruals_unit_no` | CHECK | `CHECK (((unit_no IS NULL) OR ((unit_no >= 1) AND (kind = 'PER_UNIT'::"AccrualKind"))))` |
| `ck_accruals_version` | CHECK | `CHECK ((version > 0))` |
| `uq_accruals_accepted_unit` | UNIQUE (индекс) | `(task_acceptance_id, unit_no) NULLS NOT DISTINCT WHERE ((kind = 'PER_UNIT'::"AccrualKind") AND (status <> 'CANCELLED'::"AccrualStatus"))` |
| `uq_accruals_commission` | UNIQUE (индекс) | `(project_period_id, employee_id) WHERE ((kind = 'COMMISSION'::"AccrualKind") AND (status <> 'CANCELLED'::"AccrualStatus"))` |
| `uq_accruals_idempotency_key` | UNIQUE (индекс) | `(idempotency_key)` |
| `uq_accruals_project_part` | UNIQUE (индекс) | `(assignment_id, project_period_id, segment_from, accrual_month) WHERE ((kind = 'PROJECT_RATE'::"AccrualKind") AND (status <> 'CANCELLED'::"AccrualStatus"))` |
| `uq_accruals_salary_month` | UNIQUE (индекс) | `(employee_id, accrual_month) WHERE ((kind = 'SALARY'::"AccrualKind") AND (status <> 'CANCELLED'::"AccrualStatus"))` |
| `accruals_approved_by_id_fkey` | FK | `FOREIGN KEY (approved_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `accruals_created_by_id_fkey` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `accruals_employee_id_fkey` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `accruals_project_id_fkey` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_accruals_acceptance_employee` | FK | `FOREIGN KEY (task_acceptance_id, employee_id) REFERENCES task_acceptances(id, employee_id) ON DELETE RESTRICT` |
| `fk_accruals_adjusts` | FK | `FOREIGN KEY (adjusts_accrual_id) REFERENCES accruals(id) ON DELETE RESTRICT` |
| `fk_accruals_assignment_employee` | FK | `FOREIGN KEY (assignment_id, employee_id) REFERENCES project_assignments(id, employee_id) ON DELETE RESTRICT` |
| `fk_accruals_assignment_project` | FK | `FOREIGN KEY (assignment_id, project_id) REFERENCES project_assignments(id, project_id) ON DELETE RESTRICT` |
| `fk_accruals_basis_confirmed_by` | FK | `FOREIGN KEY (basis_confirmed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_accruals_period_month` | FK | `FOREIGN KEY (accrual_month) REFERENCES accrual_periods(month) ON DELETE RESTRICT` |
| `fk_accruals_period_project` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_accruals_reporting_project` | FK | `FOREIGN KEY (reporting_period_id, project_id) REFERENCES reporting_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_accruals_statement` | FK | `FOREIGN KEY (statement_id) REFERENCES payroll_statements(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_accruals_term_employee` | FK | `FOREIGN KEY (payment_term_id, employee_id) REFERENCES payment_terms(id, employee_id) ON DELETE RESTRICT` |
| `trg_accruals_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_accrual()` |

## admin_expense_items

| Имя | Вид | Определение |
|---|---|---|
| `ck_admin_expenses_amount` | CHECK | `CHECK (((monthly_amount >= (0)::numeric) AND (monthly_amount <> 'NaN'::numeric)))` |
| `admin_expense_items_employee_id_fkey` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `admin_expense_items_parameter_set_id_fkey` | FK | `FOREIGN KEY (parameter_set_id) REFERENCES financial_parameter_sets(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_admin_expenses_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_admin_expenses()` |

## adwave_assignment_rates

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_rates_source` | CHECK | `CHECK (((source = 'TRANSFER'::"AdwaveRateSource") = (origin_assignment_id IS NOT NULL)))` |
| `fk_adwave_rates_assignment` | FK | `FOREIGN KEY (assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_rates_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_rates_fixed_by` | FK | `FOREIGN KEY (fixed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_rates_origin` | FK | `FOREIGN KEY (origin_assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_rates_period` | FK | `FOREIGN KEY (period_id) REFERENCES project_periods(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_rates_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_rates_role` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_rates_term` | FK | `FOREIGN KEY (employee_term_id) REFERENCES adwave_employee_terms(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_employee_term_values

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_term_values` | CHECK | `CHECK ((((state = 'SET'::"AdwaveValueState") = ((amount IS NOT NULL) OR (percent IS NOT NULL))) AND (NOT ((amount IS NOT NULL) AND (percent IS NOT NULL))) AND ((amount IS NULL) OR (amount >= (0)::numeric)) AND ((percent IS NULL) OR ((percent >= (0)::numeric) AND (percent <= (100)::numeric)))))` |
| `fk_adwave_term_values_service` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_term_values_term` | FK | `FOREIGN KEY (term_id) REFERENCES adwave_employee_terms(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_employee_terms

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_terms_dates` | CHECK | `CHECK (((valid_to IS NULL) OR (valid_to > valid_from)))` |
| `ck_adwave_terms_planned_projects` | CHECK | `CHECK (((planned_projects >= 1) AND (planned_projects <= 1000)))` |
| `ex_adwave_terms_no_overlap` | EXCLUDE | `EXCLUDE USING gist (employee_id WITH =, direction_id WITH =, project_role_id WITH =, daterange(valid_from, valid_to, '[)'::text) WITH &&)` |
| `uq_adwave_terms_previous` | UNIQUE (индекс) | `(previous_id)` |
| `fk_adwave_terms_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_terms_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_terms_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_terms_previous` | FK | `FOREIGN KEY (previous_id) REFERENCES adwave_employee_terms(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_terms_role` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_terms_scheme` | FK | `FOREIGN KEY (scheme_id) REFERENCES adwave_pay_schemes(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_opening_balances

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_opening_month` | CHECK | `CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date))` |
| `ck_adwave_opening_source` | CHECK | `CHECK ((btrim((source)::text) <> ''::text))` |
| `fk_adwave_opening_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_opening_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_opening_updated_by` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_pay_adjustments

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_adjustments_amount` | CHECK | `CHECK ((((kind = 'PENALTY'::"AdwavePayAdjustmentKind") AND (amount > (0)::numeric)) OR ((kind = 'ADJUSTMENT'::"AdwavePayAdjustmentKind") AND (amount <> (0)::numeric))))` |
| `ck_adwave_adjustments_month` | CHECK | `CHECK ((target_month = (date_trunc('month'::text, (target_month)::timestamp with time zone))::date))` |
| `ck_adwave_adjustments_reason` | CHECK | `CHECK ((btrim((reason)::text) <> ''::text))` |
| `fk_adwave_adjustments_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_adjustments_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_adjustments_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_adjustments_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_adjustments_role` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_adjustments_source_statement` | FK | `FOREIGN KEY (source_statement_id) REFERENCES adwave_payroll_statements(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_pay_components

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_components_values` | CHECK | `CHECK ((((state = 'SET'::"AdwaveValueState") = ((amount IS NOT NULL) OR (percent IS NOT NULL))) AND (NOT ((amount IS NOT NULL) AND (percent IS NOT NULL))) AND ((amount IS NULL) OR (amount >= (0)::numeric)) AND ((percent IS NULL) OR ((percent >= (0)::numeric) AND (percent <= (100)::numeric)))))` |
| `fk_adwave_components_scheme` | FK | `FOREIGN KEY (scheme_id) REFERENCES adwave_pay_schemes(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_components_service` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_pay_schemes

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_schemes_bonus_step` | CHECK | `CHECK ((bonus_step > 0))` |
| `ck_adwave_schemes_dates` | CHECK | `CHECK (((valid_to IS NULL) OR (valid_to > valid_from)))` |
| `ex_adwave_schemes_published` | EXCLUDE | `EXCLUDE USING gist (direction_id WITH =, project_role_id WITH =, COALESCE(grade, 'JUNIOR'::"CapacityLevel") WITH =, ((grade IS NULL)) WITH =, daterange(valid_from, valid_to, '[)'::text) WITH &&) WHERE ((status = 'PUBLISHED'::"AdwaveSchemeStatus"))` |
| `fk_adwave_schemes_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_schemes_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_schemes_role` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_schemes_source` | FK | `FOREIGN KEY (source_id) REFERENCES adwave_pay_schemes(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_pay_tiers

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_tiers_values` | CHECK | `CHECK (((lower >= 0) AND ((upper IS NULL) OR (upper >= lower)) AND (NOT ((amount IS NOT NULL) AND (percent IS NOT NULL))) AND ((amount IS NULL) OR (amount >= (0)::numeric)) AND ((percent IS NULL) OR ((percent >= (0)::numeric) AND (percent <= (100)::numeric)))))` |
| `fk_adwave_tiers_scheme` | FK | `FOREIGN KEY (scheme_id) REFERENCES adwave_pay_schemes(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_carryovers

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_carryovers_days` | CHECK | `CHECK (((days > 0) AND (period_days > 0) AND (from_day <= to_day)))` |
| `ck_adwave_carryovers_months` | CHECK | `CHECK (((source_month = (date_trunc('month'::text, (source_month)::timestamp with time zone))::date) AND (target_month = (date_trunc('month'::text, (target_month)::timestamp with time zone))::date) AND (target_month > source_month)))` |
| `uq_adwave_carryovers_part` | UNIQUE (индекс) | `(period_id, assignment_id, target_month)` |
| `fk_adwave_carryovers_assignment` | FK | `FOREIGN KEY (assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_carryovers_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_carryovers_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_carryovers_period` | FK | `FOREIGN KEY (period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_adwave_carryovers_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_carryovers_role` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_carryovers_statement` | FK | `FOREIGN KEY (statement_id) REFERENCES adwave_payroll_statements(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_changes

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_changes_revision` | CHECK | `CHECK ((revision >= 1))` |
| `uq_adwave_changes_revision` | UNIQUE (индекс) | `(refresh_id, revision)` |
| `fk_adwave_changes_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_changes_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_changes_refresh` | FK | `FOREIGN KEY (refresh_id) REFERENCES adwave_payroll_refreshes(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_changes_run` | FK | `FOREIGN KEY (run_id) REFERENCES adwave_payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_employees

| Имя | Вид | Определение |
|---|---|---|
| `fk_adwave_payroll_employees_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_payroll_employees_run` | FK | `FOREIGN KEY (run_id) REFERENCES adwave_payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_items

| Имя | Вид | Определение |
|---|---|---|
| `fk_adwave_payroll_items_assignment` | FK | `FOREIGN KEY (assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_payroll_items_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_payroll_items_period` | FK | `FOREIGN KEY (period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_adwave_payroll_items_role` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_payroll_items_run` | FK | `FOREIGN KEY (run_id) REFERENCES adwave_payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_parts

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_parts_days` | CHECK | `CHECK (((days > 0) AND (period_days >= days) AND (to_day >= from_day) AND (month = (date_trunc('month'::text, (from_day)::timestamp with time zone))::date) AND ((date_trunc('month'::text, (to_day)::timestamp with time zone))::date = month)))` |
| `fk_adwave_payroll_parts_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_payroll_parts_item` | FK | `FOREIGN KEY (run_id, period_id, assignment_id) REFERENCES adwave_payroll_items(run_id, period_id, assignment_id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_refreshes

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_refreshes_failed` | CHECK | `CHECK (((state = 'FAILED'::"AdwaveRefreshState") = (error_code IS NOT NULL)))` |
| `ck_adwave_refreshes_month` | CHECK | `CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date))` |
| `ck_adwave_refreshes_revisions` | CHECK | `CHECK (((requested_revision >= 1) AND ((processed_revision >= 0) AND (processed_revision <= requested_revision)) AND (attempts >= 0)))` |
| `uq_adwave_refreshes_month` | UNIQUE (индекс) | `(direction_id, month)` |
| `fk_adwave_refreshes_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_refreshes_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_refreshes_run` | FK | `FOREIGN KEY (run_id) REFERENCES adwave_payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_runs

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_runs_counts` | CHECK | `CHECK (((employee_count >= 0) AND (issue_count >= 0)))` |
| `ck_adwave_runs_month` | CHECK | `CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date))` |
| `ck_adwave_runs_superseded` | CHECK | `CHECK (((status = 'SUPERSEDED'::"AdwavePayrollRunStatus") = (superseded_by_id IS NOT NULL)))` |
| `uq_adwave_runs_active_month` | UNIQUE (индекс) | `(direction_id, month) WHERE (status <> 'SUPERSEDED'::"AdwavePayrollRunStatus")` |
| `uq_adwave_runs_idempotency` | UNIQUE (индекс) | `(actor_id, idempotency_key)` |
| `fk_adwave_runs_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_runs_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_runs_superseded_by` | FK | `FOREIGN KEY (superseded_by_id) REFERENCES adwave_payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |

## adwave_payroll_statement_events

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_statement_events_key` | CHECK | `CHECK (((idempotency_key IS NULL) = (request_hash IS NULL)))` |
| `uq_adwave_statement_events_key` | UNIQUE (индекс) | `(statement_id, actor_id, idempotency_key) WHERE (idempotency_key IS NOT NULL)` |
| `fk_adwave_statement_events_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_statement_events_statement` | FK | `FOREIGN KEY (statement_id) REFERENCES adwave_payroll_statements(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_statement_versions

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_statement_versions_counts` | CHECK | `CHECK (((revision >= 1) AND (employee_count >= 0) AND (issue_count >= 0)))` |
| `fk_adwave_statement_versions_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_statement_versions_run` | FK | `FOREIGN KEY (run_id) REFERENCES adwave_payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_statement_versions_statement` | FK | `FOREIGN KEY (statement_id) REFERENCES adwave_payroll_statements(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_payroll_statements

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_statements_approved` | CHECK | `CHECK (((status = ANY (ARRAY['APPROVED'::"AdwaveStatementStatus", 'CLOSED'::"AdwaveStatementStatus"])) = ((approved_by_id IS NOT NULL) AND (approved_at IS NOT NULL))))` |
| `ck_adwave_statements_closed` | CHECK | `CHECK (((status = 'CLOSED'::"AdwaveStatementStatus") = ((closed_by_id IS NOT NULL) AND (closed_at IS NOT NULL))))` |
| `ck_adwave_statements_month` | CHECK | `CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date))` |
| `ck_adwave_statements_revision` | CHECK | `CHECK ((revision >= 1))` |
| `uq_adwave_statements_month` | UNIQUE (индекс) | `(direction_id, month)` |
| `fk_adwave_statements_approved_by` | FK | `FOREIGN KEY (approved_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_statements_closed_by` | FK | `FOREIGN KEY (closed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_statements_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_statements_run` | FK | `FOREIGN KEY (run_id) REFERENCES adwave_payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_period_facts

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_period_amounts` | CHECK | `CHECK ((((project_amount IS NULL) OR (project_amount >= (0)::numeric)) AND ((contract_fixed_amount IS NULL) OR (contract_fixed_amount >= (0)::numeric)) AND ((kpi_amount IS NULL) OR (kpi_amount >= (0)::numeric)) AND ((suspension_price IS NULL) OR (suspension_price >= (0)::numeric))))` |
| `ck_adwave_period_client_no` | CHECK | `CHECK (((client_period_no IS NULL) OR (client_period_no > 0)))` |
| `ck_adwave_period_suspension` | CHECK | `CHECK (((suspension_price IS NULL) OR (suspended_on IS NOT NULL)))` |
| `fk_adwave_period_facts_period` | FK | `FOREIGN KEY (period_id) REFERENCES project_periods(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_period_facts_service` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_period_facts_updated_by` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_quality_evaluations

| Имя | Вид | Определение |
|---|---|---|
| `ck_adwave_quality_scores` | CHECK | `CHECK ((((initiative IS NULL) OR ((initiative >= 0) AND (initiative <= 3))) AND ((launches IS NULL) OR ((launches >= 0) AND (launches <= 3))) AND ((creatives IS NULL) OR ((creatives >= 0) AND (creatives <= 3))) AND ((communication IS NULL) OR ((communication >= 0) AND (communication <= 3))) AND ((metrics IS NULL) OR ((metrics >= 0) AND (metrics <= 3)))))` |
| `uq_adwave_quality_key` | UNIQUE (индекс) | `(period_id, employee_id, project_role_id)` |
| `fk_adwave_quality_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_quality_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_quality_period_project` | FK | `FOREIGN KEY (period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_adwave_quality_role` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_quality_updated_by` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## adwave_transfers

| Имя | Вид | Определение |
|---|---|---|
| `fk_adwave_transfers_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_adwave_transfers_source` | FK | `FOREIGN KEY (source_assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## assignment_pay_percents

| Имя | Вид | Определение |
|---|---|---|
| `ck_assignment_percents_reason` | CHECK | `CHECK ((btrim((reason)::text) <> ''::text))` |
| `ck_assignment_percents_value` | CHECK | `CHECK ((((NOT (source IS DISTINCT FROM 'MANUAL'::"PayPercentSource")) = (percent IS NOT NULL)) AND ((percent IS NULL) OR (percent >= (0)::numeric))))` |
| `ck_assignment_percents_version` | CHECK | `CHECK ((version_no >= 1))` |
| `uq_assignment_percents_version_no` | UNIQUE (индекс) | `(assignment_id, project_period_id, version_no)` |
| `fk_assignment_percents_assignment` | FK | `FOREIGN KEY (assignment_id, project_id) REFERENCES project_assignments(id, project_id) ON DELETE RESTRICT` |
| `fk_assignment_percents_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_assignment_percents_period` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |

## auth_sessions

| Имя | Вид | Определение |
|---|---|---|
| `ck_auth_sessions_expires_after_created` | CHECK | `CHECK ((expires_at > created_at))` |
| `ck_auth_sessions_revocation` | CHECK | `CHECK (((revoked_at IS NULL) = (revoked_reason IS NULL)))` |
| `ck_auth_sessions_rotation` | CHECK | `CHECK (((rotated_at IS NULL) = (previous_token_hash IS NULL)))` |
| `fk_auth_sessions_user_id` | FK | `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE` |

## auth_throttles

| Имя | Вид | Определение |
|---|---|---|
| `ck_auth_throttles_attempts` | CHECK | `CHECK ((attempts >= 0))` |

## calculation_resources

| Имя | Вид | Определение |
|---|---|---|
| `ck_calculation_resources_values` | CHECK | `CHECK (((line_no > 0) AND ((quantity >= 1) AND (quantity <= 100)) AND ((units IS NULL) OR ((units > (0)::numeric) AND (units <> 'NaN'::numeric))) AND ((manual_amount IS NULL) OR ((manual_amount >= (0)::numeric) AND (manual_amount <> 'NaN'::numeric)))))` |
| `uq_calculation_resources_line` | UNIQUE (индекс) | `(proposal_id, line_no)` |
| `fk_calculation_resources_project_role_id` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_calculation_resources_proposal_id` | FK | `FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_calculation_resources_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_item_change()` |

## capacity_norms

| Имя | Вид | Определение |
|---|---|---|
| `ck_capacity_norms_context` | CHECK | `CHECK (((context = ANY (ARRAY['EMPLOYEE'::"CapacityContext", 'PROJECT'::"CapacityContext"])) AND ((level IS NULL) OR (level = ANY (ARRAY['JUNIOR'::"CapacityLevel", 'MIDDLE'::"CapacityLevel", 'SENIOR'::"CapacityLevel"]))) AND (((period_count IS NULL) AND (period_unit IS NULL)) OR ((period_count IS NOT NULL) AND (period_count > 0) AND (period_unit IS NOT NULL) AND (period_unit = ANY (ARRAY['DAY'::"CapacityPeriodUnit", 'WEEK'::"CapacityPeriodUnit", 'MONTH'::"CapacityPeriodUnit", 'YEAR'::"CapacityPeriodUnit"])))) AND (((metric)::text <> 'UNITS_PER_MONTH'::text) OR ((period_count = 1) AND (period_unit = 'MONTH'::"CapacityPeriodUnit"))) AND (((metric)::text <> 'WORK_UNITS'::text) OR (context <> 'EMPLOYEE'::"CapacityContext") OR (num_nonnulls(value, min_value, max_value) = 0) OR (period_count IS NOT NULL)) AND (version > 0)))` |
| `ck_capacity_norms_format` | CHECK | `CHECK ((((value IS NOT NULL) AND (min_value IS NULL) AND (max_value IS NULL)) OR ((value IS NULL) AND (min_value IS NOT NULL) AND (max_value IS NOT NULL) AND (min_value <= max_value)) OR ((num_nonnulls(value, min_value, max_value) = 0) AND (NULLIF(btrim((comment)::text), ''::text) IS NOT NULL))))` |
| `ck_capacity_norms_subject` | CHECK | `CHECK ((num_nonnulls(project_role_id, employee_id, specialization_id) >= 1))` |
| `ck_capacity_norms_unit` | CHECK | `CHECK (((((metric)::text <> 'MAX_ACTIVE_PROJECTS'::text) OR (work_unit_id IS NULL)) AND (((metric)::text <> 'UNITS_PER_MONTH'::text) OR (work_unit_id IS NOT NULL)) AND (((metric)::text <> 'WORK_UNITS'::text) OR (num_nonnulls(value, min_value, max_value) = 0) OR (work_unit_id IS NOT NULL))))` |
| `ck_capacity_norms_valid_period` | CHECK | `CHECK ((valid_from <= valid_to))` |
| `ck_capacity_norms_value` | CHECK | `CHECK ((((value IS NULL) OR (value > (0)::numeric)) AND ((min_value IS NULL) OR (min_value > (0)::numeric)) AND ((max_value IS NULL) OR (max_value > (0)::numeric)) AND (((metric)::text <> 'MAX_ACTIVE_PROJECTS'::text) OR (((value IS NULL) OR (value = trunc(value))) AND ((min_value IS NULL) OR (min_value = trunc(min_value))) AND ((max_value IS NULL) OR (max_value = trunc(max_value)))))))` |
| `ex_capacity_norms_no_overlap` | EXCLUDE | `EXCLUDE USING gist (COALESCE( CASE WHEN (specialization_id IS NULL) THEN project_role_id ELSE NULL::uuid END, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, COALESCE(employee_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, COALESCE(specialization_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, COALESCE(work_unit_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, COALESCE(level, 'JUNIOR'::"CapacityLevel") WITH =, ((level IS NULL)) WITH =, context WITH =, COALESCE(period_count, 0) WITH =, COALESCE(period_unit, 'DAY'::"CapacityPeriodUnit") WITH =, metric WITH =, daterange(valid_from, valid_to, '[]'::text) WITH &&)` |
| `fk_capacity_norms_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_capacity_norms_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_capacity_norms_employee_id` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_capacity_norms_project_role_id` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_capacity_norms_specialization` | FK | `FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_capacity_norms_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## catalog_price_versions

| Имя | Вид | Определение |
|---|---|---|
| `ck_catalog_prices_amount` | CHECK | `CHECK ((amount >= (0)::numeric))` |
| `ck_catalog_prices_period` | CHECK | `CHECK (((valid_to IS NULL) OR (valid_to >= valid_from)))` |
| `ck_catalog_prices_subject` | CHECK | `CHECK ((num_nonnulls(service_id, package_id) = 1))` |
| `ex_catalog_prices_package` | EXCLUDE | `EXCLUDE USING gist (package_id WITH =, daterange(valid_from, valid_to, '[]'::text) WITH &&) WHERE ((package_id IS NOT NULL))` |
| `ex_catalog_prices_service` | EXCLUDE | `EXCLUDE USING gist (service_id WITH =, daterange(valid_from, valid_to, '[]'::text) WITH &&) WHERE ((service_id IS NOT NULL))` |
| `fk_catalog_prices_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_catalog_prices_package` | FK | `FOREIGN KEY (package_id) REFERENCES packages(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_catalog_prices_service` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## client_contacts

| Имя | Вид | Определение |
|---|---|---|
| `ck_client_contacts_anonymized` | CHECK | `CHECK (((anonymized_at IS NULL) OR ((NOT is_active) AND (NOT is_primary) AND (phone IS NULL) AND (email IS NULL) AND ("position" IS NULL) AND (consent_document_ref IS NULL) AND ((full_name)::text = ('Обезличенный контакт '::text \|\| "left"((id)::text, 8))))))` |
| `ck_client_contacts_consent` | CHECK | `CHECK ((((consent_given_on IS NULL) = (consent_basis IS NULL)) AND ((consent_document_ref IS NULL) OR (consent_given_on IS NOT NULL))))` |
| `uq_client_contacts_primary` | UNIQUE (индекс) | `(client_id) WHERE (is_primary AND is_active)` |
| `fk_client_contacts_anonymized_by_id` | FK | `FOREIGN KEY (anonymized_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_client_contacts_client_id` | FK | `FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_client_contacts_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_client_contacts_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |

## clients

| Имя | Вид | Определение |
|---|---|---|
| `ck_clients_bin_iin` | CHECK | `CHECK (((bin_iin IS NULL) OR ((bin_iin)::text ~ '^[0-9]{12}$'::text)))` |
| `uq_clients_legal_bin_iin` | UNIQUE (индекс) | `(bin_iin) WHERE ((type = 'LEGAL_ENTITY'::"ClientType") AND (bin_iin IS NOT NULL))` |
| `clients_created_by_id_fkey` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_clients_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |

## commission_confirmations

| Имя | Вид | Определение |
|---|---|---|
| `ck_commission_confirmations_base` | CHECK | `CHECK (((base_amount IS NULL) OR (base_amount >= (0)::numeric)))` |
| `ck_commission_confirmations_reason` | CHECK | `CHECK ((btrim((reason)::text) <> ''::text))` |
| `ck_commission_confirmations_version` | CHECK | `CHECK ((version_no >= 1))` |
| `uq_commission_confirmations_version_no` | UNIQUE (индекс) | `(project_period_id, version_no)` |
| `fk_commission_confirmations_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_commission_confirmations_period` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |

## communication_channels

| Имя | Вид | Определение |
|---|---|---|
| `ck_channels_address` | CHECK | `CHECK (((COALESCE(btrim((external_id)::text), ''::text) <> ''::text) OR (COALESCE(btrim((url)::text), ''::text) <> ''::text)))` |
| `ck_channels_single_binding` | CHECK | `CHECK ((num_nonnulls(deal_id, project_id) = 1))` |
| `ck_channels_url` | CHECK | `CHECK (((url IS NULL) OR ((url)::text ~ '^https://[^[:space:]]+$'::text)))` |
| `ck_channels_version` | CHECK | `CHECK ((version > 0))` |
| `uq_channels_deal_provider` | UNIQUE (индекс) | `(deal_id, provider)` |
| `uq_channels_project_provider` | UNIQUE (индекс) | `(project_id, provider)` |
| `fk_channels_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_channels_deal` | FK | `FOREIGN KEY (deal_id) REFERENCES deals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_channels_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_channels_updated_by` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_channels_origin` | Триггер | `BEFORE UPDATE FOR EACH ROW EXECUTE FUNCTION protect_channel_origin()` |

## contract_approvals

| Имя | Вид | Определение |
|---|---|---|
| `ck_contract_approvals_decision` | CHECK | `CHECK ((((decision = 'PENDING'::"ContractApprovalDecision") = (decided_at IS NULL)) AND ((decision <> 'REJECTED'::"ContractApprovalDecision") OR ((comment IS NOT NULL) AND (btrim((comment)::text) <> ''::text)))))` |
| `fk_contract_approvals_approver_id` | FK | `FOREIGN KEY (approver_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_contract_approvals_approver_role_id` | FK | `FOREIGN KEY (approver_role_id) REFERENCES roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_contract_approvals_version_id` | FK | `FOREIGN KEY (contract_version_id) REFERENCES contract_versions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## contract_items

| Имя | Вид | Определение |
|---|---|---|
| `ck_contract_items_amounts` | CHECK | `CHECK (((line_no > 0) AND (quantity > (0)::numeric) AND (unit_price >= (0)::numeric) AND (total_price >= (0)::numeric)))` |
| `ck_contract_items_parent` | CHECK | `CHECK (((parent_item_id IS NULL) OR (parent_item_id <> id)))` |
| `ck_contract_items_source` | CHECK | `CHECK ((((source = 'SERVICE'::"ContractItemSource") AND (service_id IS NOT NULL) AND (package_id IS NULL)) OR ((source = 'PACKAGE'::"ContractItemSource") AND (package_id IS NOT NULL) AND (service_id IS NULL)) OR ((source = 'MANUAL'::"ContractItemSource") AND (service_id IS NULL) AND (package_id IS NULL))))` |
| `ck_contract_items_volume` | CHECK | `CHECK (((volume IS NULL) OR ((work_unit_id IS NOT NULL) AND (volume > (0)::numeric))))` |
| `uq_contract_items_line_no` | UNIQUE (индекс) | `(contract_version_id, line_no)` |
| `fk_contract_items_contract_version_id` | FK | `FOREIGN KEY (contract_version_id) REFERENCES contract_versions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_contract_items_package_id` | FK | `FOREIGN KEY (package_id) REFERENCES packages(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_contract_items_parent` | FK | `FOREIGN KEY (parent_item_id, contract_version_id) REFERENCES contract_items(id, contract_version_id) ON DELETE RESTRICT` |
| `fk_contract_items_service_id` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_contract_items_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_contract_items_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION forbid_locked_contract_item_change()` |

## contract_launches

| Имя | Вид | Определение |
|---|---|---|
| `ck_contract_launch_state` | CHECK | `CHECK ((((state)::text = ANY ((ARRAY['PENDING'::character varying, 'FAILED'::character varying, 'SUCCEEDED'::character varying])::text[])) AND (attempts >= 0)))` |
| `uq_contract_launch_deal` | UNIQUE (индекс) | `(deal_id)` |

## contract_reviews

| Имя | Вид | Определение |
|---|---|---|
| `ck_contract_review_text` | CHECK | `CHECK (((length(btrim((text)::text)) > 0) AND ((kind)::text = ANY ((ARRAY['CLIENT'::character varying, 'LEGAL'::character varying, 'SENT'::character varying])::text[]))))` |
| `fk_contract_review_document` | FK | `FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE RESTRICT` |
| `fk_contract_review_version` | FK | `FOREIGN KEY (contract_version_id) REFERENCES contract_versions(id) ON DELETE RESTRICT` |

## contract_templates

| Имя | Вид | Определение |
|---|---|---|
| `ck_contract_template_dates` | CHECK | `CHECK (((valid_to IS NULL) OR (valid_to >= valid_from)))` |
| `uq_contract_template_document` | UNIQUE (индекс) | `(document_id)` |
| `uq_contract_template_request` | UNIQUE (индекс) | `(request_key)` |
| `uq_contract_template_version` | UNIQUE (индекс) | `(template_key, version_no)` |
| `fk_contract_template_document` | FK | `FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE RESTRICT` |

## contract_versions

| Имя | Вид | Определение |
|---|---|---|
| `ck_contract_versions_amounts` | CHECK | `CHECK (((amount >= (0)::numeric) AND (discount_amount >= (0)::numeric)))` |
| `ck_contract_versions_currency` | CHECK | `CHECK ((currency ~ '^[A-Z]{3}$'::text))` |
| `ck_contract_versions_fx_rate` | CHECK | `CHECK ((((currency = 'KZT'::bpchar) AND (fx_rate IS NULL) AND (fx_rate_date IS NULL)) OR ((currency <> 'KZT'::bpchar) AND (fx_rate IS NOT NULL) AND (fx_rate > (0)::numeric) AND (fx_rate_date IS NOT NULL))))` |
| `ck_contract_versions_lock_state` | CHECK | `CHECK ((((status = 'DRAFT'::"ContractVersionStatus") = (locked_at IS NULL)) AND ((status = ANY (ARRAY['APPROVED'::"ContractVersionStatus", 'SUPERSEDED'::"ContractVersionStatus"])) = (approved_at IS NOT NULL))))` |
| `ck_contract_versions_period` | CHECK | `CHECK ((((period_length IS NULL) AND (period_unit IS NULL)) OR ((period_length IS NOT NULL) AND (period_length > 0) AND (period_unit IS NOT NULL))))` |
| `ck_contract_versions_valid_period` | CHECK | `CHECK (((starts_on IS NULL) OR (ends_on IS NULL) OR (ends_on >= starts_on)))` |
| `ck_contract_versions_version_no` | CHECK | `CHECK ((version_no > 0))` |
| `uq_contract_versions_version` | UNIQUE (индекс) | `(contract_id, version_no)` |
| `fk_contract_versions_contract_deal` | FK | `FOREIGN KEY (contract_id, deal_id) REFERENCES contracts(id, deal_id) ON DELETE RESTRICT` |
| `fk_contract_versions_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_contract_versions_source_proposal` | FK | `FOREIGN KEY (source_proposal_id, deal_id) REFERENCES proposals(id, deal_id) ON DELETE RESTRICT` |
| `fk_contract_versions_template` | FK | `FOREIGN KEY (template_version_id) REFERENCES contract_templates(id) ON DELETE RESTRICT` |
| `fk_contract_versions_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `trg_contract_versions_locked` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION forbid_locked_contract_version_change()` |

## contracts

| Имя | Вид | Определение |
|---|---|---|
| `ck_contracts_appendix` | CHECK | `CHECK ((((kind = 'CONTRACT'::"ContractKind") AND (parent_contract_id IS NULL) AND (appendix_no IS NULL)) OR ((kind = 'APPENDIX'::"ContractKind") AND (parent_contract_id IS NOT NULL) AND (appendix_no IS NOT NULL) AND (appendix_no > 0) AND (parent_contract_id <> id))))` |
| `ck_contracts_signed_fields` | CHECK | `CHECK ((((status = ANY (ARRAY['DRAFT'::"ContractStatus", 'ON_APPROVAL'::"ContractStatus"])) AND (num_nonnulls(signed_by_id, signed_on, signed_document_url) = 0)) OR ((status = ANY (ARRAY['SIGNED'::"ContractStatus", 'COMPLETED'::"ContractStatus"])) AND (num_nonnulls(signed_by_id, signed_on, signed_document_url) = 3) AND (current_version_id IS NOT NULL) AND (btrim((signed_document_url)::text) <> ''::text)) OR ((status = 'TERMINATED'::"ContractStatus") AND ((num_nonnulls(signed_by_id, signed_on, signed_document_url) = 0) OR ((num_nonnulls(signed_by_id, signed_on, signed_document_url) = 3) AND (current_version_id IS NOT NULL) AND (btrim((signed_document_url)::text) <> ''::text))))))` |
| `uq_contracts_appendix_no` | UNIQUE (индекс) | `(parent_contract_id, appendix_no)` |
| `uq_contracts_number` | UNIQUE (индекс) | `(number)` |
| `contracts_client_id_fkey` | FK | `FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_contracts_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_contracts_current_version` | FK | `FOREIGN KEY (current_version_id, id) REFERENCES contract_versions(id, contract_id) ON DELETE RESTRICT` |
| `fk_contracts_deal_client` | FK | `FOREIGN KEY (deal_id, client_id) REFERENCES deals(id, client_id) ON DELETE RESTRICT` |
| `fk_contracts_parent_same_deal` | FK | `FOREIGN KEY (parent_contract_id, deal_id) REFERENCES contracts(id, deal_id) ON DELETE RESTRICT` |
| `fk_contracts_signed_by_id` | FK | `FOREIGN KEY (signed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_contracts_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `trg_contracts_signed` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION forbid_signed_contract_change()` |

## deal_loss_reasons

| Имя | Вид | Определение |
|---|---|---|
| `ck_deal_loss_reasons_code` | CHECK | `CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))` |
| `uq_deal_loss_reasons_code` | UNIQUE (индекс) | `(code)` |
| `uq_deal_loss_reasons_name` | UNIQUE (индекс) | `(name)` |

## deal_notes

| Имя | Вид | Определение |
|---|---|---|
| `ck_deal_notes_external_stage` | CHECK | `CHECK (((kind <> 'EXTERNAL_DATA'::"DealNoteKind") OR (stage = ANY (ARRAY['PROJECT_CALCULATION'::"DealStage", 'INDIVIDUAL_PROPOSAL'::"DealStage", 'SECOND_CALL'::"DealStage", 'FINAL_PROPOSAL'::"DealStage"]))))` |
| `ck_deal_notes_text` | CHECK | `CHECK ((btrim((text)::text) <> ''::text))` |
| `fk_deal_notes_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_deal_notes_deal_id` | FK | `FOREIGN KEY (deal_id) REFERENCES deals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## deal_stage_history

| Имя | Вид | Определение |
|---|---|---|
| `fk_deal_stage_history_changed_by_id` | FK | `FOREIGN KEY (changed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_deal_stage_history_deal_id` | FK | `FOREIGN KEY (deal_id) REFERENCES deals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## deals

| Имя | Вид | Определение |
|---|---|---|
| `ck_deals_amount_non_negative` | CHECK | `CHECK ((amount >= (0)::numeric))` |
| `ck_deals_direction_from_calculation` | CHECK | `CHECK (((stage = ANY (ARRAY['NEW_LEAD'::"DealStage", 'QUALIFICATION'::"DealStage", 'FIRST_CALL'::"DealStage"])) OR (direction_id IS NOT NULL)))` |
| `ck_deals_loss_rules` | CHECK | `CHECK ((((status = 'LOST'::"DealStatus") AND (stage <> ALL (ARRAY['CONTRACT_APPROVAL'::"DealStage", 'CONTRACT_SIGNED'::"DealStage"])) AND (lost_reason_id IS NOT NULL) AND (lost_comment IS NOT NULL) AND (btrim((lost_comment)::text) <> ''::text) AND (lost_at IS NOT NULL)) OR ((status <> 'LOST'::"DealStatus") AND (lost_reason_id IS NULL) AND (lost_comment IS NULL) AND (lost_at IS NULL))))` |
| `ck_deals_won_stage` | CHECK | `CHECK (((status = 'WON'::"DealStatus") = (stage = 'CONTRACT_SIGNED'::"DealStage")))` |
| `uq_deals_id_direction_id` | UNIQUE (индекс) | `(id, direction_id)` |
| `uq_deals_number` | UNIQUE (индекс) | `(number)` |
| `fk_deals_approved_proposal` | FK | `FOREIGN KEY (approved_proposal_id, id) REFERENCES proposals(id, deal_id) ON DELETE RESTRICT` |
| `fk_deals_client_id` | FK | `FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_deals_contact_client` | FK | `FOREIGN KEY (contact_id, client_id) REFERENCES client_contacts(id, client_id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_deals_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_deals_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_deals_lost_reason_id` | FK | `FOREIGN KEY (lost_reason_id) REFERENCES deal_loss_reasons(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_deals_responsible_user_id` | FK | `FOREIGN KEY (responsible_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_deals_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |

## directions

| Имя | Вид | Определение |
|---|---|---|
| `ck_directions_code` | CHECK | `CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))` |
| `ck_directions_color` | CHECK | `CHECK (((color)::text ~ '^#[0-9A-F]{6}$'::text))` |
| `ck_directions_contract_number_prefix` | CHECK | `CHECK (((contract_number_prefix)::text ~ '^[A-Z][A-Z0-9]{1,9}$'::text))` |
| `ck_directions_prolongation_lead_days` | CHECK | `CHECK (((prolongation_lead_days >= 1) AND (prolongation_lead_days <= 60)))` |
| `uq_directions_code` | UNIQUE (индекс) | `(code)` |
| `uq_directions_contract_number_prefix` | UNIQUE (индекс) | `(contract_number_prefix)` |
| `uq_directions_name` | UNIQUE (индекс) | `(name)` |
| `fk_directions_prolongation_owner_project_role_id` | FK | `FOREIGN KEY (prolongation_owner_project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## document_contents

| Имя | Вид | Определение |
|---|---|---|
| `ck_document_contents_size` | CHECK | `CHECK ((((octet_length(bytes) >= 1) AND (octet_length(bytes) <= 5242880)) AND ((sha256)::text ~ '^[a-f0-9]{64}$'::text)))` |
| `fk_document_content_document` | FK | `FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE RESTRICT` |
| `fk_document_content_proposal` | FK | `FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE RESTRICT` |

## document_counters

| Имя | Вид | Определение |
|---|---|---|
| `ck_document_counters_value` | CHECK | `CHECK (((last_value > 0) AND ((year >= 1900) AND (year <= 9999))))` |
| `fk_document_counters_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## documents

| Имя | Вид | Определение |
|---|---|---|
| `ck_documents_binding` | CHECK | `CHECK ((((task_id IS NULL) AND ((num_nonnulls(client_id, project_id, contract_id, deal_id, contract_version_id) >= 1) OR ((type)::text = 'TEMPLATE'::text))) OR ((task_id IS NOT NULL) AND (num_nonnulls(client_id, project_id, contract_id, deal_id, contract_version_id) = 0) AND ((type)::text = 'TASK_FILE'::text))))` |
| `ck_documents_size` | CHECK | `CHECK (((size_bytes IS NULL) OR (size_bytes >= 0)))` |
| `documents_client_id_fkey` | FK | `FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `documents_contract_id_fkey` | FK | `FOREIGN KEY (contract_id) REFERENCES contracts(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `documents_project_id_fkey` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_documents_contract_version_id` | FK | `FOREIGN KEY (contract_version_id) REFERENCES contract_versions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_documents_deal_id` | FK | `FOREIGN KEY (deal_id) REFERENCES deals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_documents_task` | FK | `FOREIGN KEY (task_id) REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## economics_calculations

| Имя | Вид | Определение |
|---|---|---|
| `ck_economics_single_target` | CHECK | `CHECK ((num_nonnulls(proposal_id, project_period_id) = 1))` |
| `ck_economics_values` | CHECK | `CHECK (((line_count >= 0) AND (check_amount >= (0)::numeric) AND ((tax_rate >= (0)::numeric) AND (tax_rate <= (1)::numeric)) AND (planned_projects_count > 0) AND (avg_agency_check > (0)::numeric) AND (planned_revenue > (0)::numeric) AND (admin_expenses_total >= (0)::numeric) AND (fot_total >= (0)::numeric) AND (tax_amount >= (0)::numeric) AND (admin_share >= (0)::numeric) AND (avg_agency_check <> 'NaN'::numeric) AND ((margin_pct IS NULL) OR (margin_pct <> 'NaN'::numeric)) AND (check_amount <> 'NaN'::numeric) AND (planned_revenue <> 'NaN'::numeric) AND (admin_expenses_total <> 'NaN'::numeric) AND (fot_total <> 'NaN'::numeric) AND (tax_amount <> 'NaN'::numeric) AND (admin_share <> 'NaN'::numeric) AND (margin <> 'NaN'::numeric) AND (btrim((formula_version)::text) <> ''::text)))` |
| `ck_economics_zero_check` | CHECK | `CHECK ((((check_amount = (0)::numeric) AND (margin_pct IS NULL)) OR ((check_amount > (0)::numeric) AND (margin_pct IS NOT NULL))))` |
| `uq_economics_proposal` | UNIQUE (индекс) | `(proposal_id)` |
| `economics_calculations_calculated_by_id_fkey` | FK | `FOREIGN KEY (calculated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `economics_calculations_parameter_set_id_fkey` | FK | `FOREIGN KEY (parameter_set_id) REFERENCES financial_parameter_sets(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `economics_calculations_project_period_id_fkey` | FK | `FOREIGN KEY (project_period_id) REFERENCES project_periods(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `economics_calculations_proposal_id_fkey` | FK | `FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_economics_immutable` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_economics_snapshot()` |
| `trg_economics_lines_required` | Триггер | `AFTER INSERT DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_economics_lines()` |

## economics_fot_lines

| Имя | Вид | Определение |
|---|---|---|
| `ck_economics_lines_values` | CHECK | `CHECK (((salary >= (0)::numeric) AND (planned_projects >= (0)::numeric) AND (rate_per_project >= (0)::numeric) AND (fixed_share >= (0)::numeric) AND (line_total >= (0)::numeric) AND (salary <> 'NaN'::numeric) AND (planned_projects <> 'NaN'::numeric) AND (rate_per_project <> 'NaN'::numeric) AND (fixed_share <> 'NaN'::numeric) AND (line_total <> 'NaN'::numeric)))` |
| `economics_fot_lines_calculation_id_fkey` | FK | `FOREIGN KEY (calculation_id) REFERENCES economics_calculations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `economics_fot_lines_employee_id_fkey` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `economics_fot_lines_project_role_id_fkey` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_economics_lines_count` | Триггер | `AFTER INSERT DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_economics_lines()` |
| `trg_economics_lines_immutable` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_economics_snapshot()` |

## employee_directions

| Имя | Вид | Определение |
|---|---|---|
| `fk_employee_directions_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_employee_directions_employee_id` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE CASCADE` |

## employee_specializations

| Имя | Вид | Определение |
|---|---|---|
| `employee_specializations_employee_id_fkey` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `employee_specializations_specialization_id_fkey` | FK | `FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## employees

| Имя | Вид | Определение |
|---|---|---|
| `ck_employees_anonymized` | CHECK | `CHECK (((anonymized_at IS NULL) OR ((NOT is_active) AND (num_nonnulls(user_id, email, phone, notes, consent_document_ref) = 0))))` |
| `ck_employees_consent` | CHECK | `CHECK ((((consent_given_on IS NULL) = (consent_basis IS NULL)) AND ((consent_document_ref IS NULL) OR (consent_basis IS NOT NULL))))` |
| `ck_employees_external_no_account` | CHECK | `CHECK (((category = 'STAFF'::"EmployeeCategory") OR (user_id IS NULL)))` |
| `ck_employees_organization_external` | CHECK | `CHECK (((category = 'FREELANCER'::"EmployeeCategory") OR (NOT is_organization)))` |
| `uq_employees_user_id` | UNIQUE (индекс) | `(user_id)` |
| `employees_manager_user_id_fkey` | FK | `FOREIGN KEY (manager_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_employees_anonymized_by_id` | FK | `FOREIGN KEY (anonymized_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_employees_user_id` | FK | `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |

## event_participants

| Имя | Вид | Определение |
|---|---|---|
| `ck_event_participants_client` | CHECK | `CHECK (((contact_id IS NULL) = (client_id IS NULL)))` |
| `ck_event_participants_single_person` | CHECK | `CHECK ((num_nonnulls(user_id, employee_id, contact_id) = 1))` |
| `uq_event_participants_contact` | UNIQUE (индекс) | `(event_id, contact_id)` |
| `uq_event_participants_employee` | UNIQUE (индекс) | `(event_id, employee_id)` |
| `uq_event_participants_user` | UNIQUE (индекс) | `(event_id, user_id)` |
| `fk_event_participants_contact_client` | FK | `FOREIGN KEY (contact_id, client_id) REFERENCES client_contacts(id, client_id) ON DELETE RESTRICT` |
| `fk_event_participants_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_event_participants_event` | FK | `FOREIGN KEY (event_id) REFERENCES events(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_event_participants_event_client` | FK | `FOREIGN KEY (event_id, client_id) REFERENCES events(id, client_id) ON DELETE RESTRICT` |
| `fk_event_participants_user` | FK | `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_event_participants_open` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_event_participants()` |

## events

| Имя | Вид | Определение |
|---|---|---|
| `ck_events_all_day` | CHECK | `CHECK (((NOT all_day) OR ((ends_at IS NOT NULL) AND (ends_at > starts_at))))` |
| `ck_events_approval` | CHECK | `CHECK ((((approved_by_id IS NULL) = (approved_at IS NULL)) AND ((status <> ALL (ARRAY['CONFIRMED'::"EventStatus", 'COMPLETED'::"EventStatus"])) OR (approved_at IS NOT NULL))))` |
| `ck_events_cancel_reason` | CHECK | `CHECK ((((status = 'CANCELLED'::"EventStatus") AND (cancel_reason IS NOT NULL) AND (btrim((cancel_reason)::text) <> ''::text)) OR ((status <> 'CANCELLED'::"EventStatus") AND (cancel_reason IS NULL))))` |
| `ck_events_dates` | CHECK | `CHECK (((ends_at IS NULL) OR (ends_at >= starts_at)))` |
| `ck_events_shoot` | CHECK | `CHECK (((((type)::text = 'SHOOT'::text) = (task_id IS NOT NULL)) AND (((type)::text = 'SHOOT'::text) = (approver_user_id IS NOT NULL))))` |
| `ck_events_single_binding` | CHECK | `CHECK ((num_nonnulls(deal_id, project_id) = 1))` |
| `ck_events_version` | CHECK | `CHECK ((version > 0))` |
| `uq_events_id_project` | UNIQUE | `UNIQUE (id, project_id)` |
| `uq_events_open_shoot` | UNIQUE (индекс) | `(task_id) WHERE ((task_id IS NOT NULL) AND (status = ANY (ARRAY['PLANNED'::"EventStatus", 'CONFIRMED'::"EventStatus"])))` |
| `fk_events_approved_by` | FK | `FOREIGN KEY (approved_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_events_approver` | FK | `FOREIGN KEY (approver_user_id) REFERENCES users(id) ON DELETE RESTRICT` |
| `fk_events_client` | FK | `FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_events_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_events_deal_client` | FK | `FOREIGN KEY (deal_id, client_id) REFERENCES deals(id, client_id) ON DELETE RESTRICT` |
| `fk_events_project_client` | FK | `FOREIGN KEY (project_id, client_id) REFERENCES projects(id, client_id) ON DELETE RESTRICT` |
| `fk_events_task_project` | FK | `FOREIGN KEY (task_id, project_id) REFERENCES tasks(id, project_id) ON DELETE RESTRICT` |
| `fk_events_updated_by` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_events_lifecycle` | Триггер | `BEFORE UPDATE FOR EACH ROW EXECUTE FUNCTION protect_work_event()` |

## exchange_rates

| Имя | Вид | Определение |
|---|---|---|
| `ck_exchange_rates_currency` | CHECK | `CHECK ((((currency)::text ~ '^[A-Z]{3}$'::text) AND ((currency)::text <> 'KZT'::text)))` |
| `ck_exchange_rates_rate_positive` | CHECK | `CHECK ((rate_to_kzt > (0)::numeric))` |
| `uq_exchange_rates_currency_rate_date` | UNIQUE (индекс) | `(currency, rate_date)` |
| `fk_exchange_rates_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |

## expenses

| Имя | Вид | Определение |
|---|---|---|
| `ck_expenses_amount` | CHECK | `CHECK ((amount >= (0)::numeric))` |
| `ck_expenses_amount_kzt` | CHECK | `CHECK (((amount_kzt = round((amount * COALESCE(fx_rate, (1)::numeric)), 2)) AND (amount <> 'NaN'::numeric)))` |
| `ck_expenses_currency` | CHECK | `CHECK (((currency)::text ~ '^[A-Z]{3}$'::text))` |
| `ck_expenses_fx_rate` | CHECK | `CHECK (((((currency)::text = 'KZT'::text) AND (fx_rate IS NULL) AND (fx_rate_date IS NULL)) OR (((currency)::text <> 'KZT'::text) AND (fx_rate IS NOT NULL) AND (fx_rate > (0)::numeric) AND (fx_rate <> 'NaN'::numeric) AND (fx_rate_date IS NOT NULL))))` |
| `expenses_created_by_id_fkey` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `expenses_direction_id_fkey` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `expenses_project_id_fkey` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## financial_parameter_sets

| Имя | Вид | Определение |
|---|---|---|
| `ck_fin_params_active_nonzero` | CHECK | `CHECK (((status <> 'ACTIVE'::"FinancialParameterStatus") OR ((planned_projects_count > 0) AND (avg_agency_check > (0)::numeric))))` |
| `ck_fin_params_approval` | CHECK | `CHECK ((((approved_by_id IS NULL) = (approved_at IS NULL)) AND ((status = 'DRAFT'::"FinancialParameterStatus") OR (approved_at IS NOT NULL))))` |
| `ck_fin_params_dates` | CHECK | `CHECK (((effective_to IS NULL) OR (effective_to >= effective_from)))` |
| `ck_fin_params_values` | CHECK | `CHECK (((version_no > 0) AND (version > 0) AND (planned_projects_count >= 0) AND (avg_agency_check >= (0)::numeric) AND (avg_agency_check <> 'NaN'::numeric) AND ((tax_rate >= (0)::numeric) AND (tax_rate <= (1)::numeric))))` |
| `uq_fin_params_active` | UNIQUE (индекс) | `(COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE (status = 'ACTIVE'::"FinancialParameterStatus")` |
| `uq_fin_params_version` | UNIQUE (индекс) | `(COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid), version_no)` |
| `financial_parameter_sets_approved_by_id_fkey` | FK | `FOREIGN KEY (approved_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `financial_parameter_sets_created_by_id_fkey` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `financial_parameter_sets_direction_id_fkey` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_fin_params_locked` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_financial_parameters()` |

## idempotent_requests

| Имя | Вид | Определение |
|---|---|---|
| `ck_idempotent_requests_key` | CHECK | `CHECK (((btrim((idempotency_key)::text) <> ''::text) AND (btrim((operation)::text) <> ''::text)))` |
| `fk_idempotent_requests_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## invoices

| Имя | Вид | Определение |
|---|---|---|
| `ck_invoices_currency` | CHECK | `CHECK (((currency)::text ~ '^[A-Z]{3}$'::text))` |
| `invoices_project_id_number_key` | UNIQUE (индекс) | `(project_id, number)` |
| `invoices_period_id_fkey` | FK | `FOREIGN KEY (period_id) REFERENCES reporting_periods(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `invoices_project_id_fkey` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## package_items

| Имя | Вид | Определение |
|---|---|---|
| `ck_package_items_quantity_non_negative` | CHECK | `CHECK ((quantity >= (0)::numeric))` |
| `ck_package_items_source` | CHECK | `CHECK (((source = 'CATALOG'::"PackageItemSource") = (service_id IS NOT NULL)))` |
| `ck_package_items_unit_price_non_negative` | CHECK | `CHECK ((unit_price >= (0)::numeric))` |
| `ck_package_items_volume` | CHECK | `CHECK (((volume IS NULL) OR ((volume > (0)::numeric) AND (work_unit_id IS NOT NULL))))` |
| `uq_package_items_service` | UNIQUE (индекс) | `(package_id, service_id)` |
| `fk_package_items_service_id` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_package_items_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `package_items_package_id_fkey` | FK | `FOREIGN KEY (package_id) REFERENCES packages(id) ON UPDATE CASCADE ON DELETE CASCADE` |

## packages

| Имя | Вид | Определение |
|---|---|---|
| `ck_packages_price_non_negative` | CHECK | `CHECK ((price >= (0)::numeric))` |
| `ck_packages_valid_period` | CHECK | `CHECK ((valid_from <= valid_to))` |
| `packages_code_key` | UNIQUE (индекс) | `(code)` |
| `fk_packages_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `packages_responsible_employee_id_fkey` | FK | `FOREIGN KEY (responsible_employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE SET NULL` |

## payment_schedule_items

| Имя | Вид | Определение |
|---|---|---|
| `ck_schedule_currency` | CHECK | `CHECK (((currency)::text ~ '^[A-Z]{3}$'::text))` |
| `payment_schedule_items_project_id_fkey` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payment_term_tiers

| Имя | Вид | Определение |
|---|---|---|
| `ck_payment_term_tiers_infinite_end` | CHECK | `CHECK (((to_volume IS NOT NULL) OR (NOT to_inclusive)))` |
| `ck_payment_term_tiers_rate_non_negative` | CHECK | `CHECK ((rate >= (0)::numeric))` |
| `ck_payment_term_tiers_volume` | CHECK | `CHECK (((from_volume >= (0)::numeric) AND (from_volume < to_volume)))` |
| `ex_payment_term_tiers_no_overlap` | EXCLUDE | `EXCLUDE USING gist (payment_term_id WITH =, numrange(from_volume, to_volume, ( CASE WHEN from_inclusive THEN '['::text ELSE '('::text END \|\| CASE WHEN to_inclusive THEN ']'::text ELSE ')'::text END)) WITH &&)` |
| `uq_payment_term_tiers_from_volume` | UNIQUE (индекс) | `(payment_term_id, from_volume)` |
| `fk_payment_term_tiers_payment_term_id` | FK | `FOREIGN KEY (payment_term_id) REFERENCES payment_terms(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `ck_payment_term_tiers_scheme` | Триггер | `AFTER INSERT OR DELETE OR UPDATE DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_payment_term_tiers()` |

## payment_terms

| Имя | Вид | Определение |
|---|---|---|
| `ck_payment_terms_amounts_non_negative` | CHECK | `CHECK (((fixed_amount >= (0)::numeric) AND (per_project_amount >= (0)::numeric) AND (unit_rate >= (0)::numeric)))` |
| `ck_payment_terms_commission` | CHECK | `CHECK ((((scheme = 'COMMISSION'::"PaymentScheme") OR (num_nonnulls(commission_percent, commission_base, commission_event, commission_on_prolongation) = 0)) AND ((commission_percent IS NULL) OR ((commission_percent >= (0)::numeric) AND (commission_percent <= (100)::numeric)))))` |
| `ck_payment_terms_currency` | CHECK | `CHECK (((currency)::text ~ '^[A-Z]{3}$'::text))` |
| `ck_payment_terms_plan` | CHECK | `CHECK (((planned_projects_per_person IS NULL) OR ((planned_projects_per_person > 0) AND (fixed_amount IS NOT NULL) AND (scheme = ANY (ARRAY['FIXED'::"PaymentScheme", 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme"])))))` |
| `ck_payment_terms_rate_rules` | CHECK | `CHECK ((((scheme = ANY (ARRAY['PER_PROJECT'::"PaymentScheme", 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme", 'MANUAL'::"PaymentScheme"])) OR (num_nonnulls(rate_basis, pay_percent_source) = 0)) AND ((over_limit_rule IS NULL) OR ((pay_percent_source IS NOT NULL) AND (pay_percent_source <> 'NOT_APPLIED'::"PayPercentSource")))))` |
| `ck_payment_terms_reason` | CHECK | `CHECK ((length(btrim((reason)::text)) > 0))` |
| `ck_payment_terms_scheme_fields` | CHECK | `CHECK ( CASE scheme WHEN 'FIXED'::"PaymentScheme" THEN ((fixed_amount IS NOT NULL) AND (num_nonnulls(per_project_amount, unit_rate, work_unit_id) = 0)) WHEN 'PER_PROJECT'::"PaymentScheme" THEN ((per_project_amount IS NOT NULL) AND (num_nonnulls(fixed_amount, unit_rate, work_unit_id) = 0)) WHEN 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme" THEN ((num_nulls(fixed_amount, per_project_amount) = 0) AND (num_nonnulls(unit_rate, work_unit_id) = 0)) WHEN 'PER_UNIT'::"PaymentScheme" THEN ((work_unit_id IS NOT NULL) AND (num_nonnulls(fixed_amount, per_project_amount) = 0)) WHEN 'MANUAL'::"PaymentScheme" THEN ((comment IS NOT NULL) AND (num_nonnulls(per_project_amount, unit_rate, work_unit_id) = 0)) WHEN 'COMMISSION'::"PaymentScheme" THEN ((commission_percent IS NOT NULL) AND (num_nonnulls(fixed_amount, per_project_amount, unit_rate, work_unit_id) = 0)) ELSE false END)` |
| `ck_payment_terms_scope` | CHECK | `CHECK (((scheme <> ALL (ARRAY['FIXED'::"PaymentScheme", 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme"])) OR ((specialization_id IS NULL) AND (direction_id IS NULL))))` |
| `ck_payment_terms_tier_basis` | CHECK | `CHECK (((tier_basis = 'VOLUME'::"PaymentTierBasis") OR ((scheme = 'PER_UNIT'::"PaymentScheme") AND (unit_rate IS NULL) AND (tier_unit_id IS NULL))))` |
| `ck_payment_terms_valid_period` | CHECK | `CHECK ((valid_from <= valid_to))` |
| `ck_payment_terms_version` | CHECK | `CHECK ((version > 0))` |
| `ex_payment_terms_individual_no_overlap` | EXCLUDE | `EXCLUDE USING gist (assignment_id WITH =, daterange(valid_from, valid_to, '[]'::text) WITH &&) WHERE ((assignment_id IS NOT NULL))` |
| `ex_payment_terms_salary_no_overlap` | EXCLUDE | `EXCLUDE USING gist (employee_id WITH =, daterange(valid_from, valid_to, '[]'::text) WITH &&) WHERE (((assignment_id IS NULL) AND (scheme = ANY (ARRAY['FIXED'::"PaymentScheme", 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme"]))))` |
| `ex_payment_terms_variable_no_overlap` | EXCLUDE | `EXCLUDE USING gist (employee_id WITH =, ( CASE WHEN (scheme = 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme") THEN 'PER_PROJECT'::"PaymentScheme" ELSE scheme END) WITH =, COALESCE(specialization_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, COALESCE(work_unit_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, daterange(valid_from, valid_to, '[]'::text) WITH &&) WHERE (((assignment_id IS NULL) AND (scheme = ANY (ARRAY['PER_PROJECT'::"PaymentScheme", 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme", 'PER_UNIT'::"PaymentScheme", 'MANUAL'::"PaymentScheme", 'COMMISSION'::"PaymentScheme"]))))` |
| `fk_payment_terms_assignment_employee` | FK | `FOREIGN KEY (assignment_id, employee_id) REFERENCES project_assignments(id, employee_id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payment_terms_base_rate_card_id` | FK | `FOREIGN KEY (base_rate_card_id) REFERENCES role_rate_cards(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payment_terms_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_payment_terms_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payment_terms_employee_id` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payment_terms_specialization_id` | FK | `FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payment_terms_tier_unit_id` | FK | `FOREIGN KEY (tier_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payment_terms_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `ck_payment_terms_tiers_scheme` | Триггер | `AFTER INSERT OR UPDATE OF scheme, unit_rate, tier_unit_id, tier_basis, work_unit_id DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_payment_term_tiers()` |

## payments

| Имя | Вид | Определение |
|---|---|---|
| `ck_payments_currency` | CHECK | `CHECK (((currency)::text ~ '^[A-Z]{3}$'::text))` |
| `payments_invoice_id_fkey` | FK | `FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `payments_period_id_fkey` | FK | `FOREIGN KEY (period_id) REFERENCES reporting_periods(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `payments_project_id_fkey` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_carryovers

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_carryovers_amount` | CHECK | `CHECK ((amount >= (0)::numeric))` |
| `ck_payroll_carryovers_months` | CHECK | `CHECK (((source_month = (date_trunc('month'::text, (source_month)::timestamp with time zone))::date) AND (target_month = (date_trunc('month'::text, (target_month)::timestamp with time zone))::date) AND (target_month > source_month) AND ("right"((line_key)::text, 8) = (':'::text \|\| to_char((target_month)::timestamp without time zone, 'YYYY-MM'::text)))))` |
| `uq_payroll_carryovers_line_key` | UNIQUE (индекс) | `(line_key)` |
| `fk_payroll_carryovers_line` | FK | `FOREIGN KEY (statement_id, revision, line_key) REFERENCES payroll_statement_lines(statement_id, revision, line_key) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_changes

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_changes_attempts` | CHECK | `CHECK (((attempts >= 0) AND ((error_code IS NULL) OR (handled_at IS NULL))))` |
| `fk_payroll_changes_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_changes_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_changes_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_changes_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_rule_sets

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_rules_month` | CHECK | `CHECK ((EXTRACT(day FROM effective_month) = (1)::numeric))` |
| `ck_payroll_rules_publication` | CHECK | `CHECK ((((status = 'DRAFT'::"PayrollRuleStatus") AND (published_by_id IS NULL) AND (published_at IS NULL)) OR ((status <> 'DRAFT'::"PayrollRuleStatus") AND (published_by_id IS NOT NULL) AND (published_at IS NOT NULL))))` |
| `ck_payroll_rules_reason` | CHECK | `CHECK ((btrim((reason)::text) <> ''::text))` |
| `ck_payroll_rules_versions` | CHECK | `CHECK (((version_no >= 1) AND (version >= 1)))` |
| `uq_payroll_rules_draft` | UNIQUE (индекс) | `(direction_id) WHERE (status = 'DRAFT'::"PayrollRuleStatus")` |
| `uq_payroll_rules_published_month` | UNIQUE (индекс) | `(direction_id, effective_month) WHERE (status = 'PUBLISHED'::"PayrollRuleStatus")` |
| `uq_payroll_rules_version_no` | UNIQUE (индекс) | `(direction_id, version_no)` |
| `fk_payroll_rules_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_rules_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_rules_published_by` | FK | `FOREIGN KEY (published_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_payroll_rules_locked` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_payroll_rules()` |

## payroll_run_lines

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_run_lines_divergence` | CHECK | `CHECK (((is_protected OR (NOT diverges)) AND (diverges OR (calculated_amount IS NULL))))` |
| `ck_payroll_run_lines_state` | CHECK | `CHECK ((((state = 'CALCULATED'::"PayrollLineState") = (amount IS NOT NULL)) AND ((state = 'NEEDS_CLARIFICATION'::"PayrollLineState") = (COALESCE(cardinality(gaps), 0) > 0)) AND ((state = 'CALCULATED'::"PayrollLineState") OR (NOT is_protected))))` |
| `fk_payroll_run_lines_accrual` | FK | `FOREIGN KEY (accrual_id) REFERENCES accruals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_run_lines_assignment` | FK | `FOREIGN KEY (assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_run_lines_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_run_lines_period` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_payroll_run_lines_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_run_lines_run` | FK | `FOREIGN KEY (run_id) REFERENCES payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_run_lines_term` | FK | `FOREIGN KEY (payment_term_id) REFERENCES payment_terms(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_runs

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_runs_counts` | CHECK | `CHECK (((recipient_count >= 0) AND (issue_count >= 0) AND (awaiting_count >= 0)))` |
| `ck_payroll_runs_month` | CHECK | `CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date))` |
| `ck_payroll_runs_superseded` | CHECK | `CHECK (((status = 'SUPERSEDED'::"PayrollRunStatus") = (superseded_at IS NOT NULL)))` |
| `ck_payroll_runs_version` | CHECK | `CHECK ((version_no >= 1))` |
| `uq_payroll_runs_active` | UNIQUE (индекс) | `(direction_id, month) WHERE (status = 'ACTIVE'::"PayrollRunStatus")` |
| `uq_payroll_runs_version_no` | UNIQUE (индекс) | `(direction_id, month, version_no)` |
| `fk_payroll_runs_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_runs_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_runs_rules` | FK | `FOREIGN KEY (rules_version_id) REFERENCES payroll_rule_sets(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_statement_corrections

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_statement_corrections_amount` | CHECK | `CHECK ((amount <> (0)::numeric))` |
| `uq_payroll_statement_corrections_accrual` | UNIQUE (индекс) | `(accrual_id)` |
| `fk_payroll_statement_corrections_accrual` | FK | `FOREIGN KEY (accrual_id) REFERENCES accruals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_corrections_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_corrections_statement` | FK | `FOREIGN KEY (statement_id) REFERENCES payroll_statements(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_statement_events

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_statement_events_reason` | CHECK | `CHECK (((action <> ALL (ARRAY['RETURNED'::"PayrollStatementAction", 'OUTDATED'::"PayrollStatementAction"])) OR ((reason IS NOT NULL) AND (btrim((reason)::text) <> ''::text))))` |
| `fk_payroll_statement_events_actor` | FK | `FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_events_version` | FK | `FOREIGN KEY (statement_id, revision) REFERENCES payroll_statement_versions(statement_id, revision) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_statement_lines

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_statement_lines_month` | CHECK | `CHECK ((work_month = (date_trunc('month'::text, (work_month)::timestamp with time zone))::date))` |
| `ck_payroll_statement_lines_section` | CHECK | `CHECK ((((section <> ALL (ARRAY['INCOMING'::"PayrollStatementSection", 'FUTURE'::"PayrollStatementSection"])) OR (kind = 'PROJECT_RATE'::"AccrualKind")) AND ((section <> 'FUTURE'::"PayrollStatementSection") OR ((state = 'CALCULATED'::"PayrollLineState") AND (accrual_id IS NULL))) AND ((section <> ALL (ARRAY['SEPARATE'::"PayrollStatementSection", 'UNDECIDED'::"PayrollStatementSection"])) OR (project_id IS NULL)) AND ((section = 'SEPARATE'::"PayrollStatementSection") = (salary_direction_id IS NOT NULL))))` |
| `ck_payroll_statement_lines_state` | CHECK | `CHECK ((((state = 'CALCULATED'::"PayrollLineState") = (amount IS NOT NULL)) AND ((state = 'NEEDS_CLARIFICATION'::"PayrollLineState") = (COALESCE(cardinality(gaps), 0) > 0))))` |
| `fk_payroll_statement_lines_accrual` | FK | `FOREIGN KEY (accrual_id) REFERENCES accruals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_lines_assignment` | FK | `FOREIGN KEY (assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_lines_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_lines_period` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_payroll_statement_lines_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_lines_salary_direction` | FK | `FOREIGN KEY (salary_direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_lines_term` | FK | `FOREIGN KEY (payment_term_id) REFERENCES payment_terms(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_lines_version` | FK | `FOREIGN KEY (statement_id, revision) REFERENCES payroll_statement_versions(statement_id, revision) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_statement_versions

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_statement_versions_revision` | CHECK | `CHECK ((revision >= 1))` |
| `fk_payroll_statement_versions_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_versions_run` | FK | `FOREIGN KEY (run_id) REFERENCES payroll_runs(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statement_versions_statement` | FK | `FOREIGN KEY (statement_id) REFERENCES payroll_statements(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## payroll_statements

| Имя | Вид | Определение |
|---|---|---|
| `ck_payroll_statements_decisions` | CHECK | `CHECK ((((status = ANY (ARRAY['APPROVED'::"PayrollStatementStatus", 'CLOSED'::"PayrollStatementStatus"])) = (approved_at IS NOT NULL)) AND ((approved_at IS NULL) = (approved_by_id IS NULL)) AND ((status = 'CLOSED'::"PayrollStatementStatus") = (closed_at IS NOT NULL)) AND ((closed_at IS NULL) = (closed_by_id IS NULL))))` |
| `ck_payroll_statements_month` | CHECK | `CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date))` |
| `ck_payroll_statements_revision` | CHECK | `CHECK ((revision >= 1))` |
| `uq_payroll_statements_month` | UNIQUE (индекс) | `(direction_id, month)` |
| `fk_payroll_statements_approved_by` | FK | `FOREIGN KEY (approved_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statements_closed_by` | FK | `FOREIGN KEY (closed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_payroll_statements_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_payroll_statements_locked` | Триггер | `BEFORE UPDATE FOR EACH ROW EXECUTE FUNCTION protect_payroll_statement()` |

## period_prolongations

| Имя | Вид | Определение |
|---|---|---|
| `ck_period_prolongations_call` | CHECK | `CHECK (((NOT call_held) OR ((call_at IS NOT NULL) AND (length(btrim((COALESCE(call_summary, ''::character varying))::text)) > 0))))` |
| `ck_period_prolongations_report_url` | CHECK | `CHECK (((report_url IS NULL) OR ((report_url)::text ~ '^https?://'::text)))` |
| `uq_period_prolongations_call_event` | UNIQUE (индекс) | `(call_event_id)` |
| `fk_period_prolongations_call_event` | FK | `FOREIGN KEY (call_event_id) REFERENCES events(id) ON DELETE RESTRICT` |
| `fk_period_prolongations_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE RESTRICT` |
| `fk_period_prolongations_period` | FK | `FOREIGN KEY (period_id) REFERENCES project_periods(id) ON DELETE RESTRICT` |
| `fk_period_prolongations_updated_by` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON DELETE RESTRICT` |

## project_assignment_terms

| Имя | Вид | Определение |
|---|---|---|
| `uq_assignment_terms_start` | UNIQUE (индекс) | `(assignment_id, valid_from)` |
| `fk_assignment_terms_assignment` | FK | `FOREIGN KEY (assignment_id, employee_id) REFERENCES project_assignments(id, employee_id) ON DELETE RESTRICT` |
| `fk_assignment_terms_payment_term` | FK | `FOREIGN KEY (payment_term_id, employee_id) REFERENCES payment_terms(id, employee_id) ON DELETE RESTRICT` |
| `trg_assignment_terms_order` | Триггер | `BEFORE INSERT OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_assignment_terms()` |

## project_assignments

| Имя | Вид | Определение |
|---|---|---|
| `ck_assignments_end` | CHECK | `CHECK ((((end_reason IS NULL) OR (valid_to IS NOT NULL)) AND ((replaced_by_assignment_id IS NULL) OR ((end_reason = 'REPLACED'::"AssignmentEndReason") AND (replaced_by_assignment_id <> id))) AND ((source_assignment_id IS NULL) OR ((stage = 'CONFIRMED'::"AssignmentStage") AND (source_assignment_id <> id)))))` |
| `ck_assignments_end_comment` | CHECK | `CHECK ((((end_comment IS NULL) OR ((end_reason IS NOT NULL) AND (btrim((end_comment)::text) <> ''::text))) AND ((end_reason IS DISTINCT FROM 'REPLACED'::"AssignmentEndReason") OR (end_comment IS NOT NULL))))` |
| `ck_assignments_period` | CHECK | `CHECK (((valid_to IS NULL) OR (valid_to > valid_from) OR ((valid_to = valid_from) AND (end_reason IS NOT NULL))))` |
| `ck_assignments_share` | CHECK | `CHECK (((share_percent > (0)::numeric) AND (share_percent <= (100)::numeric)))` |
| `ck_assignments_single_binding` | CHECK | `CHECK ((((stage = 'PRELIMINARY'::"AssignmentStage") AND (deal_id IS NOT NULL) AND (project_id IS NULL)) OR ((stage = 'CONFIRMED'::"AssignmentStage") AND (project_id IS NOT NULL) AND (deal_id IS NULL))))` |
| `ex_assignments_no_overlap` | EXCLUDE | `EXCLUDE USING gist (project_id WITH =, employee_id WITH =, project_role_id WITH =, daterange(valid_from, valid_to, '[)'::text) WITH &&) WHERE ((project_id IS NOT NULL))` |
| `ex_preliminary_assignments_no_overlap` | EXCLUDE | `EXCLUDE USING gist (deal_id WITH =, employee_id WITH =, project_role_id WITH =, daterange(valid_from, valid_to, '[)'::text) WITH &&) WHERE ((deal_id IS NOT NULL))` |
| `uq_assignments_replaced_by` | UNIQUE (индекс) | `(replaced_by_assignment_id)` |
| `uq_assignments_source` | UNIQUE (индекс) | `(source_assignment_id)` |
| `fk_assignments_assigned_by_id` | FK | `FOREIGN KEY (assigned_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_assignments_deal_id` | FK | `FOREIGN KEY (deal_id) REFERENCES deals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_assignments_payment_term_employee` | FK | `FOREIGN KEY (payment_term_id, employee_id) REFERENCES payment_terms(id, employee_id) ON DELETE RESTRICT` |
| `fk_assignments_project_id` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_assignments_replacement_id` | FK | `FOREIGN KEY (replaced_by_assignment_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_assignments_role_id` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_assignments_source_employee_role` | FK | `FOREIGN KEY (source_assignment_id, employee_id, project_role_id) REFERENCES project_assignments(id, employee_id, project_role_id) ON DELETE RESTRICT` |
| `fk_assignments_transfer_source` | FK | `FOREIGN KEY (transfer_source_id) REFERENCES project_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `project_assignments_employee_id_fkey` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_assignments_history` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_project_assignment_history()` |
| `trg_assignments_terms_sync` | Триггер | `AFTER INSERT OR UPDATE OF payment_term_id FOR EACH ROW EXECUTE FUNCTION sync_assignment_terms()` |

## project_complexity_levels

| Имя | Вид | Определение |
|---|---|---|
| `ck_complexity_coefficient_positive` | CHECK | `CHECK ((coefficient > (0)::numeric))` |
| `ck_complexity_level_range` | CHECK | `CHECK (((level >= 1) AND (level <= 3)))` |
| `uq_complexity_direction_level` | UNIQUE (индекс) | `(direction_id, level)` |
| `fk_project_complexity_levels_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## project_launch_events

| Имя | Вид | Определение |
|---|---|---|
| `uq_launch_event_deal` | UNIQUE (индекс) | `(deal_id)` |

## project_periods

| Имя | Вид | Определение |
|---|---|---|
| `ck_project_periods_decision` | CHECK | `CHECK ((((prolongation_result = 'PENDING'::"ProlongationResult") AND (decided_at IS NULL) AND (decided_by_id IS NULL)) OR ((prolongation_result <> 'PENDING'::"ProlongationResult") AND (decided_at IS NOT NULL) AND (decided_by_id IS NOT NULL))))` |
| `ck_project_periods_previous` | CHECK | `CHECK (((previous_period_id IS NULL) OR (previous_period_id <> id)))` |
| `ck_project_periods_refusal_reason` | CHECK | `CHECK ((((prolongation_result = 'NOT_EXTENDED'::"ProlongationResult") AND (refusal_reason_id IS NOT NULL)) OR ((prolongation_result <> 'NOT_EXTENDED'::"ProlongationResult") AND (refusal_reason_id IS NULL))))` |
| `ck_project_periods_valid_dates` | CHECK | `CHECK (((ends_on >= starts_on) AND (prolongation_due_on < ends_on) AND (seq_no > 0)))` |
| `ex_project_periods_no_overlap` | EXCLUDE | `EXCLUDE USING gist (project_id WITH =, daterange(starts_on, ends_on, '[]'::text) WITH &&)` |
| `uq_periods_previous_id` | UNIQUE (индекс) | `(previous_period_id)` |
| `uq_periods_project_seq` | UNIQUE (индекс) | `(project_id, seq_no)` |
| `fk_periods_contract_version_deal` | FK | `FOREIGN KEY (contract_version_id, deal_id) REFERENCES contract_versions(id, deal_id) ON DELETE RESTRICT` |
| `fk_periods_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_periods_decided_by_id` | FK | `FOREIGN KEY (decided_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_periods_previous_project` | FK | `FOREIGN KEY (previous_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_periods_project_deal` | FK | `FOREIGN KEY (project_id, deal_id) REFERENCES projects(id, deal_id) ON DELETE RESTRICT` |
| `fk_periods_refusal_reason_id` | FK | `FOREIGN KEY (refusal_reason_id) REFERENCES prolongation_refusal_reasons(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_periods_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_periods_chain` | Триггер | `BEFORE INSERT OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_project_period_chain()` |

## project_roles

| Имя | Вид | Определение |
|---|---|---|
| `ck_project_roles_code` | CHECK | `CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))` |
| `uq_project_roles_code` | UNIQUE (индекс) | `(code)` |
| `uq_project_roles_name` | UNIQUE (индекс) | `(name)` |
| `fk_project_roles_specialization_id` | FK | `FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## project_scope_item_assignments

| Имя | Вид | Определение |
|---|---|---|
| `ck_scope_assignments_volume` | CHECK | `CHECK (((planned_volume IS NULL) OR (planned_volume > (0)::numeric)))` |
| `fk_scope_assignments_assignment_project` | FK | `FOREIGN KEY (assignment_id, project_id) REFERENCES project_assignments(id, project_id) ON DELETE RESTRICT` |
| `fk_scope_assignments_item_project` | FK | `FOREIGN KEY (scope_item_id, project_id) REFERENCES project_scope_items(id, project_id) ON DELETE RESTRICT` |
| `trg_scope_allocation_volume_limits` | Триггер | `AFTER INSERT OR UPDATE DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_volume_limits()` |

## project_scope_items

| Имя | Вид | Определение |
|---|---|---|
| `ck_scope_items_amounts` | CHECK | `CHECK (((quantity > (0)::numeric) AND (unit_price >= (0)::numeric) AND (total_price >= (0)::numeric)))` |
| `ck_scope_items_source` | CHECK | `CHECK (((num_nonnulls(service_id, package_id) <= 1) AND ((contract_item_id IS NULL) OR (contract_version_id IS NOT NULL))))` |
| `ck_scope_items_volume` | CHECK | `CHECK (((planned_volume IS NULL) OR ((planned_volume > (0)::numeric) AND (work_unit_id IS NOT NULL))))` |
| `fk_scope_items_contract_item` | FK | `FOREIGN KEY (contract_item_id, contract_version_id) REFERENCES contract_items(id, contract_version_id) ON DELETE RESTRICT` |
| `fk_scope_items_package_id` | FK | `FOREIGN KEY (package_id) REFERENCES packages(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_scope_items_period_project` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_scope_items_period_version` | FK | `FOREIGN KEY (project_period_id, project_id, contract_version_id) REFERENCES project_periods(id, project_id, contract_version_id) ON DELETE RESTRICT` |
| `fk_scope_items_project_id` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_scope_items_service_id` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_scope_items_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## project_strategy_sessions

| Имя | Вид | Определение |
|---|---|---|
| `ck_strategy_sessions_state` | CHECK | `CHECK ((((status = 'REQUIRED'::"StrategySessionStatus") = (event_id IS NULL)) AND ((status = 'HELD'::"StrategySessionStatus") = (held_at IS NOT NULL)) AND ((held_at IS NULL) = (held_by_id IS NULL))))` |
| `ck_strategy_sessions_version` | CHECK | `CHECK ((version > 0))` |
| `uq_strategy_sessions_event` | UNIQUE | `UNIQUE (event_id)` |
| `fk_strategy_sessions_event_project` | FK | `FOREIGN KEY (event_id, project_id) REFERENCES events(id, project_id) ON DELETE RESTRICT` |
| `fk_strategy_sessions_held_by` | FK | `FOREIGN KEY (held_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_strategy_sessions_owner` | FK | `FOREIGN KEY (owner_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_strategy_sessions_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## projects

| Имя | Вид | Определение |
|---|---|---|
| `ck_projects_complexity_assessment` | CHECK | `CHECK ((((complexity_assessed_at IS NULL) = (complexity_assessed_by_id IS NULL)) AND ((complexity_comment IS NULL) OR (complexity_level_id IS NOT NULL)) AND ((complexity_comment IS NULL) OR (btrim((complexity_comment)::text) <> ''::text))))` |
| `ck_projects_dates` | CHECK | `CHECK ((((start_date IS NULL) AND (end_date IS NULL)) OR ((start_date IS NOT NULL) AND (end_date IS NOT NULL) AND (end_date >= start_date))))` |
| `ck_projects_lifecycle` | CHECK | `CHECK ((((status <> ALL (ARRAY['COMPLETED'::"ProjectStatus", 'TERMINATED'::"ProjectStatus"])) OR (closed_at IS NOT NULL)) AND ((status <> 'ACTIVE'::"ProjectStatus") OR (launched_at IS NOT NULL))))` |
| `ck_projects_team_confirmed` | CHECK | `CHECK (((team_confirmed_at IS NULL) = (team_confirmed_by_id IS NULL)))` |
| `projects_code_key` | UNIQUE (индекс) | `(code)` |
| `uq_projects_deal_id` | UNIQUE (индекс) | `(deal_id)` |
| `fk_projects_complexity_assessed_by_id` | FK | `FOREIGN KEY (complexity_assessed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_projects_complexity_direction` | FK | `FOREIGN KEY (complexity_level_id, direction_id) REFERENCES project_complexity_levels(id, direction_id) ON DELETE RESTRICT` |
| `fk_projects_contract_deal` | FK | `FOREIGN KEY (contract_id, deal_id) REFERENCES contracts(id, deal_id) ON DELETE RESTRICT` |
| `fk_projects_deal_direction` | FK | `FOREIGN KEY (deal_id, direction_id, client_id) REFERENCES deals(id, direction_id, client_id) ON DELETE RESTRICT` |
| `fk_projects_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_projects_responsible_id` | FK | `FOREIGN KEY (responsible_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_projects_team_confirmed_by_id` | FK | `FOREIGN KEY (team_confirmed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_projects_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `projects_client_id_fkey` | FK | `FOREIGN KEY (client_id) REFERENCES clients(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `projects_created_by_id_fkey` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `trg_projects_origin` | Триггер | `BEFORE UPDATE FOR EACH ROW EXECUTE FUNCTION protect_project_origin()` |

## prolongation_refusal_reasons

| Имя | Вид | Определение |
|---|---|---|
| `ck_prolongation_refusal_reasons_code` | CHECK | `CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))` |
| `uq_prolongation_refusal_reasons_code` | UNIQUE (индекс) | `(code)` |
| `uq_prolongation_refusal_reasons_name` | UNIQUE (индекс) | `(name)` |

## proposal_confirmations

| Имя | Вид | Определение |
|---|---|---|
| `ck_proposal_confirmations_comment` | CHECK | `CHECK ((length(btrim((comment)::text)) > 0))` |
| `fk_proposal_confirmations_author` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE RESTRICT` |
| `fk_proposal_confirmations_proposal` | FK | `FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE RESTRICT` |

## proposal_document_info

| Имя | Вид | Определение |
|---|---|---|
| `uq_proposal_info_request` | UNIQUE (индекс) | `(request_key)` |
| `fk_proposal_info_proposal` | FK | `FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE RESTRICT` |
| `trg_proposal_document_info_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_item_change()` |

## proposal_items

| Имя | Вид | Определение |
|---|---|---|
| `ck_proposal_items_amounts` | CHECK | `CHECK (((line_no > 0) AND (quantity > (0)::numeric) AND (unit_price >= (0)::numeric) AND (total_price >= (0)::numeric)))` |
| `ck_proposal_items_parent` | CHECK | `CHECK (((parent_item_id IS NULL) OR (parent_item_id <> id)))` |
| `ck_proposal_items_source` | CHECK | `CHECK ((((source = 'SERVICE'::"ProposalItemSource") AND (service_id IS NOT NULL) AND (package_id IS NULL)) OR ((source = 'PACKAGE'::"ProposalItemSource") AND (package_id IS NOT NULL) AND (service_id IS NULL)) OR ((source = 'MANUAL'::"ProposalItemSource") AND (service_id IS NULL) AND (package_id IS NULL))))` |
| `ck_proposal_items_volume` | CHECK | `CHECK (((volume IS NULL) OR ((work_unit_id IS NOT NULL) AND (volume > (0)::numeric))))` |
| `uq_proposal_items_line_no` | UNIQUE (индекс) | `(proposal_id, line_no)` |
| `fk_proposal_items_package_id` | FK | `FOREIGN KEY (package_id) REFERENCES packages(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_proposal_items_parent` | FK | `FOREIGN KEY (parent_item_id, proposal_id) REFERENCES proposal_items(id, proposal_id) ON DELETE RESTRICT` |
| `fk_proposal_items_proposal_id` | FK | `FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_proposal_items_service_id` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_proposal_items_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_proposal_items_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_item_change()` |

## proposals

| Имя | Вид | Определение |
|---|---|---|
| `ck_proposals_amounts_non_negative` | CHECK | `CHECK (((total_amount >= (0)::numeric) AND (discount_amount >= (0)::numeric)))` |
| `ck_proposals_currency` | CHECK | `CHECK ((currency ~ '^[A-Z]{3}$'::text))` |
| `ck_proposals_fx_rate` | CHECK | `CHECK ((((currency = 'KZT'::bpchar) AND (fx_rate IS NULL) AND (fx_rate_date IS NULL)) OR ((currency <> 'KZT'::bpchar) AND (fx_rate IS NOT NULL) AND (fx_rate > (0)::numeric) AND (fx_rate_date IS NOT NULL))))` |
| `ck_proposals_lock_state` | CHECK | `CHECK ((((status = 'DRAFT'::"ProposalStatus") = (locked_at IS NULL)) AND ((status = ANY (ARRAY['APPROVED'::"ProposalStatus", 'SUPERSEDED'::"ProposalStatus"])) = ((approved_at IS NOT NULL) AND (approved_by_id IS NOT NULL)))))` |
| `ck_proposals_version_no` | CHECK | `CHECK ((version_no > 0))` |
| `uq_proposals_version` | UNIQUE (индекс) | `(deal_id, version_no)` |
| `fk_proposals_approved_by_id` | FK | `FOREIGN KEY (approved_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_proposals_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_proposals_deal_id` | FK | `FOREIGN KEY (deal_id) REFERENCES deals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_proposals_source_calculation` | FK | `FOREIGN KEY (source_calculation_id, deal_id) REFERENCES proposals(id, deal_id) ON UPDATE RESTRICT ON DELETE RESTRICT` |
| `fk_proposals_updated_by_id` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `trg_proposals_locked` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_change()` |

## report_confirmations

| Имя | Вид | Определение |
|---|---|---|
| `report_confirmations_report_id_confirmed_by_id_key` | UNIQUE (индекс) | `(report_id, confirmed_by_id)` |
| `report_confirmations_confirmed_by_id_fkey` | FK | `FOREIGN KEY (confirmed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `report_confirmations_report_id_fkey` | FK | `FOREIGN KEY (report_id) REFERENCES reports(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## reporting_periods

| Имя | Вид | Определение |
|---|---|---|
| `reporting_periods_project_id_year_month_key` | UNIQUE (индекс) | `(project_id, year, month)` |
| `fk_reporting_periods_project_period` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `reporting_periods_project_id_fkey` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## reports

| Имя | Вид | Определение |
|---|---|---|
| `reports_period_id_fkey` | FK | `FOREIGN KEY (period_id) REFERENCES reporting_periods(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## role_directions

| Имя | Вид | Определение |
|---|---|---|
| `ck_role_directions_fixed` | CHECK | `CHECK ((direction_mode = 'FIXED'::"RoleDirectionMode"))` |
| `fk_role_directions_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_role_directions_role` | FK | `FOREIGN KEY (role_id, direction_mode) REFERENCES roles(id, direction_mode) ON UPDATE RESTRICT ON DELETE RESTRICT` |

## role_grants

| Имя | Вид | Определение |
|---|---|---|
| `ck_role_grants_codes` | CHECK | `CHECK ((((resource)::text ~ '^[a-z][a-z0-9_]*$'::text) AND ((level)::text ~ '^[A-Z][A-Z0-9_]*$'::text)))` |
| `ck_role_grants_not_system` | CHECK | `CHECK ((NOT is_system))` |
| `fk_role_grants_role` | FK | `FOREIGN KEY (role_id, is_system) REFERENCES roles(id, is_system) ON UPDATE RESTRICT ON DELETE RESTRICT` |

## role_rate_card_tiers

| Имя | Вид | Определение |
|---|---|---|
| `ck_role_rate_card_tiers_infinite_end` | CHECK | `CHECK (((to_volume IS NOT NULL) OR (to_inclusive = false)))` |
| `ck_role_rate_card_tiers_rate` | CHECK | `CHECK ((rate >= (0)::numeric))` |
| `ck_role_rate_card_tiers_volume` | CHECK | `CHECK (((from_volume >= (0)::numeric) AND ((to_volume IS NULL) OR (to_volume > from_volume))))` |
| `ex_role_rate_card_tiers_no_overlap` | EXCLUDE | `EXCLUDE USING gist (role_rate_card_id WITH =, numrange(from_volume, to_volume, ( CASE WHEN from_inclusive THEN '['::text ELSE '('::text END \|\| CASE WHEN to_inclusive THEN ']'::text ELSE ')'::text END)) WITH &&)` |
| `fk_role_rate_card_tiers_rate_card_id` | FK | `FOREIGN KEY (role_rate_card_id) REFERENCES role_rate_cards(id) ON UPDATE CASCADE ON DELETE CASCADE` |

## role_rate_cards

| Имя | Вид | Определение |
|---|---|---|
| `ck_role_rate_cards_amounts_non_negative` | CHECK | `CHECK ((((base_salary IS NULL) OR (base_salary >= (0)::numeric)) AND ((rate_per_project IS NULL) OR (rate_per_project >= (0)::numeric)) AND (((scheme)::text <> 'FIXED'::text) OR ((base_salary IS NOT NULL) AND (planned_projects_per_person IS NULL) AND (rate_per_project IS NULL) AND (work_unit_id IS NULL))) AND (((scheme)::text <> 'PER_PROJECT'::text) OR ((base_salary IS NULL) AND (planned_projects_per_person IS NULL) AND (rate_per_project IS NOT NULL) AND (work_unit_id IS NULL))) AND (((scheme)::text <> 'FIXED_PLUS_PER_PROJECT'::text) OR ((base_salary IS NOT NULL) AND (planned_projects_per_person > 0) AND (rate_per_project IS NOT NULL) AND (work_unit_id IS NULL))) AND (((scheme)::text <> 'PER_UNIT'::text) OR ((base_salary IS NULL) AND (planned_projects_per_person IS NULL) AND (rate_per_project IS NULL) AND (work_unit_id IS NOT NULL))) AND (((scheme)::text <> 'MANUAL'::text) OR ((planned_projects_per_person IS NULL) AND (work_unit_id IS NULL)))))` |
| `ck_role_rate_cards_commission` | CHECK | `CHECK ((((scheme = 'COMMISSION'::"PaymentScheme") = (commission_percent IS NOT NULL)) AND ((scheme <> 'COMMISSION'::"PaymentScheme") OR (num_nonnulls(base_salary, rate_per_project, planned_projects_per_person, work_unit_id) = 0)) AND ((scheme = 'COMMISSION'::"PaymentScheme") OR (num_nonnulls(commission_base, commission_event, commission_on_prolongation) = 0)) AND ((commission_percent IS NULL) OR ((commission_percent >= (0)::numeric) AND (commission_percent <= (100)::numeric)))))` |
| `ck_role_rate_cards_rate_rules` | CHECK | `CHECK ((((scheme = ANY (ARRAY['PER_PROJECT'::"PaymentScheme", 'FIXED_PLUS_PER_PROJECT'::"PaymentScheme", 'MANUAL'::"PaymentScheme"])) OR (num_nonnulls(rate_basis, pay_percent_source) = 0)) AND ((over_limit_rule IS NULL) OR ((pay_percent_source IS NOT NULL) AND (pay_percent_source <> 'NOT_APPLIED'::"PayPercentSource")))))` |
| `ck_role_rate_cards_reason` | CHECK | `CHECK (((reason IS NOT NULL) AND (length(btrim((reason)::text)) > 0)))` |
| `ck_role_rate_cards_scope` | CHECK | `CHECK ((num_nonnulls(specialization_id, project_role_id) >= 1))` |
| `ck_role_rate_cards_tier_basis` | CHECK | `CHECK (((tier_basis = 'VOLUME'::"PaymentTierBasis") OR (scheme = 'PER_UNIT'::"PaymentScheme")))` |
| `ck_role_rate_cards_valid_period` | CHECK | `CHECK (((valid_to IS NULL) OR (valid_from <= valid_to)))` |
| `ex_role_rate_cards_no_overlap` | EXCLUDE | `EXCLUDE USING gist (COALESCE(specialization_id, project_role_id) WITH =, COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid) WITH =, daterange(valid_from, valid_to, '[]'::text) WITH &&)` |
| `fk_role_rate_cards_created_by_id` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_role_rate_cards_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_role_rate_cards_project_role_id` | FK | `FOREIGN KEY (project_role_id) REFERENCES project_roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_role_rate_cards_specialization_id` | FK | `FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_role_rate_cards_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## roles

| Имя | Вид | Определение |
|---|---|---|
| `ck_roles_code` | CHECK | `CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))` |
| `ck_roles_name` | CHECK | `CHECK (((btrim((name)::text) <> ''::text) AND (btrim((description)::text) <> ''::text)))` |
| `ck_roles_system` | CHECK | `CHECK (((NOT is_system) OR (((code)::text = ANY ((ARRAY['ADMIN'::character varying, 'CEO'::character varying, 'OPERATIONS_DIRECTOR'::character varying])::text[])) AND (direction_mode = 'ALL'::"RoleDirectionMode") AND is_active)))` |
| `ck_roles_version` | CHECK | `CHECK ((version > 0))` |
| `uq_roles_code` | UNIQUE (индекс) | `(code)` |
| `uq_roles_name` | UNIQUE (индекс) | `(name)` |
| `trg_roles_protected` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_roles()` |

## salary_month_amounts

| Имя | Вид | Определение |
|---|---|---|
| `ck_salary_month_amounts_amount` | CHECK | `CHECK (((amount IS NULL) OR (amount >= (0)::numeric)))` |
| `ck_salary_month_amounts_month` | CHECK | `CHECK ((month = (date_trunc('month'::text, (month)::timestamp with time zone))::date))` |
| `ck_salary_month_amounts_reason` | CHECK | `CHECK ((btrim((reason)::text) <> ''::text))` |
| `ck_salary_month_amounts_version` | CHECK | `CHECK ((version_no >= 1))` |
| `uq_salary_month_amounts_version_no` | UNIQUE (индекс) | `(employee_id, month, version_no)` |
| `fk_salary_month_amounts_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_salary_month_amounts_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## salary_statement_directions

| Имя | Вид | Определение |
|---|---|---|
| `ck_salary_directions_month` | CHECK | `CHECK ((effective_month = (date_trunc('month'::text, (effective_month)::timestamp with time zone))::date))` |
| `ck_salary_directions_reason` | CHECK | `CHECK ((btrim((reason)::text) <> ''::text))` |
| `ck_salary_directions_version` | CHECK | `CHECK ((version_no >= 1))` |
| `uq_salary_directions_version_no` | UNIQUE (индекс) | `(employee_id, version_no)` |
| `fk_salary_directions_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_salary_directions_direction` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_salary_directions_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## service_specializations

| Имя | Вид | Определение |
|---|---|---|
| `fk_service_specializations_service` | FK | `FOREIGN KEY (service_id) REFERENCES services(id) ON UPDATE CASCADE ON DELETE CASCADE` |
| `fk_service_specializations_specialization` | FK | `FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## services

| Имя | Вид | Определение |
|---|---|---|
| `ck_services_base_volume` | CHECK | `CHECK (((base_volume IS NULL) OR ((base_volume > (0)::numeric) AND (work_unit_id IS NOT NULL))))` |
| `ck_services_unit_price_non_negative` | CHECK | `CHECK ((unit_price >= (0)::numeric))` |
| `ck_services_valid_period` | CHECK | `CHECK ((valid_from <= valid_to))` |
| `services_code_key` | UNIQUE (индекс) | `(code)` |
| `fk_services_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_services_work_unit_id` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `services_responsible_employee_id_fkey` | FK | `FOREIGN KEY (responsible_employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE SET NULL` |

## specialization_directions

| Имя | Вид | Определение |
|---|---|---|
| `fk_specialization_directions_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_specialization_directions_specialization_id` | FK | `FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT` |

## specializations

| Имя | Вид | Определение |
|---|---|---|
| `ck_specializations_code` | CHECK | `CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))` |
| `ck_specializations_system_active` | CHECK | `CHECK (((NOT is_system) OR (is_active AND (code IS NOT NULL))))` |
| `specializations_name_key` | UNIQUE (индекс) | `(name)` |
| `uq_specializations_code` | UNIQUE (индекс) | `(code)` |

## task_acceptances

| Имя | Вид | Определение |
|---|---|---|
| `ck_task_acceptances_volume` | CHECK | `CHECK ((((accepted_volume = (0)::numeric) AND (work_unit_id IS NULL)) OR ((accepted_volume > (0)::numeric) AND (work_unit_id IS NOT NULL))))` |
| `uq_task_acceptances_submission` | UNIQUE (индекс) | `(submission_id, task_id)` |
| `uq_task_acceptances_task` | UNIQUE (индекс) | `(task_id)` |
| `uq_task_acceptances_task_employee` | UNIQUE (индекс) | `(task_id, employee_id)` |
| `fk_task_acceptances_actor` | FK | `FOREIGN KEY (accepted_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_acceptances_assignment` | FK | `FOREIGN KEY (assignment_id, employee_id) REFERENCES project_assignments(id, employee_id) ON DELETE RESTRICT` |
| `fk_task_acceptances_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_acceptances_payment_term` | FK | `FOREIGN KEY (payment_term_id, employee_id) REFERENCES payment_terms(id, employee_id) ON DELETE RESTRICT` |
| `fk_task_acceptances_period` | FK | `FOREIGN KEY (project_period_id) REFERENCES project_periods(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_acceptances_scope` | FK | `FOREIGN KEY (scope_item_id) REFERENCES project_scope_items(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_acceptances_submission` | FK | `FOREIGN KEY (submission_id, task_id) REFERENCES task_submissions(id, task_id) ON DELETE RESTRICT` |
| `fk_task_acceptances_task_employee` | FK | `FOREIGN KEY (task_id, employee_id) REFERENCES tasks(id, assignee_employee_id) ON DELETE RESTRICT` |
| `fk_task_acceptances_unit` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_task_acceptance_volume_limits` | Триггер | `AFTER INSERT DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_volume_limits()` |
| `trg_task_acceptances_immutable` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_work_acceptance()` |

## task_comments

| Имя | Вид | Определение |
|---|---|---|
| `ck_task_comments_body` | CHECK | `CHECK ((btrim((body)::text) <> ''::text))` |
| `fk_task_comments_author` | FK | `FOREIGN KEY (author_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_comments_task` | FK | `FOREIGN KEY (task_id) REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_task_comments_immutable` | Триггер | `BEFORE DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_task_comment()` |

## task_status_history

| Имя | Вид | Определение |
|---|---|---|
| `ck_task_history_transition` | CHECK | `CHECK (((from_status IS NULL) OR (from_status <> to_status) OR ((to_status = 'ASSIGNED'::"TaskStatus") AND (comment IS NOT NULL))))` |
| `uq_task_history_sequence` | UNIQUE (индекс) | `(task_id, seq_no)` |
| `fk_task_history_actor` | FK | `FOREIGN KEY (changed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_history_submission` | FK | `FOREIGN KEY (submission_id, task_id) REFERENCES task_submissions(id, task_id) ON DELETE RESTRICT` |
| `fk_task_history_task` | FK | `FOREIGN KEY (task_id) REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_task_history_immutable` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_work_history()` |

## task_submission_files

| Имя | Вид | Определение |
|---|---|---|
| `fk_task_submission_files_document` | FK | `FOREIGN KEY (document_id, task_id) REFERENCES documents(id, task_id) ON DELETE RESTRICT` |
| `fk_task_submission_files_submission` | FK | `FOREIGN KEY (submission_id, task_id) REFERENCES task_submissions(id, task_id) ON DELETE RESTRICT` |
| `trg_task_submission_files_immutable` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_task_submission_part()` |

## task_submission_items

| Имя | Вид | Определение |
|---|---|---|
| `ck_task_submission_items_duration` | CHECK | `CHECK (((duration_seconds IS NULL) OR (duration_seconds > 0)))` |
| `ck_task_submission_items_position` | CHECK | `CHECK (("position" > 0))` |
| `fk_task_submission_items_submission` | FK | `FOREIGN KEY (submission_id) REFERENCES task_submissions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_task_submission_items_immutable` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_task_submission_part()` |

## task_submissions

| Имя | Вид | Определение |
|---|---|---|
| `ck_task_submissions_links` | CHECK | `CHECK (((links IS NOT NULL) AND (cardinality(links) <= 20) AND (array_position(links, NULL::character varying) IS NULL)))` |
| `ck_task_submissions_on_behalf` | CHECK | `CHECK (((on_behalf_reason IS NULL) OR (btrim((on_behalf_reason)::text) <> ''::text)))` |
| `ck_task_submissions_quantity` | CHECK | `CHECK ((quantity >= (0)::numeric))` |
| `ck_task_submissions_result` | CHECK | `CHECK (((result IS NULL) OR (btrim((result)::text) <> ''::text)))` |
| `ck_task_submissions_seq` | CHECK | `CHECK ((seq_no > 0))` |
| `uq_task_submissions_sequence` | UNIQUE (индекс) | `(task_id, seq_no)` |
| `fk_task_submissions_actor` | FK | `FOREIGN KEY (submitted_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_submissions_employee` | FK | `FOREIGN KEY (employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_task_submissions_task` | FK | `FOREIGN KEY (task_id) REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_task_submission_durations` | Триггер | `AFTER INSERT DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_submission_durations()` |
| `trg_task_submissions_immutable` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_task_submission()` |

## tasks

| Имя | Вид | Определение |
|---|---|---|
| `ck_tasks_accepted` | CHECK | `CHECK (((status = 'ACCEPTED'::"TaskStatus") = (accepted_at IS NOT NULL)))` |
| `ck_tasks_assignment_project` | CHECK | `CHECK (((assignment_id IS NULL) OR (project_id IS NOT NULL)))` |
| `ck_tasks_binding_chain` | CHECK | `CHECK ((((scope_item_id IS NULL) OR (project_period_id IS NOT NULL)) AND ((project_period_id IS NULL) OR (project_id IS NOT NULL))))` |
| `ck_tasks_cancel_reason` | CHECK | `CHECK ((((status = 'CANCELLED'::"TaskStatus") AND (cancelled_at IS NOT NULL) AND (cancel_reason IS NOT NULL) AND (btrim((cancel_reason)::text) <> ''::text)) OR ((status <> 'CANCELLED'::"TaskStatus") AND (cancelled_at IS NULL) AND (cancel_reason IS NULL))))` |
| `ck_tasks_counted` | CHECK | `CHECK (((scope_item_id IS NULL) OR (work_unit_id IS NULL) OR ((assignment_id IS NOT NULL) AND (planned_volume IS NOT NULL))))` |
| `ck_tasks_delete_only_assigned` | CHECK | `CHECK ((((deleted_at IS NULL) = (deleted_by_id IS NULL)) AND ((deleted_at IS NULL) OR (status = 'ASSIGNED'::"TaskStatus"))))` |
| `ck_tasks_single_binding` | CHECK | `CHECK ((num_nonnulls(deal_id, project_id) = 1))` |
| `ck_tasks_submitted` | CHECK | `CHECK (((status <> ALL (ARRAY['ON_REVIEW'::"TaskStatus", 'REWORK'::"TaskStatus", 'ACCEPTED'::"TaskStatus"])) OR (submitted_at IS NOT NULL)))` |
| `ck_tasks_version` | CHECK | `CHECK ((version > 0))` |
| `ck_tasks_volume` | CHECK | `CHECK (((planned_volume IS NULL) OR ((planned_volume > (0)::numeric) AND (work_unit_id IS NOT NULL))))` |
| `uq_tasks_prolongation_report` | UNIQUE (индекс) | `(project_period_id) WHERE (type = 'PROLONGATION_REPORT'::"TaskType")` |
| `uq_tasks_strategy_session` | UNIQUE (индекс) | `(project_id) WHERE (type = 'STRATEGY_SESSION'::"TaskType")` |
| `fk_tasks_allocation` | FK | `FOREIGN KEY (scope_item_id, assignment_id) REFERENCES project_scope_item_assignments(scope_item_id, assignment_id) ON DELETE RESTRICT` |
| `fk_tasks_assignee` | FK | `FOREIGN KEY (assignee_employee_id) REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_tasks_assigner` | FK | `FOREIGN KEY (assigner_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_tasks_assignment_employee` | FK | `FOREIGN KEY (assignment_id, assignee_employee_id) REFERENCES project_assignments(id, employee_id) ON DELETE RESTRICT` |
| `fk_tasks_assignment_project` | FK | `FOREIGN KEY (assignment_id, project_id) REFERENCES project_assignments(id, project_id) ON DELETE RESTRICT` |
| `fk_tasks_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_tasks_deal` | FK | `FOREIGN KEY (deal_id) REFERENCES deals(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_tasks_deleted_by` | FK | `FOREIGN KEY (deleted_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_tasks_period_project` | FK | `FOREIGN KEY (project_period_id, project_id) REFERENCES project_periods(id, project_id) ON DELETE RESTRICT` |
| `fk_tasks_project` | FK | `FOREIGN KEY (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_tasks_scope_item_period` | FK | `FOREIGN KEY (scope_item_id, project_period_id) REFERENCES project_scope_items(id, project_period_id) ON DELETE RESTRICT` |
| `fk_tasks_updated_by` | FK | `FOREIGN KEY (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_tasks_work_unit` | FK | `FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_task_volume_limits` | Триггер | `AFTER INSERT OR UPDATE DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_volume_limits()` |
| `trg_tasks_acceptance_required` | Триггер | `AFTER INSERT OR UPDATE DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_work_acceptance_exists()` |
| `trg_tasks_lifecycle` | Триггер | `BEFORE INSERT OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_work_task()` |

## user_role_directions

| Имя | Вид | Определение |
|---|---|---|
| `fk_user_role_directions_direction_id` | FK | `FOREIGN KEY (direction_id) REFERENCES directions(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_user_role_directions_user_role` | FK | `FOREIGN KEY (user_id, role_id) REFERENCES user_roles(user_id, role_id) ON UPDATE CASCADE ON DELETE CASCADE` |

## user_roles

| Имя | Вид | Определение |
|---|---|---|
| `fk_user_roles_granted_by_id` | FK | `FOREIGN KEY (granted_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL` |
| `fk_user_roles_role_id` | FK | `FOREIGN KEY (role_id) REFERENCES roles(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `fk_user_roles_user_id` | FK | `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE` |

## users

| Имя | Вид | Определение |
|---|---|---|
| `ck_users_email_normalized` | CHECK | `CHECK ((email = lower(btrim(email))))` |
| `users_email_key` | UNIQUE (индекс) | `(email)` |

## work_calendar_days

| Имя | Вид | Определение |
|---|---|---|
| `ck_work_calendar_days_exception` | CHECK | `CHECK ((is_working = (EXTRACT(isodow FROM day) > (5)::numeric)))` |
| `ck_work_calendar_days_name` | CHECK | `CHECK ((btrim((name)::text) <> ''::text))` |
| `fk_work_calendar_days_created_by` | FK | `FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_work_calendar_days_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_work_calendar()` |

## work_calendar_months

| Имя | Вид | Определение |
|---|---|---|
| `ck_work_calendar_months_days` | CHECK | `CHECK (((working_days >= 0) AND (working_days <= 31)))` |
| `ck_work_calendar_months_month` | CHECK | `CHECK ((EXTRACT(day FROM month) = (1)::numeric))` |
| `fk_work_calendar_months_confirmed_by` | FK | `FOREIGN KEY (confirmed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `trg_work_calendar_months_locked` | Триггер | `BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW EXECUTE FUNCTION protect_work_calendar()` |

## work_units

| Имя | Вид | Определение |
|---|---|---|
| `ck_work_units_code` | CHECK | `CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))` |
| `ck_work_units_quantity_precision` | CHECK | `CHECK (((quantity_precision >= 0) AND (quantity_precision <= 3)))` |
| `uq_work_units_code` | UNIQUE (индекс) | `(code)` |
| `uq_work_units_name` | UNIQUE (индекс) | `(name)` |
