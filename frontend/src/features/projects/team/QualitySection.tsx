import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, unwrap } from '../../../shared/api/client';
import { ApiError } from '../../../shared/api/errors';
import type { QualityMemberResponse } from '../../../shared/api/schema';
import { formatDate } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import {
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { PROJECTS_KEY, type Project } from '../api';
import { Section } from '../card/Section';

type Member = QualityMemberResponse;
const CRITERIA = [
  ['initiative', 'Инициативность'],
  ['launches', 'Своевременность запусков'],
  ['creatives', 'Креативы'],
  ['communication', 'Коммуникация'],
  ['metrics', 'Метрики'],
] as const;
type Criterion = (typeof CRITERIA)[number][0];
type Values = Record<Criterion, string> & { bonus: string; comment: string };

/** Балл из выпадающего списка: строка «0»–«3» → число. */
const SCORES: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3 };
const SCORE_OPTIONS = [
  { value: '', label: 'Не оценено' },
  ...['0', '1', '2', '3'].map((v) => ({ value: v, label: v })),
];
const BONUS_OPTIONS = [
  { value: '', label: 'Решения нет' },
  { value: 'yes', label: 'Да, начислять' },
  { value: 'no', label: 'Нет, не начислять' },
];

/**
 * Оценка качества AdWave за текущий период (ТЗ 2.2 §4): пять критериев 0–3 и решение о
 * бонусе. Ставок и сумм здесь нет — только баллы и доля бонуса по шкале.
 */
export function QualitySection({ project }: { project: Project }) {
  const { can } = useAuth();
  const period = project.latestPeriod;
  const show =
    project.rules?.adwavePay === true &&
    !!period &&
    can('project.quality.read');
  const [editing, setEditing] = useState<Member>();
  const key = ['projects', project.id, 'adwave-quality', period?.id] as const;
  const list = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/api/v1/project-periods/{id}/adwave-quality', {
          params: { path: { id: period?.id ?? '' } },
          signal,
        }),
      ),
    enabled: show,
  });
  // Тимлид оценивает только свои проекты: в чужом сервер отвечает 404 — блока нет
  const foreign = list.error instanceof ApiError && list.error.status === 404;
  if (!show || foreign) return null;
  const canWrite = can('project.quality.write');
  return (
    <Section id="project-quality" title="Оценка качества">
      <p className="muted-line">
        Период {formatDate(period.startsOn)} — {formatDate(period.endsOn)}.
        Баллы 0–3 по пяти критериям и решение «Начислять бонус».
      </p>
      <ErrorBanner error={list.error} />
      {list.isPending ? (
        <Loading />
      ) : (
        <ul className="plain-list">
          {(list.data ?? []).map((m) => (
            <li key={`${m.employeeId}-${m.projectRoleId}`}>
              <span>
                <strong>{m.employeeName}</strong>
                <span className="muted-line"> · {m.roleName}</span>
                <div className="muted-line">{summary(m)}</div>
              </span>
              {canWrite && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(m);
                  }}
                >
                  {m.evaluation ? 'Изменить' : 'Оценить'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <QualityModal
          periodId={period.id}
          member={editing}
          queryKey={key}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      )}
    </Section>
  );
}

function summary(m: Member) {
  const e = m.evaluation;
  if (!e) return 'Оценки нет';
  const score =
    e.total == null ? 'оценка неполная' : `${String(e.total)} из 15`;
  const bonus =
    e.bonusDecision == null
      ? 'решения о бонусе нет'
      : e.bonusDecision
        ? 'бонус начислять'
        : 'бонус не начислять';
  const share =
    m.sharePercent != null ? `, доля бонуса ${m.sharePercent} %` : '';
  return `${score}${share}; ${bonus}`;
}

function QualityModal({
  periodId,
  member,
  queryKey,
  onClose,
}: {
  periodId: string;
  member: Member;
  queryKey: readonly unknown[];
  onClose: () => void;
}) {
  const toast = useToast();
  const cache = useQueryClient();
  const e = member.evaluation;
  const form = useForm<Values>({
    defaultValues: {
      ...(Object.fromEntries(
        CRITERIA.map(([key]) => [
          key,
          e?.scores[key] == null ? '' : String(e.scores[key]),
        ]),
      ) as Record<Criterion, string>),
      bonus: e?.bonusDecision == null ? '' : e.bonusDecision ? 'yes' : 'no',
      comment: e?.comment ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (v: Values) =>
      unwrap(
        api.PUT('/api/v1/project-periods/{id}/adwave-quality', {
          params: { path: { id: periodId } },
          body: {
            employeeId: member.employeeId,
            projectRoleId: member.projectRoleId,
            scores: Object.fromEntries(
              CRITERIA.map(([key]) => [
                key,
                v[key] === '' ? null : SCORES[v[key]],
              ]),
            ) as Record<Criterion, number | null>,
            bonusDecision: v.bonus === '' ? null : v.bonus === 'yes',
            comment: v.comment.trim() || null,
            version: e?.version ?? 0,
          },
        }),
      ),
    onSuccess: async () => {
      // Вся карточка: вместе с формой перечитывается состояние начислений
      await cache.invalidateQueries({ queryKey: PROJECTS_KEY });
      toast.success('Оценка сохранена');
      onClose();
    },
    onError: () => cache.invalidateQueries({ queryKey }),
  });
  return (
    <Modal title={`Оценка: ${member.employeeName}`} onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        {member.intervals.length > 1 && (
          <p className="hint">
            Участие в периоде:{' '}
            {member.intervals
              .map(
                (i) =>
                  `${formatDate(i.from)} — ${i.to ? formatDate(i.to) : '…'}`,
              )
              .join(', ')}
          </p>
        )}
        {CRITERIA.map(([key, label]) => (
          <SelectField
            key={key}
            control={form.control}
            name={key}
            label={label}
            options={SCORE_OPTIONS}
          />
        ))}
        <SelectField
          control={form.control}
          name="bonus"
          label="Начислять бонус"
          options={BONUS_OPTIONS}
        />
        {form.watch('bonus') === 'no' && (
          <StatusBadge tone="warning">
            Бонус будет 0 ₸ даже при высоких баллах
          </StatusBadge>
        )}
        <TextAreaField
          control={form.control}
          name="comment"
          label="Комментарий"
          maxLength={1000}
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
