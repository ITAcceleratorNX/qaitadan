import { packagesApi, type PackageSummary } from '../../api/catalog';
import { formatMoney } from '../../format';
import { CardRow, CatalogBoard } from './CatalogBoard';
import { PackageModal } from './PackageModal';

export function PackagesTab() {
  return (
    <CatalogBoard<PackageSummary>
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
