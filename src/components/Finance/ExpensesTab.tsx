import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, normalizarMoneda, cleanReference } from '../../utils/formatters';
import type { Agency, Currency } from '../../types';
import { loadCurrencies, type CurrencyConfig } from '../../utils/currencies';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { notificationService } from '../../utils/notificationService';
import { realtimeBroadcast } from '../../utils/realtimeBroadcast';
import {
  Banknote,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  Filter,
  DollarSign,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Zap,
  History,
  Target,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { logAuditEvent } from '../../utils/auditLogger';

interface ExpenseItem {
  id: number;
  tabla: string;
  agencia: string;
  moneda: string;
  monto: number;
  concepto: string;
  referencia: string;
  confirmado: boolean;
  fecha: string;
}

export const ExpensesTab: React.FC = () => {
  const { effectiveUserId, systemCycle, user } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyConfig[]>([]);

  // Filters
  const [filterPeriod, setFilterPeriod] = useState<'ciclo' | 'todos'>('ciclo');
  const [filterAgency, setFilterAgency] = useState('Todas');
  const [filterCurrency, setFilterCurrency] = useState('Todas');
  const [searchQuery, setSearchQuery] = useState('');

  // Form State
  const [formAgencia, setFormAgencia] = useState('');
  const [formMoneda, setFormMoneda] = useState('BS');
  const [formMonto, setFormMonto] = useState('');
  const [formConcepto, setFormConcepto] = useState('');
  const [formReferencia, setFormReferencia] = useState('');
  const [formFecha, setFormFecha] = useState(systemCycle.hasta || '');
  const [formConfirmDirecta, setFormConfirmDirecta] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Selected agency object
  const selectedAgencyObj = useMemo(() => {
    return agencies.find(
      (a) => String(a?.nombre_agencia || '').trim().toUpperCase() === String(formAgencia || '').trim().toUpperCase()
    );
  }, [agencies, formAgencia]);

  // Available currencies for selected agency
  const availableAgencyCurrencies = useMemo(() => {
    const activeCodes = currencies.length > 0 ? currencies.map((c) => c.codigo) : ['BS', 'USD', 'COP'];
    if (!selectedAgencyObj) return activeCodes;
    const raw = String(selectedAgencyObj.monedas || '').toUpperCase();
    const parts = raw
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)
      .filter((m) => activeCodes.includes(m));
    if (parts.length === 0 || parts.includes('TODAS')) {
      return activeCodes;
    }
    return parts;
  }, [selectedAgencyObj, currencies]);

  // Ensure formMoneda matches available currencies of the selected agency
  useEffect(() => {
    if (availableAgencyCurrencies.length > 0 && !availableAgencyCurrencies.includes(formMoneda)) {
      setFormMoneda(availableAgencyCurrencies[0]);
    }
  }, [availableAgencyCurrencies, formMoneda]);

  // Update default form date when systemCycle changes
  useEffect(() => {
    if (systemCycle.hasta && !formFecha) {
      setFormFecha(systemCycle.hasta);
    }
  }, [systemCycle.hasta, formFecha]);

  const loadData = async () => {
    if (!effectiveUserId) return;
    setIsLoading(true);
    setMessage(null);

    try {
      const [gRes, gdRes, agRes, loadedCurrs] = await Promise.all([
        supabase.from('gastos').select('*').eq('user_id', effectiveUserId).order('id', { ascending: false }),
        supabase.from('cda_gastos_diarios').select('*').eq('user_id', effectiveUserId).order('id', { ascending: false }),
        supabase.from('agencias').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        loadCurrencies(effectiveUserId),
      ]);

      const loadedAgencies = agRes.data || [];
      setAgencies(loadedAgencies);
      setCurrencies(loadedCurrs || []);

      const list: ExpenseItem[] = [];

      (gRes.data || []).forEach((r: any) => {
        let rawConcepto = String(r.concepto || r.descripcion || 'Gasto Operativo').trim();
        let refStr = 'N/A';
        const matchRef = rawConcepto.match(/\[REF:\s*([^\]]+)\]/i);
        if (matchRef) {
          refStr = matchRef[1].trim();
          rawConcepto = rawConcepto.replace(/\[REF:\s*[^\]]+\]/i, '').trim();
        }

        list.push({
          id: r.id,
          tabla: 'gastos',
          agencia: String(r.agencia || r.nombre_agency || '').trim().toUpperCase(),
          moneda: normalizarMoneda(r.moneda),
          monto: Number(r.monto || 0),
          concepto: rawConcepto,
          referencia: refStr,
          confirmado: Boolean(r.confirmado),
          fecha: String(r.fecha || r.created_at || ''),
        });
      });

      (gdRes.data || []).forEach((r: any) => {
        let rawConcepto = String(r.concepto || r.descripcion || 'Gasto Taquilla').trim();
        let refStr = 'N/A';
        const matchRef = rawConcepto.match(/\[REF:\s*([^\]]+)\]/i);
        if (matchRef) {
          refStr = matchRef[1].trim();
          rawConcepto = rawConcepto.replace(/\[REF:\s*[^\]]+\]/i, '').trim();
        }

        list.push({
          id: r.id,
          tabla: 'cda_gastos_diarios',
          agencia: String(r.agencia || r.nombre_agency || '').trim().toUpperCase(),
          moneda: normalizarMoneda(r.moneda),
          monto: Number(r.monto || 0),
          concepto: rawConcepto,
          referencia: refStr,
          confirmado: Boolean(r.confirmado),
          fecha: String(r.fecha || r.created_at || ''),
        });
      });

      setExpenses(list);
    } catch (err: any) {
      console.error('Error loading expenses:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al cargar gastos.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [effectiveUserId, systemCycle?.desde, systemCycle?.hasta, systemCycle?.semana]);

  const activeCurrenciesList = useMemo(() => {
    if (currencies && currencies.length > 0) {
      return currencies.map((c) => (c.codigo || '').trim().toUpperCase()).filter(Boolean);
    }
    return ['BS', 'USD', 'COP'];
  }, [currencies]);

  // Expenses totals by currency (scoped to current view filter)
  const currencyTotals = useMemo(() => {
    const totals: Record<string, { total: number; pend: number }> = {};
    activeCurrenciesList.forEach((c) => {
      totals[c] = { total: 0, pend: 0 };
    });

    const targetList = expenses.filter((e) => {
      if (filterPeriod === 'ciclo' && e.tabla === 'cda_gastos_diarios') {
        const fStr = e.fecha.slice(0, 10);
        return (!systemCycle.desde || fStr >= systemCycle.desde) && (!systemCycle.hasta || fStr <= systemCycle.hasta);
      }
      return true;
    });

    targetList.forEach((e) => {
      const m = normalizarMoneda(e.moneda);
      if (!totals[m]) {
        totals[m] = { total: 0, pend: 0 };
      }
      if (e.confirmado) {
        totals[m].total += e.monto;
      } else {
        totals[m].pend += e.monto;
      }
    });
    return totals;
  }, [expenses, filterPeriod, systemCycle.desde, systemCycle.hasta, activeCurrenciesList]);

  // Filtered expenses list
  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      // 1. Period filter: default 'ciclo' filters by active operative cycle
      if (filterPeriod === 'ciclo') {
        // 'gastos' table records always belong to the active open cycle
        if (e.tabla === 'cda_gastos_diarios') {
          const fStr = e.fecha.slice(0, 10);
          const enRango = (!systemCycle.desde || fStr >= systemCycle.desde) && (!systemCycle.hasta || fStr <= systemCycle.hasta);
          if (!enRango) return false;
        }
      }

      // 2. Agency filter
      if (filterAgency !== 'Todas' && e.agencia !== filterAgency) return false;

      // 3. Currency filter
      if (filterCurrency !== 'Todas' && e.moneda !== filterCurrency) return false;

      // 4. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          e.agencia.toLowerCase().includes(q) ||
          e.concepto.toLowerCase().includes(q) ||
          e.referencia.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [expenses, filterPeriod, systemCycle.desde, systemCycle.hasta, filterAgency, filterCurrency, searchQuery]);

  // Submit New Expense
  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId) return;

    const montoNum = Number(formMonto);
    if (!formAgencia || montoNum <= 0 || !formConcepto.trim()) {
      setMessage({ type: 'error', text: 'Seleccione una agencia, complete el concepto y un monto mayor a 0.' });
      return;
    }

    setIsProcessing(true);

    try {
      const conceptoFinal = formReferencia.trim()
        ? `${formConcepto.trim().toUpperCase()} [REF: ${formReferencia.trim().toUpperCase()}]`
        : formConcepto.trim().toUpperCase();

      const adminNom = user?.nombre || user?.email?.split('@')[0] || 'ADMIN';

      const payload = {
        user_id: effectiveUserId,
        agencia: formAgencia,
        moneda: formMoneda,
        monto: montoNum,
        concepto: conceptoFinal,
        tipo: 'Agencia',
        confirmado: Boolean(formConfirmDirecta),
        confirmado_por: formConfirmDirecta ? adminNom : null,
        rechazado: false,
        fecha: formFecha || new Date().toISOString().slice(0, 10),
      };

      const { data: insertedData, error } = await supabase
        .from('gastos')
        .insert(payload)
        .select()
        .single();
      if (error) throw error;

      if (formConfirmDirecta) {
        confetti({ particleCount: 35, spread: 50 });
        notificationService.playSound('confirmed');
        setMessage({
          type: 'success',
          text: `✅ Gasto de ${formMoneda} ${montoNum.toLocaleString('es-VE', { minimumFractionDigits: 2 })} registrado y confirmado exitosamente.`,
        });
      } else {
        const notifTitle = '🧾 Nuevo Gasto por Agencia';
        const notifBody = `Agencia ${formAgencia}: ${formatCurrency(montoNum, formMoneda as any)} • ${conceptoFinal}`;

        // 1. Broadcast instantáneo por WebSocket a Confirmaciones
        try {
          await realtimeBroadcast.broadcast('NEW_EXPENSE', {
            id: insertedData?.id,
            tabla: 'gastos',
            agencia: formAgencia,
            monto: montoNum,
            moneda: formMoneda,
            concepto: conceptoFinal,
            referencia: formReferencia.trim().toUpperCase() || 'N/A',
            confirmado: false,
            created_at: payload.fecha,
          });
        } catch (bErr) {
          console.warn('[ExpensesTab] Error broadcasting expense:', bErr);
        }

        // 2. Alerta sonora local y notificación in-app inmediata
        notificationService.showNotification(notifTitle, {
          body: notifBody,
          soundType: 'new_payment',
          toastType: 'expense',
          tag: `gasto_${insertedData?.id || Date.now()}`,
        });

        setMessage({
          type: 'info',
          text: `⏳ Gasto de ${formMoneda} ${montoNum.toLocaleString('es-VE', { minimumFractionDigits: 2 })} registrado como PENDIENTE (enviado a Pizarra de Confirmaciones).`,
        });
      }

      setFormAgencia('');
      setFormMonto('');
      setFormConcepto('');
      setFormReferencia('');
      setFormConfirmDirecta(false);
      await loadData();
    } catch (err: any) {
      console.error('Error inserting expense:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al registrar el gasto.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Delete Expense
  const handleDeleteExpense = async (item: ExpenseItem) => {
    if (!window.confirm(`¿Eliminar este gasto de ${item.moneda} ${item.monto} de ${item.agencia}?`)) return;
    setIsProcessing(true);

    try {
      const { error } = await supabase.from(item.tabla).delete().eq('id', item.id).eq('user_id', effectiveUserId);
      if (error) throw error;

      // Registrar evento inmutable de auditoría con la semana ciclo activa
      try {
        const cleanRef = cleanReference(item.referencia) || item.referencia || 'N/A';
        await logAuditEvent({
          user_id: effectiveUserId,
          usuario: user?.email || user?.nombre || 'ADMIN',
          modulo: 'GASTOS',
          tipo_accion: 'ELIMINAR_GASTO_AGENCIA',
          entidad_afectada: item.agencia,
          monto: Number(item.monto),
          moneda: item.moneda,
          descripcion: `Eliminación de Gasto por ${formatCurrency(item.monto, item.moneda as any)} [Concepto: ${item.concepto}] (Ref: ${cleanRef}, Estado: ${item.confirmado ? 'Confirmado' : 'Pendiente'}) de la agencia ${item.agencia}.`,
          impacto_financiero: item.monto > 500 ? 'ALTO' : 'MEDIO',
          semana_ciclo: String(systemCycle?.semana || ''),
          ciclo_periodo: systemCycle?.desde && systemCycle?.hasta ? `${systemCycle.desde} al ${systemCycle.hasta}` : undefined,
          valor_anterior: {
            id: item.id,
            tabla: item.tabla,
            agencia: item.agencia,
            moneda: item.moneda,
            monto: item.monto,
            concepto: item.concepto,
            referencia: item.referencia,
            confirmado: item.confirmado,
            fecha: item.fecha,
          },
          valor_nuevo: { eliminado: true, fecha_eliminacion: new Date().toISOString() },
        });
      } catch (auditErr) {
        console.warn('Could not register audit event for deleted expense:', auditErr);
      }

      setMessage({ type: 'success', text: 'Gasto eliminado y registrado en la bitácora de auditoría correctamente.' });
      await loadData();
    } catch (err: any) {
      console.error('Error deleting expense:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al eliminar el gasto.' });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={UI_LOCK.headerIconWrap}>
              <Banknote className="w-5 h-5" />
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-50 tracking-tight">
              Gastos por Agencia
            </h2>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/20 font-mono tabular-nums font-semibold">
              {systemCycle.tipo === 'SEMANAL' ? `Semana ${systemCycle.semana}` : `Operación Diaria ${systemCycle.semana}`} ({systemCycle.desde} al {systemCycle.hasta})
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Control y registro de gastos operacionales descontables en el estado de cuenta de cada agencia para el ciclo operativo.
          </p>
        </div>

        <button
          onClick={() => loadData()}
          disabled={isLoading}
          className={UI_LOCK.buttonSecondary + ' text-xs'}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-xl border flex items-center gap-3 text-xs sm:text-sm animate-fade-in ${
            message.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-400'
              : message.type === 'info'
              ? 'bg-slate-50 dark:bg-zinc-900 border-slate-200/80 dark:border-white/10 text-slate-800 dark:text-zinc-200'
              : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-400'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : message.type === 'info' ? (
            <Clock className="w-4 h-4 text-slate-500 dark:text-zinc-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text.replace(/[✅⏳⚠️⚡]/g, '').trim()}</span>
        </div>
      )}

      {/* Totals by Currency — Unified Bar */}
      <div
        className={`bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs grid grid-cols-1 ${
          activeCurrenciesList.length >= 3
            ? 'sm:grid-cols-3'
            : activeCurrenciesList.length === 2
            ? 'sm:grid-cols-2'
            : ''
        } divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-white/10`}
      >
        {activeCurrenciesList.map((curr) => {
          const cData = currencyTotals[curr] || { total: 0, pend: 0 };
          return (
            <div key={curr} className="p-4 sm:p-5 flex flex-col justify-between gap-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Total Gastos ({curr}) {filterPeriod === 'ciclo' ? `• Semana ${systemCycle.semana}` : '• Histórico'}
              </div>
              <div className="text-xl font-bold text-slate-900 dark:text-zinc-50 font-mono tabular-nums tracking-tight">
                {formatCurrency(cData.total, curr as any)}
              </div>
              {cData.pend > 0 && (
                <div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[10px] font-mono tabular-nums font-semibold border border-slate-200/80 dark:border-white/10">
                    <Clock className="w-3 h-3 text-slate-400 dark:text-zinc-400" />
                    {formatCurrency(cData.pend, curr as any)} por confirmar
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Manual Expense Form */}
      <div id="tour-gastos-form" className={UI_LOCK.card + ' p-5 sm:p-6 space-y-4'}>
        <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
          <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          Registrar Gasto por Agencia
        </h3>

        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Agencia *</label>
              <select
                value={formAgencia}
                onChange={(e) => setFormAgencia(e.target.value)}
                required
                className={UI_LOCK.select}
              >
                <option value="">-- Seleccione una Agencia --</option>
                {agencies.map((a) => (
                  <option key={a.id} value={a.nombre_agencia}>
                    {a.nombre_agencia}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Moneda *</label>
              <select
                value={formMoneda}
                onChange={(e) => setFormMoneda(e.target.value)}
                required
                className={UI_LOCK.select}
              >
                {availableAgencyCurrencies.map((m) => (
                  <option key={m} value={m}>
                    {m === 'BS' ? 'BS (Bolívares)' : m === 'USD' ? 'USD (Dólares)' : m === 'COP' ? 'COP (Pesos)' : m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Monto *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={formMonto}
                onChange={(e) => setFormMonto(e.target.value)}
                className={UI_LOCK.input + ' font-mono tabular-nums'}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Fecha</label>
              <input
                type="date"
                value={formFecha}
                onChange={(e) => setFormFecha(e.target.value)}
                className={UI_LOCK.input + ' font-mono'}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Concepto / Descripción *</label>
              <input
                type="text"
                required
                placeholder="Ej: Pago de internet, papelería, mantenimiento..."
                value={formConcepto}
                onChange={(e) => setFormConcepto(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Referencia / Comprobante</label>
              <input
                type="text"
                placeholder="Ej: FACTURA 4920"
                value={formReferencia}
                onChange={(e) => setFormReferencia(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>
          </div>

          {/* Direct Confirmation Checkbox */}
          <div className="flex items-center gap-2.5 pt-1">
            <input
              type="checkbox"
              id="gasto_conf_directa"
              checked={formConfirmDirecta}
              onChange={(e) => setFormConfirmDirecta(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-white/20 text-indigo-600 focus:ring-indigo-600 bg-white dark:bg-zinc-950 cursor-pointer"
            />
            <label htmlFor="gasto_conf_directa" className="text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Confirmar de inmediato (omitir Pizarra de Confirmaciones)</span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isProcessing}
              className={UI_LOCK.buttonPrimary + ' text-xs'}
            >
              <Plus className="w-4 h-4" />
              {isProcessing ? 'Guardando...' : 'Registrar Gasto por Agencia'}
            </button>
          </div>
        </form>
      </div>

      {/* Expenses Table */}
      <div id="tour-gastos-table" className={UI_LOCK.tableContainer}>
        <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-50 uppercase tracking-wider">
                Gastos Registrados por Agencia ({filteredExpenses.length})
              </h4>
              <span className="text-xs text-slate-400 dark:text-zinc-500 font-mono">
                {filterPeriod === 'ciclo' ? `(Semana ${systemCycle.semana})` : `(Histórico)`}
              </span>
            </div>

            {/* Period Selector: Ciclo Actual vs Histórico */}
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-zinc-950 p-1 border border-slate-200/80 dark:border-white/10 text-xs font-semibold self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setFilterPeriod('ciclo')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  filterPeriod === 'ciclo'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Ciclo Actual (Semana {systemCycle.semana})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterPeriod('todos')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  filterPeriod === 'todos'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Histórico Completo ({expenses.length})</span>
              </button>
            </div>
          </div>

          {/* Search and Dropdown Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
              <input
                type="text"
                placeholder="Buscar por concepto o referencia..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={UI_LOCK.input + ' pl-8 text-xs'}
              />
            </div>

            <select
              value={filterAgency}
              onChange={(e) => setFilterAgency(e.target.value)}
              className={UI_LOCK.select}
            >
              <option value="Todas">Todas las Agencias</option>
              {agencies.map((a) => (
                <option key={a.id} value={a.nombre_agencia}>
                  {a.nombre_agencia}
                </option>
              ))}
            </select>

            <select
              value={filterCurrency}
              onChange={(e) => setFilterCurrency(e.target.value)}
              className={UI_LOCK.select}
            >
              <option value="Todas">Todas las Monedas</option>
              {activeCurrenciesList.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filteredExpenses.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Banknote className="w-8 h-8 text-slate-400 dark:text-zinc-500 mx-auto" strokeWidth={1.5} />
              <p className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
                {filterPeriod === 'ciclo'
                  ? `No hay gastos registrados en el ciclo operativo actual (Semana ${systemCycle.semana}: ${systemCycle.desde} al ${systemCycle.hasta}).`
                  : 'No se encontraron gastos con los filtros seleccionados.'}
              </p>
              {filterPeriod === 'ciclo' && expenses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterPeriod('todos')}
                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline pt-1 inline-block cursor-pointer font-medium"
                >
                  Ver los {expenses.length} gastos del historial anterior
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className={UI_LOCK.tableThead}>
                <tr>
                  <th className="py-3.5 px-4">Agencia</th>
                  <th className="py-3.5 px-4">Concepto</th>
                  <th className="py-3.5 px-4">Referencia</th>
                  <th className="py-3.5 px-4 text-right">Monto</th>
                  <th className="py-3.5 px-4 text-center">Estado</th>
                  <th className="py-3.5 px-4">Fecha</th>
                  <th className="py-3.5 px-4 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 font-mono tabular-nums">
                {filteredExpenses.map((ex) => (
                  <tr key={`${ex.tabla}_${ex.id}`} className={UI_LOCK.tableTr}>
                    <td className="py-3.5 px-4 font-sans font-bold text-slate-900 dark:text-zinc-50">{ex.agencia}</td>
                    <td className="py-3.5 px-4 font-sans text-slate-700 dark:text-zinc-300">{ex.concepto}</td>
                    <td className="py-3.5 px-4 text-slate-500 dark:text-zinc-400 text-xs font-mono">{ex.referencia}</td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-900 dark:text-zinc-50">
                      {formatCurrency(ex.monto, ex.moneda)}
                    </td>
                    <td className="py-3.5 px-4 text-center font-sans">
                      {ex.confirmado ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold border border-emerald-200/80 dark:border-emerald-500/20">
                          <CheckCircle2 className="w-3 h-3" />
                          Confirmado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[10px] font-semibold border border-slate-200/80 dark:border-white/10">
                          <Clock className="w-3 h-3" />
                          Pendiente
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 dark:text-zinc-400 font-sans">{formatDate(ex.fecha)}</td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => handleDeleteExpense(ex)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Eliminar Gasto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
