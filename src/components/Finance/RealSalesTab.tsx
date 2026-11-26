import React, { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, cleanAgencyName, normalizarMoneda } from '../../utils/formatters';
import type { Agency, BetSystem, Currency } from '../../types';
import {
  TrendingUp,
  RefreshCw,
  Calendar,
  Download,
  Search,
  ChevronDown,
  ChevronRight,
  Coins,
  Building2,
  Layers,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  FileSpreadsheet,
  Award,
  Wallet,
  DollarSign,
  Receipt,
  CheckCircle2,
  Monitor,
  Globe,
} from 'lucide-react';
import {
  recalculateAllCycleSales,
  getAgencyCommissionAndParticipation,
} from '../../utils/salesRecalculation';
import { logAuditEvent } from '../../utils/auditLogger';
import { UI_LOCK } from '../../styles/uiDesignLock';
import {
  loadCurrencies,
  DEFAULT_CURRENCIES,
  type CurrencyConfig,
} from '../../utils/currencies';
import { loadSaaSActiveSystems } from '../../utils/sistemas';

interface SystemSaleDetail {
  sistema: string;
  venta: number;
  comision: number;
  premios: number;
  neto: number;
  utilAg: number;
  utilOp: number;
  fechas: string[];
  count: number;
}

interface AgencySaleSummary {
  agenciaNombre: string;
  agencyId?: number;
  participacionPct: number;
  sistemas: string[];
  venta: number;
  comision: number;
  premios: number;
  neto: number;
  utilAg: number;
  utilOp: number;
  registrosCount: number;
  systemDetails: SystemSaleDetail[];
}

