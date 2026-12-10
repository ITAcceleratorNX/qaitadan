import { Link } from 'react-router-dom';
import type { EmployeeResponse } from '../../shared/api/schema';
import { formatDate, formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { MemberBadge } from '../../shared/ui/MemberBadge';
import { NotSet, OrNotSet } from '../../shared/ui/Versions';
import { useAuth } from '../auth/AuthContext';
import { DirectionLabels } from '../references/DirectionLabel';
import { useReferences } from '../references/ReferencesContext';

function Section({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="card-section" aria-labelledby={id}>
      <div className="card-section-head">
        <h3 id={id}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * Блоки профиля (ТЗ №3 §5.1): общие данные, учётная запись, направления и
 * специализации с уровнем. Финансовых полей здесь нет — они на вкладке «Оплата».
 */
export function EmployeeProfile({
  employee,
  onLinkAccount,
}: {
  employee: EmployeeResponse;
  /** Есть, если пользователю можно менять связь с учётной записью */
  onLinkAccount?: () => void;
}) {
  const { can } = useAuth();
  const { label } = useReferences();
  const type = employee.isOrganization
    ? 'Организация (внешний исполнитель)'
    : label('employeeCategory', employee.category);

  return (
    <>
      <Section id="employee-general" title="Общие данные">
        <dl className="detail-grid">
          <div>
            <dt>Тип</dt>
            <dd>{type}</dd>
          </div>
          <div>
            <dt>Проектный исполнитель</dt>
            <dd>{employee.isProjectPerformer ? 'Да' : 'Нет'}</dd>
          </div>
          <div>
            <dt>Должность</dt>
            <dd>
              <OrNotSet value={employee.position} />
            </dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>
              <OrNotSet value={employee.email} />
            </dd>
          </div>
          <div>
            <dt>Телефон</dt>
            <dd>
              <OrNotSet value={employee.phone} />
            </dd>
          </div>
          <div>
            <dt>Ответственный менеджер</dt>
            <dd>
              {employee.managerUser ? (
                <MemberBadge fullName={employee.managerUser.fullName} />
              ) : (
                <NotSet />
              )}
            </dd>
          </div>
          <div>
            <dt>Согласие на обработку данных</dt>
            <dd>
              {employee.consent ? (
                `${label('employeeConsentBasis', employee.consent.basis)}, ${formatDate(employee.consent.givenOn)}`
              ) : (
                <NotSet />
              )}
            </dd>
          </div>
          <div>
            <dt>Создан</dt>
            <dd>{formatDateTime(employee.createdAt)}</dd>
          </div>
          <div>
            <dt>Изменён</dt>
            <dd>{formatDateTime(employee.updatedAt)}</dd>
          </div>
        </dl>
        {employee.notes && <p className="muted-line">{employee.notes}</p>}
      </Section>

      <Section
        id="employee-account"
        title="Учётная запись"
        action={
          onLinkAccount && (
            <Button variant="secondary" size="sm" onClick={onLinkAccount}>
              Изменить связь
            </Button>
          )
        }
      >
        <p>
          {employee.account ? (
            <MemberBadge fullName={employee.account.fullName} />
          ) : (
            'Не связана: у профиля нет доступа к CRM.'
          )}
        </p>
        <p className="muted-line">
          Одна учётная запись — не больше одного профиля. Роли и доступ
          настраиваются в{' '}
          {can('users.manage') ? (
            <Link to="/settings/users">«Настройках»</Link>
          ) : (
            '«Настройках»'
          )}
          .
        </p>
      </Section>

      <Section id="employee-directions" title="Направления">
        {employee.directions.length ? (
          <div className="chip-list">
            <DirectionLabels directions={employee.directions} />
          </div>
        ) : (
          <NotSet />
        )}
      </Section>

      <Section id="employee-specializations" title="Специализации">
        {employee.specializations.length ? (
          <ul className="plain-list">
            {employee.specializations.map(({ id, name, level }) => (
              <li key={id}>
                <strong>{name}</strong>
                <span>
                  {level ? label('capacityLevel', level) : 'Уровень не указан'}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <NotSet />
        )}
      </Section>
    </>
  );
}
