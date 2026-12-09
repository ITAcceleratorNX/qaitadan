import type { PackageSummaryResponse } from '../../shared/api/schema';
import { formatMoney } from '../../shared/lib/format';
import { CardRow } from '../../shared/ui/EntityCard';
import { StatusBadge } from '../../shared/ui/Feedback';
import { OrNotSet } from '../../shared/ui/Versions';
import { packagesApi } from './api';
import { CatalogBoard } from './CatalogBoard';
import { PackageModal } from './PackageModal';

export default function PackagesTab() {
  return (
    <CatalogBoard<PackageSummaryResponse>
      queryKey={packagesApi.key}
      searchPlaceholder="Поиск по пакетам"
      addLabel="Добавить пакет"
      accusative="пакет"
      list={packagesApi.list}
      setActive={packagesApi.setActive}
      prices={packagesApi.prices}
      renderDetails={(pkg) => (
        <>
          {pkg.isActive && !pkg.isSelectable && (
            <div>
              <StatusBadge tone="warning">Недоступен для выбора</StatusBadge> В
              составе архивная услуга: обновите состав, чтобы пакет снова можно
              было выбрать.
            </div>
          )}
          <CardRow label="Цена пакета">
            <OrNotSet value={pkg.price} format={formatMoney} />
          </CardRow>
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
