import { signedMoney } from '../../shared/lib/format';
import { DataTable } from '../../shared/ui/DataTable';
import type { Economics } from './api';
import { money, percent, points } from './format';

interface Row {
  key: string;
  label: string;
  plan: string;
  actual: string;
  deviation: string;
}

/** План, расчётный факт и отклонение; все значения посчитал сервер (ТЗ 2.6 §6). */
export function PlanFactTable({ economics }: { economics: Economics }) {
  const { plan, actual, deviation } = economics;
  const signed = (value?: string | null) => (value ? signedMoney(value) : '—');
  const fact = (value?: string | null) =>
    value ? money(value) : 'Не рассчитано';
  const amounts = [
    ['fotTotal', 'ФОТ'],
    ['taxAmount', 'Модельный налог'],
    ['adminShare', 'Административные расходы'],
    ['costTotal', 'Себестоимость с налогом'],
    ['margin', 'Маржа'],
  ] as const;
  const rows: Row[] = [
    ...amounts.map(([key, label]) => ({
      key,
      label,
      plan: money(plan?.[key]),
      actual: fact(actual[key]),
      deviation: signed(deviation?.[key]),
    })),
    {
      key: 'marginPct',
      label: 'Маржинальность',
      plan: percent(plan?.marginPct),
      actual: percent(actual.marginPct),
      deviation: points(deviation?.marginPoints),
    },
  ];
  return (
    <DataTable<Row>
      label="План и расчётный факт"
      rows={rows}
      rowKey={(row) => row.key}
      empty={null}
      columns={[
        { key: 'label', header: 'Показатель', render: (r) => r.label },
        { key: 'plan', header: 'План', align: 'end', render: (r) => r.plan },
        {
          key: 'actual',
          header: 'Расчётный факт',
          align: 'end',
          render: (r) => r.actual,
        },
        {
          key: 'deviation',
          header: 'Отклонение',
          align: 'end',
          render: (r) => r.deviation,
        },
      ]}
    />
  );
}
