import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { loadCurrencies, type CurrencyConfig } from '../../utils/currencies';
import { UI_LOCK } from '../../styles/uiDesignLock';
import {
  Trophy,
  Save,
  Plus,
  RefreshCw,
  Layers,
  DollarSign,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  History,
  FileText,
  Share2,
  CreditCard,
  Wallet,
  Trash2,
  Percent,
  Banknote,
  Calendar,
  Lock
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { loadSystemKeywords, type SystemKeywordsMap } from '../../utils/systemKeywords';

interface OperadoraResult {
  id: number;
  fecha: string;
  sistema: string;
  moneda: string;
  venta_bruta: number;
  premios: number;
  comision_manual: number;
  participacion_manual: number;
  utilidad_final_casa: number;
}

interface OperatorPayment {
  id: number;
  fecha: string;
  sistema: string;
  moneda: string;
  monto: number;
  referencia: string;
  tipo_pago: 'PAGO_OPERADORA' | 'ABONO_OPERADORA';
  banco?: string;
  agencia?: string;
}

interface OperatorsTabProps {
  initialSubTab?: 'venta' | 'reporte' | 'pagos' | 'cierres';
}

export const OperatorsTab: React.FC<OperatorsTabProps> = ({ initialSubTab = 'reporte' }) => {
  const { effectiveUserId, systemCycle } = useAuth();
  const { isLight } = useTheme();

  const [activeSubTab, setActiveSubTab] = useState<'venta' | 'reporte' | 'pagos' | 'cierres'>(initialSubTab);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  // Raw data
  const [sales, setSales] = useState<any[]>([]);
  const [history, setHistory] = useState<OperadoraResult[]>([]);
  const [operatorPayments, setOperatorPayments] = useState<OperatorPayment[]>([]);
  const [systemConfigs, setSystemConfigs] = useState<SystemKeywordsMap>({});
  const [registeredSystems, setRegisteredSystems] = useState<string[]>([]);
  const [activeCurrencies, setActiveCurrencies] = useState<CurrencyConfig[]>([]);

  // Selection in Venta Tab
  const [selectedSistema, setSelectedSistema] = useState('');
  const [selectedMoneda, setSelectedMoneda] = useState('');

  // Editable parameters for current calculation
  const [comisionPct, setComisionPct] = useState('0');
  const [participacionPct, setParticipacionPct] = useState('0');
  const [saldoInicialManual, setSaldoInicialManual] = useState('0');

  // Filter in Reporte Tab (100% Dynamic)
  const [reportCurrencyFilter, setReportCurrencyFilter] = useState<string>('ALL');

  // Payment Form States (100% Dynamic)
  const [paySistema, setPaySistema] = useState('');
  const [payMoneda, setPayMoneda] = useState<string>('BS');
  const [payTipo, setPayTipo] = useState<'PAGO_OPERADORA' | 'ABONO_OPERADORA'>('PAGO_OPERADORA');
  const [payMonto, setPayMonto] = useState('');
  const [payMetodo, setPayMetodo] = useState('TRANSFERENCIA');
  const [payReferencia, setPayReferencia] = useState('');
  const [payFecha, setPayFecha] = useState(new Date().toISOString().slice(0, 10));

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sync initialSubTab when prop changes
  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const loadData = useCallback(async () => {
    if (!effectiveUserId) return;
    setIsLoading(true);
    setMessage(null);

    try {
      const [vRes, hRes, sysRes, confs, payRes] = await Promise.all([
        supabase.from('carga_actual').select('*').eq('user_id', effectiveUserId),
        supabase.from('resultados_operadora').select('*').eq('user_id', effectiveUserId).order('id', { ascending: false }),
        supabase.from('sistemas').select('nombre_sistema').eq('user_id', effectiveUserId).order('nombre_sistema', { ascending: true }),
        loadSystemKeywords(effectiveUserId),
        supabase
          .from('pagos_semana')
          .select('*')
          .eq('user_id', effectiveUserId)
          .or('tipo_pago.eq.PAGO_OPERADORA,tipo_pago.eq.ABONO_OPERADORA,agencia.ilike.OPERADORA:%')
          .order('id', { ascending: false })
      ]);

      const salesData = vRes.data || [];
      const sysList = Array.from(new Set([
        ...(sysRes.data?.map((s) => s.nombre_sistema?.toUpperCase()) || []),
        ...(salesData.map((s) => String(s.sistema || '').toUpperCase()).filter(Boolean))
      ])).sort();

      setSales(salesData);
      setHistory(hRes.data || []);
      setRegisteredSystems(sysList);
      setSystemConfigs(confs);

      const currs = await loadCurrencies(effectiveUserId);
      setActiveCurrencies(currs);
      if (currs.length > 0 && !currs.some((c) => c.codigo === payMoneda)) {
        setPayMoneda(currs[0].codigo);
      }

      // Parse operator payments
      const rawPayments = (payRes.data || []).map((p: any) => {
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
          agencia: p.agencia
        };
      });
      setOperatorPayments(rawPayments);

      // Default selection if empty
      if (sysList.length > 0 && !selectedSistema) {
        setSelectedSistema(sysList[0]);
      }
      if (sysList.length > 0 && !paySistema) {
        setPaySistema(sysList[0]);
      }
    } catch (err: any) {
      console.error('Error loading operator data:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al cargar datos de operadora.' });
    } finally {
      setIsLoading(false);
    }
  }, [effectiveUserId, selectedSistema, paySistema]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Available systems for selection
  const availableSystems = useMemo(() => {
    if (registeredSystems.length > 0) return registeredSystems;
    return Array.from(new Set(sales.map((s) => String(s.sistema || '').toUpperCase()))).filter(Boolean).sort();
  }, [registeredSystems, sales]);

  // Available currencies for selected system
  const availableCurrencies = useMemo(() => {
    const currs = Array.from(
      new Set(
        sales
          .filter((s) => String(s.sistema || '').toUpperCase() === selectedSistema)
          .map((s) => String(s.moneda || '').toUpperCase())
      )
    ).filter(Boolean).sort();
    const activeCodes = activeCurrencies.length > 0 ? activeCurrencies.map((c) => c.codigo) : ['BS', 'USD', 'COP'];
    return currs.length > 0 ? currs : activeCodes;
  }, [sales, selectedSistema, activeCurrencies]);

  // Auto-select currency when system changes
  useEffect(() => {
    if (availableCurrencies.length > 0 && !availableCurrencies.includes(selectedMoneda)) {
      setSelectedMoneda(availableCurrencies[0]);
    }
  }, [selectedSistema, availableCurrencies, selectedMoneda]);

  // Pre-load commercializer commission and participation when system or currency changes
  useEffect(() => {
    if (!selectedSistema) return;
    const conf = systemConfigs[selectedSistema];
    if (conf) {
      setComisionPct(String(conf.comision_comercializador ?? 0));
      setParticipacionPct(String(conf.participacion_comercializador ?? 0));

      const activeCurr = (selectedMoneda || 'BS').toUpperCase();
      let initBal = 0;
      if (activeCurr === 'BS') initBal = Number(conf.saldo_inicial_bs || 0);
      else if (activeCurr === 'USD') initBal = Number(conf.saldo_inicial_usd || 0);
      else if (activeCurr === 'COP') initBal = Number(conf.saldo_inicial_cop || 0);
      setSaldoInicialManual(String(initBal));
    } else {
      setComisionPct('0');
      setParticipacionPct('0');
      setSaldoInicialManual('0');
    }
  }, [selectedSistema, selectedMoneda, systemConfigs]);

  // Financial aggregates for the selected system and currency
  const financialData = useMemo(() => {
    const matching = sales.filter(
      (s) =>
        String(s.sistema || '').toUpperCase() === selectedSistema &&
        String(s.moneda || '').toUpperCase() === selectedMoneda
    );

    const ventaBruta = Math.round(matching.reduce((sum, curr) => sum + Number(curr.venta || 0), 0) * 100) / 100;
    const premios = Math.round(matching.reduce((sum, curr) => sum + Number(curr.premios || 0), 0) * 100) / 100;
    const utilidadBruta = Math.round((ventaBruta - premios) * 100) / 100; // GGR

    // Comisión pagada a las agencias en taquillas (de carga_actual)
    const comisionAgencias = Math.round(matching.reduce((sum, curr) => sum + Number(curr.comision || 0), 0) * 100) / 100;
    const comisionAgenciasPct = ventaBruta > 0 ? Math.round((comisionAgencias / ventaBruta) * 10000) / 100 : 0;

    const cPct = Number(comisionPct) || 0; // % Comisión otorgada por proveedor (ej: 16%)
    const pPct = Number(participacionPct) || 0; // % Participación comercializador (ej: 40%)

    // 1. Comisión Completa Otorgada por Proveedor
    const comisionCompletaProveedor = Math.round(ventaBruta * (cPct / 100) * 100) / 100;

    // 2. Diferencial de Comisión del Comercializador = Comisión Proveedor - Comisión Agencias
    const diferencialComision = Math.round((comisionCompletaProveedor - comisionAgencias) * 100) / 100;
    const diferencialPct = Math.round((cPct - comisionAgenciasPct) * 100) / 100;

    // 3. Base de Utilidad (Opción B: GGR - Comisión Completa 16%)
    const baseUtilidad = Math.round((utilidadBruta - comisionCompletaProveedor) * 100) / 100;

    // 4. Participación Comercializador = Base de Utilidad * (pPct / 100)
    // (40% de la base neta; suma si la base es positiva, resta si es negativa)
    const participacionComercializador = Math.round(baseUtilidad * (pPct / 100) * 100) / 100;

    // 5. Total Ganancia Comercializador = Diferencial de Comisión + Participación Comercializador
    const gananciaTotalComercializador = Math.round((diferencialComision + participacionComercializador) * 100) / 100;

    // 6. Participación Neta Casa Operadora (60% restante de la base de utilidad)
    const operadoraPartPct = 100 - pPct;
    const utilidadNetaOperadora = Math.round(baseUtilidad * (operadoraPartPct / 100) * 100) / 100;

    // 7. Pagos a la operadora de esta semana en este sistema y moneda
    const sysPayments = operatorPayments.filter(
      (p) =>
        p.sistema === selectedSistema &&
        p.moneda === selectedMoneda
    );
    const pagosRealizados = Math.round(sysPayments.filter((p) => p.tipo_pago === 'PAGO_OPERADORA').reduce((sum, p) => sum + p.monto, 0) * 100) / 100;
    const abonosRecibidos = Math.round(sysPayments.filter((p) => p.tipo_pago === 'ABONO_OPERADORA').reduce((sum, p) => sum + p.monto, 0) * 100) / 100;
    const pagosNetos = Math.round((pagosRealizados - abonosRecibidos) * 100) / 100;

    // 8. Cuenta Corriente: Saldo Inicial + Utilidad Operadora - Pagos Netos
    const saldoInicial = Number(saldoInicialManual) || 0;
    const balanceFinal = Math.round((saldoInicial + utilidadNetaOperadora - pagosNetos) * 100) / 100;

    return {
      ventaBruta,
      premios,
      utilidadBruta,
      comisionAgencias,
      comisionAgenciasPct,
      comisionCompletaProveedor,
      diferencialComision,
      diferencialPct,
      baseUtilidad,
      participacionComercializador,
      gananciaTotalComercializador,
      operadoraPartPct,
      utilidadNetaOperadora,
      saldoInicial,
      pagosRealizados,
      abonosRecibidos,
      pagosNetos,
      balanceFinal,
    };
  }, [sales, selectedSistema, selectedMoneda, comisionPct, participacionPct, saldoInicialManual, operatorPayments]);

  // Consolidate all systems for the Report Tab
  const reportRows = useMemo(() => {
    const rows: any[] = [];
    const allCurrencies = activeCurrencies.length > 0 ? activeCurrencies.map((c) => c.codigo) : ['BS', 'USD', 'COP'];

    availableSystems.forEach((sys) => {
      const conf = systemConfigs[sys] || {
        comision_comercializador: 0,
        participacion_comercializador: 0,
        saldo_inicial_bs: 0,
        saldo_inicial_usd: 0,
        saldo_inicial_cop: 0,
      };

      allCurrencies.forEach((curr) => {
        if (reportCurrencyFilter !== 'ALL' && reportCurrencyFilter !== curr) return;

        const matching = sales.filter(
          (s) => String(s.sistema || '').toUpperCase() === sys && String(s.moneda || '').toUpperCase() === curr
        );

        let saldoInit = 0;
        if (curr === 'BS') saldoInit = Number(conf.saldo_inicial_bs || 0);
        else if (curr === 'USD') saldoInit = Number(conf.saldo_inicial_usd || 0);
        else if (curr === 'COP') saldoInit = Number(conf.saldo_inicial_cop || 0);

        const sysPayments = operatorPayments.filter((p) => p.sistema === sys && p.moneda === curr);
        const pagosRealizados = sysPayments.filter((p) => p.tipo_pago === 'PAGO_OPERADORA').reduce((sum, p) => sum + p.monto, 0);
        const abonosRecibidos = sysPayments.filter((p) => p.tipo_pago === 'ABONO_OPERADORA').reduce((sum, p) => sum + p.monto, 0);
        const pagosNetos = pagosRealizados - abonosRecibidos;

        const venta = matching.reduce((sum, currItem) => sum + Number(currItem.venta || 0), 0);
        const premio = matching.reduce((sum, currItem) => sum + Number(currItem.premios || 0), 0);

        // Include row if there is activity, initial balance or payments
        if (venta > 0 || premio > 0 || saldoInit !== 0 || pagosNetos !== 0) {
          const uBruta = venta - premio;
          const comAgencias = Math.round(matching.reduce((sum, currItem) => sum + Number(currItem.comision || 0), 0) * 100) / 100;
          const cPct = Number(conf.comision_comercializador || 0);
          const pPct = Number(conf.participacion_comercializador || 0);

          const comCompletaProv = Math.round(venta * (cPct / 100) * 100) / 100;
          const difCom = Math.round((comCompletaProv - comAgencias) * 100) / 100;
          const baseUtil = Math.round((uBruta - comCompletaProv) * 100) / 100;
          const partCom = Math.round(baseUtil * (pPct / 100) * 100) / 100;
          const totalCom = Math.round((difCom + partCom) * 100) / 100;
          const netoOperadora = Math.round(baseUtil * ((100 - pPct) / 100) * 100) / 100;
          const balanceFinal = Math.round((saldoInit + netoOperadora - pagosNetos) * 100) / 100;

          rows.push({
            sistema: sys,
            moneda: curr,
            venta,
            premio,
            utilidadBruta: uBruta,
            comisionPct: cPct,
            comCompletaProv,
            comAgencias,
            difCom,
            baseUtil,
            participacionPct: pPct,
            partCom,
            totalCom,
            netoOperadora,
            saldoInit,
            pagosNetos,
            balanceFinal,
          });
        }
      });
    });

    return rows;
  }, [availableSystems, systemConfigs, sales, operatorPayments, reportCurrencyFilter]);

  // Totals grouped strictly by currency (never mixed, 100% dynamic)
  const totalsByCurrency = useMemo(() => {
    const currs = activeCurrencies.length > 0 ? activeCurrencies.map((c) => c.codigo) : ['BS', 'USD', 'COP'];
    const result: Record<string, {
      venta: number;
      premios: number;
      ggr: number;
      comCompletaProv: number;
      comAgencias: number;
      difCom: number;
      baseUtil: number;
      partCom: number;
      totalCom: number;
      totalComercializador: number;
      netoOperadora: number;
      saldoInit: number;
      pagosNetos: number;
      balanceFinal: number;
      count: number;
    }> = {};

    currs.forEach((c) => {
      const rows = reportRows.filter((r) => r.moneda === c);
      result[c] = {
        venta: Math.round(rows.reduce((sum, r) => sum + Number(r.venta || 0), 0) * 100) / 100,
        premios: Math.round(rows.reduce((sum, r) => sum + Number(r.premio || 0), 0) * 100) / 100,
        ggr: Math.round(rows.reduce((sum, r) => sum + Number(r.utilidadBruta || 0), 0) * 100) / 100,
        comCompletaProv: Math.round(rows.reduce((sum, r) => sum + Number(r.comCompletaProv || 0), 0) * 100) / 100,
        comAgencias: Math.round(rows.reduce((sum, r) => sum + Number(r.comAgencias || 0), 0) * 100) / 100,
        difCom: Math.round(rows.reduce((sum, r) => sum + Number(r.difCom || 0), 0) * 100) / 100,
        baseUtil: Math.round(rows.reduce((sum, r) => sum + Number(r.baseUtil || 0), 0) * 100) / 100,
        partCom: Math.round(rows.reduce((sum, r) => sum + Number(r.partCom || 0), 0) * 100) / 100,
        totalCom: Math.round(rows.reduce((sum, r) => sum + Number(r.totalCom || 0), 0) * 100) / 100,
        totalComercializador: Math.round(rows.reduce((sum, r) => sum + Number(r.totalCom || 0), 0) * 100) / 100,
        netoOperadora: Math.round(rows.reduce((sum, r) => sum + Number(r.netoOperadora || 0), 0) * 100) / 100,
        saldoInit: Math.round(rows.reduce((sum, r) => sum + Number(r.saldoInit || 0), 0) * 100) / 100,
        pagosNetos: Math.round(rows.reduce((sum, r) => sum + Number(r.pagosNetos || 0), 0) * 100) / 100,
        balanceFinal: Math.round(rows.reduce((sum, r) => sum + Number(r.balanceFinal || 0), 0) * 100) / 100,
        count: rows.length,
      };
    });

    return result;
  }, [reportRows, activeCurrencies]);

  const activeCurrenciesWithData = useMemo(() => {
    const list = activeCurrencies.length > 0 ? activeCurrencies.map((c) => c.codigo) : ['BS', 'USD', 'COP'];
    return list.filter((c) => {
      if (reportCurrencyFilter !== 'ALL' && reportCurrencyFilter !== c) return false;
      const t = totalsByCurrency[c];
      return t && (t.count > 0 || t.venta > 0 || t.premios > 0 || t.balanceFinal !== 0);
    });
  }, [totalsByCurrency, reportCurrencyFilter, activeCurrencies]);

  // Saldo actual adeudado al proveedor/sistema en la moneda seleccionada en el formulario de pagos
  const currentPayBalance = useMemo(() => {
    if (!paySistema || !payMoneda) return 0;

    const sysUpper = String(paySistema).trim().toUpperCase();
    const currUpper = String(payMoneda).trim().toUpperCase();

    // 1. Buscar en reportRows
    const match = reportRows.find(
      (r) => String(r.sistema).toUpperCase() === sysUpper && String(r.moneda).toUpperCase() === currUpper
    );
    if (match) {
      return match.balanceFinal;
    }

    // 2. Si no estuviera en reportRows, calcularlo al vuelo
    const conf = systemConfigs[sysUpper] || {
      comision_comercializador: 0,
      participacion_comercializador: 0,
      saldo_inicial_bs: 0,
      saldo_inicial_usd: 0,
      saldo_inicial_cop: 0,
    };

    let saldoInit = 0;
    if (currUpper === 'BS') saldoInit = Number(conf.saldo_inicial_bs || 0);
    else if (currUpper === 'USD') saldoInit = Number(conf.saldo_inicial_usd || 0);
    else if (currUpper === 'COP') saldoInit = Number(conf.saldo_inicial_cop || 0);

    const matchingSales = sales.filter(
      (s) => String(s.sistema || '').toUpperCase() === sysUpper && String(s.moneda || '').toUpperCase() === currUpper
    );
    const venta = matchingSales.reduce((sum, currItem) => sum + Number(currItem.venta || 0), 0);
    const premio = matchingSales.reduce((sum, currItem) => sum + Number(currItem.premios || 0), 0);
    const uBruta = venta - premio;
    const comAgencias = Math.round(matchingSales.reduce((sum, currItem) => sum + Number(currItem.comision || 0), 0) * 100) / 100;
    const cPct = Number(conf.comision_comercializador || 0);
    const pPct = Number(conf.participacion_comercializador || 0);

    const comCompletaProv = Math.round(venta * (cPct / 100) * 100) / 100;
    const baseUtil = Math.round((uBruta - comCompletaProv) * 100) / 100;
    const netoOperadora = Math.round(baseUtil * ((100 - pPct) / 100) * 100) / 100;

    const sysPayments = operatorPayments.filter(
      (p) => String(p.sistema).toUpperCase() === sysUpper && String(p.moneda).toUpperCase() === currUpper
    );
    const pagosRealizados = sysPayments.filter((p) => p.tipo_pago === 'PAGO_OPERADORA').reduce((sum, p) => sum + p.monto, 0);
    const abonosRecibidos = sysPayments.filter((p) => p.tipo_pago === 'ABONO_OPERADORA').reduce((sum, p) => sum + p.monto, 0);
    const pagosNetos = Math.round((pagosRealizados - abonosRecibidos) * 100) / 100;

    return Math.round((saldoInit + netoOperadora - pagosNetos) * 100) / 100;
  }, [reportRows, paySistema, payMoneda, systemConfigs, sales, operatorPayments]);

  // Save Settlement with Commercializer
  const handleSaveSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId || !selectedSistema || !selectedMoneda) return;

    setIsProcessing(true);

    try {
      const payload = {
        user_id: effectiveUserId,
        fecha: new Date().toISOString().slice(0, 10),
        sistema: selectedSistema,
        moneda: selectedMoneda,
        venta_bruta: financialData.ventaBruta,
        premios: financialData.premios,
        comision_manual: financialData.diferencialComision,
        participacion_manual: financialData.participacionComercializador,
        utilidad_final_casa: financialData.utilidadNetaOperadora,
      };

      const { error } = await supabase.from('resultados_operadora').insert(payload);
      if (error) throw error;

      confetti({ particleCount: 50, spread: 60 });
      setMessage({
        type: 'success',
        text: `¡Liquidación de ${selectedSistema} (${selectedMoneda}) guardada! Comercializador: ${formatCurrency(financialData.gananciaTotalComercializador, selectedMoneda as any)} | Balance Operadora: ${formatCurrency(financialData.balanceFinal, selectedMoneda as any)}`
      });

      await loadData();
    } catch (err: any) {
      console.error('Error saving operator settlement:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al guardar liquidación de operadora.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Add Operator Payment
  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(payMonto);
    if (!effectiveUserId || !paySistema || isNaN(amountNum) || amountNum <= 0) {
      alert('Por favor ingrese un monto válido mayor a 0 y seleccione el proveedor.');
      return;
    }

    setIsProcessing(true);
    try {
      const payload = {
        user_id: effectiveUserId,
        agencia: `OPERADORA: ${paySistema}`,
        monto: amountNum,
        moneda: payMoneda,
        tipo_pago: payTipo,
        referencia: payReferencia.trim() || 'TRANSFERENCIA',
        fecha: payFecha,
      };

      const { error } = await supabase.from('pagos_semana').insert(payload);
      if (error) throw error;

      setMessage({
        type: 'success',
        text: `✅ ${payTipo === 'PAGO_OPERADORA' ? 'Pago a Operadora' : 'Abono de Operadora'} de ${formatCurrency(amountNum, payMoneda)} (${paySistema}) registrado exitosamente.`
      });

      setPayMonto('');
      setPayReferencia('');
      await loadData();
    } catch (err: any) {
      console.error('Error adding operator payment:', err);
      alert('Error al registrar pago: ' + (err?.message || 'Error desconocido'));
    } finally {
      setIsProcessing(false);
    }
  };

  // Delete Operator Payment
  const handleDeletePayment = async (id: number) => {
    if (!window.confirm('¿Está seguro de eliminar este registro de pago a operadora?')) return;
    try {
      const { error } = await supabase.from('pagos_semana').delete().eq('id', id).eq('user_id', effectiveUserId);
      if (error) throw error;
      setOperatorPayments((prev) => prev.filter((p) => p.id !== id));
      setMessage({ type: 'success', text: 'Registro de pago eliminado.' });
    } catch (err: any) {
      alert('Error al eliminar: ' + err?.message);
    }
  };

  // Share WhatsApp Report
  const handleShareWhatsApp = () => {
    if (reportRows.length === 0) {
      alert('No hay datos en el reporte para exportar.');
      return;
    }

    const lines = [
      `📊 *REPORTE DE OPERADORA • MULTIBANCA EXPRESS*`,
      `📅 *Semana:* ${systemCycle.semana} (${formatDate(systemCycle.desde)} al ${formatDate(systemCycle.hasta)})`,
      `🪙 *Moneda:* ${reportCurrencyFilter === 'ALL' ? 'CONSOLIDADO MULTIMONEDA' : reportCurrencyFilter}`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
    ];

    reportRows.forEach((r) => {
      lines.push(
        `🎰 *SISTEMA: ${r.sistema} (${r.moneda})*`,
        `• Venta Bruta: ${formatCurrency(r.venta, r.moneda)}`,
        `• Premios: ${formatCurrency(r.premio, r.moneda)}`,
        `• Utilidad Bruta (GGR): ${formatCurrency(r.utilidadBruta, r.moneda)}`,
        `• Com. Proveedor (${r.comisionPct}%): ${formatCurrency(r.comCompletaProv, r.moneda)}`,
        `• (-) Com. Pagada Agencias: ${formatCurrency(r.comAgencias, r.moneda)}`,
        `• (=) Diferencial a tu favor: ${formatCurrency(r.difCom, r.moneda)}`,
        `• Base Utilidad Neta (GGR - Com 16%): ${formatCurrency(r.baseUtil, r.moneda)}`,
        `• Participación Comercializador (${r.participacionPct}%): ${formatCurrency(r.partCom, r.moneda)}`,
        `• 🏆 *Total Ganancia Comercializador:* ${formatCurrency(r.totalCom, r.moneda)}`,
        `• 🏛️ *Utilidad Neta Operadora:* ${formatCurrency(r.netoOperadora, r.moneda)}`,
        `• Saldo Inicial Arrastre: ${formatCurrency(r.saldoInit, r.moneda)}`,
        `• Pagos Realizados: ${formatCurrency(r.pagosNetos, r.moneda)}`,
        `• 👉 *BALANCE FINAL: ${formatCurrency(r.balanceFinal, r.moneda)}* ${r.balanceFinal > 0 ? '(Debe a Operadora)' : r.balanceFinal < 0 ? '(A Favor Comercializador)' : '(Al Día)'}`,
        `────────────────────────`
      );
    });

    if (reportCurrencyFilter !== 'ALL') {
      const tot = totalsByCurrency[reportCurrencyFilter];
      lines.push(
        `💼 *RESUMEN TOTALIZADO (${reportCurrencyFilter}):*`,
        `• Venta Total: ${formatCurrency(tot.venta, reportCurrencyFilter as any)}`,
        `• Premios Totales: ${formatCurrency(tot.premios, reportCurrencyFilter as any)}`,
        `• Utilidad Bruta (GGR): ${formatCurrency(tot.ggr, reportCurrencyFilter as any)}`,
        `• Total Diferencial Comisión: ${formatCurrency(tot.difCom, reportCurrencyFilter as any)}`,
        `• Total Comercializador: ${formatCurrency(tot.totalComercializador, reportCurrencyFilter as any)}`,
        `• Total Neto Operadoras: ${formatCurrency(tot.netoOperadora, reportCurrencyFilter as any)}`,
        `• Balance Final: ${formatCurrency(tot.balanceFinal, reportCurrencyFilter as any)}`,
        `━━━━━━━━━━━━━━━━━━━━━━━━`,
        `_Generado por Operadora CMS_`
      );
    } else {
      lines.push(
        `💼 *RESUMEN TOTALIZADO POR MONEDA:*`
      );
      activeCurrenciesWithData.forEach((curr) => {
        const tot = totalsByCurrency[curr];
        lines.push(
          `🪙 *TOTALES EN ${curr}:*`,
          `• Venta: ${formatCurrency(tot.venta, curr as any)}`,
          `• Premios: ${formatCurrency(tot.premios, curr as any)}`,
          `• Diferencial Comisión: ${formatCurrency(tot.difCom, curr as any)}`,
          `• Total Comercializador: ${formatCurrency(tot.totalComercializador, curr as any)}`,
          `• Neto Operadoras: ${formatCurrency(tot.netoOperadora, curr as any)}`,
          `• Balance Final: ${formatCurrency(tot.balanceFinal, curr as any)}`,
          `────────────────────────`
        );
      });
      lines.push(
        `━━━━━━━━━━━━━━━━━━━━━━━━`,
        `_Generado por Operadora CMS_`
      );
    }

    const fullText = lines.join('\n');
    navigator.clipboard.writeText(fullText);
    alert('📋 ¡Reporte de Operadora copiado al portapapeles! Puedes pegarlo directamente en WhatsApp.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Trophy className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>Liquidación y Reporte de Operadora</h2>
            <p className={UI_LOCK.headerSubtitle}>
              Gestión comercial y conciliación de cuentas corrientes entre Operadora (Casa Matriz) y Comercializador.
            </p>
          </div>
        </div>

        <button
          onClick={() => loadData()}
          disabled={isLoading}
          className={UI_LOCK.buttonSecondary}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Main Navigation Sub-Tabs */}
      <div id="tour-proveedores-tabs" className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-lg border border-slate-200/80 dark:border-white/10 w-fit overflow-x-auto max-w-full">
        <button
          onClick={() => setActiveSubTab('reporte')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeSubTab === 'reporte'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Reporte Proveedores</span>
        </button>

        <button
          onClick={() => setActiveSubTab('pagos')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeSubTab === 'pagos'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Pagos a Proveedores ({operatorPayments.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('cierres')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeSubTab === 'cierres'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <History className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Historial de Cierres ({history.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('venta')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeSubTab === 'venta'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Liquidación por Sistema</span>
        </button>
      </div>

      {message && (
        <div className={message.type === 'success' ? UI_LOCK.successBanner : UI_LOCK.errorBanner}>
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
          )}
          <span className="text-xs font-medium">{message.text}</span>
        </div>
      )}

      {/* TAB: VENTA OPERADORA */}
      {activeSubTab === 'venta' && (
        <div className="space-y-6">
          {availableSystems.length === 0 ? (
            <div className={`${UI_LOCK.card} p-12 text-center space-y-3`}>
              <Trophy className="w-10 h-10 text-slate-400 dark:text-zinc-500 mx-auto" strokeWidth={1.5} />
              <h4 className="text-base font-semibold text-slate-900 dark:text-zinc-50">No hay sistemas o ventas registradas</h4>
              <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mx-auto">
                Registra proveedores en el módulo de Config. Proveedores o importa ventas en Cargar Ventas.
              </p>
            </div>
          ) : (
            <div className={`${UI_LOCK.card} space-y-6`}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Seleccionar Sistema / Proveedor</label>
                  <select
                    value={selectedSistema}
                    onChange={(e) => setSelectedSistema(e.target.value)}
                    className={UI_LOCK.select}
                  >
                    {availableSystems.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Moneda</label>
                  <select
                    value={selectedMoneda}
                    onChange={(e) => setSelectedMoneda(e.target.value)}
                    className={UI_LOCK.select}
                  >
                    {availableCurrencies.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Unified 3-KPI Divider Bar */}
              <div className="bg-slate-50/70 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/10 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-white/10">
                <div className="p-4 text-center">
                  <div className={UI_LOCK.kpiLabel}>Venta Bruta</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-zinc-50 font-mono tabular-nums mt-1">
                    {formatCurrency(financialData.ventaBruta, selectedMoneda as any)}
                  </div>
                </div>

                <div className="p-4 text-center">
                  <div className={UI_LOCK.kpiLabel}>Premios Pagados</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-zinc-50 font-mono tabular-nums mt-1">
                    {formatCurrency(financialData.premios, selectedMoneda as any)}
                  </div>
                </div>

                <div className="p-4 text-center">
                  <div className={UI_LOCK.kpiLabel}>Utilidad Bruta (GGR)</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-zinc-50 font-mono tabular-nums mt-1">
                    {formatCurrency(financialData.utilidadBruta, selectedMoneda as any)}
                  </div>
                </div>
              </div>

              {/* Commercializer Conditions Form */}
              <form onSubmit={handleSaveSettlement} className="space-y-6 pt-2 border-t border-slate-200/80 dark:border-white/10">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                    <span>Condiciones del Comercializador</span>
                  </h4>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 bg-slate-50 dark:bg-zinc-950 px-3 py-1 rounded-lg border border-slate-200/80 dark:border-white/10">
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                    <span>Editables en <strong>Catálogos &gt; Config. Proveedores</strong></span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2 bg-slate-50/70 dark:bg-zinc-950/60 p-4 rounded-xl border border-slate-200/80 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1">
                        <Percent className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                        <span>Comisión Proveedor</span>
                      </label>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-mono flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        {comisionPct}%
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        readOnly
                        disabled
                        value={`${comisionPct}%`}
                        className={`${UI_LOCK.input} font-mono font-semibold cursor-not-allowed`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-500 font-mono">
                        {financialData.comisionAgenciasPct}% Ag.
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 space-y-1 pt-2 border-t border-slate-200/70 dark:border-white/10">
                      <div className="flex justify-between">
                        <span>Otorgada ({comisionPct}%):</span>
                        <strong className="text-slate-900 dark:text-zinc-100 font-mono tabular-nums">{formatCurrency(financialData.comisionCompletaProveedor, selectedMoneda as any)}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>(-) Agencias ({financialData.comisionAgenciasPct}%):</span>
                        <strong className="text-slate-900 dark:text-zinc-100 font-mono tabular-nums">-{formatCurrency(financialData.comisionAgencias, selectedMoneda as any)}</strong>
                      </div>
                      <div className="flex justify-between font-semibold text-slate-900 dark:text-zinc-50 pt-1 border-t border-slate-200/70 dark:border-white/10">
                        <span>Diferencial ({financialData.diferencialPct}%):</span>
                        <strong className="font-mono tabular-nums">{formatCurrency(financialData.diferencialComision, selectedMoneda as any)}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 bg-slate-50/70 dark:bg-zinc-950/60 p-4 rounded-xl border border-slate-200/80 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1">
                        <Percent className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                        <span>Participación Comercializador</span>
                      </label>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-mono flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        {participacionPct}%
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        readOnly
                        disabled
                        value={`${participacionPct}%`}
                        className={`${UI_LOCK.input} font-mono font-semibold cursor-not-allowed`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-500 font-mono">
                        Casa {financialData.operadoraPartPct}%
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 space-y-1 pt-2 border-t border-slate-200/70 dark:border-white/10">
                      <div className="flex justify-between">
                        <span>Base Neta:</span>
                        <strong className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                          {formatCurrency(financialData.baseUtilidad, selectedMoneda as any)}
                        </strong>
                      </div>
                      <div className="flex justify-between font-semibold text-slate-900 dark:text-zinc-50 pt-1 border-t border-slate-200/70 dark:border-white/10">
                        <span>Tu {participacionPct}%:</span>
                        <strong className="font-mono tabular-nums">
                          {formatCurrency(financialData.participacionComercializador, selectedMoneda as any)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Operadora ({financialData.operadoraPartPct}%):</span>
                        <strong className="text-slate-900 dark:text-zinc-100 font-mono tabular-nums">{formatCurrency(financialData.utilidadNetaOperadora, selectedMoneda as any)}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 bg-slate-50/70 dark:bg-zinc-950/60 p-4 rounded-xl border border-slate-200/80 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1">
                        <Wallet className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                        <span>Saldo Inicial (Arrastre)</span>
                      </label>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-mono flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        {selectedMoneda}
                      </span>
                    </div>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value={formatCurrency(Number(saldoInicialManual) || 0, selectedMoneda as any)}
                      className={`${UI_LOCK.input} font-mono font-semibold cursor-not-allowed`}
                    />
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 pt-2 border-t border-slate-200/70 dark:border-white/10">
                      Arrastre fijado en Config. Proveedores.
                    </div>
                  </div>
                </div>

                {/* Net Breakdown Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-5 rounded-xl bg-white dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                        <Trophy className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                        <span>Total Ganancia Comercializador</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20">
                        Tu Utilidad
                      </span>
                    </div>

                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-zinc-50">
                      {formatCurrency(financialData.gananciaTotalComercializador, selectedMoneda as any)}
                    </div>

                    <div className="bg-slate-50 dark:bg-zinc-900 p-3 rounded-lg border border-slate-200/80 dark:border-white/10 space-y-1 text-xs font-mono tabular-nums">
                      <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                        <span>(+) Diferencial de Comisión</span>
                        <strong className="text-slate-900 dark:text-zinc-100">{formatCurrency(financialData.diferencialComision, selectedMoneda as any)}</strong>
                      </div>
                      <div className="text-[10px] text-slate-400 pl-2 font-sans">
                        ({comisionPct}% Proveedor - {financialData.comisionAgenciasPct}% Agencias = +{financialData.diferencialPct}%)
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-zinc-300 pt-1 border-t border-slate-200/70 dark:border-white/10">
                        <span>(±) Participación ({participacionPct}%)</span>
                        <strong className="text-slate-900 dark:text-zinc-100">
                          {formatCurrency(financialData.participacionComercializador, selectedMoneda as any)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-slate-900 dark:text-zinc-50 font-semibold pt-1.5 border-t border-slate-200/80 dark:border-white/10">
                        <span>(=) Ganancia Total Final</span>
                        <span className={financialData.gananciaTotalComercializador >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                          {formatCurrency(financialData.gananciaTotalComercializador, selectedMoneda as any)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 rounded-xl bg-white dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                        <span>Liquidación Casa Operadora</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10">
                        Casa ({financialData.operadoraPartPct}%)
                      </span>
                    </div>

                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-zinc-50">
                      {formatCurrency(financialData.utilidadNetaOperadora, selectedMoneda as any)}
                    </div>

                    <div className="bg-slate-50 dark:bg-zinc-900 p-3 rounded-lg border border-slate-200/80 dark:border-white/10 space-y-1 text-xs font-mono tabular-nums">
                      <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                        <span>Venta Bruta</span>
                        <strong className="text-slate-900 dark:text-zinc-100">{formatCurrency(financialData.ventaBruta, selectedMoneda as any)}</strong>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                        <span>(-) Premios Pagados</span>
                        <strong className="text-slate-900 dark:text-zinc-100">-{formatCurrency(financialData.premios, selectedMoneda as any)}</strong>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                        <span>(-) Comisión Proveedor ({comisionPct}%)</span>
                        <strong className="text-slate-900 dark:text-zinc-100">-{formatCurrency(financialData.comisionCompletaProveedor, selectedMoneda as any)}</strong>
                      </div>
                      <div className="flex justify-between text-slate-900 dark:text-zinc-50 font-semibold pt-1.5 border-t border-slate-200/80 dark:border-white/10">
                        <span>(=) Utilidad Neta Casa ({financialData.operadoraPartPct}%)</span>
                        <span>{formatCurrency(financialData.utilidadNetaOperadora, selectedMoneda as any)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cuenta Corriente */}
                <div className="p-5 rounded-xl bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 space-y-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center justify-between flex-wrap gap-2">
                    <span className="flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                      <span>Cuenta Corriente con el Proveedor</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('pagos')}
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer flex items-center gap-1 font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Registrar Pago a Operador</span>
                    </button>
                  </div>

                  <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-white/10 text-xs">
                    <div className="p-3.5">
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400">Saldo Inicial</div>
                      <div className="font-semibold text-slate-900 dark:text-zinc-50 font-mono tabular-nums text-sm mt-1">{formatCurrency(financialData.saldoInicial, selectedMoneda as any)}</div>
                    </div>
                    <div className="p-3.5">
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400">(±) Utilidad Operadora</div>
                      <div className="font-semibold text-slate-900 dark:text-zinc-50 font-mono tabular-nums text-sm mt-1">
                        {formatCurrency(financialData.utilidadNetaOperadora, selectedMoneda as any)}
                      </div>
                    </div>
                    <div className="p-3.5">
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400">(-) Pagos Realizados</div>
                      <div className="font-semibold text-slate-900 dark:text-zinc-50 font-mono tabular-nums text-sm mt-1">{formatCurrency(financialData.pagosNetos, selectedMoneda as any)}</div>
                    </div>
                    <div className="p-3.5">
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-semibold">(=) Balance Final</div>
                      <div className={`font-bold font-mono tabular-nums text-base mt-1 ${financialData.balanceFinal > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {formatCurrency(financialData.balanceFinal, selectedMoneda as any)}
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 block mt-0.5">
                        {financialData.balanceFinal > 0 ? 'Por pagar a Operadora' : financialData.balanceFinal < 0 ? 'A favor Comercializador' : 'Al día'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isProcessing}
                    className={UI_LOCK.buttonPrimary}
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} />
                    <span>{isProcessing ? 'Guardando...' : 'Guardar Cierre con Operadora'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB: REPORTE PROVEEDORES */}
      {activeSubTab === 'reporte' && (
        <div className="space-y-6">
          <div className={UI_LOCK.filtersBar}>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Moneda:</span>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-950 p-1 rounded-lg border border-slate-200/80 dark:border-white/10">
                {['ALL', ...(activeCurrencies.length > 0 ? activeCurrencies.map(c => c.codigo) : ['BS', 'USD', 'COP'])].map((curr) => (
                  <button
                    key={curr}
                    onClick={() => setReportCurrencyFilter(curr)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      reportCurrencyFilter === curr
                        ? 'bg-indigo-600 text-white font-semibold'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {curr === 'ALL' ? 'Todas' : curr}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleShareWhatsApp}
              className={UI_LOCK.buttonPrimary}
            >
              <Share2 className="w-4 h-4" strokeWidth={1.75} />
              <span>Enviar Reporte WhatsApp</span>
            </button>
          </div>

          {reportCurrencyFilter !== 'ALL' ? (
            <div className={UI_LOCK.kpiBar}>
              <div className="p-4 sm:p-5">
                <span className={UI_LOCK.kpiLabel}>Venta Total ({reportCurrencyFilter})</span>
                <span className={`${UI_LOCK.kpiValue} block`}>
                  {formatCurrency(totalsByCurrency[reportCurrencyFilter]?.venta || 0, reportCurrencyFilter)}
                </span>
              </div>
              <div className="p-4 sm:p-5">
                <span className={UI_LOCK.kpiLabel}>Premios Pagados ({reportCurrencyFilter})</span>
                <span className={`${UI_LOCK.kpiValue} block`}>
                  {formatCurrency(totalsByCurrency[reportCurrencyFilter]?.premios || 0, reportCurrencyFilter)}
                </span>
              </div>
              <div className="p-4 sm:p-5">
                <span className={UI_LOCK.kpiLabel}>Total Comercializador ({reportCurrencyFilter})</span>
                <span className={`${UI_LOCK.kpiValue} block`}>
                  {formatCurrency(totalsByCurrency[reportCurrencyFilter]?.totalComercializador || 0, reportCurrencyFilter)}
                </span>
              </div>
              <div className="p-4 sm:p-5">
                <span className={UI_LOCK.kpiLabel}>Neto Operadoras ({reportCurrencyFilter})</span>
                <span className={`${UI_LOCK.kpiValue} block`}>
                  {formatCurrency(totalsByCurrency[reportCurrencyFilter]?.netoOperadora || 0, reportCurrencyFilter)}
                </span>
              </div>
            </div>
          ) : (
            <div id="tour-reporteprov-cards" className={UI_LOCK.kpiBar}>
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 pb-2">
                  <span className={UI_LOCK.kpiLabel}>Venta Global</span>
                </div>
                <div className="space-y-1 font-mono tabular-nums text-xs">
                  {activeCurrenciesWithData.map((c) => (
                    <div key={c} className="flex justify-between items-center">
                      <span className="text-slate-500 dark:text-zinc-400 font-sans text-[11px] font-medium">{c}</span>
                      <span className="font-semibold text-slate-900 dark:text-zinc-50 text-sm">{formatCurrency(totalsByCurrency[c].venta, c)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 pb-2">
                  <span className={UI_LOCK.kpiLabel}>Premios Pagados</span>
                </div>
                <div className="space-y-1 font-mono tabular-nums text-xs">
                  {activeCurrenciesWithData.map((c) => (
                    <div key={c} className="flex justify-between items-center">
                      <span className="text-slate-500 dark:text-zinc-400 font-sans text-[11px] font-medium">{c}</span>
                      <span className="font-semibold text-slate-900 dark:text-zinc-50 text-sm">{formatCurrency(totalsByCurrency[c].premios, c)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 pb-2">
                  <span className={UI_LOCK.kpiLabel}>Total Comercializador</span>
                </div>
                <div className="space-y-1 font-mono tabular-nums text-xs">
                  {activeCurrenciesWithData.map((c) => (
                    <div key={c} className="flex justify-between items-center">
                      <span className="text-slate-500 dark:text-zinc-400 font-sans text-[11px] font-medium">{c}</span>
                      <span className="font-semibold text-slate-900 dark:text-zinc-50 text-sm">{formatCurrency(totalsByCurrency[c].totalComercializador, c)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/10 pb-2">
                  <span className={UI_LOCK.kpiLabel}>Neto Operadoras</span>
                </div>
                <div className="space-y-1 font-mono tabular-nums text-xs">
                  {activeCurrenciesWithData.map((c) => (
                    <div key={c} className="flex justify-between items-center">
                      <span className="text-slate-500 dark:text-zinc-400 font-sans text-[11px] font-medium">{c}</span>
                      <span className="font-semibold text-slate-900 dark:text-zinc-50 text-sm">
                        {formatCurrency(totalsByCurrency[c].netoOperadora, c)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Consolidated Table */}
          <div id="tour-reporteprov-table" className={UI_LOCK.tableContainer}>
            <div className="p-4 border-b border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                Liquidación General Dual por Proveedor y Moneda ({reportRows.length})
              </h4>
              <span className="text-[11px] text-slate-500 dark:text-zinc-400">Participación sobre utilidad neta tras comisión</span>
            </div>

            <div className="overflow-x-auto">
              <table className={UI_LOCK.table}>
                <thead>
                  <tr className={UI_LOCK.tableThead}>
                    <th className={UI_LOCK.tableTh}>Sistema</th>
                    <th className={UI_LOCK.tableTh}>Moneda</th>
                    <th className={UI_LOCK.tableTh}>Venta Bruta</th>
                    <th className={UI_LOCK.tableTh}>Premios</th>
                    <th className={UI_LOCK.tableTh}>GGR</th>
                    <th className={UI_LOCK.tableTh}>Com. Prov.</th>
                    <th className={UI_LOCK.tableTh}>Com. Ag.</th>
                    <th className={UI_LOCK.tableTh}>Dif. Com.</th>
                    <th className={UI_LOCK.tableTh}>Base Neta</th>
                    <th className={UI_LOCK.tableTh}>Part. Comerc.</th>
                    <th className={UI_LOCK.tableTh}>Total Comerc.</th>
                    <th className={UI_LOCK.tableTh}>Neto Casa</th>
                    <th className={UI_LOCK.tableTh}>Arrastre</th>
                    <th className={UI_LOCK.tableTh}>Pagos</th>
                    <th className={`${UI_LOCK.tableTh} text-right`}>Balance Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-mono tabular-nums text-[11px]">
                  {reportRows.length === 0 ? (
                    <tr>
                      <td colSpan={15} className="py-8 text-center text-slate-500 dark:text-zinc-400 font-sans">
                        No hay registros de ventas o proveedores para este filtro.
                      </td>
                    </tr>
                  ) : (
                    reportRows.map((r, idx) => (
                      <tr key={idx} className={UI_LOCK.tableTr}>
                        <td className="py-3 px-3 font-sans font-semibold text-slate-900 dark:text-zinc-50 whitespace-nowrap">{r.sistema}</td>
                        <td className="py-3 px-2 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-semibold text-[10px]">
                            {r.moneda}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 font-medium whitespace-nowrap">{formatCurrency(r.venta, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(r.premio, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(r.utilidadBruta, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-700 dark:text-zinc-300 whitespace-nowrap">
                          {formatCurrency(r.comCompletaProv, r.moneda)} <span className="text-[9px] text-slate-400">({r.comisionPct}%)</span>
                        </td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">-{formatCurrency(r.comAgencias, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 font-medium whitespace-nowrap">{formatCurrency(r.difCom, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(r.baseUtil, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                          {formatCurrency(r.partCom, r.moneda)} <span className="text-[9px] text-slate-400">({r.participacionPct}%)</span>
                        </td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-50 font-semibold whitespace-nowrap">{formatCurrency(r.totalCom, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-50 font-semibold whitespace-nowrap">{formatCurrency(r.netoOperadora, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-700 dark:text-zinc-300 whitespace-nowrap">{formatCurrency(r.saldoInit, r.moneda)}</td>
                        <td className="py-3 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(r.pagosNetos, r.moneda)}</td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span className={`font-bold text-xs ${r.balanceFinal > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            {formatCurrency(r.balanceFinal, r.moneda)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {reportRows.length > 0 && (
                  <tfoot className="border-t border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-zinc-950 font-mono tabular-nums text-[11px] font-semibold">
                    {activeCurrenciesWithData.map((c) => {
                      const tot = totalsByCurrency[c];
                      return (
                        <tr key={`tot-${c}`} className="border-b border-slate-200/60 dark:border-white/5">
                          <td className="py-2.5 px-3 font-sans text-slate-900 dark:text-zinc-50 uppercase tracking-wider whitespace-nowrap">
                            TOTAL {c}
                          </td>
                          <td className="py-2.5 px-2 text-slate-600 dark:text-zinc-300 whitespace-nowrap">{c}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-50 whitespace-nowrap">{formatCurrency(tot.venta, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(tot.premios, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(tot.ggr, c)}</td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-zinc-300 whitespace-nowrap">{formatCurrency(tot.comCompletaProv, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">-{formatCurrency(tot.comAgencias, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(tot.difCom, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(tot.baseUtil, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(tot.partCom, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-50 whitespace-nowrap">{formatCurrency(tot.totalCom, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-50 whitespace-nowrap">{formatCurrency(tot.netoOperadora, c)}</td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-zinc-300 whitespace-nowrap">{formatCurrency(tot.saldoInit, c)}</td>
                          <td className="py-2.5 px-3 text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(tot.pagosNetos, c)}</td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span className={`font-bold text-xs ${tot.balanceFinal > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                              {formatCurrency(tot.balanceFinal, c)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: PAGOS A PROVEEDORES */}
      {activeSubTab === 'pagos' && (
        <div className="space-y-6">
          <div id="tour-pagosprov-form" className={`${UI_LOCK.card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
                <span>Registrar Pago / Abono a Proveedor u Operadora</span>
              </h3>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Saldo ({paySistema || 'Proveedor'} · {payMoneda}):
                </span>
                <span className={`text-xs font-mono tabular-nums font-semibold px-2.5 py-0.5 rounded-full border ${
                  currentPayBalance > 0
                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                }`}>
                  {formatCurrency(currentPayBalance, payMoneda)}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-zinc-300 flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-2">
                    <span>Cuenta Corriente</span>
                    <span className="text-slate-900 dark:text-zinc-100 font-semibold px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-[10px]">
                      {paySistema || 'Proveedor'}
                    </span>
                    <span className="text-slate-700 dark:text-zinc-300 font-mono text-[10px]">
                      {payMoneda}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                    <span className={`text-lg font-bold font-mono tabular-nums tracking-tight ${
                      currentPayBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {formatCurrency(currentPayBalance, payMoneda)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                      {currentPayBalance > 0
                        ? '· Deuda pendiente a favor de la Operadora'
                        : currentPayBalance < 0
                        ? '· Saldo a favor del Comercializador'
                        : '· Cuenta al día'}
                    </span>
                  </div>
                </div>
              </div>

              {currentPayBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setPayMonto(String(currentPayBalance))}
                  className={UI_LOCK.buttonSecondary}
                  title="Cargar saldo exacto en el campo Monto"
                >
                  <DollarSign className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Cargar Saldo:</span>
                  <span className="font-mono tabular-nums font-semibold">{formatCurrency(currentPayBalance, payMoneda)}</span>
                </button>
              )}
            </div>

            <form onSubmit={handleAddPayment} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Proveedor / Sistema *</label>
                  <select
                    value={paySistema}
                    onChange={(e) => setPaySistema(e.target.value)}
                    className={UI_LOCK.select}
                  >
                    {availableSystems.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Tipo de Movimiento</label>
                  <select
                    value={payTipo}
                    onChange={(e) => setPayTipo(e.target.value as any)}
                    className={UI_LOCK.select}
                  >
                    <option value="PAGO_OPERADORA">Pago a Operadora (Egreso)</option>
                    <option value="ABONO_OPERADORA">Abono de Operadora (Ingreso/Reposición)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Moneda *</label>
                  <select
                    value={payMoneda}
                    onChange={(e) => setPayMoneda(e.target.value)}
                    className={UI_LOCK.select}
                  >
                    {activeCurrencies.length > 0 ? (
                      activeCurrencies.map((c) => (
                        <option key={c.codigo} value={c.codigo}>
                          {c.simbolo} {c.codigo} ({c.nombre})
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="BS">BS (Bolívares)</option>
                        <option value="USD">USD (Dólares)</option>
                        <option value="COP">COP (Pesos)</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className={UI_LOCK.label}>Monto *</label>
                    <span
                      onClick={() => currentPayBalance > 0 && setPayMonto(String(currentPayBalance))}
                      className={`text-[10px] font-semibold font-mono tabular-nums ${
                        currentPayBalance > 0
                          ? 'text-indigo-600 dark:text-indigo-400 cursor-pointer underline'
                          : 'text-slate-500 dark:text-zinc-400'
                      }`}
                    >
                      Saldo: {formatCurrency(currentPayBalance, payMoneda)}
                    </span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payMonto}
                    onChange={(e) => setPayMonto(e.target.value)}
                    placeholder="0.00"
                    className={`${UI_LOCK.input} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Método / Banco</label>
                  <input
                    type="text"
                    value={payMetodo}
                    onChange={(e) => setPayMetodo(e.target.value)}
                    placeholder="Ej: Banesco, Zelle, Efectivo"
                    className={UI_LOCK.input}
                  />
                </div>

                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Referencia Bancaria</label>
                  <input
                    type="text"
                    value={payReferencia}
                    onChange={(e) => setPayReferencia(e.target.value)}
                    placeholder="Ej: Ref #482910"
                    className={`${UI_LOCK.input} font-mono`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Fecha del Pago</label>
                  <input
                    type="date"
                    value={payFecha}
                    onChange={(e) => setPayFecha(e.target.value)}
                    className={`${UI_LOCK.input} font-mono`}
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={isProcessing}
                  className={UI_LOCK.buttonPrimary}
                >
                  {isProcessing ? 'Registrando...' : 'Registrar Movimiento'}
                </button>
              </div>
            </form>
          </div>

          <div className={UI_LOCK.tableContainer}>
            <div className="p-4 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                Historial de Pagos y Abonos de Operadora ({operatorPayments.length})
              </h4>
            </div>

            <div className="overflow-x-auto">
              <table className={UI_LOCK.table}>
                <thead>
                  <tr className={UI_LOCK.tableThead}>
                    <th className={UI_LOCK.tableTh}>Fecha</th>
                    <th className={UI_LOCK.tableTh}>Proveedor / Sistema</th>
                    <th className={UI_LOCK.tableTh}>Tipo</th>
                    <th className={UI_LOCK.tableTh}>Moneda</th>
                    <th className={UI_LOCK.tableTh}>Monto</th>
                    <th className={UI_LOCK.tableTh}>Referencia</th>
                    <th className={`${UI_LOCK.tableTh} text-right`}>Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
                  {operatorPayments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-zinc-400">
                        No hay pagos a operadoras registrados en esta semana.
                      </td>
                    </tr>
                  ) : (
                    operatorPayments.map((p) => (
                      <tr key={p.id} className={UI_LOCK.tableTr}>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-zinc-300">{formatDate(p.fecha)}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-zinc-50">{p.sistema}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              p.tipo_pago === 'PAGO_OPERADORA'
                                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                            }`}
                          >
                            {p.tipo_pago === 'PAGO_OPERADORA' ? 'Pago Operadora' : 'Abono Operadora'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 dark:text-zinc-300">{p.moneda}</td>
                        <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-zinc-50">{formatCurrency(p.monto, p.moneda as any)}</td>
                        <td className="py-3 px-4 font-mono text-slate-500 dark:text-zinc-400">{p.referencia}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => handleDeletePayment(p.id)}
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/15 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                            title="Eliminar pago"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: HISTORIAL DE CIERRES */}
      {activeSubTab === 'cierres' && (
        <div className={`${UI_LOCK.card} space-y-4`}>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
            <span>Historial de Liquidaciones Guardadas ({history.length})</span>
          </h4>

          {history.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400 py-8 text-center">
              No se han guardado cierres con operadoras aún.
            </p>
          ) : (
            <div className="space-y-2.5">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-900 dark:text-zinc-50 text-sm">{h.sistema}</span>
                      <span className="text-slate-500 dark:text-zinc-400 font-mono">{formatDate(h.fecha)}</span>
                      <span className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-zinc-300 text-[10px] font-mono font-semibold">
                        {h.moneda}
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-zinc-400 text-[11px] font-mono tabular-nums">
                      Venta: {formatCurrency(h.venta_bruta, h.moneda as any)} · Premios: {formatCurrency(h.premios, h.moneda as any)} · Com. Comercializador: {formatCurrency(h.comision_manual, h.moneda as any)}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-zinc-50">
                      {formatCurrency(h.utilidad_final_casa, h.moneda as any)}
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">Utilidad Neta Casa Operadora</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
