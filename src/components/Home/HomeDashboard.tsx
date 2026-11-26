import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import type { ModuleId } from '../../types';
import {
  Store,
  CheckSquare,
  Bike,
  Coins,
  ArrowUpRight,
  RefreshCw,
  Calendar,
  Building2,
  ArrowRight,
  Landmark,
  FileSpreadsheet,
  CheckCircle2,
} from 'lucide-react';
import { SplitAmount } from '../Common/SplitAmount';
import { formatCurrency, formatDate, normalizarMoneda, cleanAgencyName } from '../../utils/formatters';
import { getAgencyCommissionAndParticipation } from '../../utils/salesRecalculation';
import { getConsolidatedPayments, getConsolidatedExpenses, getAdministrativeExpenses } from '../../utils/consolidations';
import { loadSystemKeywords, type SystemKeywordsMap } from '../../utils/systemKeywords';
import { loadCurrencies, type CurrencyConfig } from '../../utils/currencies';
import { UI_LOCK } from '../../styles/uiDesignLock';
import {
  calculateOperatorSettlements,
  type OperatorPayment,
  type OperatorSettlementRow,
  type OperatorSettlementTotals,
} from '../../utils/operatorSettlement';

interface HomeDashboardProps {
  onNavigate: (module: ModuleId) => void;
}

