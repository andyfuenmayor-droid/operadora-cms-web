import React, { useEffect, useState, useRef } from 'react';
import {
  notificationService,
  type InAppToastPayload,
} from '../../utils/notificationService';
import {
  CheckCircle2,
  AlertTriangle,
  X,
  Bell,
  DollarSign,
  Landmark,
  Receipt,
} from 'lucide-react';

interface ToastItem extends InAppToastPayload {
  progress: number;
}

const stripEmojis = (text?: string) =>
  (text || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|\uFE0F/gu, '').trim();

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const isPausedRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    const unsubscribe = notificationService.onToast((newToast) => {
      setToasts((prev) => {
        const exists = prev.some((t) => t.id === newToast.id);
        if (exists) return prev;
        return [{ ...newToast, progress: 100 }, ...prev.slice(0, 4)];
      });
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;

    const interval = setInterval(() => {
      setToasts((prev) =>
        prev
          .map((t) => {
            if (isPausedRef.current[t.id]) return t;
            return { ...t, progress: t.progress - 1.5 };
          })
          .filter((t) => t.progress > 0)
      );
    }, 100);

    return () => clearInterval(interval);
  }, [toasts.length]);

  const handleDismiss = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  if (toasts.length === 0) return null;

  return (
    <aside
      aria-label="Notificaciones del sistema"
      className="fixed top-4 right-4 z-[99999] pointer-events-none flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] sm:w-96 select-none"
    >
      {toasts.map((toast) => {
        const isPayment = toast.type === 'payment';
        const isCash = toast.type === 'cash';
        const isExpense = toast.type === 'expense';
        const isSuccess = toast.type === 'success';
        const isWarning = toast.type === 'warning';

        let accent = {
          badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
          badgeText: 'NOTIFICACIÓN',
          bar: 'bg-indigo-600 dark:bg-indigo-500',
          iconWrap: 'bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-400 dark:border-indigo-500/30',
          icon: <Bell className="w-4 h-4" strokeWidth={1.75} />,
        };

        if (isPayment) {
          accent = {
            badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
            badgeText: 'NUEVO PAGO EN VIVO',
            bar: 'bg-emerald-600 dark:bg-emerald-500',
            iconWrap: 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
            icon: <Landmark className="w-4 h-4" strokeWidth={1.75} />,
          };
        } else if (isCash) {
          accent = {
            badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10',
            badgeText: 'ENTREGA DE EFECTIVO',
            bar: 'bg-indigo-600 dark:bg-indigo-500',
            iconWrap: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10',
            icon: <DollarSign className="w-4 h-4" strokeWidth={1.75} />,
          };
        } else if (isExpense) {
          accent = {
            badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10',
            badgeText: 'GASTO POR AGENCIA',
            bar: 'bg-slate-600 dark:bg-zinc-400',
            iconWrap: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10',
            icon: <Receipt className="w-4 h-4" strokeWidth={1.75} />,
          };
        } else if (isSuccess) {
          accent = {
            badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
            badgeText: 'CONFIRMADO',
            bar: 'bg-emerald-600 dark:bg-emerald-500',
            iconWrap: 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
            icon: <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />,
          };
        } else if (isWarning) {
          accent = {
            badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
            badgeText: 'RECHAZADO / ALERTA',
            bar: 'bg-rose-600 dark:bg-rose-500',
            iconWrap: 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30',
            icon: <AlertTriangle className="w-4 h-4" strokeWidth={1.75} />,
          };
        }

        return (
          <div
            key={toast.id}
            onMouseEnter={() => {
              isPausedRef.current[toast.id] = true;
            }}
            onMouseLeave={() => {
              isPausedRef.current[toast.id] = false;
            }}
            className="pointer-events-auto bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-xl p-3.5 sm:p-4 text-slate-900 dark:text-zinc-50 shadow-lg shadow-slate-950/10 dark:shadow-black/50 transition-all relative overflow-hidden flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 rounded-lg border flex items-center justify-center ${accent.iconWrap}`}>
                  {accent.icon}
                </div>
                <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border ${accent.badge}`}>
                  {accent.badgeText}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400 dark:text-zinc-500 font-mono">Ahora</span>
                <button
                  type="button"
                  onClick={() => handleDismiss(toast.id)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-50 transition-colors cursor-pointer"
                  title="Cerrar"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <div className="pr-1">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-50 leading-snug">
                {stripEmojis(toast.title)}
              </h4>
              {toast.body && (
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed line-clamp-2">
                  {stripEmojis(toast.body)}
                </p>
              )}
            </div>

            <div className="w-full h-1 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden mt-0.5">
              <div
                className={`h-full transition-all duration-100 ease-linear rounded-full ${accent.bar}`}
                style={{ width: `${Math.max(0, Math.min(100, toast.progress))}%` }}
              />
            </div>
          </div>
        );
      })}
    </aside>
  );
};
