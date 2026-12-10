import type { ReactNode } from 'react';
import { formatDate, formatDateTime } from '../lib/format';
import {
  versionState,
  type VersionPeriod,
  type VersionState,
} from '../lib/versions';
import { EmptyState, StatusBadge, type Tone } from './Feedback';

/**
 * Значения нет. Отсутствие — не ноль (ТЗ №3 §4.1): «Не задано» показывается вместо
 * пустой цены, ставки или норматива, а 0 — только когда его сохранили явно.
 */
export function NotSet() {
  return <span className="not-set">Не задано</span>;
}

/** Значение через format или «Не задано», если его нет. */
export function OrNotSet<T>({
  value,
  format,
}: {
  value: T | null | undefined;
  format?: (value: T) => ReactNode;
}) {
  if (value === null || value === undefined || value === '') return <NotSet />;
  return <>{format ? format(value) : String(value)}</>;
}

const STATE: Record<VersionState, { label: string; tone: Tone }> = {
  current: { label: 'Действует', tone: 'success' },
  future: { label: 'Будущая', tone: 'info' },
  ended: { label: 'Завершена', tone: 'neutral' },
};

/** Действующая, будущая или завершённая версия на дату. */
export function VersionBadge({
  period,
  on,
}: {
  period: VersionPeriod;
  /** Дата YYYY-MM-DD; по умолчанию — сегодня */
  on?: string;
}) {
  const { label, tone } = STATE[versionState(period, on)];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

/** «с 01.12.2026 по 31.12.2026» или «с 01.12.2026, без даты окончания». */
export function periodText({ validFrom, validTo }: VersionPeriod) {
  return validTo
    ? `с ${formatDate(validFrom)} по ${formatDate(validTo)}`
    : `с ${formatDate(validFrom)}, без даты окончания`;
}

/** Общие сведения версии из API: период, автор, время записи и основание. */
export type VersionRecord = VersionPeriod & {
  id: string;
  createdAt: string;
  /** null — учётной записи автора уже нет */
  createdByName?: string | null;
  /** Основание финансовых и индивидуальных изменений */
  reason?: string | null;
};

/**
 * История версий только для чтения (ТЗ №3 §7.1): статус на дату, период, автор,
 * время записи и основание. Что изменилось, показывает renderBody.
 */
export function VersionHistory<T extends VersionRecord>({
  versions,
  renderBody,
  on,
  label = 'История версий',
}: {
  versions: readonly T[];
  renderBody: (version: T) => ReactNode;
  on?: string;
  label?: string;
}) {
  if (versions.length === 0) return <EmptyState title="Версий ещё нет" />;
  return (
    <ol className="version-list" aria-label={label}>
      {versions.map((version) => (
        <li className="item-row" key={version.id}>
          <div className="term-head">
            <strong>{periodText(version)}</strong>
            <VersionBadge period={version} on={on} />
          </div>
          <div className="version-body">{renderBody(version)}</div>
          <div className="muted-line">
            Записал: <OrNotSet value={version.createdByName} />,{' '}
            {formatDateTime(version.createdAt)}
          </div>
          {version.reason !== undefined && (
            <div className="muted-line">
              Основание: <OrNotSet value={version.reason} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
