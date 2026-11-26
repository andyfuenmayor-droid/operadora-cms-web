import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ModuleId } from '../../types';
import { HIDDEN_MENU_MODULES, moduleIconMap } from './Sidebar';
import {
  Home,
  CheckSquare,
  Wallet,
  Lock,
  Grid,
  X,
  Layers,
  LogOut,
  Building2,
} from 'lucide-react';

interface MobileNavProps {
  currentModule: ModuleId;
  onSelectModule: (mod: ModuleId) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({ currentModule, onSelectModule }) => {
  const { allowedModules, profile, user, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const visibleModules = allowedModules.filter((m) => !HIDDEN_MENU_MODULES.has(m));

  const primaryTabs: { id: ModuleId; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[] = (
    [
      { id: 'Inicio' as ModuleId, label: 'Inicio', icon: Home },
      { id: 'Confirmaciones' as ModuleId, label: 'Pizarra', icon: CheckSquare },
      { id: 'Saldo Agencias' as ModuleId, label: 'Saldos', icon: Wallet },
      { id: 'Cierre ' as ModuleId, label: 'Cierre', icon: Lock },
    ] as { id: ModuleId; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[]
  ).filter((item) => visibleModules.includes(item.id));

  const handleSelect = (modId: ModuleId) => {
    onSelectModule(modId);
    setDrawerOpen(false);
  };

  return (
    <>
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md border-t border-slate-200/80 dark:border-white/10 px-2 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-center justify-around h-16 max-w-md mx-auto">
          {primaryTabs.map((item) => {
            const Icon = item.icon;
            const active = currentModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2 : 1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${
              drawerOpen || !primaryTabs.some((t) => t.id === currentModule)
                ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Grid className="w-5 h-5" strokeWidth={1.75} />
            <span>Módulos</span>
          </button>
        </div>
      </nav>

      {/* Mobile Bottom Sheet with All Preserved 22 Modules */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-xs animate-fadeIn">
          <div className="absolute inset-0" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 w-full bg-white dark:bg-zinc-950 border-t border-slate-200/80 dark:border-white/10 rounded-t-2xl max-h-[82vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700" />
            </div>

            <div className="px-5 py-3 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300">
                  <Building2 className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-zinc-50 truncate">
                    {(profile?.nombre_banca || profile?.banca || 'Control Maestro').toUpperCase()}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                    {user?.email}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-2">
              {visibleModules.map((modId) => {
                const IconComp = moduleIconMap[modId] || Layers;
                const isActive = currentModule === modId;
                return (
                  <button
                    key={modId}
                    type="button"
                    onClick={() => handleSelect(modId)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-left border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                        : 'bg-slate-50/80 dark:bg-zinc-900 border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-zinc-300'
                    }`}
                  >
                    <IconComp className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{modId}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-zinc-900/50">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  logout();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.75} />
                <span>Cerrar Sesión</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
