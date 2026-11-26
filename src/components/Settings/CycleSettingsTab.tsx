import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Calendar, Save, CheckCircle2, AlertCircle, RefreshCw, Layers, Clock, Sun, Moon, Palette, Sparkles } from 'lucide-react';
import confetti from 'canvas-confetti';
import { UI_LOCK } from '../../styles/uiDesignLock';

export const CycleSettingsTab: React.FC = () => {
  const { effectiveUserId, systemCycle, refreshSystemCycle } = useAuth();
  const { setTheme, isLight, resetToAutoTheme, isManualTheme } = useTheme();
  const [fechaDesde, setFechaDesde] = useState(systemCycle.desde);
  const [fechaHasta, setFechaHasta] = useState(systemCycle.hasta);
  const [tipoCierre, setTipoCierre] = useState<'SEMANAL' | 'DIARIO'>(systemCycle.tipo);
  const [semanaNo, setSemanaNo] = useState(systemCycle.semana);

  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setFechaDesde(systemCycle.desde);
    setFechaHasta(systemCycle.hasta);
    setTipoCierre(systemCycle.tipo);
    setSemanaNo(systemCycle.semana);
  }, [systemCycle]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId) return;

    if (!fechaDesde || !fechaHasta || !semanaNo.trim()) {
      setMessage({ type: 'error', text: 'Todos los campos del ciclo operativo son obligatorios.' });
      return;
    }

    if (fechaDesde > fechaHasta) {
      setMessage({ type: 'error', text: 'La fecha de inicio no puede ser posterior a la fecha de fin.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      // Clean existing configs for this user
      await supabase
        .from('config_sistema')
        .delete()
        .eq('user_id', effectiveUserId);

      // Insert fresh configs
      const records = [
        { user_id: effectiveUserId, parametro: 'fecha_desde', valor: fechaDesde },
        { user_id: effectiveUserId, parametro: 'fecha_hasta', valor: fechaHasta },
        { user_id: effectiveUserId, parametro: 'tipo_cierre', valor: tipoCierre.toUpperCase() },
        { user_id: effectiveUserId, parametro: 'semana_no', valor: semanaNo.trim() },
      ];

      const { error } = await supabase
        .from('config_sistema')
        .insert(records);

      if (error) throw error;

      await refreshSystemCycle();

      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.7 },
      });

      setMessage({ type: 'success', text: '¡Ciclo de trabajo guardado y sincronizado exitosamente!' });
    } catch (err: any) {
      console.error('Error saving cycle:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al guardar la configuración del ciclo.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Calendar className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>Configuración de Ciclo Operativo</h2>
            <p className={UI_LOCK.headerSubtitle}>
              Define las fechas maestras y la numeración de semana para consolidación de saldos y cierres.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/20 px-3 py-2 rounded-lg shrink-0 self-start sm:self-auto">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <div className="text-left">
            <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold uppercase tracking-wider">Ciclo Activo</div>
            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-50 font-mono">
              Semana {systemCycle.semana} ({systemCycle.tipo})
            </div>
          </div>
        </div>
      </div>

      {/* Main Form Card */}
      <div className={UI_LOCK.formContainer}>
        {message && (
          <div className={message.type === 'success' ? UI_LOCK.successBanner : UI_LOCK.errorBanner}>
            {message.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
            )}
            <span className="text-xs font-medium">{message.text}</span>
          </div>
        )}

        <form id="tour-ajustes-ciclo" onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                <span>Modalidad de Cierre</span>
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-zinc-950 rounded-lg border border-slate-200/80 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setTipoCierre('SEMANAL')}
                  className={`py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    tipoCierre === 'SEMANAL'
                      ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  Semanal
                </button>
                <button
                  type="button"
                  onClick={() => setTipoCierre('DIARIO')}
                  className={`py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    tipoCierre === 'DIARIO'
                      ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  Diario
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                <span>Identificador / Semana No.</span>
              </label>
              <input
                type="text"
                value={semanaNo}
                onChange={(e) => setSemanaNo(e.target.value)}
                placeholder="Ej. 12, 12-A, D-24"
                className={`${UI_LOCK.input} font-mono`}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                <span>Fecha Inicio de Ciclo</span>
              </label>
              <input
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className={`${UI_LOCK.input} font-mono`}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                <span>Fecha Cierre de Ciclo</span>
              </label>
              <input
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                className={`${UI_LOCK.input} font-mono`}
              />
            </div>
          </div>

          <div id="tour-ajustes-apariencia" className="pt-4 border-t border-slate-200/80 dark:border-white/10 space-y-3">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
              <span>Apariencia y Tema Visual</span>
            </label>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Por defecto el sistema usa Modo Claro Bancario (`#F5F7FA`). Puedes alternar manualmente a Modo Oscuro Ejecutivo en cualquier momento.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div
                onClick={resetToAutoTheme}
                className={`p-3.5 rounded-xl border cursor-pointer transition-colors flex flex-col justify-between ${
                  !isManualTheme
                    ? 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-300 dark:border-indigo-500/40'
                    : 'bg-slate-50 dark:bg-zinc-950 border-slate-200/80 dark:border-white/10 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-indigo-600 dark:text-indigo-400">
                    <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-50">Por Defecto</h4>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Claro Bancario</p>
                  </div>
                </div>
                {!isManualTheme && (
                  <div className="mt-2.5 text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                    Activo actualmente
                  </div>
                )}
              </div>

              <div
                onClick={() => setTheme('dark')}
                className={`p-3.5 rounded-xl border cursor-pointer transition-colors flex flex-col justify-between ${
                  isManualTheme && !isLight
                    ? 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-300 dark:border-indigo-500/40'
                    : 'bg-slate-50 dark:bg-zinc-950 border-slate-200/80 dark:border-white/10 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-zinc-300">
                    <Moon className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-50">Modo Oscuro</h4>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Ejecutivo (`zinc-950`)</p>
                  </div>
                </div>
                {isManualTheme && !isLight && (
                  <div className="mt-2.5 text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                    Fijado manualmente
                  </div>
                )}
              </div>

              <div
                onClick={() => setTheme('light')}
                className={`p-3.5 rounded-xl border cursor-pointer transition-colors flex flex-col justify-between ${
                  isManualTheme && isLight
                    ? 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-300 dark:border-indigo-500/40'
                    : 'bg-slate-50 dark:bg-zinc-950 border-slate-200/80 dark:border-white/10 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-zinc-300">
                    <Sun className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-50">Modo Claro</h4>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Bancario (`#F5F7FA`)</p>
                  </div>
                </div>
                {isManualTheme && isLight && (
                  <div className="mt-2.5 text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                    Fijado manualmente
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200/80 dark:border-white/10 flex justify-end">
            <button
              id="tour-ajustes-btn"
              type="submit"
              disabled={isSaving}
              className={`${UI_LOCK.buttonPrimary} w-full sm:w-auto`}
            >
              <Save className={`w-4 h-4 ${isSaving ? 'animate-spin' : ''}`} strokeWidth={1.75} />
              <span>{isSaving ? 'Guardando...' : 'Guardar Ciclo Operativo'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

