import { EmptyState } from '../../shared/ui/Feedback';
import { RecordTabs } from '../../shared/ui/RecordPage';
import { useReportParams } from '../adwave-report/useReportParams';
import { useAuth } from '../auth/AuthContext';
import { AccrualsReport } from './AccrualsReport';
import { DirectionSwitch, type ReportTab } from './DirectionSwitch';
import { ProjectsReport } from './ProjectsReport';

/**
 * Финансы → Сводный отчёт (ТЗ 4.1): AdWave и Production вместе. Вкладку открывает право на её
 * данные; какие направления вошли в отчёт, решает сервер.
 */
export default function ConsolidatedReportPage() {
  const { can } = useAuth();
  const { get, update } = useReportParams();
  const allowed = can('analytics.read');
  const projects = allowed && can('project.finance.read');
  const accruals =
    allowed && (can('accrual.basis.read') || can('accrual.read'));
  if (!projects && !accruals)
    return (
      <EmptyState
        title="Данные недоступны"
        description="Нужны право «Управленческая аналитика» и доступ к марже проектов или к начислениям."
      />
    );
  const tab: ReportTab =
    accruals && (!projects || get('tab') === 'accruals')
      ? 'accruals'
      : 'projects';
  return (
    <>
      <DirectionSwitch tab={tab} current={get('direction') || 'all'} />
      <RecordTabs
        label="Сводный отчёт"
        tabs={[
          ...(projects
            ? [
                {
                  id: 'projects',
                  label: 'Экономика проектов',
                  content: <ProjectsReport />,
                },
              ]
            : []),
          ...(accruals
            ? [
                {
                  id: 'accruals',
                  label: 'Начисления',
                  content: <AccrualsReport />,
                },
              ]
            : []),
        ]}
        active={tab}
        onChange={(next) => {
          update({ tab: next });
        }}
      />
    </>
  );
}
