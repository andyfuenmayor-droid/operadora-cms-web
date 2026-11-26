import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, normalizarMoneda } from '../../utils/formatters';
import {
  getConsolidatedPayments,
  getConsolidatedExpenses,
  type ConsolidatedPaymentItem,
  type ConsolidatedExpenseItem,
} from '../../utils/consolidations';
import type { Agency } from '../../types';
import {
  Building2,
  Calendar,
  DollarSign,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Search,
  Download,
  FileSpreadsheet,
  FileText,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Receipt,
  CreditCard,
  QrCode,
  Layers,
  Clock,
  Printer,
  Coins,
  History,
  CalendarDays,
} from 'lucide-react';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';

interface CycleHistoryRow {
  id: string;
  tipo_periodo: 'semanal' | 'mensual';
  periodo_label: string;
  rango_fechas: string;
  fecha_desde: string;
  fecha_hasta: string;
  arrastre_inicial: number;
  venta_neta: number;
  efectivo_qr: number;
  bancos: number;
  reposicion_premios: number;
  gastos: number;
  saldo_final: number;
  is_active_cycle: boolean;
  status: 'pagado' | 'pendiente' | 'favor';
  // Detailed voucher collections
  vouchers: {
    cobradores_qr: any[];
    bancos: any[];
    gastos: any[];
    reposicion_premios: any[];
    ventas_sistemas: any[];
  };
}

