import { EmptyState } from '../../shared/ui/Feedback';
import { RecordTabs } from '../../shared/ui/RecordPage';
import { useAuth } from '../auth/AuthContext';
import { DirectionSwitch } from '../consolidated-report/DirectionSwitch';
import { AccrualsReport } from './AccrualsReport';
import { ProjectsReport } from './ProjectsReport';
import { useReportParams } from './useReportParams';

/**
 * Финансы → Отчёт AdWave (ТЗ 2.7): экономика договорных периодов и начисления за месяц.
 * Вкладку показывает право на её данные; окончательно доступ проверяет сервер.
 */
export default function AdwaveReportPage() {
  const { can } = useAuth();
  const { get, update } = useReportParams();
  const allowed = can('analytics.read');
  const tabs = [
    ...(allowed && can('project.finance.read')
      ? [
          {
            id: 'projects',
            label: 'Экономика проектов',
            content: <ProjectsReport />,
          },
        ]
      : []),
    ...(allowed && can('accrual.basis.read')
      ? [{ id: 'accruals', label: 'Начисления', content: <AccrualsReport /> }]
      : []),
  ];
  if (tabs.length === 0)
    return (
      <EmptyState
        title="Данные недоступны"
        description="Нужны право «Управленческая аналитика» и доступ к марже проектов или основаниям начислений."
      />
    );
  const active = tabs.find((t) => t.id === get('tab')) ?? tabs[0];
  return (
    <>
      <DirectionSwitch
        tab={active?.id === 'accruals' ? 'accruals' : 'projects'}
        current="ADWAVE"
      />
      <RecordTabs
        label="Отчёт AdWave"
        tabs={tabs}
        active={get('tab')}
        onChange={(tab) => {
          update({ tab });
        }}
      />
    </>
  );
}
