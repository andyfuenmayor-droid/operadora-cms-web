import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ModuleId } from '../../types';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MobileNav } from './MobileNav';
import { ToastContainer } from '../Common/ToastContainer';
import { AlertTriangle, LogOut } from 'lucide-react';
import { registerTourNavigator } from '../../utils/onboardingTour';

interface ShellProps {
  currentModule: ModuleId;
  onSelectModule: (mod: ModuleId) => void;
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({
  currentModule,
  onSelectModule,
  children,
}) => {
  const { subscriptionError, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Registrar navegador interactivo para el tour explicativo
  useEffect(() => {
    registerTourNavigator(onSelectModule, currentModule);
  }, [onSelectModule, currentModule]);

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-zinc-950 text-slate-900 dark:text-zinc-50 flex flex-col transition-colors">
      {/* Desktop Fixed Sidebar (w-60) */}
      <Sidebar
        currentModule={currentModule}
        onSelectModule={onSelectModule}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      {/* Main Content Area */}
      <div className="lg:pl-60 flex-1 flex flex-col min-h-screen">
        {/* Global In-App Toast Notifications */}
        <ToastContainer />

        {/* Clean Top Header */}
        <Header
          currentModule={currentModule}
          onOpenMobile={() => setMobileOpen(true)}
        />

        {/* Subscription Alert Warning if any */}
        {subscriptionError && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-500/30 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-rose-700 dark:text-rose-300 text-xs font-medium">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" strokeWidth={1.75} />
              <span>{subscriptionError}</span>
            </div>
            <button
              onClick={() => logout()}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        )}

        {/* Page Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Fixed Bottom Navigation for Mobile (< lg) */}
      <MobileNav
        currentModule={currentModule}
        onSelectModule={onSelectModule}
      />
    </div>
  );
};
