import { useQuery } from '@tanstack/react-query';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDate } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { Detail } from '../accruals/format';
import { ProductionEconomics } from '../production-economics/ProductionEconomics';
import { economicsApi } from './api';
import { ActualState, money, NotCalculatedReasons } from './format';
import { PlanFactTable } from './PlanFactTable';

/** План, расчётный факт и отклонение периода; у Production — со статьями и расшифровкой. */
export function EconomicsDetailsModal({
  periodId,
  onClose,
}: {
  periodId: string;
  onClose: () => void;
}) {
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...economicsApi.key, 'detail', periodId],
    queryFn: ({ signal }) => economicsApi.get(periodId, signal),
  });
  const economics = query.data;
  return (
    <Modal
      title={
        economics
          ? `${economics.projectName}, период ${String(economics.seqNo)}`
          : 'Экономика периода'
      }
      onClose={onClose}
    >
      {query.isPending ? (
        <Loading />
      ) : !economics ? (
        <ProtectedError error={query.error} />
      ) : (
        <>
          <p className="hint">
            {formatDate(economics.startsOn)} — {formatDate(economics.endsOn)}.
            Маржа модельная: ФОТ, налог и административная доля по финансовому
            профилю, а не бухгалтерская прибыль.
          </p>
          {economics.production ? (
            <ProductionEconomics
              economics={economics}
              production={economics.production}
            />
          ) : (
            <>
              <dl className="detail-grid" aria-label="Факт">
                <Detail label="Чек по договору">
                  {money(economics.checkKzt)}
                </Detail>
                <Detail label="Факт">
                  <ActualState economics={economics} />{' '}
                  <NotCalculatedReasons actual={economics.actual} />
                </Detail>
                {economics.actual.fotApproved && (
                  <Detail label="Состав ФОТ">
                    подтверждено {money(economics.actual.fotApproved)},
                    предварительно {money(economics.actual.fotPreliminary)},
                    доля окладов {money(economics.actual.salaryShare)}
                  </Detail>
                )}
              </dl>
              <PlanFactTable economics={economics} />
            </>
          )}
        </>
      )}
    </Modal>
  );
}
