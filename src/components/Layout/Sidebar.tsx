import React from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ModuleId } from '../../types';
import { normalizarNombrePlan } from '../../utils/formatters';
import { Logo } from '../Common/Logo';
import {
  Home,
  CheckSquare,
  Layers,
  Coins,
  Landmark,
  Store,
  Bike,
  CloudUpload,
  CircleDollarSign,
  Receipt,
  Wallet,
  TrendingUp,
  FileText,
  Handshake,
  BarChart3,
  ClipboardList,
  Archive,
  SlidersHorizontal,
  Calculator,
  Lock,
  Settings,
  Users,
  Building2,
  Mail,
  ShieldCheck,
  LogOut,
} from 'lucide-react';

interface SidebarProps {
  currentModule: ModuleId;
  onSelectModule: (mod: ModuleId) => void;
  mobileOpen?: boolean;
  onCloseMobile: () => void;
}

export const HIDDEN_MENU_MODULES = new Set<string>([
  'Venta Operadora',
  'Cierre Operadora',
  'Rep. Confirmaciones',
  'Pagos a Operador',
  'Reporte Operadora',
]);

export const moduleIconMap: Record<ModuleId, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  Inicio: Home,
  Confirmaciones: CheckSquare,
  Confirmados: ClipboardList,
  'Rep. Confirmaciones': ClipboardList,
  'Pizarra Confirmaciones': CheckSquare,
  Sistemas: Layers,
  Monedas: Coins,
  'Cuentas Bancarias': Landmark,
  Agencias: Store,
  Grupos: Handshake,
  Cobradores: Bike,
  'Cargar Ventas': CloudUpload,
  'Pagos Agencias': CircleDollarSign,
  'Gastos Agencias': Receipt,
  'Gastos por Agencia': Receipt,
  'Saldo Agencias': Wallet,
  'Venta Real': TrendingUp,
  'Pagos a Proveedores': Handshake,
  'Pagos a Operador': Handshake,
  'Venta Operadora': BarChart3,
  'Reporte Proveedores': FileText,
  'Reporte Operadora': FileText,
  'Cierre Operadora': Archive,
  'Config. Proveedores': SlidersHorizontal,
  'Gastos Administrativos': Calculator,
  'Cierre ': Lock,
  Auditoría: ShieldCheck,
  Ajustes: Settings,
  Usuarios: Users,
};

export const getModuleDomId = (modId: string) =>
  `menu-${modId
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;

export const Sidebar: React.FC<SidebarProps> = ({
  currentModule,
  onSelectModule,
  onCloseMobile,
}) => {
  const { user, profile, allowedModules, logout } = useAuth();

  const bancaNombre = (profile?.nombre_banca || profile?.banca || 'BANCA Y OPERADORA').toUpperCase();
  const planRaw = normalizarNombrePlan(profile?.plan || user?.plan);
  const planDisplay =
    planRaw === 'basico'
      ? 'Plan Básico'
      : planRaw === 'profesional'
      ? 'Plan Profesional'
      : 'Plan Elite';

  return (
    <aside
      aria-label="Navegación principal"
      className="hidden lg:flex fixed top-0 bottom-0 left-0 z-40 w-60 bg-white dark:bg-zinc-950 border-r border-slate-200/80 dark:border-white/10 flex-col justify-between transition-colors"
    >
      {/* Top: Brand + Subscriber Card */}
      <div className="p-4 border-b border-slate-200/80 dark:border-white/10 space-y-3.5 shrink-0">
        <div className="flex items-center px-1">
          <Logo className="h-8 w-auto" />
        </div>

        <div
          id="sidebar-subscriber-card"
          className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 space-y-2"
        >
          <div className="flex items-start gap-2">
            <div className="p-1.5 rounded-lg bg-white dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 border border-slate-200/80 dark:border-white/10 shrink-0">
              <Building2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-zinc-50 leading-snug tracking-tight break-words">
                {bancaNombre}
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/20 text-[10px] font-semibold uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {planDisplay}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400 font-mono truncate pt-1.5 border-t border-slate-200/70 dark:border-white/10">
            <Mail className="w-3 h-3 text-slate-400 dark:text-zinc-500 shrink-0" strokeWidth={1.5} />
            <span className="truncate">{user?.email}</span>
          </div>
        </div>
      </div>

      {/* Middle: 22 Menus in Exact Preserved Order */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
        {allowedModules
          .filter((modId) => !HIDDEN_MENU_MODULES.has(modId))
          .map((modId) => {
            const IconComp = moduleIconMap[modId] || Layers;
            const isActive = currentModule === modId;
            const buttonDomId = getModuleDomId(modId);

            return (
              <button
                key={modId}
                id={buttonDomId}
                type="button"
                onClick={() => {
                  onSelectModule(modId);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                  isActive
                    ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
                }`}
              >
                <IconComp
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-400 dark:text-zinc-500'
                  }`}
                  strokeWidth={1.75}
                />
                <span className="truncate">{modId}</span>
              </button>
            );
          })}
      </nav>

      {/* Bottom: Compact User & Logout */}
      <div className="p-3 border-t border-slate-200/80 dark:border-white/10 shrink-0">
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
        >
          <span className="truncate">{user?.nombre || user?.email || 'Cerrar Sesión'}</span>
          <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
        </button>
      </div>
    </aside>
  );
};
