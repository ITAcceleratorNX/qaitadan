import { SchemesPanel } from './adwave/SchemesPanel';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../shared/api/errors';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { movePoint } from '../../shared/lib/decimal';
import { formatMoney, today } from '../../shared/lib/format';
import { AsOfDate } from '../../shared/ui/AsOfDate';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { VersionHistory } from '../../shared/ui/Versions';
import { useAuth } from '../auth/AuthContext';
import { ActivateModal } from './ActivateModal';
import { profileApi, type Profile } from './api';
import { asVersion, ProfileDetails, ProfileStatus } from './ProfileDetails';
import { PayrollRulesPanel } from './payroll-rules/PayrollRulesPanel';
import { ProfileModal } from './ProfileModal';
import { SENSITIVE } from '../../shared/api/sensitive';

type Dialog =
  { kind: 'create' } | { kind: 'edit' | 'activate'; draft: Profile };

const notFound = (error: unknown) =>
  error instanceof ApiError && error.status === 404;

/** «5 × 2 560 000 ₸ = 12 800 000 ₸ · налог 3 % · адм. расходы 4 400 000 ₸» */
function summary(profile: Profile) {
  const money = (value: string) => formatMoney(value, profile.currency);
  return [
    `${profile.plannedProjectsCount} × ${money(profile.avgAgencyCheck)} = ${money(profile.plannedRevenue)}`,
    `налог ${movePoint(profile.taxRate, 2)} %`,
    `адм. расходы ${money(profile.monthlyAdminExpenses)}`,
  ].join(' · ');
}

/**
 * Финансы → Финансовые настройки (ТЗ №3 §6.2): общий профиль агентства для
 * Qaitadan и Adwave. Действующая версия на дату, черновики с активацией и
 * история. Значения и плановая выручка — только из API.
 */
export default function FinanceSettingsPage() {
  const { can } = useAuth();
  return (
    <>
      {can('base_rates.read') && <SchemesPanel />}
      {can('finance.parameters.read') && <PayrollRulesPanel />}
      {can('finance.parameters.read') && <ProfileSettings />}
    </>
  );
}

function ProfileSettings() {
  const { can } = useAuth();
  const canWrite = can('finance.parameters.write');
  const canActivate = can('finance.parameters.activate');
  const [date, setDate] = useState(today);
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => {
    setDialog(undefined);
  };

  const onDate = useQuery({
    ...SENSITIVE,
    queryKey: [...profileApi.key, 'on-date', date],
    queryFn: ({ signal }) => profileApi.onDate(date, signal),
  });
  const active = useQuery({
    ...SENSITIVE,
    queryKey: [...profileApi.key, 'ACTIVE'],
    queryFn: ({ signal }) =>
      profileApi.list('ACTIVE', { page: 1, limit: 1 }, signal),
  });
  // Черновики backend отдаёт только тем, кто может их править
  const drafts = useQuery({
    ...SENSITIVE,
    queryKey: [...profileApi.key, 'DRAFT'],
    queryFn: ({ signal }) =>
      profileApi.list('DRAFT', { page: 1, limit: 100 }, signal),
    enabled: canWrite,
  });
  const archived = usePagedQuery(
    [...profileApi.key, 'ARCHIVED'],
    (page, signal) => profileApi.list('ARCHIVED', page, signal),
    { sensitive: true },
  );
  const current = active.data?.items[0] ?? null;
  const history = [...(current ? [current] : []), ...archived.items];

  return (
    <div>
      <p className="hint">
        Один общий профиль для Qaitadan и Adwave. Изменение создаёт новую
        версию: исторические значения не заменяются.
      </p>

      <section className="card-section" aria-labelledby="profile-on-date">
        <div className="card-section-head">
          <h3 id="profile-on-date">Профиль на дату</h3>
          <AsOfDate value={date} onChange={setDate} />
        </div>
        {onDate.isPending ? (
          <Loading />
        ) : onDate.data ? (
          <>
            <p>
              <strong>{onDate.data.name}</strong>{' '}
              <ProfileStatus profile={onDate.data} on={date} />
            </p>
            <ProfileDetails profile={onDate.data} />
          </>
        ) : notFound(onDate.error) ? (
          <EmptyState
            title="На эту дату профиля нет"
            description="Ни одна утверждённая версия не действовала в этот день."
          />
        ) : (
          <ProtectedError error={onDate.error} />
        )}
      </section>

      {canWrite && (
        <section className="card-section" aria-labelledby="profile-drafts">
          <div className="card-section-head">
            <h3 id="profile-drafts">Черновики</h3>
            <Button
              size="sm"
              icon="plus"
              disabled={active.isPending}
              onClick={() => {
                setDialog({ kind: 'create' });
              }}
            >
              Новая версия
            </Button>
          </div>
          <ProtectedError error={drafts.error} />
          {drafts.error ? null : drafts.isPending ? (
            <Loading />
          ) : drafts.data.items.length ? (
            drafts.data.items.map((draft) => (
              <div
                className="item-row"
                key={draft.id}
                aria-label={`Черновик: ${draft.name}`}
                role="group"
              >
                <p>
                  <strong>{draft.name}</strong>{' '}
                  <ProfileStatus profile={draft} />
                </p>
                <ProfileDetails profile={draft} />
                <div className="button-row">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDialog({ kind: 'edit', draft });
                    }}
                  >
                    Изменить
                  </Button>
                  {canActivate && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setDialog({ kind: 'activate', draft });
                      }}
                    >
                      Активировать
                    </Button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <EmptyState
              title="Черновиков нет"
              description="Новая версия начинается с черновика и действует после активации."
            />
          )}
        </section>
      )}

      <section className="card-section" aria-labelledby="profile-history">
        <h3 id="profile-history">История версий</h3>
        <ProtectedError error={active.error ?? archived.error} />
        {active.error || archived.error ? null : active.isPending ||
          archived.isPending ? (
          <Loading />
        ) : (
          <VersionHistory
            versions={history.map(asVersion)}
            label="Версии профиля"
            renderBody={(version) => (
              <>
                <strong>{version.name}</strong>
                <div>{summary(version)}</div>
              </>
            )}
          />
        )}
        <LoadMore
          shown={archived.items.length}
          total={archived.total}
          onClick={archived.loadMore}
        />
      </section>

      {dialog?.kind === 'create' && (
        <ProfileModal current={current} onClose={close} />
      )}
      {dialog?.kind === 'edit' && (
        <ProfileModal draft={dialog.draft} onClose={close} />
      )}
      {dialog?.kind === 'activate' && (
        <ActivateModal draft={dialog.draft} onClose={close} />
      )}
    </div>
  );
}
