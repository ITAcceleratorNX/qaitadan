import { Navigate, useParams } from 'react-router-dom';
import { ServicesTab } from './directories/ServicesTab';
import { PackagesTab } from './directories/PackagesTab';
import { EmployeesTab } from './directories/EmployeesTab';

const TABS = new Set(['services', 'packages', 'employees']);

export function DirectoriesPage() {
  const { tab } = useParams<{ tab: string }>();

  if (!tab || !TABS.has(tab)) {
    return <Navigate to="/directories/services" replace />;
  }

  if (tab === 'services') return <ServicesTab />;
  if (tab === 'packages') return <PackagesTab />;
  return <EmployeesTab />;
}
