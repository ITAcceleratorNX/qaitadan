import type { PackageSummaryResponse } from '../../shared/api/schema';
import { formatMoney } from '../../shared/lib/format';
import { packagesApi } from './api';
import { CardRow, CatalogBoard } from './CatalogBoard';
import { PackageModal } from './PackageModal';

export default function PackagesTab() {
  return (
    <CatalogBoard<PackageSummaryResponse>
      queryKey={packagesApi.key}
      searchPlaceholder="Поиск по пакетам"
      addLabel="+ Пакет"
      accusative="пакет"
      list={packagesApi.list}
      setActive={packagesApi.setActive}
      renderDetails={(pkg) => (
        <>
          <CardRow label="Цена пакета">{formatMoney(pkg.price)}</CardRow>
          <CardRow label="Позиции">{pkg.itemsCount}</CardRow>
          <CardRow label="Сумма позиций">
            {formatMoney(pkg.estimatedItemsTotal)}
          </CardRow>
        </>
      )}
      renderForm={(props) => <PackageModal {...props} />}
    />
  );
}
