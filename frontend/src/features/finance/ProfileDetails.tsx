import { movePoint } from '../../shared/lib/decimal';
import { formatDateTime, formatMoney } from '../../shared/lib/format';
import { StatusBadge } from '../../shared/ui/Feedback';
import { OrNotSet, periodText, VersionBadge } from '../../shared/ui/Versions';
import type { Profile } from './api';

/** Даты версии под общие компоненты версий (у профиля они effectiveFrom/To). */
export const asVersion = (profile: Profile) => ({
  ...profile,
  validFrom: profile.effectiveFrom,
  validTo: profile.effectiveTo,
});

/** «Действует», «Будущая», «Завершена» — по датам; черновик — отдельно. */
export function ProfileStatus({
  profile,
  on,
}: {
  profile: Profile;
  on?: string;
}) {
  if (profile.status === 'DRAFT') return <StatusBadge>Черновик</StatusBadge>;
  return <VersionBadge period={asVersion(profile)} on={on} />;
}

/**
 * Значения профиля (ТЗ №3 §6.2). Плановая выручка — ответ API, здесь она не
 * считается; налог в API — доля, показывается процентом.
 */
export function ProfileDetails({ profile }: { profile: Profile }) {
  const money = (value: string) => formatMoney(value, profile.currency);
  return (
    <>
      <dl className="detail-grid">
        <div>
          <dt>Действует</dt>
          <dd>{periodText(asVersion(profile))}</dd>
        </div>
        <div>
          <dt>Плановое число проектов</dt>
          <dd>{profile.plannedProjectsCount}</dd>
        </div>
        <div>
          <dt>Средний чек агентства</dt>
          <dd>{money(profile.avgAgencyCheck)}</dd>
        </div>
        <div>
          <dt>Плановая выручка</dt>
          <dd>
            <strong>{money(profile.plannedRevenue)}</strong>
            <div className="muted-line">
              Число проектов × средний чек, считает система
            </div>
          </dd>
        </div>
        <div>
          <dt>Налоговая ставка</dt>
          <dd>{movePoint(profile.taxRate, 2)} %</dd>
        </div>
        <div>
          <dt>Адм. расходы за месяц</dt>
          <dd>{money(profile.monthlyAdminExpenses)}</dd>
        </div>
      </dl>
      <p className="muted-line">
        Основание: <OrNotSet value={profile.reason} />
      </p>
      <p className="muted-line">
        Записал: <OrNotSet value={profile.createdByName} />,{' '}
        {formatDateTime(profile.createdAt)}
        {profile.approvedAt &&
          ` · активирован ${formatDateTime(profile.approvedAt)}`}
      </p>
    </>
  );
}
