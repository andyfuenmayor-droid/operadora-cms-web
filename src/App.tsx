import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Login } from './components/Login';
import { Shell } from './components/Layout/Shell';
import type { ModuleId } from './types';
import { ErrorBoundary } from './components/Common/ErrorBoundary';

// Components
import { HomeDashboard } from './components/Home/HomeDashboard';
import { ConfirmationsQuick } from './components/Confirmations/ConfirmationsQuick';
import { ConfirmationsReport } from './components/Confirmations/ConfirmationsReport';
import { SystemsTab } from './components/Catalogs/SystemsTab';
import { CurrenciesTab } from './components/Catalogs/CurrenciesTab';
import { BankAccountsTab } from './components/Catalogs/BankAccountsTab';
import { AgenciesTab } from './components/Agencies/AgenciesTab';
import { GroupsTab } from './components/Groups/GroupsTab';
import { CollectorsTab } from './components/Collectors/CollectorsTab';
import { SalesEntryTab } from './components/Finance/SalesEntryTab';
import { RealSalesTab } from './components/Finance/RealSalesTab';
import { PaymentsTab } from './components/Finance/PaymentsTab';
import { ExpensesTab } from './components/Finance/ExpensesTab';
import { AdministrativeExpensesTab } from './components/Finance/AdministrativeExpensesTab';
import { AccountBalancesTab } from './components/Finance/AccountBalancesTab';
import { WeeklyClosureTab } from './components/Finance/WeeklyClosureTab';
import { OperatorsTab } from './components/Administration/OperatorsTab';
import { CycleSettingsTab } from './components/Settings/CycleSettingsTab';
import { UsersTab } from './components/Administration/UsersTab';
import { AuditLogTab } from './components/Audit/AuditLogTab';

const AppContent: React.FC = () => {
  const { isAuthenticated, isLoading, allowedModules } = useAuth();
  const [currentModule, setCurrentModule] = useState<ModuleId>('Inicio');

  // Loading Screen
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] dark:bg-zinc-950 flex flex-col items-center justify-center text-center p-4 transition-colors">
        <div className="w-14 h-14 rounded-2xl bg-indigo-600/10 border border-indigo-600/20 flex items-center justify-center mb-4">
          <div className="w-7 h-7 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin" />
        </div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 tracking-tight">Multibanca Express</h3>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">Cargando Control Maestro SaaS...</p>
      </div>
    );
  }

  // Authentication Guard
  if (!isAuthenticated) {
    return <Login />;
  }

  // Adjust active module if user no longer has access to it
  const activeModule = allowedModules.includes(currentModule) ? currentModule : allowedModules[0] || 'Inicio';

  const renderModuleContent = () => {
    switch (activeModule) {
      case 'Inicio':
        return <HomeDashboard onNavigate={setCurrentModule} />;

      case 'Confirmaciones':
      case 'Pizarra Confirmaciones':
        return <ConfirmationsQuick />;

      case 'Confirmados':
      case 'Rep. Confirmaciones':
        return <ConfirmationsReport />;

      case 'Sistemas':
      case 'Config. Proveedores':
        return <SystemsTab />;

      case 'Monedas':
        return <CurrenciesTab />;

      case 'Cuentas Bancarias':
        return <BankAccountsTab />;

      case 'Agencias':
        return <AgenciesTab />;

      case 'Grupos':
        return <GroupsTab />;

      case 'Cobradores':
        return <CollectorsTab />;

      case 'Cargar Ventas':
        return <SalesEntryTab />;

      case 'Venta Real':
        return <RealSalesTab />;

      case 'Pagos Agencias':
        return <PaymentsTab />;

      case 'Pagos a Proveedores':
      case 'Pagos a Operador':
        return <OperatorsTab initialSubTab="pagos" />;

      case 'Gastos por Agencia':
      case 'Gastos Agencias':
        return <ExpensesTab />;

      case 'Gastos Administrativos':
        return <AdministrativeExpensesTab />;

      case 'Saldo Agencias':
        return <AccountBalancesTab />;

      case 'Cierre ':
      case 'Cierre Operadora':
        return <WeeklyClosureTab />;

      case 'Auditoría':
        return <AuditLogTab />;

      case 'Reporte Proveedores':
      case 'Reporte Operadora':
      case 'Venta Operadora':
        return <OperatorsTab initialSubTab="reporte" />;

      case 'Ajustes':
        return <CycleSettingsTab />;

      case 'Usuarios':
        return <UsersTab />;

      default:
        return <HomeDashboard onNavigate={setCurrentModule} />;
    }
  };

  return (
    <Shell currentModule={activeModule} onSelectModule={setCurrentModule}>
      <ErrorBoundary>
        {renderModuleContent()}
      </ErrorBoundary>
    </Shell>
  );
};

import { ThemeProvider } from './context/ThemeContext';

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