export const AgencyCycleHistoryTab: React.FC<{ initialAgency?: string }> = ({ initialAgency }) => {
  const { effectiveUserId, systemCycle } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [selectedCurrency, setSelectedCurrency] = useState<'BS' | 'USD' | 'COP'>('BS');
  const [periodicity, setPeriodicity] = useState<'semanal' | 'mensual'>('semanal');
  const [selectedAgencyName, setSelectedAgencyName] = useState<string>('');
  const [agencySearchQuery, setAgencySearchQuery] = useState('');

  // Data states
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [closures, setClosures] = useState<any[]>([]);
  const [activeSales, setActiveSales] = useState<any[]>([]);
  const [rawDailyPayments, setRawDailyPayments] = useState<any[]>([]);
  const [rawBankPayments, setRawBankPayments] = useState<any[]>([]);
  const [rawDailyExpenses, setRawDailyExpenses] = useState<any[]>([]);
  const [rawManualPayments, setRawManualPayments] = useState<any[]>([]);
  const [rawManualExpenses, setRawManualExpenses] = useState<any[]>([]);

  // Drawer modal state for drilldown
  const [selectedDrilldownRow, setSelectedDrilldownRow] = useState<CycleHistoryRow | null>(null);

  const loadAllHistoryData = async () => {
    if (!effectiveUserId) return;
    setIsLoading(true);

    try {
      const [
        agRes,
        cRes,
        sRes,
        pdRes,
        pbRes,
        gdRes,
        psRes,
        gRes
      ] = await Promise.all([
        supabase.from('agencias').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        supabase.from('cierres_semanales').select('*').eq('user_id', effectiveUserId).order('fecha_cierre', { ascending: false }),
        supabase.from('carga_actual').select('*').eq('user_id', effectiveUserId),
        supabase.from('cda_pagos_diarios').select('*').eq('user_id', effectiveUserId),
        supabase.from('cda_pagos_bancarios').select('*').eq('user_id', effectiveUserId).eq('confirmado', true),
        supabase.from('cda_gastos_diarios').select('*').eq('user_id', effectiveUserId),
        supabase.from('pagos_semana').select('*').eq('user_id', effectiveUserId),
        supabase.from('gastos').select('*').eq('user_id', effectiveUserId),
      ]);

      const agList = agRes.data || [];
      setAgencies(agList);
      setClosures(cRes.data || []);
      setActiveSales(sRes.data || []);
      setRawDailyPayments(pdRes.data || []);
      setRawBankPayments(pbRes.data || []);
      setRawDailyExpenses(gdRes.data || []);
      setRawManualPayments(psRes.data || []);
      setRawManualExpenses(gRes.data || []);

      if (!selectedAgencyName && agList.length > 0) {
        if (initialAgency && agList.some(a => a.nombre_agencia.toUpperCase() === initialAgency.toUpperCase())) {
          setSelectedAgencyName(initialAgency.toUpperCase());
        } else {
          setSelectedAgencyName(agList[0].nombre_agencia.toUpperCase());
        }
      }
    } catch (err) {
      console.error('Error loading agency history data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllHistoryData();

    if (!effectiveUserId) return;

    const channel = supabase
      .channel('realtime_agency_history')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cierres_semanales' }, () => loadAllHistoryData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cda_pagos_diarios' }, () => loadAllHistoryData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cda_pagos_bancarios' }, () => loadAllHistoryData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cda_gastos_diarios' }, () => loadAllHistoryData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pagos_semana' }, () => loadAllHistoryData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gastos' }, () => loadAllHistoryData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'carga_actual' }, () => loadAllHistoryData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agencias' }, () => loadAllHistoryData())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [effectiveUserId]);

  const currentAgency = useMemo(() => {
    return agencies.find((a) => a.nombre_agencia.toUpperCase() === selectedAgencyName.toUpperCase()) || null;
  }, [agencies, selectedAgencyName]);

  // Compute Weekly Rows for the selected agency and currency
  const weeklyHistoryRows = useMemo<CycleHistoryRow[]>(() => {
    if (!selectedAgencyName || !currentAgency) return [];

    const agencyNom = selectedAgencyName.toUpperCase();
    const mon = selectedCurrency;
    const colIni = mon === 'BS' ? 'saldo_inicial_bs' : mon === 'USD' ? 'saldo_inicial_usd' : 'saldo_inicial_cop';

    const list: CycleHistoryRow[] = [];

    // 1. ACTIVE CYCLE ROW (Open cycle in progress)
    const curArrastre = Math.abs(Number(currentAgency[colIni] || 0)) < 0.0001 ? 0 : Number(currentAgency[colIni] || 0);

    // Active sales
    const agActiveSales = activeSales.filter(
      (s) => s.agencia.toUpperCase() === agencyNom && normalizarMoneda(s.moneda) === mon
    );
    const activeVentaNeta = agActiveSales.reduce((sum, curr) => sum + Number(curr.neto || curr.util_op || 0), 0);

    // Active daily payments in cycle range
    const cycleDesde = systemCycle?.desde || '';
    const cycleHasta = systemCycle?.hasta || '';

    // Daily payments grouping to avoid duplicating supervisor custody and accounting for cobradores
    const agDailyFiltered = rawDailyPayments.filter((p) => {
      const matchAg = (p.agencia || p.nombre_agency || '').trim().toUpperCase() === agencyNom;
      const matchMon = normalizarMoneda(p.moneda) === mon;
      const isRech = Boolean(p.rechazado) || String(p.estado || '').toUpperCase() === 'RECHAZADO';
      const isConf = Boolean(p.confirmado) || Boolean(p.confirmado_supervisor) || Boolean(p.fecha_escaneo_cobrador);
      if (!matchAg || !matchMon || !isConf || isRech) return false;

      const fOperativa = String(p.fecha || p.created_at || '').slice(0, 10);
      const fEscaneo = String(p.fecha_escaneo_cobrador || '').slice(0, 10);
      const fLiquidacion = String(p.fecha_liquidacion_admin || '').slice(0, 10);

      const inOperativa = fOperativa && (!cycleDesde || fOperativa >= cycleDesde) && (!cycleHasta || fOperativa <= cycleHasta);
      const inEscaneo = fEscaneo && (!cycleDesde || fEscaneo >= cycleDesde) && (!cycleHasta || fEscaneo <= cycleHasta);
      const inLiquidacion = fLiquidacion && (!cycleDesde || fLiquidacion >= cycleDesde) && (!cycleHasta || fLiquidacion <= cycleHasta);

      return inOperativa || inEscaneo || inLiquidacion;
    });

    const histPdGroup = {
      admin: [] as any[],
      cobrador: [] as any[],
      comercializador: [] as any[],
      supervisorCustodia: [] as any[],
    };

    agDailyFiltered.forEach((p) => {
      const tipoP = String(p.tipo_pago || 'EFECTIVO').trim().toUpperCase();
      const isCob = Boolean(p.qr_token) || tipoP.includes('COBRADOR');
      const isAdmin =
        tipoP.includes('ADMIN') ||
        tipoP.includes('ENTREGADO A ADMIN') ||
        tipoP.includes('ENTREGA_ADMIN') ||
        (p.confirmado_por && String(p.confirmado_por).trim().length > 0 && !tipoP.includes('SUPERVISOR'));
      const isComercializador = tipoP.includes('COMERCIALIZADOR');
      const isSupervisor = tipoP.includes('SUPERVISOR') || tipoP === 'ENTREGADO A SUPERVISOR';

      if (isAdmin) {
        histPdGroup.admin.push(p);
      } else if (isCob) {
        histPdGroup.cobrador.push(p);
      } else if (isComercializador) {
        histPdGroup.comercializador.push(p);
      } else if (isSupervisor) {
        histPdGroup.supervisorCustodia.push(p);
      } else {
        histPdGroup.admin.push(p);
      }
    });

    const agCobradorList = histPdGroup.cobrador;
    const cobradorTot = agCobradorList.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);
    const adminSum = histPdGroup.admin.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);
    const comercializadorSum = histPdGroup.comercializador.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);
    const supervisorSum = histPdGroup.supervisorCustodia.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);

    const turnedOver = adminSum + cobradorTot;
    const excessCustodia = Math.max(0, supervisorSum - turnedOver);
    const remanenteCustodia = (turnedOver === 0 && excessCustodia > 0) ? excessCustodia : 0;

    const efectivoTaquillaTot = adminSum + comercializadorSum + remanenteCustodia;
    const totalEfectivoQR = efectivoTaquillaTot + cobradorTot;

    // Active bank transfers
    const agBankList = rawBankPayments.filter((p) => {
      const matchAg = (p.agencia || '').trim().toUpperCase() === agencyNom;
      const matchMon = normalizarMoneda(p.moneda) === mon;
      const fStr = String(p.fecha || p.created_at || '').slice(0, 10);
      const inCycle = (!cycleDesde || fStr >= cycleDesde) && (!cycleHasta || fStr <= cycleHasta);
      return matchAg && matchMon && inCycle && !p.rechazado;
    });
    const bancosTot = agBankList.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);

    // Active prize replenishments & manual payments
    const agManualPrem = rawManualPayments.filter((p) => {
      const matchAg = (p.agencia || '').trim().toUpperCase() === agencyNom;
      const matchMon = normalizarMoneda(p.moneda) === mon;
      const isPrem = String(p.tipo_pago || '').toUpperCase().includes('PREMIO') || String(p.referencia || '').toUpperCase().includes('PREMIO');
      return matchAg && matchMon && isPrem && !p.rechazado;
    });
    const reposicionPremiosTot = agManualPrem.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);

    // Active manual & daily expenses
    const agExpList = [
      ...rawDailyExpenses.filter((g) => {
        const matchAg = (g.agencia || g.nombre_agency || '').trim().toUpperCase() === agencyNom;
        const matchMon = normalizarMoneda(g.moneda) === mon;
        const fStr = String(g.fecha || g.created_at || '').slice(0, 10);
        const inCycle = (!cycleDesde || fStr >= cycleDesde) && (!cycleHasta || fStr <= cycleHasta);
        return matchAg && matchMon && inCycle && (g.confirmado || g.confirmado_supervisor) && !g.rechazado;
      }),
      ...rawManualExpenses.filter((g) => {
        const matchAg = (g.agencia || '').trim().toUpperCase() === agencyNom;
        const matchMon = normalizarMoneda(g.moneda) === mon;
        return matchAg && matchMon && !g.rechazado;
      }),
    ];
    const gastosTot = agExpList.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);

    const activeFinal = Math.round((curArrastre + activeVentaNeta - totalEfectivoQR - bancosTot + reposicionPremiosTot - gastosTot) * 100) / 100;

    let activeStatus: 'pagado' | 'pendiente' | 'favor' = 'pagado';
    if (Math.abs(activeFinal) < 0.1) activeStatus = 'pagado';
    else if (activeFinal > 0) activeStatus = 'pendiente';
    else activeStatus = 'favor';

    list.push({
      id: `active_sem_${systemCycle.semana}`,
      tipo_periodo: 'semanal',
      periodo_label: `Semana ${systemCycle.semana} (Ciclo Abierto)`,
      rango_fechas: `${systemCycle.desde} al ${systemCycle.hasta}`,
      fecha_desde: systemCycle.desde,
      fecha_hasta: systemCycle.hasta,
      arrastre_inicial: curArrastre,
      venta_neta: activeVentaNeta,
      efectivo_qr: totalEfectivoQR,
      bancos: bancosTot,
      reposicion_premios: reposicionPremiosTot,
      gastos: gastosTot,
      saldo_final: activeFinal,
      is_active_cycle: true,
      status: activeStatus,
      vouchers: {
        cobradores_qr: agCobradorList,
        bancos: agBankList,
        gastos: agExpList,
        reposicion_premios: agManualPrem,
        ventas_sistemas: agActiveSales,
      },
    });

    // 2. CLOSED CYCLES FROM cierres_semanales
    const pastAgencyClosures = closures.filter(
      (c) => c.entidad.toUpperCase() === agencyNom && normalizarMoneda(c.moneda) === mon
    );

    pastAgencyClosures.forEach((c) => {
      let cStatus: 'pagado' | 'pendiente' | 'favor' = 'pagado';
      const cFinal = Number(c.saldo_final || 0);
      if (Math.abs(cFinal) < 0.1) cStatus = 'pagado';
      else if (cFinal > 0) cStatus = 'pendiente';
      else cStatus = 'favor';

      // Parse dates from periodo string (e.g. "2026-08-31 al 2026-09-06")
      let pDesde = '', pHasta = '';
      if (c.periodo && c.periodo.includes(' al ')) {
        const parts = c.periodo.split(' al ');
        pDesde = parts[0].trim();
        pHasta = parts[1].trim();
      }

      // Filter historical vouchers in that period
      const histCob = rawDailyPayments.filter((p) => {
        const matchAg = (p.agencia || p.nombre_agency || '').trim().toUpperCase() === agencyNom;
        const matchMon = normalizarMoneda(p.moneda) === mon;
        const fStr = String(p.fecha || p.created_at || '').slice(0, 10);
        const inCycle = (!pDesde || fStr >= pDesde) && (!pHasta || fStr <= pHasta);
        return matchAg && matchMon && inCycle && !p.rechazado;
      });

      const histBank = rawBankPayments.filter((p) => {
        const matchAg = (p.agencia || '').trim().toUpperCase() === agencyNom;
        const matchMon = normalizarMoneda(p.moneda) === mon;
        const fStr = String(p.fecha || p.created_at || '').slice(0, 10);
        const inCycle = (!pDesde || fStr >= pDesde) && (!pHasta || fStr <= pHasta);
        return matchAg && matchMon && inCycle && !p.rechazado;
      });

      const histExp = rawDailyExpenses.filter((g) => {
        const matchAg = (g.agencia || g.nombre_agency || '').trim().toUpperCase() === agencyNom;
        const matchMon = normalizarMoneda(g.moneda) === mon;
        const fStr = String(g.fecha || g.created_at || '').slice(0, 10);
        const inCycle = (!pDesde || fStr >= pDesde) && (!pHasta || fStr <= pHasta);
        return matchAg && matchMon && inCycle && !g.rechazado;
      });

      const arrastrePast = Math.abs(Number(c.saldo_anterior || 0)) < 0.0001 ? 0 : Number(c.saldo_anterior || 0);
      const vtaPast = Number(c.utilidad_semana || 0);
      const gastosPast = Number(c.gastos || 0);
      const movsPast = Number(c.movimientos || 0);

      // Distinguish bank vs QR from movements or vouchers
      const pastCobTot = histCob.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);
      const pastBankTot = histBank.reduce((sum, curr) => sum + Number(curr.monto || 0), 0);

      list.push({
        id: `closed_${c.id}`,
        tipo_periodo: 'semanal',
        periodo_label: c.periodo ? `Ciclo ${c.periodo}` : `Cierre ${formatDate(c.fecha_cierre)}`,
        rango_fechas: c.periodo || formatDate(c.fecha_cierre),
        fecha_desde: pDesde,
        fecha_hasta: pHasta,
        arrastre_inicial: arrastrePast,
        venta_neta: vtaPast,
        efectivo_qr: pastCobTot,
        bancos: pastBankTot > 0 ? pastBankTot : Math.max(0, -movsPast - pastCobTot - gastosPast),
        reposicion_premios: Math.max(0, movsPast + pastCobTot + pastBankTot + gastosPast),
        gastos: gastosPast,
        saldo_final: cFinal,
        is_active_cycle: false,
        status: cStatus,
        vouchers: {
          cobradores_qr: histCob,
          bancos: histBank,
          gastos: histExp,
          reposicion_premios: [],
          ventas_sistemas: [],
        },
      });
    });

    return list;
  }, [
    selectedAgencyName,
    currentAgency,
    selectedCurrency,
    activeSales,
    rawDailyPayments,
    rawBankPayments,
    rawDailyExpenses,
    rawManualPayments,
    rawManualExpenses,
    closures,
    systemCycle,
  ]);

  // Compute Monthly Aggregated Rows
  const monthlyHistoryRows = useMemo<CycleHistoryRow[]>(() => {
    if (weeklyHistoryRows.length === 0) return [];

    const monthMap = new Map<string, CycleHistoryRow[]>();

    weeklyHistoryRows.forEach((row) => {
      const dateKey = row.fecha_desde || row.fecha_hasta || '';
      const ym = dateKey.length >= 7 ? dateKey.slice(0, 7) : '2026-09';
      if (!monthMap.has(ym)) {
        monthMap.set(ym, []);
      }
      monthMap.get(ym)!.push(row);
    });

    const months: CycleHistoryRow[] = [];

    monthMap.forEach((rowsInMonth, ym) => {
      // Sort oldest to newest to get accurate initial and final balances
      const sorted = [...rowsInMonth].sort((a, b) => (a.fecha_desde || '').localeCompare(b.fecha_desde || ''));
      const oldestRow = sorted[0];
      const newestRow = sorted[sorted.length - 1];

      const [yStr, mStr] = ym.split('-');
      const monthNames = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
      ];
      const mIndex = parseInt(mStr, 10) - 1;
      const mName = monthNames[mIndex] || ym;
      const monthLabel = `${mName} ${yStr}`;

      const totalVenta = sorted.reduce((sum, r) => sum + r.venta_neta, 0);
      const totalEf = sorted.reduce((sum, r) => sum + r.efectivo_qr, 0);
      const totalBan = sorted.reduce((sum, r) => sum + r.bancos, 0);
      const totalPrem = sorted.reduce((sum, r) => sum + r.reposicion_premios, 0);
      const totalG = sorted.reduce((sum, r) => sum + r.gastos, 0);
      const saldoIniMonth = oldestRow.arrastre_inicial;
      const saldoFinMonth = newestRow.saldo_final;

      let mStatus: 'pagado' | 'pendiente' | 'favor' = 'pagado';
      if (Math.abs(saldoFinMonth) < 0.1) mStatus = 'pagado';
      else if (saldoFinMonth > 0) mStatus = 'pendiente';
      else mStatus = 'favor';

      const combinedVouchers = {
        cobradores_qr: sorted.flatMap((r) => r.vouchers.cobradores_qr),
        bancos: sorted.flatMap((r) => r.vouchers.bancos),
        gastos: sorted.flatMap((r) => r.vouchers.gastos),
        reposicion_premios: sorted.flatMap((r) => r.vouchers.reposicion_premios),
        ventas_sistemas: sorted.flatMap((r) => r.vouchers.ventas_sistemas),
      };

      months.push({
        id: `month_${ym}`,
        tipo_periodo: 'mensual',
        periodo_label: monthLabel,
        rango_fechas: `${ym}-01 al fin de mes (${sorted.length} semanas)`,
        fecha_desde: `${ym}-01`,
        fecha_hasta: `${ym}-31`,
        arrastre_inicial: saldoIniMonth,
        venta_neta: totalVenta,
        efectivo_qr: totalEf,
        bancos: totalBan,
        reposicion_premios: totalPrem,
        gastos: totalG,
        saldo_final: saldoFinMonth,
        is_active_cycle: sorted.some((r) => r.is_active_cycle),
        status: mStatus,
        vouchers: combinedVouchers,
      });
    });

    return months.sort((a, b) => (b.fecha_desde || '').localeCompare(a.fecha_desde || ''));
  }, [weeklyHistoryRows]);

  const activeRows = periodicity === 'semanal' ? weeklyHistoryRows : monthlyHistoryRows;

  // KPI calculations
  const kpis = useMemo(() => {
    if (activeRows.length === 0) {
      return { saldoActual: 0, ventaNetaTotal: 0, cobrosTotal: 0, premiosTotal: 0, gastosTotal: 0 };
    }
    const latest = activeRows[0];
    const totalVenta = activeRows.reduce((sum, r) => sum + r.venta_neta, 0);
    const totalCobros = activeRows.reduce((sum, r) => sum + r.efectivo_qr + r.bancos, 0);
    const totalPremios = activeRows.reduce((sum, r) => sum + r.reposicion_premios, 0);
    const totalGastos = activeRows.reduce((sum, r) => sum + r.gastos, 0);

    return {
      saldoActual: latest.saldo_final,
      ventaNetaTotal: totalVenta,
      cobrosTotal: totalCobros,
      premiosTotal: totalPremios,
      gastosTotal: totalGastos,
    };
  }, [activeRows]);

  // Filtered agencies for dropdown search
  const filteredAgencies = useMemo(() => {
    if (!agencySearchQuery) return agencies;
    const q = agencySearchQuery.toUpperCase();
    return agencies.filter((a) => a.nombre_agencia.toUpperCase().includes(q));
  }, [agencies, agencySearchQuery]);

  // CSV Export handler
  const handleExportCSV = () => {
    if (activeRows.length === 0) return;
    const headers = [
      'Período',
      'Rango Fechas',
      'Arrastre Inicial',
      'Ganancia/Pérdida (Venta Neta)',
      'Efectivo y QR',
      'Gestión Bancaria',
      'Reposición de Premios',
      'Gastos',
      'Saldo Final',
      'Estado',
    ];

    const rows = activeRows.map((r) => [
      `"${r.periodo_label}"`,
      `"${r.rango_fechas}"`,
      r.arrastre_inicial.toFixed(2),
      r.venta_neta.toFixed(2),
      r.efectivo_qr.toFixed(2),
      r.bancos.toFixed(2),
      r.reposicion_premios.toFixed(2),
      r.gastos.toFixed(2),
      r.saldo_final.toFixed(2),
      r.status.toUpperCase(),
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `Historial_${selectedAgencyName}_${selectedCurrency}_${periodicity}_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header & Controls Card */}
      <div className={UI_LOCK.card + ' p-5 sm:p-6 space-y-5'}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2.5 tracking-tight">
              <span className={UI_LOCK.headerIconWrap}>
                <Layers className="w-5 h-5" />
              </span>
              Histórico Individual por Taquilla
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
              Kardex y estado de cuenta cronológico de ganancias, recaudaciones de efectivo, bancos y reposición de premios.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportCSV}
              disabled={activeRows.length === 0}
              className={UI_LOCK.buttonPrimary + ' text-xs'}
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>

            <button
              onClick={() => window.print()}
              className={UI_LOCK.buttonSecondary + ' text-xs'}
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir
            </button>

            <button
              onClick={loadAllHistoryData}
              disabled={isLoading}
              className={UI_LOCK.buttonSecondary + ' text-xs'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-200/80 dark:border-white/10">
          {/* 1. Agency Selector */}
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mb-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
              <span>Seleccionar Taquilla / Agencia</span>
            </label>
            <select
              value={selectedAgencyName}
              onChange={(e) => setSelectedAgencyName(e.target.value)}
              className={UI_LOCK.select + ' font-semibold'}
            >
              {agencies.map((ag) => (
                <option key={ag.id} value={ag.nombre_agencia.toUpperCase()}>
                  {ag.nombre_agencia.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Currency Selector */}
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mb-1.5">
              <Coins className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
              <span>Moneda</span>
            </label>
            <div className="flex items-center bg-slate-100 dark:bg-zinc-950 p-1 rounded-xl border border-slate-200/80 dark:border-white/10">
              {(['BS', 'USD', 'COP'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setSelectedCurrency(m)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer font-mono ${
                    selectedCurrency === m
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Periodicity Switch (Semanal / Mensual) */}
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mb-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
              <span>Periodicidad</span>
            </label>
            <div className="flex items-center bg-slate-100 dark:bg-zinc-950 p-1 rounded-xl border border-slate-200/80 dark:border-white/10">
              <button
                onClick={() => setPeriodicity('semanal')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  periodicity === 'semanal'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Semanal (Ciclos)</span>
              </button>
              <button
                onClick={() => setPeriodicity('mensual')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  periodicity === 'mensual'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Mensual</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Unified KPI Bar for Selected Agency */}
      <div className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-white/10">
        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' block mb-1.5'}>
            Saldo Actual Acumulado
          </span>
          <div
            className={`text-lg sm:text-xl font-bold font-mono tabular-nums tracking-tight ${
              kpis.saldoActual > 0
                ? 'text-rose-600 dark:text-rose-400'
                : kpis.saldoActual < 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-900 dark:text-zinc-50'
            }`}
          >
            {formatCurrency(kpis.saldoActual, selectedCurrency)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 flex items-center gap-1 mt-1">
            {kpis.saldoActual > 0 ? (
              <>
                <AlertTriangle className="w-3 h-3 text-rose-500" />
                <span>Saldo pendiente por cobrar</span>
              </>
            ) : kpis.saldoActual < 0 ? (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                <span>Saldo a favor de la agencia</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                <span>Taquilla al día</span>
              </>
            )}
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' block mb-1.5'}>
            Utilidad Neta Total
          </span>
          <div
            className={`text-lg sm:text-xl font-bold font-mono tabular-nums tracking-tight ${
              kpis.ventaNetaTotal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-zinc-50'
            }`}
          >
            {formatCurrency(kpis.ventaNetaTotal, selectedCurrency)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 block mt-1">
            Ganancia / Pérdida en ventas
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' block mb-1.5'}>
            Total Cobros Recaudados
          </span>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-zinc-50">
            {formatCurrency(kpis.cobrosTotal, selectedCurrency)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 block mt-1">
            Efectivo QR + Transferencias
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <span className={UI_LOCK.kpiLabel + ' block mb-1.5'}>
            Premios Repuestos
          </span>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-zinc-50">
            {formatCurrency(kpis.premiosTotal, selectedCurrency)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400 block mt-1">
            Abonos de la Operadora
          </span>
        </div>
      </div>

      {/* Main Historical Table */}
      <div className={UI_LOCK.tableContainer}>
        <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 dark:bg-zinc-950/60">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-50 uppercase tracking-wider flex items-center gap-2">
              <History className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
              <span>
                {periodicity === 'semanal' ? 'Historial Cronológico de Ciclos' : 'Historial Consolidado Mensual'}
              </span>
              <span className="text-indigo-600 dark:text-indigo-400">({selectedAgencyName})</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Haga clic en cualquier fila para desplegar el desglose de comprobantes, tokens QR y transferencias.
            </p>
          </div>

          <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold font-mono tabular-nums bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 self-start sm:self-auto">
            {activeRows.length} {periodicity === 'semanal' ? 'períodos' : 'meses'} registrados
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className={UI_LOCK.table}>
            <thead className={UI_LOCK.tableThead}>
              <tr>
                <th className="py-3 px-4">Período / Ciclo</th>
                <th className="py-3 px-4 text-right">Arrastre Inicial</th>
                <th className="py-3 px-4 text-right">Ganancia / Pérdida</th>
                <th className="py-3 px-4 text-right">(-) Efectivo/QR</th>
                <th className="py-3 px-4 text-right">(-) Gestión Banco</th>
                <th className="py-3 px-4 text-right">(+) Rep. Premios</th>
                <th className="py-3 px-4 text-right">(-) Gastos</th>
                <th className="py-3 px-4 text-right">Saldo Final</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-3 text-center">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 font-mono tabular-nums">
              {activeRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500 dark:text-zinc-400 font-sans">
                    No se encontraron registros históricos para esta agencia en {selectedCurrency}.
                  </td>
                </tr>
              ) : (
                activeRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedDrilldownRow(row)}
                    className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer group"
                  >
                    <td className="py-3.5 px-4 font-sans">
                      <div className="font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-1.5">
                        {row.periodo_label}
                        {row.is_active_cycle && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30">
                            Activo
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 block">{row.rango_fechas}</span>
                    </td>

                    <td className="py-3.5 px-4 text-right text-slate-600 dark:text-zinc-400">
                      {formatCurrency(row.arrastre_inicial, selectedCurrency)}
                    </td>

                    <td
                      className={`py-3.5 px-4 text-right font-semibold ${
                        row.venta_neta < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-zinc-50'
                      }`}
                    >
                      {row.venta_neta > 0 ? '+' : ''}
                      {formatCurrency(row.venta_neta, selectedCurrency)}
                    </td>

                    <td className="py-3.5 px-4 text-right text-slate-700 dark:text-zinc-300">
                      {row.efectivo_qr > 0 ? `-${formatCurrency(row.efectivo_qr, selectedCurrency)}` : '0.00'}
                    </td>

                    <td className="py-3.5 px-4 text-right text-slate-700 dark:text-zinc-300">
                      {row.bancos > 0 ? `-${formatCurrency(row.bancos, selectedCurrency)}` : '0.00'}
                    </td>

                    <td className="py-3.5 px-4 text-right text-slate-700 dark:text-zinc-300">
                      {row.reposicion_premios > 0
                        ? `+${formatCurrency(row.reposicion_premios, selectedCurrency)}`
                        : '0.00'}
                    </td>

                    <td className="py-3.5 px-4 text-right text-slate-700 dark:text-zinc-300">
                      {row.gastos > 0 ? `-${formatCurrency(row.gastos, selectedCurrency)}` : '0.00'}
                    </td>

                    <td
                      className={`py-3.5 px-4 text-right font-bold ${
                        row.saldo_final > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : row.saldo_final < 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-zinc-50'
                      }`}
                    >
                      {formatCurrency(row.saldo_final, selectedCurrency)}
                    </td>

                    <td className="py-3.5 px-4 text-center font-sans">
                      {row.status === 'pagado' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" /> Solvente
                        </span>
                      ) : row.status === 'pendiente' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30">
                          <AlertTriangle className="w-3 h-3" /> Por Cobrar
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30">
                          A Favor
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors mx-auto" />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-over Drawer for Detailed Drilldown */}
      <ModalDrawer
        isOpen={Boolean(selectedDrilldownRow)}
        onClose={() => setSelectedDrilldownRow(null)}
        title={`Detalle Auditado: ${selectedAgencyName}`}
        subtitle={selectedDrilldownRow ? `${selectedDrilldownRow.periodo_label} (${selectedDrilldownRow.rango_fechas})` : undefined}
        icon={<Receipt className="w-4 h-4" />}
        size="xl"
      >
        {selectedDrilldownRow && (
          <div className="space-y-6 text-xs font-sans">
            {/* Summary Balance Strip */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 grid grid-cols-3 gap-3 text-center">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-zinc-400 block uppercase font-semibold">Arrastre Inicial</span>
                <span className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                  {formatCurrency(selectedDrilldownRow.arrastre_inicial, selectedCurrency)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-zinc-400 block uppercase font-semibold">Venta Neta Período</span>
                <span
                  className={`text-xs font-mono tabular-nums font-bold ${
                    selectedDrilldownRow.venta_neta >= 0 ? 'text-slate-900 dark:text-zinc-50' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatCurrency(selectedDrilldownRow.venta_neta, selectedCurrency)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-zinc-400 block uppercase font-semibold">Saldo Final</span>
                <span
                  className={`text-xs font-mono tabular-nums font-bold ${
                    selectedDrilldownRow.saldo_final > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : selectedDrilldownRow.saldo_final < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-zinc-50'
                  }`}
                >
                  {formatCurrency(selectedDrilldownRow.saldo_final, selectedCurrency)}
                </span>
              </div>
            </div>

            {/* Section 1: Cobradores en Ruta QR */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                  <span>Recaudaciones en Ruta (Cobradores QR)</span>
                </h4>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                  -{formatCurrency(selectedDrilldownRow.efectivo_qr, selectedCurrency)}
                </span>
              </div>

              {selectedDrilldownRow.vouchers.cobradores_qr.length === 0 ? (
                <p className="text-slate-500 dark:text-zinc-400 text-[11px] p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/50 border border-slate-200/80 dark:border-white/10">
                  No hubo entregas a cobradores QR registradas en este período.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDrilldownRow.vouchers.cobradores_qr.map((v: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-zinc-50 block">
                          {v.qr_token || 'Recaudación QR'}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                          Fecha: {formatDate(v.fecha || v.created_at)} &bull; Cobrador:{' '}
                          {v.supervisor_nombre || v.cajero_nombre || 'Asignado'}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                        -{formatCurrency(v.monto, selectedCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section 2: Gestión Bancaria */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                  <span>Gestión Bancaria (Transferencias y Pago Móvil)</span>
                </h4>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                  -{formatCurrency(selectedDrilldownRow.bancos, selectedCurrency)}
                </span>
              </div>

              {selectedDrilldownRow.vouchers.bancos.length === 0 ? (
                <p className="text-slate-500 dark:text-zinc-400 text-[11px] p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/50 border border-slate-200/80 dark:border-white/10">
                  No hubo transferencias bancarias registradas en este período.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDrilldownRow.vouchers.bancos.map((v: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-zinc-50 block">
                          {v.referencia ? `REF: ${v.referencia}` : 'Transferencia Bancaria'}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                          Fecha: {formatDate(v.fecha || v.created_at)} &bull; Pagador:{' '}
                          {v.datos_pagador || v.pagador || 'Agencia'}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                        -{formatCurrency(v.monto, selectedCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section 3: Reposición de Premios */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                  <span>Reposición de Premios (Abonos Operadora)</span>
                </h4>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                  +{formatCurrency(selectedDrilldownRow.reposicion_premios, selectedCurrency)}
                </span>
              </div>

              {selectedDrilldownRow.reposicion_premios === 0 ? (
                <p className="text-slate-500 dark:text-zinc-400 text-[11px] p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/50 border border-slate-200/80 dark:border-white/10">
                  Sin abonos de reposición de premios en este período.
                </p>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-zinc-50 block">Reposición de Premios / Abono por Pérdida</span>
                    <span className="text-[10px] text-slate-500 dark:text-zinc-400">Acreditado por la administración central</span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                    +{formatCurrency(selectedDrilldownRow.reposicion_premios, selectedCurrency)}
                  </span>
                </div>
              )}
            </div>

            {/* Section 4: Gastos */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                  <span>Gastos Operativos de Taquilla</span>
                </h4>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                  -{formatCurrency(selectedDrilldownRow.gastos, selectedCurrency)}
                </span>
              </div>

              {selectedDrilldownRow.vouchers.gastos.length === 0 ? (
                <p className="text-slate-500 dark:text-zinc-400 text-[11px] p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/50 border border-slate-200/80 dark:border-white/10">
                  Sin gastos reportados en este período.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDrilldownRow.vouchers.gastos.map((v: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-zinc-50 block">
                          {v.concepto || v.descripcion || 'Gasto Operativo'}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                          Fecha: {formatDate(v.fecha || v.created_at)}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">
                        -{formatCurrency(v.monto, selectedCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                onClick={() => setSelectedDrilldownRow(null)}
                className={UI_LOCK.buttonSecondary + ' text-xs'}
              >
                Cerrar Detalle
              </button>
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
};