export const RealSalesTab: React.FC = () => {
  const { user, effectiveUserId, systemCycle } = useAuth();

  // Date range filter (defaults to current active cycle)
  const [fechaDesde, setFechaDesde] = useState(systemCycle?.desde || '');
  const [fechaHasta, setFechaHasta] = useState(systemCycle?.hasta || '');

  // Active currency pill filter: string | 'TODAS'
  const [activeCurrencyTab, setActiveCurrencyTab] = useState<string>('BS');
  const [currenciesList, setCurrenciesList] = useState<CurrencyConfig[]>(DEFAULT_CURRENCIES);

  // Search filter
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyWithMovements, setOnlyWithMovements] = useState(true);

  // Recalculation state
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Expanded agencies state
  const [expandedAgencies, setExpandedAgencies] = useState<Record<string, boolean>>({});

  // Loaded data
  const [isLoading, setIsLoading] = useState(true);
  const [sales, setSales] = useState<any[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [systems, setSystems] = useState<BetSystem[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);

  // Update date state when systemCycle loads
  useEffect(() => {
    if (systemCycle?.desde && !fechaDesde) {
      setFechaDesde(systemCycle.desde);
    }
    if (systemCycle?.hasta && !fechaHasta) {
      setFechaHasta(systemCycle.hasta);
    }
  }, [systemCycle]);

  // Load sales data from carga_actual
  const loadData = useCallback(async () => {
    if (!effectiveUserId) return;
    setIsLoading(true);

    try {
      let salesQuery = supabase
        .from('carga_actual')
        .select('*')
        .eq('user_id', effectiveUserId)
        .order('fecha', { ascending: false });

      if (fechaDesde) {
        salesQuery = salesQuery.gte('fecha', fechaDesde);
      }
      if (fechaHasta) {
        salesQuery = salesQuery.lte('fecha', fechaHasta);
      }

      const [salesRes, agRes, sisList, monRes, userCurrencies] = await Promise.all([
        salesQuery,
        supabase.from('agencias').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        loadSaaSActiveSystems(effectiveUserId),
        supabase.from('monedas').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        loadCurrencies(effectiveUserId),
      ]);

      if (userCurrencies && userCurrencies.length > 0) {
        setCurrenciesList(userCurrencies);
        if (activeCurrencyTab !== 'TODAS' && !userCurrencies.some(c => c.codigo === activeCurrencyTab)) {
          setActiveCurrencyTab(userCurrencies[0].codigo);
        }
      }

      setSales(salesRes.data || []);
      setAgencies(agRes.data || []);
      setSystems(sisList || []);
      setCurrencies(monRes.data || []);
    } catch (err) {
      console.error('Error loading real sales data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [effectiveUserId, fechaDesde, fechaHasta, activeCurrencyTab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Reset to active cycle dates
  const handleResetCycle = () => {
    if (systemCycle?.desde && systemCycle?.hasta) {
      setFechaDesde(systemCycle.desde);
      setFechaHasta(systemCycle.hasta);
    }
  };

  // Recalcular y sincronizar ventas con agencias
  const handleSyncAndRecalculate = async () => {
    if (!effectiveUserId) return;
    setIsRecalculating(true);
    setSyncMessage(null);
    try {
      const res = await recalculateAllCycleSales(effectiveUserId);
      await logAuditEvent({
        user_id: effectiveUserId,
        usuario: user?.email || 'Administración',
        modulo: 'VENTAS',
        tipo_accion: 'RECALCULO_VENTAS',
        entidad_afectada: 'TODAS LAS AGENCIAS',
        descripcion: `Sincronización y recálculo global de ventas ejecutado. Se actualizaron ${res.updatedCount} registros con comisiones y participaciones vigentes.`,
        impacto_financiero: 'ALTO',
        semana_ciclo: String(systemCycle?.semana || ''),
        ciclo_periodo: systemCycle?.desde && systemCycle?.hasta ? `${systemCycle.desde} al ${systemCycle.hasta}` : undefined,
      });
      setSyncMessage(`¡Sincronización exitosa! ${res.updatedCount} ventas recalculadas.`);
      setTimeout(() => setSyncMessage(null), 5000);
      await loadData();
    } catch (e) {
      console.error('Error recalculating sales:', e);
      setSyncMessage('Error al sincronizar ventas.');
      setTimeout(() => setSyncMessage(null), 5000);
    } finally {
      setIsRecalculating(false);
    }
  };

  // Toggle expanded state for an agency row
  const toggleExpand = (key: string) => {
    setExpandedAgencies((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Process and group sales by currency and agency
  const currencyGroupedData = useMemo(() => {
    const supportedCurrencies: string[] = currenciesList.map(c => c.codigo);
    const result: Record<string, {
      summaries: AgencySaleSummary[];
      totals: {
        venta: number;
        comision: number;
        premios: number;
        neto: number;
        utilAg: number;
        utilOp: number;
        registrosCount: number;
        agenciasCount: number;
      };
    }> = {};

    supportedCurrencies.forEach((curr) => {
      result[curr] = {
        summaries: [],
        totals: { venta: 0, comision: 0, premios: 0, neto: 0, utilAg: 0, utilOp: 0, registrosCount: 0, agenciasCount: 0 },
      };
    });

    // Agency map for quick config lookup
    const agencyMap = new Map<string, Agency>();
    agencies.forEach((ag) => {
      const cleanNom = cleanAgencyName(ag.nombre_agencia);
      agencyMap.set(cleanNom, ag);
    });

    supportedCurrencies.forEach((curr) => {
      const currSales = sales.filter((s) => normalizarMoneda(s.moneda) === curr);
      const agencyDataMap = new Map<string, {
        agencyId?: number;
        participacionPct: number;
        sistemasSet: Set<string>;
        venta: number;
        comision: number;
        premios: number;
        neto: number;
        utilAg: number;
        utilOp: number;
        registrosCount: number;
        systemsMap: Map<string, SystemSaleDetail>;
      }>();

      // Initialize with registered agencies if onlyWithMovements is false
      if (!onlyWithMovements) {
        agencies.forEach((ag) => {
          const agMonedas = String(ag.monedas || '').toUpperCase();
          if (agMonedas.includes(curr)) {
            const cleanNom = cleanAgencyName(ag.nombre_agencia);
            agencyDataMap.set(cleanNom, {
              agencyId: ag.id,
              participacionPct: Number(ag.participacion_ag || 0),
              sistemasSet: new Set<string>(),
              venta: 0,
              comision: 0,
              premios: 0,
              neto: 0,
              utilAg: 0,
              utilOp: 0,
              registrosCount: 0,
              systemsMap: new Map<string, SystemSaleDetail>(),
            });
          }
        });
      }

      // Aggregate each sale row
      currSales.forEach((s) => {
        const agName = cleanAgencyName(s.agencia);
        if (!agName) return;

        const matchedAgency = agencyMap.get(agName);
        const { partPct: specificPartPct } = matchedAgency
          ? getAgencyCommissionAndParticipation(matchedAgency, s.sistema, curr)
          : { partPct: 0 };
        const partPct =
          specificPartPct !== undefined && !isNaN(specificPartPct) && specificPartPct > 0
            ? specificPartPct
            : Number(matchedAgency?.participacion_ag || 0);

        if (!agencyDataMap.has(agName)) {
          agencyDataMap.set(agName, {
            agencyId: matchedAgency?.id,
            participacionPct: partPct,
            sistemasSet: new Set<string>(),
            venta: 0,
            comision: 0,
            premios: 0,
            neto: 0,
            utilAg: 0,
            utilOp: 0,
            registrosCount: 0,
            systemsMap: new Map<string, SystemSaleDetail>(),
          });
        }

        const entry = agencyDataMap.get(agName)!;
        if (entry.participacionPct === 0 && partPct > 0) {
          entry.participacionPct = partPct;
        }

        const v = Number(s.venta ?? s.monto_venta ?? 0);
        const c = Number(s.comision ?? 0);
        const p = Number(s.premios ?? s.monto_premios ?? 0);
        const rowNeto = s.neto !== undefined && s.neto !== null ? Number(s.neto) : Math.round((v - c - p) * 100) / 100;
        
        let rowUtilAg = 0;
        if (s.util_ag !== undefined && s.util_ag !== null && (Number(s.util_ag) > 0 || partPct === 0)) {
          rowUtilAg = Number(s.util_ag);
        } else if (partPct > 0) {
          rowUtilAg = Math.round((rowNeto * (partPct / 100)) * 100) / 100;
        } else {
          rowUtilAg = 0;
        }

        let rowUtilOp = 0;
        if (s.util_op !== undefined && s.util_op !== null && (Number(s.util_ag) > 0 || partPct === 0)) {
          rowUtilOp = Number(s.util_op);
        } else {
          rowUtilOp = Math.round((rowNeto - rowUtilAg) * 100) / 100;
        }

        const sist = String(s.sistema || 'GENERAL').trim().toUpperCase();
        entry.sistemasSet.add(sist);
        entry.venta += v;
        entry.comision += c;
        entry.premios += p;
        entry.neto += rowNeto;
        entry.utilAg += rowUtilAg;
        entry.utilOp += rowUtilOp;
        entry.registrosCount += 1;

        // System breakdown aggregation
        if (!entry.systemsMap.has(sist)) {
          entry.systemsMap.set(sist, {
            sistema: sist,
            venta: 0,
            comision: 0,
            premios: 0,
            neto: 0,
            utilAg: 0,
            utilOp: 0,
            fechas: [],
            count: 0,
          });
        }
        const sysEntry = entry.systemsMap.get(sist)!;
        sysEntry.venta += v;
        sysEntry.comision += c;
        sysEntry.premios += p;
        sysEntry.neto += rowNeto;
        sysEntry.utilAg += rowUtilAg;
        sysEntry.utilOp += rowUtilOp;
        sysEntry.count += 1;
        const fechaStr = String(s.fecha || '').slice(0, 10);
        if (fechaStr && !sysEntry.fechas.includes(fechaStr)) {
          sysEntry.fechas.push(fechaStr);
        }
      });

      // Convert to sorted summary array
      const summaries: AgencySaleSummary[] = [];
      const totals = {
        venta: 0,
        comision: 0,
        premios: 0,
        neto: 0,
        utilAg: 0,
        utilOp: 0,
        registrosCount: 0,
        agenciasCount: 0,
      };

      agencyDataMap.forEach((val, agNom) => {
        // Filter by search query if present
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = agNom.toLowerCase().includes(q);
          const matchSys = Array.from(val.sistemasSet).some((sys) => sys.toLowerCase().includes(q));
          if (!matchName && !matchSys) return;
        }

        // If onlyWithMovements, exclude agencies with 0 sales
        if (onlyWithMovements && val.registrosCount === 0 && Math.abs(val.venta) < 0.01) {
          return;
        }

        const sysDetails = Array.from(val.systemsMap.values()).sort((a, b) => b.venta - a.venta);

        summaries.push({
          agenciaNombre: agNom,
          agencyId: val.agencyId,
          participacionPct: val.participacionPct,
          sistemas: Array.from(val.sistemasSet).sort(),
          venta: Math.round(val.venta * 100) / 100,
          comision: Math.round(val.comision * 100) / 100,
          premios: Math.round(val.premios * 100) / 100,
          neto: Math.round(val.neto * 100) / 100,
          utilAg: Math.round(val.utilAg * 100) / 100,
          utilOp: Math.round(val.utilOp * 100) / 100,
          registrosCount: val.registrosCount,
          systemDetails: sysDetails,
        });

        totals.venta += val.venta;
        totals.comision += val.comision;
        totals.premios += val.premios;
        totals.neto += val.neto;
        totals.utilAg += val.utilAg;
        totals.utilOp += val.utilOp;
        totals.registrosCount += val.registrosCount;
      });

      // Sort agencies alphabetically by name
      summaries.sort((a, b) => a.agenciaNombre.localeCompare(b.agenciaNombre));
      totals.agenciasCount = summaries.length;

      // Round totals
      totals.venta = Math.round(totals.venta * 100) / 100;
      totals.comision = Math.round(totals.comision * 100) / 100;
      totals.premios = Math.round(totals.premios * 100) / 100;
      totals.neto = Math.round(totals.neto * 100) / 100;
      totals.utilAg = Math.round(totals.utilAg * 100) / 100;
      totals.utilOp = Math.round(totals.utilOp * 100) / 100;

      result[curr] = { summaries, totals };
    });

    return result;
  }, [sales, agencies, onlyWithMovements, searchQuery]);

  // Active currency currencies to render
  const activeCurrenciesToRender = useMemo(() => {
    if (activeCurrencyTab === 'TODAS') {
      return currenciesList.map(c => c.codigo);
    }
    return [activeCurrencyTab];
  }, [activeCurrencyTab, currenciesList]);

  // Overall totals across all active currencies for KPIs
  const currentKpiTotals = useMemo(() => {
    if (activeCurrencyTab !== 'TODAS' && currencyGroupedData[activeCurrencyTab]) {
      return {
        ...currencyGroupedData[activeCurrencyTab].totals,
        moneda: activeCurrencyTab,
      };
    }
    const defaultCode = currenciesList[0]?.codigo || 'BS';
    return {
      ...(currencyGroupedData[defaultCode]?.totals || { venta: 0, comision: 0, premios: 0, neto: 0, utilAg: 0, utilOp: 0, registrosCount: 0, agenciasCount: 0 }),
      moneda: defaultCode,
    };
  }, [activeCurrencyTab, currencyGroupedData, currenciesList]);

  // Export to Excel function
  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    activeCurrenciesToRender.forEach((curr) => {
      const data = currencyGroupedData[curr];
      if (!data) return;
      const rows: any[] = [];

      data.summaries.forEach((ag, idx) => {
        // Main agency row
        rows.push({
          Nº: idx + 1,
          Agencia: ag.agenciaNombre,
          Sistema: ag.sistemas.join(', ') || 'TODOS',
          Moneda: curr,
          'Venta Bruta': ag.venta,
          'Comisión Total': ag.comision,
          'Premios Pagados': ag.premios,
          'Venta Neta (Neto)': ag.neto,
          '% Part. Ag': `${ag.participacionPct}%`,
          'Utilidad Agencia': ag.utilAg,
          'Utilidad Operadora': ag.utilOp,
        });

        // Detail rows per system
        if (ag.systemDetails.length > 1) {
          ag.systemDetails.forEach((sys) => {
            rows.push({
              Nº: '',
              Agencia: `  ↳ ${ag.agenciaNombre}`,
              Sistema: sys.sistema,
              Moneda: curr,
              'Venta Bruta': sys.venta,
              'Comisión Total': sys.comision,
              'Premios Pagados': sys.premios,
              'Venta Neta (Neto)': sys.neto,
              '% Part. Ag': '',
              'Utilidad Agencia': sys.utilAg,
              'Utilidad Operadora': sys.utilOp,
            });
          });
        }
      });

      // Total row
      rows.push({
        Nº: 'TOTAL',
        Agencia: `TOTAL ${curr} (${data.totals.agenciasCount} AGENCIAS)`,
        Sistema: '',
        Moneda: curr,
        'Venta Bruta': data.totals.venta,
        'Comisión Total': data.totals.comision,
        'Premios Pagados': data.totals.premios,
        'Venta Neta (Neto)': data.totals.neto,
        '% Part. Ag': '',
        'Utilidad Agencia': data.totals.utilAg,
        'Utilidad Operadora': data.totals.utilOp,
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, `Ventas_${curr}`);
    });

    const fD = fechaDesde || 'inicio';
    const fH = fechaHasta || 'fin';
    XLSX.writeFile(wb, `Venta_Real_Consolidada_${fD}_al_${fH}.xlsx`);
  };

  return (
    <div className={UI_LOCK.pageContainer}>
      {/* 1. Header & Controls Card */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={UI_LOCK.headerTitle}>
                Venta Real por Agencias
              </h2>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 font-mono tabular-nums font-medium border border-slate-200/80 dark:border-white/10">
                {sales.length} registros cargados
              </span>
            </div>
            <p className={UI_LOCK.headerSubtitle}>
              Consolidado de ventas, comisiones, premios y utilidades por agencia y moneda en el ciclo operativo oficial.
            </p>
          </div>
        </div>

        <div className={UI_LOCK.headerActions} id="tour-ventareal-actions">
          <button
            onClick={handleSyncAndRecalculate}
            disabled={isRecalculating || sales.length === 0}
            className={UI_LOCK.buttonSecondary}
            title="Recalcula comisiones y participaciones con la configuración actual de las agencias"
          >
            <RefreshCw className={`w-4 h-4 ${isRecalculating ? 'animate-spin text-indigo-600 dark:text-indigo-400' : ''}`} />
            <span>{isRecalculating ? 'Sincronizando...' : 'Sincronizar con Agencias'}</span>
          </button>

          <button
            onClick={handleExportExcel}
            disabled={sales.length === 0}
            className={UI_LOCK.buttonPrimary}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar Excel</span>
          </button>

          <button
            onClick={() => loadData()}
            disabled={isLoading}
            className={UI_LOCK.buttonRefresh}
            title="Recargar datos"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-600 dark:text-indigo-400' : ''}`} />
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className={UI_LOCK.successBanner}>
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="text-xs sm:text-sm font-semibold">{syncMessage}</span>
        </div>
      )}

      {/* Date Filter Strip */}
      <div className={UI_LOCK.cardCompact + ' flex flex-wrap items-center justify-between gap-3 text-xs'}>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-slate-500 dark:text-zinc-400 font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            <span>Período de Ventas:</span>
          </span>
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 rounded-xl px-2.5 py-1">
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-zinc-100 font-mono text-xs focus:outline-none cursor-pointer"
            />
            <span className="text-slate-400 font-sans text-[11px]">al</span>
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-zinc-100 font-mono text-xs focus:outline-none cursor-pointer"
            />
          </div>
        </div>

        {systemCycle?.desde && (
          <button
            onClick={handleResetCycle}
            className={UI_LOCK.buttonSecondary + ' text-xs py-1.5 px-3'}
          >
            <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Restablecer al Ciclo Actual ({formatDate(systemCycle.desde)} al {formatDate(systemCycle.hasta)})</span>
          </button>
        )}
      </div>

      {/* 2. Currency Pills & Search Bar Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Dynamic Currency Switcher */}
        <div id="tour-ventareal-currency" className="flex flex-wrap items-center gap-1 bg-white dark:bg-zinc-900/70 p-1 rounded-xl border border-slate-200/80 dark:border-white/10 shadow-xs">
          {[...currenciesList.map(c => c.codigo), 'TODAS'].map((curr) => {
            const isSelected = activeCurrencyTab === curr;
            const count = curr === 'TODAS'
              ? sales.length
              : currencyGroupedData[curr]?.totals.registrosCount || 0;

            return (
              <button
                key={curr}
                onClick={() => setActiveCurrencyTab(curr)}
                className={isSelected ? UI_LOCK.filterPillActive : UI_LOCK.filterPillInactive}
              >
                <span className="inline-flex items-center gap-1.5">
                  {curr === 'TODAS' ? <Globe className="w-3.5 h-3.5" /> : <Coins className="w-3.5 h-3.5" />}
                  {curr === 'TODAS' ? 'Todas' : curr}
                </span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono tabular-nums ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search input & Movement toggle */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar agencia o sistema..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={UI_LOCK.input}
              style={{ paddingLeft: '2.25rem', width: '16rem' }}
            />
          </div>

          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl px-3 py-2 shadow-xs hover:border-slate-300 dark:hover:border-white/20 transition-colors">
            <input
              type="checkbox"
              checked={onlyWithMovements}
              onChange={(e) => setOnlyWithMovements(e.target.checked)}
              className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
            />
            <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap">Con ventas</span>
          </label>
        </div>
      </div>

      {/* 3. KPI Summary Unified Bar */}
      <div className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-white/10">
        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' flex items-center gap-1.5'}>
            <Coins className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            Venta Bruta Total
          </span>
          <div className={UI_LOCK.kpiValue + ' mt-1.5'}>
            {formatCurrency(currentKpiTotals.venta, currentKpiTotals.moneda)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono tabular-nums block mt-1">
            {currentKpiTotals.registrosCount} registros
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' flex items-center gap-1.5'}>
            <Receipt className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            Comisiones
          </span>
          <div className={UI_LOCK.kpiValue + ' mt-1.5'}>
            {formatCurrency(currentKpiTotals.comision, currentKpiTotals.moneda)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono tabular-nums block mt-1">
            {currentKpiTotals.venta > 0 ? `${((currentKpiTotals.comision / currentKpiTotals.venta) * 100).toFixed(1)}% prom.` : '0%'}
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' flex items-center gap-1.5'}>
            <Award className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            Premios Pagados
          </span>
          <div className={UI_LOCK.kpiValue + ' mt-1.5'}>
            {formatCurrency(currentKpiTotals.premios, currentKpiTotals.moneda)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono block mt-1">
            Pagos en taquillas
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' flex items-center gap-1.5'}>
            <Wallet className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            Utilidad Operadora
          </span>
          <div className={`${UI_LOCK.kpiValue} mt-1.5 ${
            currentKpiTotals.utilOp < 0 ? 'text-rose-600 dark:text-rose-400' : ''
          }`}>
            {formatCurrency(currentKpiTotals.utilOp, currentKpiTotals.moneda)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono block mt-1">
            Neto para la Banca
          </span>
        </div>

        <div className="p-4 sm:p-5 col-span-2 lg:col-span-1">
          <span className={UI_LOCK.kpiLabel + ' flex items-center gap-1.5'}>
            <Building2 className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            Utilidad Agencias
          </span>
          <div className={`${UI_LOCK.kpiValue} mt-1.5 ${
            currentKpiTotals.utilAg < 0 ? 'text-rose-600 dark:text-rose-400' : ''
          }`}>
            {formatCurrency(currentKpiTotals.utilAg, currentKpiTotals.moneda)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono block mt-1">
            Participación Ag.
          </span>
        </div>
      </div>

      {/* 4. Tables per Currency */}
      {activeCurrenciesToRender.map((curr) => {
        const currData = currencyGroupedData[curr];
        if (!currData) return null;
        const summaries = currData.summaries;
        const totals = currData.totals;

        if (summaries.length === 0 && activeCurrencyTab === 'TODAS') {
          return null;
        }

        return (
          <div key={curr} id="tour-ventareal-table" className={UI_LOCK.tableContainer}>
            {/* Currency Banner Header */}
            <div className="p-4 bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-zinc-50 uppercase tracking-wider">
                  Movimientos en {curr}
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-mono tabular-nums font-semibold border border-slate-200/80 dark:border-white/10">
                  {summaries.length} agencias / {totals.registrosCount} registros
                </span>
              </div>

              <div className="text-xs font-mono tabular-nums font-bold text-slate-600 dark:text-zinc-400">
                Utilidad Operadora:{' '}
                <span className={totals.utilOp >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                  {formatCurrency(totals.utilOp, curr)}
                </span>
              </div>
            </div>

            {/* Table or Empty State */}
            {summaries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                No hay ventas registradas en {curr} para el período seleccionado.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className={UI_LOCK.table}>
                  <thead className={UI_LOCK.tableThead}>
                    <tr>
                      <th className="py-3 px-3 text-center w-10">#</th>
                      <th className="py-3 px-4">Agencia</th>
                      <th className="py-3 px-3">Sistemas</th>
                      <th className="py-3 px-3 text-right">Venta Bruta</th>
                      <th className="py-3 px-3 text-right">Comisión</th>
                      <th className="py-3 px-3 text-right">Premios</th>
                      <th className="py-3 px-3 text-right">Venta Neta</th>
                      <th className="py-3 px-3 text-right">Part. Ag.</th>
                      <th className="py-3 px-3 text-right">Utilidad Op.</th>
                      <th className="py-3 px-3 text-center w-12">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 font-mono tabular-nums">
                    {summaries.map((ag, idx) => {
                      const expandKey = `${curr}_${ag.agenciaNombre}`;
                      const isExpanded = Boolean(expandedAgencies[expandKey]);

                      return (
                        <React.Fragment key={ag.agenciaNombre}>
                          <tr className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                            <td className="py-3 px-3 text-center text-slate-400 dark:text-zinc-500 text-[11px] font-mono">
                              {idx + 1}
                            </td>

                            <td className="py-3 px-4 font-sans">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900 dark:text-zinc-50 text-xs whitespace-nowrap">
                                  {ag.agenciaNombre}
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-3 font-sans">
                              <div className="flex flex-wrap gap-1 max-w-[200px]">
                                {ag.sistemas.map((sys) => (
                                  <span
                                    key={sys}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 whitespace-nowrap"
                                  >
                                    <Monitor className="w-2.5 h-2.5 text-slate-400 dark:text-zinc-400" />
                                    {sys}
                                  </span>
                                ))}
                              </div>
                            </td>

                            <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-zinc-50 whitespace-nowrap">
                              {formatCurrency(ag.venta, curr)}
                            </td>

                            <td className="py-3 px-3 text-right text-slate-600 dark:text-zinc-300 whitespace-nowrap">
                              <div className="flex flex-col items-end">
                                <span>{formatCurrency(ag.comision, curr)}</span>
                                {ag.venta > 0 && (
                                  <span className="text-[9.5px] text-slate-400 dark:text-zinc-500">
                                    {((ag.comision / ag.venta) * 100).toFixed(1)}%
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 text-right text-slate-700 dark:text-zinc-300 whitespace-nowrap">
                              {formatCurrency(ag.premios, curr)}
                            </td>

                            <td className="py-3 px-3 text-right font-bold whitespace-nowrap">
                              <span className={ag.neto >= 0 ? 'text-slate-900 dark:text-zinc-50' : 'text-rose-600 dark:text-rose-400'}>
                                {formatCurrency(ag.neto, curr)}
                              </span>
                            </td>

                            <td className="py-3 px-3 text-right text-slate-700 dark:text-zinc-300 whitespace-nowrap">
                              <div className="flex flex-col items-end">
                                <span>{formatCurrency(ag.utilAg, curr)}</span>
                                <span className="text-[9.5px] text-slate-400 dark:text-zinc-500">
                                  {ag.participacionPct}%
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-3 text-right font-bold whitespace-nowrap">
                              <span className={ag.utilOp >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                {formatCurrency(ag.utilOp, curr)}
                              </span>
                            </td>

                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => toggleExpand(expandKey)}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  isExpanded
                                    ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                                    : 'text-slate-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800'
                                }`}
                                title="Ver desglose por sistema"
                              >
                                {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              </button>
                            </td>
                          </tr>

                          {/* Subtable: Breakdown per system */}
                          {isExpanded && (
                            <tr className="bg-slate-50/70 dark:bg-zinc-950/50">
                              <td colSpan={10} className="p-3 pl-10 sm:pl-12">
                                <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 p-3 space-y-2 shadow-xs">
                                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80 dark:border-white/10 text-[11px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                    <span className="flex items-center gap-1.5">
                                      <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                      <span>Desglose por Sistema ({ag.systemDetails.length})</span>
                                    </span>
                                    <span>Agencia: {ag.agenciaNombre}</span>
                                  </div>

                                  <table className="w-full text-left text-[11px] font-mono tabular-nums">
                                    <thead className="text-[9px] uppercase text-slate-500 dark:text-zinc-400 border-b border-slate-200/80 dark:border-white/10">
                                      <tr>
                                        <th className="py-1.5 px-2 font-sans">Sistema</th>
                                        <th className="py-1.5 px-2 font-sans">Fechas Registradas</th>
                                        <th className="py-1.5 px-2 text-right">Venta</th>
                                        <th className="py-1.5 px-2 text-right">Comisión</th>
                                        <th className="py-1.5 px-2 text-right">Premios</th>
                                        <th className="py-1.5 px-2 text-right">Neto</th>
                                        <th className="py-1.5 px-2 text-right">Util. Ag.</th>
                                        <th className="py-1.5 px-2 text-right">Util. Op.</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                                      {ag.systemDetails.map((sys) => (
                                        <tr key={sys.sistema} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                                          <td className="py-1.5 px-2 font-bold font-sans text-slate-900 dark:text-zinc-50 flex items-center gap-1.5">
                                            <Monitor className="w-3 h-3 text-slate-400 dark:text-zinc-400 shrink-0" />
                                            <span>{sys.sistema}</span>
                                          </td>
                                          <td className="py-1.5 px-2 font-sans text-slate-500 dark:text-zinc-400 text-[10px]">
                                            {sys.fechas.map(formatDate).join(', ') || 'N/A'} ({sys.count} reg.)
                                          </td>
                                          <td className="py-1.5 px-2 text-right text-slate-900 dark:text-zinc-50">
                                            {formatCurrency(sys.venta, curr)}
                                          </td>
                                          <td className="py-1.5 px-2 text-right text-slate-600 dark:text-zinc-300">
                                            {formatCurrency(sys.comision, curr)}
                                          </td>
                                          <td className="py-1.5 px-2 text-right text-slate-700 dark:text-zinc-300">
                                            {formatCurrency(sys.premios, curr)}
                                          </td>
                                          <td className={`py-1.5 px-2 text-right font-semibold ${sys.neto < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-zinc-50'}`}>
                                            {formatCurrency(sys.neto, curr)}
                                          </td>
                                          <td className="py-1.5 px-2 text-right text-slate-700 dark:text-zinc-300">
                                            {formatCurrency(sys.utilAg, curr)}
                                          </td>
                                          <td className={`py-1.5 px-2 text-right font-bold ${sys.utilOp >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                            {formatCurrency(sys.utilOp, curr)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>

                  {/* Grand Totals Footer */}
                  <tfoot className="bg-slate-50 dark:bg-zinc-950/60 border-t border-slate-200 dark:border-white/10 font-mono tabular-nums text-xs">
                    <tr>
                      <td colSpan={3} className="py-3 px-4 font-bold text-slate-900 dark:text-zinc-50 font-sans uppercase">
                        TOTAL {curr} ({totals.agenciasCount} AGENCIAS / {totals.registrosCount} MOVIMIENTOS)
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-zinc-50">
                        {formatCurrency(totals.venta, curr)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-slate-700 dark:text-zinc-300">
                        {formatCurrency(totals.comision, curr)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-zinc-50">
                        {formatCurrency(totals.premios, curr)}
                      </td>
                      <td className={`py-3 px-3 text-right font-bold ${totals.neto < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-zinc-50'}`}>
                        {formatCurrency(totals.neto, curr)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-zinc-50">
                        {formatCurrency(totals.utilAg, curr)}
                      </td>
                      <td className={`py-3 px-3 text-right font-bold ${totals.utilOp >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {formatCurrency(totals.utilOp, curr)}
                      </td>
                      <td className="py-3 px-3"></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default RealSalesTab;
