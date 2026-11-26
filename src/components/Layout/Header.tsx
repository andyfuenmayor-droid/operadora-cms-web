import React from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ModuleId } from '../../types';
import { Calendar, RefreshCw, Bell, LogOut, HelpCircle } from 'lucide-react';
import { formatDate, formatCurrency } from '../../utils/formatters';
import { supabase } from '../../lib/supabase';
import { notificationService } from '../../utils/notificationService';
import { realtimeBroadcast } from '../../utils/realtimeBroadcast';
import { ThemeToggle } from '../Common/ThemeToggle';
import { Logo } from '../Common/Logo';
import { startOnboardingTour } from '../../utils/onboardingTour';

interface HeaderProps {
  currentModule: ModuleId;
  onOpenMobile: () => void;
}

export const Header: React.FC<HeaderProps> = ({ currentModule }) => {
  const { systemCycle, refreshSystemCycle, logout, effectiveUserId } = useAuth();
  const [refreshing, setRefreshing] = React.useState(false);
  const [hasNotificationPerm, setHasNotificationPerm] = React.useState(
    notificationService.getPermissionStatus() === 'granted'
  );

  // Auto-iniciar el tour guiado en la primera visita
  React.useEffect(() => {
    const timer = setTimeout(() => {
      startOnboardingTour(false);
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshSystemCycle();
    setTimeout(() => setRefreshing(false), 500);
  };

  // Listener global de pagos entrantes (Taquilla + Agencias CMS) por WebSocket y Postgres Realtime
  React.useEffect(() => {
    const unsubSocket = realtimeBroadcast.subscribe('NEW_BANK_PAYMENT', (data) => {
      if (!data || Number(data.monto || 0) <= 0 || (!data.id && !data.referencia)) return;
      if (effectiveUserId && data.user_id && data.user_id !== effectiveUserId) return;

      notificationService.showNotification('Nuevo Pago Bancario de Taquilla', {
        body: `Agencia ${data.agencia || 'General'}: ${formatCurrency(Number(data.monto || 0), (data.moneda || 'BS') as any)} (Ref: ${data.referencia || 'N/A'})`,
        soundType: 'new_payment',
        toastType: 'payment',
        tag: `pago_banco_${data.id || data.referencia}`,
      });
    });

    const unsubCashSocket = realtimeBroadcast.subscribe('NEW_CASH_PAYMENT', (data) => {
      if (!data || Number(data.monto || 0) <= 0 || (!data.id && !data.referencia)) return;
      if (effectiveUserId && data.user_id && data.user_id !== effectiveUserId) return;

      notificationService.showNotification('Nueva Entrega de Efectivo / Cobrador', {
        body: `Agencia ${data.agencia || 'General'}: ${formatCurrency(Number(data.monto || 0), (data.moneda || 'BS') as any)}`,
        soundType: 'new_payment',
        toastType: 'cash',
        tag: `pago_efectivo_${data.id || data.referencia}`,
      });
    });

    const unsubAgencySocket = realtimeBroadcast.subscribe('NEW_AGENCY_PAYMENT', (data) => {
      if (!data || Number(data.monto || 0) <= 0 || (!data.id && !data.referencia)) return;
      if (effectiveUserId && data.user_id && data.user_id !== effectiveUserId) return;

      notificationService.showNotification(`Nuevo Pago de Agencia (${data.metodo_pago || 'BANCO'})`, {
        body: `Agencia ${data.agencia || 'General'}: ${formatCurrency(Number(data.monto || 0), (data.moneda || 'BS') as any)} (Ref: ${data.referencia || 'N/A'})`,
        soundType: 'new_payment',
        toastType: data.metodo_pago === 'EFECTIVO' ? 'cash' : 'payment',
        tag: `pago_semana_${data.id || data.referencia}`,
      });
    });

    const unsubPrizeSocket = realtimeBroadcast.subscribe('NEW_PRIZE_PAYMENT', (data) => {
      if (!data || Number(data.monto || 0) <= 0 || (!data.id && !data.referencia)) return;
      if (effectiveUserId && data.user_id && data.user_id !== effectiveUserId) return;

      notificationService.showNotification('Nuevo Pago de Premios de Agencia', {
        body: `Agencia ${data.agencia || 'General'}: ${formatCurrency(Number(data.monto || 0), (data.moneda || 'BS') as any)} (Ref: ${data.referencia || 'N/A'})`,
        soundType: 'new_payment',
        toastType: 'payment',
        tag: `pago_semana_premio_${data.id || data.referencia}`,
      });
    });

    const unsubExpenseSocket = realtimeBroadcast.subscribe('NEW_EXPENSE', (data) => {
      if (!data || Number(data.monto || 0) <= 0 || (!data.id && !data.referencia)) return;
      if (effectiveUserId && data.user_id && data.user_id !== effectiveUserId) return;

      const tbl = data.tabla || 'gastos';
      notificationService.showNotification('Nuevo Gasto por Agencia', {
        body: `Agencia ${data.agencia || 'General'}: ${formatCurrency(Number(data.monto || 0), (data.moneda || 'BS') as any)} · ${data.concepto || 'Gasto Operativo'}`,
        soundType: 'new_payment',
        toastType: 'expense',
        tag: `gasto_${tbl}_${data.id || data.referencia || Date.now()}`,
      });
    });

    const channel = supabase
      .channel('cms_global_incoming_payments')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'cda_pagos_bancarios' },
        (payload: any) => {
          const row = payload.new;
          if (!row || !row.id || Number(row.monto || 0) <= 0) return;
          if (effectiveUserId && row.user_id && row.user_id !== effectiveUserId) return;

          if (!row.confirmado && !row.rechazado) {
            notificationService.showNotification('Nuevo Pago Bancario de Taquilla', {
              body: `Agencia ${row.agencia || 'General'}: ${formatCurrency(Number(row.monto || 0), (row.moneda || 'BS') as any)} (Ref: ${row.referencia || 'N/A'})`,
              soundType: 'new_payment',
              toastType: 'payment',
              tag: `pago_banco_${row.id || row.referencia}`,
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'cda_pagos_efectivo' },
        (payload: any) => {
          const row = payload.new;
          if (!row || !row.id || Number(row.monto || 0) <= 0) return;
          if (effectiveUserId && row.user_id && row.user_id !== effectiveUserId) return;

          if (!row.confirmado && !row.rechazado) {
            notificationService.showNotification('Nueva Entrega de Efectivo / Cobrador', {
              body: `Agencia ${row.agencia || 'General'}: ${formatCurrency(Number(row.monto || 0), (row.moneda || 'BS') as any)}`,
              soundType: 'new_payment',
              toastType: 'cash',
              tag: `pago_efectivo_${row.id || row.referencia}`,
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'pagos_semana' },
        (payload: any) => {
          const row = payload.new;
          if (!row || !row.id || Number(row.monto || 0) <= 0) return;
          if (effectiveUserId && row.user_id && row.user_id !== effectiveUserId) return;

          if (!row.confirmado && !row.rechazado) {
            notificationService.showNotification(`Nuevo Pago de Agencia (${row.metodo_pago || 'BANCO'})`, {
              body: `Agencia ${row.agencia || 'General'}: ${formatCurrency(Number(row.monto || 0), (row.moneda || 'BS') as any)} (Ref: ${row.referencia || 'N/A'})`,
              soundType: 'new_payment',
              toastType: row.metodo_pago === 'EFECTIVO' ? 'cash' : 'payment',
              tag: `pago_semana_${row.id || row.referencia}`,
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'pagos_semana_premios' },
        (payload: any) => {
          const row = payload.new;
          if (!row || !row.id || Number(row.monto || 0) <= 0) return;
          if (effectiveUserId && row.user_id && row.user_id !== effectiveUserId) return;

          if (!row.confirmado && !row.rechazado) {
            notificationService.showNotification('Nuevo Pago de Premios de Agencia', {
              body: `Agencia ${row.agencia || 'General'}: ${formatCurrency(Number(row.monto || 0), (row.moneda || 'BS') as any)} (Ref: ${row.referencia || 'N/A'})`,
              soundType: 'new_payment',
              toastType: 'payment',
              tag: `pago_semana_premio_${row.id || row.referencia}`,
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'cda_gastos_diarios' },
        (payload: any) => {
          const row = payload.new;
          if (!row || !row.id || Number(row.monto || 0) <= 0) return;
          if (effectiveUserId && row.user_id && row.user_id !== effectiveUserId) return;

          if (!row.confirmado && !row.rechazado) {
            notificationService.showNotification('Nuevo Gasto Diario de Agencia', {
              body: `Agencia ${row.agencia || 'General'}: ${formatCurrency(Number(row.monto || 0), (row.moneda || 'BS') as any)} · ${row.concepto || row.descripcion || 'Gasto'}`,
              soundType: 'new_payment',
              toastType: 'expense',
              tag: `gasto_cda_gastos_diarios_${row.id}`,
            });
          }
        }
      )
      .subscribe();

    return () => {
      unsubSocket();
      unsubCashSocket();
      unsubAgencySocket();
      unsubPrizeSocket();
      unsubExpenseSocket();
      supabase.removeChannel(channel);
    };
  }, [effectiveUserId]);

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 transition-colors">
      {/* Left: Mobile Logo + Module Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="lg:hidden shrink-0">
          <Logo className="h-7 w-auto" />
        </div>
        <h1 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-zinc-50 tracking-tight truncate">
          {currentModule}
        </h1>
      </div>

      {/* Right: Alerts + Cycle Pill + Tour + ThemeToggle + Mobile Logout */}
      <div className="flex items-center gap-2 shrink-0">
        {systemCycle && (
          <div className="hidden md:flex items-center gap-2 bg-slate-50 dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 px-3 py-1.5 rounded-lg text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400 shrink-0" strokeWidth={1.75} />
            <span className="font-semibold text-slate-800 dark:text-zinc-200">
              Semana {systemCycle.semana}
            </span>
            <span className="text-slate-500 dark:text-zinc-400 font-mono tabular-nums text-[11px]">
              {formatDate(systemCycle.desde)} - {formatDate(systemCycle.hasta)}
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              className="ml-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
              title="Actualizar ciclo"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin text-indigo-600' : ''}`} strokeWidth={1.75} />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={async () => {
            const granted = await notificationService.requestPermission();
            setHasNotificationPerm(granted);
            await notificationService.testAlerts();
          }}
          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs ${
            hasNotificationPerm
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400'
              : 'bg-white hover:bg-slate-50 border-slate-200/80 text-slate-600 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:border-white/10 dark:text-zinc-300'
          }`}
          title="Probar sonido y alertas visuales"
        >
          <Bell className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span className="hidden xl:inline">{hasNotificationPerm ? 'Alertas ON' : 'Alertas'}</span>
        </button>

        <button
          id="header-tour-btn"
          type="button"
          onClick={() => startOnboardingTour(true)}
          className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
          title="Ver Demo interactivo de cada módulo"
        >
          <HelpCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span className="hidden sm:inline">Tour Demo</span>
        </button>

        <ThemeToggle />

        <button
          type="button"
          onClick={logout}
          title="Cerrar Sesión"
          className="lg:hidden p-2 rounded-lg bg-white hover:bg-rose-50 dark:bg-zinc-900 dark:hover:bg-rose-500/10 text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 border border-slate-200/80 dark:border-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
};