interface CurrencyBalance {
  moneda: string;
  saldoAnterior: number;
  ventasSemana: number;
  gastosSemana: number;
  gastosAgencias: number;
  gastosComercializadora: number;
  totalCobros: number;
  reposicionPremios: number;
  pagosSemana: number;
  balanceFinal: number;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({ onNavigate }) => {
  const { user, profile, systemCycle, effectiveUserId } = useAuth();
  const [loading, setLoading] = useState(true);

  // Metrics state
  const [totalAgencias, setTotalAgencias] = useState(0);
  const [agenciasActivas, setAgenciasActivas] = useState(0);
  const [pendientesPizarra, setPendientesPizarra] = useState(0);
  const [cobradoresActivos, setCobradoresActivos] = useState(0);
  const [montoEnRuta, setMontoEnRuta] = useState(0);
  const [balancesByCurrency, setBalancesByCurrency] = useState<Record<string, CurrencyBalance>>({});
  const [activeCurrencies, setActiveCurrencies] = useState<CurrencyConfig[]>([]);
  const [operatorRows, setOperatorRows] = useState<OperatorSettlementRow[]>([]);
  const [operatorTotalsByCurrency, setOperatorTotalsByCurrency] = useState<Record<string, OperatorSettlementTotals>>({});
  const [adminExpensesByCurrency, setAdminExpensesByCurrency] = useState<Record<string, number>>({});

  const limiteAgencias = Number(profile?.limite_agencias || 5);
  const planName = (profile?.plan || user?.plan || 'Elite').toUpperCase();
  const bancaNombre = profile?.nombre_banca || profile?.banca || 'Mi Operadora';

  const loadDashboardData = useCallback(async () => {
    if (!effectiveUserId) return;
    setLoading(true);

    try {
      // 1. Cargar Agencias y Monedas Activas del Suscriptor
      const [agRes, currs] = await Promise.all([
        supabase
          .from('agencias')
          .select('*')
          .eq('user_id', effectiveUserId),
        loadCurrencies(effectiveUserId),
      ]);

      const agList = agRes.data || [];
      setActiveCurrencies(currs);
      const activeCodes = currs.map((c) => c.codigo);
      setTotalAgencias(agList.length);
      setAgenciasActivas(agList.length);

      // 2. Pagos Pendientes en Pizarra
      const [resPb, resPd] = await Promise.all([
        supabase
          .from('cda_pagos_bancarios')
          .select('id')
          .eq('user_id', effectiveUserId)
          .eq('confirmado', false)
          .eq('rechazado', false),
        supabase
          .from('cda_pagos_diarios')
          .select('id')
          .eq('user_id', effectiveUserId)
          .eq('confirmado', false)
          .eq('rechazado', false),
      ]);

      const pendCount = (resPb.data?.length || 0) + (resPd.data?.length || 0);
      setPendientesPizarra(pendCount);

      // 3. Cobradores y Efectivo en Ruta
      const { data: cobData } = await supabase
        .from('cda_cobradores')
        .select('id')
        .eq('user_id', effectiveUserId)
        .eq('activo', true);

      setCobradoresActivos(cobData?.length || 0);

      const { data: liqPend } = await supabase
        .from('cda_pagos_diarios')
        .select('monto')
        .eq('user_id', effectiveUserId)
        .eq('liquidado_admin', false)
        .not('qr_token', 'is', null);

      const totalRuta = (liqPend || []).reduce((acc: number, r: any) => acc + (Number(r.monto) || 0), 0);
      setMontoEnRuta(totalRuta);

      // 4. Cargar Saldos Consolidados por Monedas Dinámicas y Operadoras
      const balancesMap: Record<string, CurrencyBalance> = {};

      const [resVentas, gastosList, pagosList, sysRes, confs, payRes, adminExpensesList] = await Promise.all([
        supabase.from('carga_actual').select('*').eq('user_id', effectiveUserId),
        getConsolidatedExpenses(effectiveUserId, { fechaDesde: systemCycle?.desde, fechaHasta: systemCycle?.hasta }),
        getConsolidatedPayments(effectiveUserId, { fechaDesde: systemCycle?.desde, fechaHasta: systemCycle?.hasta }),
        supabase.from('sistemas').select('nombre_sistema').eq('user_id', effectiveUserId).order('nombre_sistema', { ascending: true }),
        loadSystemKeywords(effectiveUserId),
        supabase
          .from('pagos_semana')
          .select('*')
          .eq('user_id', effectiveUserId)
          .or('tipo_pago.eq.PAGO_OPERADORA,tipo_pago.eq.ABONO_OPERADORA,agencia.ilike.OPERADORA:%')
          .order('id', { ascending: false }),
        getAdministrativeExpenses(effectiveUserId, { fechaDesde: systemCycle?.desde, fechaHasta: systemCycle?.hasta }),
      ]);

      const adminTotals: Record<string, number> = {};
      activeCodes.forEach((c) => { adminTotals[c] = 0; });
      (adminExpensesList || []).forEach((e) => {
        const m = normalizarMoneda(e.moneda);
        adminTotals[m] = (adminTotals[m] || 0) + Number(e.monto || 0);
      });
      setAdminExpensesByCurrency(adminTotals);

      const ventasList = resVentas.data || [];

      activeCodes.forEach((mon) => {
        const colInicial = `saldo_inicial_${mon.toLowerCase()}`;
        const saldoAnt = agList.reduce((acc: number, ag: any) => {
          let parsedMap: any = null;
          if (ag.saldos_iniciales) {
            try {
              parsedMap = typeof ag.saldos_iniciales === 'string' ? JSON.parse(ag.saldos_iniciales) : ag.saldos_iniciales;
            } catch {
              parsedMap = null;
            }
          }
          if (parsedMap && parsedMap[mon] !== undefined) {
            return acc + (Number(parsedMap[mon]) || 0);
          }
          return acc + (Number(ag[colInicial]) || 0);
        }, 0);

        // Venta neta = neto de carga actual deduciendo participación de agencias
        const vTot = ventasList
          .filter((v: any) => (v.moneda || '').toUpperCase().includes(mon))
          .reduce((acc: number, v: any) => {
            const ag = agList.find(
              (a: any) =>
                cleanAgencyName(a.nombre_agencia) === cleanAgencyName(v.agencia) ||
                String(a.nombre_agencia || '').trim().toUpperCase() === String(v.agencia || '').trim().toUpperCase()
            );
            const { partPct } = ag ? getAgencyCommissionAndParticipation(ag, v.sistema, mon) : { partPct: 0 };
            const n = Number(v.neto ?? v.util_op ?? 0);
            const partMonto = partPct > 0 ? Math.round(n * (partPct / 100) * 100) / 100 : Number(v.util_ag || 0);
            return acc + (n - partMonto);
          }, 0);

        // Gastos operativos confirmados
        const gTot = gastosList
          .filter((g) => normalizarMoneda(g.moneda) === mon && Boolean(g.confirmado))
          .reduce((acc: number, g) => acc + (Number(g.monto) || 0), 0);

        // Cobros ordinarios de agencias (Bancos, Efectivo Taquilla, Cobradores QR)
        const pCobros = pagosList
          .filter((p) => {
            if (normalizarMoneda(p.moneda) !== mon || !Boolean(p.confirmado)) return false;
            if (p.tipo_pago?.includes('Premio')) return false;
            const agUpper = String(p.agencia || '').trim().toUpperCase();
            if (agUpper.startsWith('OPERADORA:') || String(p.tipo_pago || '').toUpperCase().includes('OPERADORA')) return false;
            return true;
          })
          .reduce((acc: number, p) => acc + Number(p.monto || 0), 0);

        // Reposición de Premios de la operadora hacia agencias
        const pPremios = pagosList
          .filter((p) => {
            if (normalizarMoneda(p.moneda) !== mon || !Boolean(p.confirmado)) return false;
            if (!p.tipo_pago?.includes('Premio')) return false;
            const agUpper = String(p.agencia || '').trim().toUpperCase();
            if (agUpper.startsWith('OPERADORA:') || String(p.tipo_pago || '').toUpperCase().includes('OPERADORA')) return false;
            return true;
          })
          .reduce((acc: number, p) => acc + Number(p.monto || 0), 0);

        const gAdm = adminTotals[mon] || 0;
        const pNeto = pCobros - pPremios;
        const bFinal = Math.round((saldoAnt + vTot - gTot - gAdm - pCobros + pPremios) * 100) / 100;

        balancesMap[mon] = {
          moneda: mon,
          saldoAnterior: saldoAnt,
          ventasSemana: vTot,
          gastosSemana: gTot + gAdm,
          gastosAgencias: gTot,
          gastosComercializadora: gAdm,
          totalCobros: pCobros,
          reposicionPremios: pPremios,
          pagosSemana: pNeto,
          balanceFinal: bFinal,
        };
      });

      setBalancesByCurrency(balancesMap);


      // 5. Liquidación y Saldos de Casas Operadoras (Proveedores)
      const rawOperatorPayments: OperatorPayment[] = (payRes.data || []).map((p: any) => {
        let sysName = '';
        if (p.agencia && p.agencia.toUpperCase().startsWith('OPERADORA:')) {
          sysName = p.agencia.replace(/^OPERADORA:\s*/i, '').trim().toUpperCase();
        } else {
          sysName = String(p.sistema || p.agencia || '').trim().toUpperCase();
        }
        return {
          id: p.id,
          fecha: p.fecha || new Date().toISOString().slice(0, 10),
          sistema: sysName,
          moneda: String(p.moneda || 'BS').toUpperCase(),
          monto: Number(p.monto || 0),
          referencia: p.referencia || 'S/R',
          tipo_pago: (p.tipo_pago === 'ABONO_OPERADORA' ? 'ABONO_OPERADORA' : 'PAGO_OPERADORA') as any,
          banco: p.banco || p.metodo,
          agencia: p.agencia,
        };
      });

      const sysList = Array.from(new Set([
        ...(sysRes.data?.map((s) => s.nombre_sistema?.toUpperCase()) || []),
        ...(ventasList.map((s: any) => String(s.sistema || '').toUpperCase()).filter(Boolean)),
        ...Object.keys(confs).map((k) => k.toUpperCase())
      ])).sort();

      const opCalc = calculateOperatorSettlements(
        sysList,
        confs,
        ventasList,
        rawOperatorPayments,
        'ALL'
      );

      setOperatorRows(opCalc.rows);
      setOperatorTotalsByCurrency(opCalc.totalsByCurrency);
    } catch (err) {
      console.error('Error loading dashboard:', err);
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId, systemCycle?.desde, systemCycle?.hasta]);

  useEffect(() => {
    loadDashboardData();

    const handleFocus = () => {
      loadDashboardData();
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadDashboardData]);

  const usoAgenciasPct = Math.min(100, Math.round((totalAgencias / (limiteAgencias || 1)) * 100));

  return (
    <div className="space-y-6">
      {/* Top Banner: Executive Header + Cycle Info */}
      <div
        id="tour-inicio-header"
        className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors"
      >
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold uppercase tracking-wider">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Ciclo Operativo Activo · SaaS {planName}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight">
            Panel de Control Maestro
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Operadora: <span className="text-slate-900 dark:text-zinc-200 font-semibold">{bancaNombre}</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {systemCycle && (
            <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 px-3.5 py-2 rounded-lg text-left sm:text-right">
              <div className="text-[11px] uppercase tracking-wider font-medium text-slate-500 dark:text-zinc-400 flex items-center sm:justify-end gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
                <span>Semana {systemCycle.semana} ({systemCycle.tipo})</span>
              </div>
              <div className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-zinc-50 mt-0.5">
                {formatDate(systemCycle.desde)} al {formatDate(systemCycle.hasta)}
              </div>
            </div>
          )}

          <button
            onClick={loadDashboardData}
            disabled={loading}
            className={UI_LOCK.buttonRefresh}
            title="Actualizar datos"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Unified 4-KPI Divider Bar */}
      <div
        id="tour-inicio-kpi"
        className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-white/10 overflow-hidden"
      >
        {/* KPI 1: Agencias */}
        <button
          type="button"
          onClick={() => onNavigate('Agencias')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between w-full mb-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
              Agencias Registradas
            </span>
            <Store className="w-4 h-4 text-slate-400 dark:text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-zinc-50">
            {totalAgencias}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-zinc-400 font-sans">/ {limiteAgencias} max</span>
          </div>
          <div className="mt-3 flex items-center gap-2 w-full">
            <div className="flex-1 h-1.5 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all duration-500"
                style={{ width: `${usoAgenciasPct}%` }}
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">{usoAgenciasPct}%</span>
          </div>
        </button>

        {/* KPI 2: Por Confirmar */}
        <button
          type="button"
          onClick={() => onNavigate('Confirmaciones')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between w-full mb-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
              Por Confirmar
            </span>
            <CheckSquare className="w-4 h-4 text-slate-400 dark:text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-zinc-50">
            {pendientesPizarra}
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-2 flex items-center gap-1">
            <span>Pagos pendientes en pizarra</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
          </p>
        </button>

        {/* KPI 3: Cobradores en Ruta */}
        <button
          type="button"
          onClick={() => onNavigate('Cobradores')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between w-full mb-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
              Cobradores Activos
            </span>
            <Bike className="w-4 h-4 text-slate-400 dark:text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-zinc-50">
            {cobradoresActivos}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-zinc-400 font-sans">en ruta</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-2">
            Rutas operativas asignadas
          </p>
        </button>

        {/* KPI 4: Efectivo en Ruta */}
        <button
          type="button"
          onClick={() => onNavigate('Cobradores')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between w-full mb-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
              Efectivo en Ruta
            </span>
            <Coins className="w-4 h-4 text-slate-400 dark:text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-zinc-50 truncate">
            {formatCurrency(montoEnRuta, activeCurrencies[0]?.codigo || 'USD')}
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-2">
            Pendiente de ingreso a caja central
          </p>
        </button>
      </div>

      {/* Multicurrency Consolidated Balances Section */}
      <section
        id="tour-inicio-balances"
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-2 tracking-tight">
              <Landmark className="w-4 h-4 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
              <span>Estado Financiero Consolidado por Moneda</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Conciliación bancaria de agencias activas en el ciclo operativo.
            </p>
          </div>
          <button
            onClick={() => onNavigate('Saldo Agencias')}
            className={UI_LOCK.buttonSecondary}
          >
            <span>Ver Detalle de Agencias</span>
            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>

        <div className="space-y-4">
          {activeCurrencies.map((c) => c.codigo).map((mon, idx) => {
            const b = balancesByCurrency[mon] || {
              moneda: mon,
              saldoAnterior: 0,
              ventasSemana: 0,
              gastosSemana: 0,
              gastosAgencias: 0,
              gastosComercializadora: 0,
              totalCobros: 0,
              reposicionPremios: 0,
              pagosSemana: 0,
              balanceFinal: 0,
            };

            const isPositive = b.balanceFinal > 0;
            const isZero = Math.abs(b.balanceFinal) < 0.05;
            const currObj = activeCurrencies.find((ac) => ac.codigo === mon);
            const isPrimaryCurrency = idx === 0;

            return (
              <div
                key={mon}
                className="grid grid-cols-1 lg:grid-cols-12 gap-4"
              >
                {/* Hero Card (7 cols): Midnight Indigo on primary currency */}
                <div
                  className={`lg:col-span-7 rounded-xl p-6 flex flex-col justify-between gap-6 border transition-colors ${
                    isPrimaryCurrency
                      ? 'bg-slate-950 text-white border-slate-900 shadow-sm relative overflow-hidden'
                      : 'bg-white dark:bg-zinc-900/70 text-slate-900 dark:text-zinc-50 border-slate-200/80 dark:border-white/10 shadow-xs'
                  }`}
                >
                  {isPrimaryCurrency && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(circle at 90% 10%, rgba(79, 70, 229, 0.25), transparent 55%)',
                      }}
                    />
                  )}

                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-semibold uppercase tracking-wider ${
                            isPrimaryCurrency ? 'text-slate-400' : 'text-slate-500 dark:text-zinc-400'
                          }`}
                        >
                          Balance Consolidado · {currObj?.nombre || mon} ({mon})
                        </span>
                      </div>
                      <div className="mt-3">
                        <SplitAmount
                          formatted={formatCurrency(b.balanceFinal, mon)}
                          className={`text-3xl sm:text-4xl font-bold ${
                            isPrimaryCurrency ? 'text-white' : 'text-slate-900 dark:text-zinc-50'
                          }`}
                        />
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${
                        isZero
                          ? isPrimaryCurrency
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                          : isPositive
                          ? isPrimaryCurrency
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                          : isPrimaryCurrency
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                      }`}
                    >
                      {isZero ? 'Al día' : isPositive ? 'Deuda pendiente' : 'Saldo a favor'}
                    </span>
                  </div>

                  <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-white/10 dark:border-white/10">
                    <div>
                      <div className={`text-[11px] ${isPrimaryCurrency ? 'text-slate-400' : 'text-slate-500 dark:text-zinc-400'}`}>
                        Utilidad Ciclo
                      </div>
                      <div className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${isPrimaryCurrency ? 'text-white' : 'text-slate-900 dark:text-zinc-50'}`}>
                        {formatCurrency(b.ventasSemana, mon)}
                      </div>
                    </div>
                    <div>
                      <div className={`text-[11px] ${isPrimaryCurrency ? 'text-slate-400' : 'text-slate-500 dark:text-zinc-400'}`}>
                        Cobros Ordinarios
                      </div>
                      <div className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${isPrimaryCurrency ? 'text-white' : 'text-slate-900 dark:text-zinc-50'}`}>
                        {formatCurrency(b.totalCobros, mon)}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <div className={`text-[11px] ${isPrimaryCurrency ? 'text-slate-400' : 'text-slate-500 dark:text-zinc-400'}`}>
                        Total Gastos
                      </div>
                      <div className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${isPrimaryCurrency ? 'text-white' : 'text-slate-900 dark:text-zinc-50'}`}>
                        {formatCurrency(b.gastosSemana, mon)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Vertical Bank-Statement Conciliation Receipt (5 cols) */}
                <div className="lg:col-span-5 bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl p-5 shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/10">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        Conciliación · {mon}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
                        Estado de Cuenta
                      </span>
                    </div>

                    <div className="space-y-2 text-xs py-3">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-zinc-400">Saldo Arrastre</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                          {formatCurrency(b.saldoAnterior, mon)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-zinc-400">(+) Utilidad Ciclo</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                          {formatCurrency(b.ventasSemana, mon)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-zinc-400">(-) Gastos Agencias</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                          {formatCurrency(b.gastosAgencias ?? b.gastosSemana, mon)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-zinc-400">(-) Gastos Comercializadora</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                          {formatCurrency(b.gastosComercializadora || 0, mon)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-zinc-400">(-) Cobros Ordinarios</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                          {formatCurrency(b.totalCobros, mon)}
                        </span>
                      </div>
                      {b.reposicionPremios > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 dark:text-zinc-400">(+) Reposición Premios</span>
                          <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                            +{formatCurrency(b.reposicionPremios, mon)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-zinc-50">Balance Final</span>
                    <span
                      className={`text-base font-bold font-mono tabular-nums tracking-tight ${
                        isZero
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isPositive
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatCurrency(b.balanceFinal, mon)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Liquidación y Saldos a Casas Operadoras (Proveedores) */}
      <section className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl p-5 sm:p-6 shadow-xs space-y-6 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-2 tracking-tight">
              <Building2 className="w-4 h-4 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
              <span>Saldos y Liquidación a Casas Operadoras (Proveedores)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              Modelo Dual: Arrastre Inicial + Utilidad Casa - Pagos Netos = Balance Final a Casas.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            <button
              onClick={() => onNavigate('Reporte Proveedores')}
              className={UI_LOCK.buttonSecondary}
            >
              <span>Reporte Proveedores</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
            <button
              onClick={() => onNavigate('Cierre ')}
              className={UI_LOCK.buttonPrimary}
            >
              <span>Centro de Cierre</span>
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Currency Statement Cards */}
        <div className={UI_LOCK.kpiGrid(activeCurrencies.length)}>
          {activeCurrencies.map((c) => c.codigo).map((mon) => {
            const tot = operatorTotalsByCurrency[mon] || {
              venta: 0,
              premios: 0,
              ggr: 0,
              comCompletaProv: 0,
              comAgencias: 0,
              difCom: 0,
              baseUtil: 0,
              partCom: 0,
              totalCom: 0,
              totalComercializador: 0,
              netoOperadora: 0,
              saldoInit: 0,
              pagosRealizados: 0,
              abonosRecibidos: 0,
              pagosNetos: 0,
              balanceFinal: 0,
              count: 0,
            };

            const isDeuda = tot.balanceFinal > 0.05;
            const isAFavor = tot.balanceFinal < -0.05;
            const isAlDia = !isDeuda && !isAFavor;
            const currObj = activeCurrencies.find((ac) => ac.codigo === mon);
            const netUtilidad = tot.totalComercializador - (adminExpensesByCurrency[mon] || 0);

            return (
              <div
                key={mon}
                className="bg-slate-50/70 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/10 rounded-xl p-4 space-y-3 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/80 dark:border-white/10">
                    <div className="flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
                      <span className="text-xs font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                        {currObj?.nombre || mon} ({mon})
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                        ({tot.count})
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        isAlDia
                          ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                          : isDeuda
                          ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                          : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                      }`}
                    >
                      {isAlDia ? 'Al día' : isDeuda ? 'Deuda pendiente' : 'A favor'}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs pt-2.5">
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400">
                      <span>Arrastre Inicial</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">{formatCurrency(tot.saldoInit, mon)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400">
                      <span>Venta Bruta</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">{formatCurrency(tot.venta, mon)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400">
                      <span>Premios Pagados (-)</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                        {tot.premios > 0 ? `-${formatCurrency(tot.premios, mon)}` : formatCurrency(0, mon)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400">
                      <span>Utilidad Bruta (GGR)</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                        {formatCurrency(tot.ggr, mon)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400 pt-1.5 border-t border-slate-200/70 dark:border-white/10">
                      <span>Ganancia Comercializador (+)</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                        +{formatCurrency(tot.totalComercializador, mon)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400">
                      <span>Gastos Administrativos (-)</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                        {(adminExpensesByCurrency[mon] || 0) > 0 ? `-${formatCurrency(adminExpensesByCurrency[mon] || 0, mon)}` : formatCurrency(0, mon)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center bg-white dark:bg-zinc-900 p-2 rounded-lg border border-slate-200/80 dark:border-white/10">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">Utilidad Neta Real</span>
                      <span className={`font-mono tabular-nums text-xs font-bold ${netUtilidad >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {formatCurrency(netUtilidad, mon)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400 pt-1.5 border-t border-slate-200/70 dark:border-white/10">
                      <span>Utilidad Casa Matriz (60%)</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                        {formatCurrency(tot.netoOperadora, mon)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-zinc-400">
                      <span>Pagos Netos Realizados (-)</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                        {tot.pagosNetos !== 0 ? `-${formatCurrency(tot.pagosNetos, mon)}` : formatCurrency(0, mon)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-zinc-50">Balance Final a Casas</span>
                  <span
                    className={`text-base font-bold font-mono tabular-nums tracking-tight ${
                      isAlDia ? 'text-emerald-600 dark:text-emerald-400' : isDeuda ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {formatCurrency(tot.balanceFinal, mon)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Detailed Operators Ledger */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
              <span>Desglose por Casa Operadora Activa ({operatorRows.length})</span>
            </h4>
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
              Arqueo en tiempo real
            </span>
          </div>

          {operatorRows.length === 0 ? (
            <div className="bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 rounded-xl p-6 text-center text-slate-500 dark:text-zinc-400 text-xs">
              No hay movimientos ni saldos pendientes de casas operadoras para este ciclo.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-zinc-950/60">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-white/10 text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-400 bg-slate-50/80 dark:bg-zinc-900">
                      <th className="py-3 px-3.5 font-semibold">Sistema / Operadora</th>
                      <th className="py-3 px-2 font-semibold text-center">Moneda</th>
                      <th className="py-3 px-3 font-semibold text-right">Arrastre</th>
                      <th className="py-3 px-3 font-semibold text-right">Venta Bruta</th>
                      <th className="py-3 px-3 font-semibold text-right">Premios</th>
                      <th className="py-3 px-3 font-semibold text-right">Ganancia Com.</th>
                      <th className="py-3 px-3 font-semibold text-right">Casa (60%)</th>
                      <th className="py-3 px-3 font-semibold text-right">Pagos Netos</th>
                      <th className="py-3 px-3 font-semibold text-right">Balance Final</th>
                      <th className="py-3 px-3.5 font-semibold text-center">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                    {operatorRows.map((row) => {
                      const isRowDeuda = row.balanceFinal > 0.05;
                      const isRowAFavor = row.balanceFinal < -0.05;
                      const isRowAlDia = !isRowDeuda && !isRowAFavor;

                      return (
                        <tr key={`${row.sistema}-${row.moneda}`} className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors">
                          <td className="py-3 px-3.5 font-medium text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400 shrink-0" strokeWidth={1.75} />
                            <span>{row.sistema}</span>
                          </td>
                          <td className="py-3 px-2 text-center">
                            <span className="text-[10px] font-semibold font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10">
                              {row.moneda}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                            {formatCurrency(row.saldoInit, row.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                            {formatCurrency(row.venta, row.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                            {row.premio > 0 ? `-${formatCurrency(row.premio, row.moneda)}` : formatCurrency(0, row.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-zinc-100 font-medium">
                            +{formatCurrency(row.totalComercializador, row.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-zinc-100 font-medium">
                            {formatCurrency(row.netoOperadora, row.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                            {row.pagosNetos !== 0 ? `-${formatCurrency(row.pagosNetos, row.moneda)}` : formatCurrency(0, row.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                            <span className={isRowAlDia ? 'text-emerald-600 dark:text-emerald-400' : isRowDeuda ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>
                              {formatCurrency(row.balanceFinal, row.moneda)}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                                isRowAlDia
                                  ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                                  : isRowDeuda
                                  ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                                  : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                              }`}
                            >
                              {isRowAlDia ? 'Al día' : isRowDeuda ? 'A pagar' : 'A favor'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden space-y-2.5">
                {operatorRows.map((row) => {
                  const isRowDeuda = row.balanceFinal > 0.05;
                  const isRowAFavor = row.balanceFinal < -0.05;
                  const isRowAlDia = !isRowDeuda && !isRowAFavor;

                  return (
                    <div
                      key={`${row.sistema}-${row.moneda}-mobile`}
                      className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-zinc-50">
                          <span>{row.sistema}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-zinc-800 border border-slate-200/80 dark:border-white/10">
                            {row.moneda}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            isRowAlDia || isRowAFavor
                              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                              : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                          }`}
                        >
                          {isRowAlDia ? 'Al día' : isRowDeuda ? 'A pagar' : 'A favor'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        <div>Venta: <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">{formatCurrency(row.venta, row.moneda)}</span></div>
                        <div className="text-right">Casa 60%: <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">{formatCurrency(row.netoOperadora, row.moneda)}</span></div>
                      </div>
                      <div className="pt-1.5 border-t border-slate-200/70 dark:border-white/10 flex justify-between items-center">
                        <span className="text-slate-500 dark:text-zinc-400">Balance Final</span>
                        <span className={`font-mono tabular-nums font-bold ${isRowDeuda ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {formatCurrency(row.balanceFinal, row.moneda)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
