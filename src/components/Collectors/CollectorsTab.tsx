import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';
import type { Collector } from '../../types';
import {
  Bike,
  Users,
  UserPlus,
  MapPin,
  DollarSign,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Filter,
  RefreshCw,
  QrCode,
  Building2,
  Phone,
  ShieldCheck,
  Trash2,
  Edit2,
  Key,
  Save,
  CheckCheck,
  Calendar
} from 'lucide-react';
import confetti from 'canvas-confetti';

export const CollectorsTab: React.FC = () => {
  const { effectiveUserId, systemCycle, user } = useAuth();

  // Sub-tabs: 'list' | 'new' | 'routes' | 'settlement'
  const [activeTab, setActiveTab] = useState<'list' | 'new' | 'routes' | 'settlement'>('list');

  // Loaded data
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [collectors, setCollectors] = useState<Collector[]>([]);
  const [agenciesList, setAgenciesList] = useState<{ id: number; nombre: string }[]>([]);
  const [routesMap, setRoutesMap] = useState<Record<number, string[]>>({});
  const [qrPayments, setQrPayments] = useState<any[]>([]);

  // Search & Filters in Tab 1
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // New Collector Form (Tab 2)
  const [newNombre, setNewNombre] = useState('');
  const [newCedula, setNewCedula] = useState('');
  const [newTelefono, setNewTelefono] = useState('');
  const [newUsuario, setNewUsuario] = useState('');
  const [newClave, setNewClave] = useState('');
  const [newClaveConfirm, setNewClaveConfirm] = useState('');
  const [newActivo, setNewActivo] = useState(true);
  const [newSelectedAgencies, setNewSelectedAgencies] = useState<string[]>([]);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);

  // Edit Collector Modal
  const [editCollectorItem, setEditCollectorItem] = useState<Collector | null>(null);
  const [editNombre, setEditNombre] = useState('');
  const [editCedula, setEditCedula] = useState('');
  const [editTelefono, setEditTelefono] = useState('');
  const [editActivo, setEditActivo] = useState(true);
  const [editClave, setEditClave] = useState('');

  // Delete Collector Modal
  const [deleteCollectorItem, setDeleteCollectorItem] = useState<Collector | null>(null);

  // Route Assignment Tab (Tab 3)
  const [selectedCollectorForRoute, setSelectedCollectorForRoute] = useState<number | null>(null);
  const [assignedAgenciesForRoute, setAssignedAgenciesForRoute] = useState<string[]>([]);
  const [isSavingRoute, setIsSavingRoute] = useState(false);

  // QR Liquidations Tab (Tab 4) Filters
  const [liqFechaDesde, setLiqFechaDesde] = useState(systemCycle.desde);
  const [liqFechaHasta, setLiqFechaHasta] = useState(systemCycle.hasta);
  const [liqStatusFilter, setLiqStatusFilter] = useState<'all' | 'pending' | 'scanned' | 'liquidated'>('all');
  const [liqCollectorFilter, setLiqCollectorFilter] = useState('ALL');

  // Feedback message
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Settle QR Payment Modal (Tab 4)
  const [settlePaymentItem, setSettlePaymentItem] = useState<any | null>(null);
  const [settleDeliveryDate, setSettleDeliveryDate] = useState<string>('');

  // Load everything
  const loadData = async () => {
    if (!effectiveUserId) return;
    setIsLoading(true);
    setMessage(null);

    try {
      // 1. Fetch Agencies
      const { data: agData } = await supabase
        .from('agencias')
        .select('id, nombre_agencia')
        .eq('user_id', effectiveUserId);

      const ags = (agData || [])
        .map((a: any) => ({
          id: a.id,
          nombre: String(a.nombre_agencia || '').trim().toUpperCase(),
        }))
        .filter((a) => Boolean(a.nombre));
      setAgenciesList(ags);

      // 2. Fetch Collectors
      const { data: cobData, error: cobErr } = await supabase
        .from('cda_cobradores')
        .select('*')
        .eq('user_id', effectiveUserId)
        .order('id', { ascending: false });

      if (cobErr) throw cobErr;
      setCollectors(cobData || []);

      if (cobData && cobData.length > 0 && selectedCollectorForRoute === null) {
        setSelectedCollectorForRoute(cobData[0].id);
      }

      // 3. Fetch Assigned Routes
      const { data: routeData } = await supabase
        .from('cda_cobrador_agencias')
        .select('cobrador_id, nombre_agencia')
        .eq('user_id', effectiveUserId);

      const rMap: Record<number, string[]> = {};
      (routeData || []).forEach((r: any) => {
        const cid = r.cobrador_id;
        const agName = String(r.nombre_agencia || '').trim().toUpperCase();
        if (!rMap[cid]) rMap[cid] = [];
        if (agName && !rMap[cid].includes(agName)) {
          rMap[cid].push(agName);
        }
      });
      setRoutesMap(rMap);

      // 4. Fetch QR Payments (supporting multi-agency tenant matching)
      let qQr = supabase
        .from('cda_pagos_diarios')
        .select('*')
        .order('id', { ascending: false });

      if (ags.length > 0) {
        const agNames = ags.map((a: any) => `nombre_agency.ilike.${a.nombre},agencia.ilike.${a.nombre}`).join(',');
        qQr = qQr.or(`user_id.eq.${effectiveUserId},${agNames}`);
      } else {
        qQr = qQr.eq('user_id', effectiveUserId);
      }

      const { data: qrData } = await qQr;

      const filteredQr = (qrData || []).filter((r: any) => {
        return Boolean(r.qr_token) || String(r.tipo_pago || '').toUpperCase().includes('COBRADOR');
      });
      setQrPayments(filteredQr);
    } catch (err: any) {
      console.error('Error loading collectors data:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al cargar los datos de cobradores.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [effectiveUserId]);

  // Sincronizar fechas del filtro QR con el ciclo del sistema
  useEffect(() => {
    if (systemCycle?.desde && systemCycle?.hasta) {
      setLiqFechaDesde(systemCycle.desde);
      setLiqFechaHasta(systemCycle.hasta);
    }
  }, [systemCycle?.desde, systemCycle?.hasta]);

  // Sync route assignment when selectedCollectorForRoute changes
  useEffect(() => {
    if (selectedCollectorForRoute !== null) {
      setAssignedAgenciesForRoute(routesMap[selectedCollectorForRoute] || []);
    }
  }, [selectedCollectorForRoute, routesMap]);

  // Filtered collectors for Tab 1
  const filteredCollectors = useMemo(() => {
    return collectors.filter((c) => {
      if (statusFilter === 'active' && !c.activo) return false;
      if (statusFilter === 'inactive' && c.activo) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const routes = (routesMap[c.id] || []).join(' ').toLowerCase();
        const match =
          c.nombre.toLowerCase().includes(q) ||
          c.usuario.toLowerCase().includes(q) ||
          String(c.cedula_identidad || '').toLowerCase().includes(q) ||
          String(c.telefono || '').toLowerCase().includes(q) ||
          routes.includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [collectors, statusFilter, searchQuery, routesMap]);

  // Register New Collector (Tab 2)
  const handleRegisterNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId) return;

    if (!newNombre.trim() || !newCedula.trim() || !newTelefono.trim() || !newUsuario.trim() || !newClave.trim()) {
      setMessage({ type: 'error', text: 'Todos los campos obligatorios deben completarse.' });
      return;
    }

    if (newClave.length < 4) {
      setMessage({ type: 'error', text: 'La contraseña debe tener al menos 4 caracteres.' });
      return;
    }

    if (newClave !== newClaveConfirm) {
      setMessage({ type: 'error', text: 'Las contraseñas no coinciden.' });
      return;
    }

    setIsSubmittingNew(true);
    setMessage(null);

    try {
      // 1. Verify unique username
      const { data: existing } = await supabase
        .from('cda_cobradores')
        .select('id')
        .eq('usuario', newUsuario.trim().toLowerCase());

      if (existing && existing.length > 0) {
        setMessage({ type: 'error', text: `El usuario @${newUsuario} ya está en uso. Elija otro.` });
        setIsSubmittingNew(false);
        return;
      }

      // 2. Insert collector
      const payload = {
        user_id: effectiveUserId,
        nombre: newNombre.trim(),
        cedula_identidad: newCedula.trim(),
        telefono: newTelefono.trim(),
        usuario: newUsuario.trim().toLowerCase(),
        clave: newClave.trim(),
        activo: newActivo,
      };

      const { data: inserted, error: insErr } = await supabase
        .from('cda_cobradores')
        .insert(payload)
        .select()
        .single();

      if (insErr) throw insErr;

      // 3. Assign initial routes if selected
      if (newSelectedAgencies.length > 0 && inserted) {
        const routesPayload = newSelectedAgencies.map((agName) => {
          const agObj = agenciesList.find((a) => a.nombre === agName);
          return {
            user_id: effectiveUserId,
            cobrador_id: inserted.id,
            agencia_id: agObj?.id || null,
            nombre_agencia: agName,
          };
        });

        await supabase.from('cda_cobrador_agencias').insert(routesPayload);
      }

      confetti({ particleCount: 50, spread: 60 });
      setMessage({ type: 'success', text: `¡Cobrador ${newNombre} (@${newUsuario}) registrado exitosamente!` });

      // Reset form
      setNewNombre('');
      setNewCedula('');
      setNewTelefono('');
      setNewUsuario('');
      setNewClave('');
      setNewClaveConfirm('');
      setNewSelectedAgencies([]);

      await loadData();
      setActiveTab('list');
    } catch (err: any) {
      console.error('Error creating collector:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al registrar el cobrador.' });
    } finally {
      setIsSubmittingNew(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (c: Collector) => {
    setEditCollectorItem(c);
    setEditNombre(c.nombre);
    setEditCedula(c.cedula_identidad || '');
    setEditTelefono(c.telefono || '');
    setEditActivo(c.activo);
    setEditClave('');
  };

  // Submit Edit
  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCollectorItem || !effectiveUserId) return;

    if (!editNombre.trim()) {
      setMessage({ type: 'error', text: 'El nombre no puede estar vacío.' });
      return;
    }

    setIsProcessing(true);

    try {
      const payload: any = {
        nombre: editNombre.trim(),
        cedula_identidad: editCedula.trim(),
        telefono: editTelefono.trim(),
        activo: editActivo,
      };

      if (editClave.trim()) {
        if (editClave.trim().length < 4) {
          setMessage({ type: 'error', text: 'La nueva contraseña debe tener al menos 4 caracteres.' });
          setIsProcessing(false);
          return;
        }
        payload.clave = editClave.trim();
      }

      const { error } = await supabase
        .from('cda_cobradores')
        .update(payload)
        .eq('id', editCollectorItem.id)
        .eq('user_id', effectiveUserId);

      if (error) throw error;

      setMessage({ type: 'success', text: `Cobrador ${editNombre} actualizado correctamente.` });
      setEditCollectorItem(null);
      await loadData();
    } catch (err: any) {
      console.error('Error updating collector:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al actualizar.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Submit Delete
  const handleSubmitDelete = async () => {
    if (!deleteCollectorItem || !effectiveUserId) return;
    setIsProcessing(true);

    try {
      // 1. Delete route assignments
      await supabase
        .from('cda_cobrador_agencias')
        .delete()
        .eq('cobrador_id', deleteCollectorItem.id)
        .eq('user_id', effectiveUserId);

      // 2. Delete collector
      await supabase
        .from('cda_cobradores')
        .delete()
        .eq('id', deleteCollectorItem.id)
        .eq('user_id', effectiveUserId);

      setMessage({ type: 'success', text: `Cobrador ${deleteCollectorItem.nombre} eliminado con éxito.` });
      setDeleteCollectorItem(null);
      await loadData();
    } catch (err: any) {
      console.error('Error deleting collector:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al eliminar el cobrador.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Save Route Assignment (Tab 3)
  const handleSaveRoute = async () => {
    if (!selectedCollectorForRoute || !effectiveUserId) return;
    setIsSavingRoute(true);

    try {
      // 1. Remove previous assignments
      await supabase
        .from('cda_cobrador_agencias')
        .delete()
        .eq('cobrador_id', selectedCollectorForRoute)
        .eq('user_id', effectiveUserId);

      // 2. Insert newly selected agencies
      if (assignedAgenciesForRoute.length > 0) {
        const payload = assignedAgenciesForRoute.map((agName) => {
          const agObj = agenciesList.find((a) => a.nombre === agName);
          return {
            user_id: effectiveUserId,
            cobrador_id: selectedCollectorForRoute,
            agencia_id: agObj?.id || null,
            nombre_agencia: agName,
          };
        });

        await supabase.from('cda_cobrador_agencias').insert(payload);
      }

      confetti({ particleCount: 40, spread: 60 });
      setMessage({ type: 'success', text: '¡Asignación de ruta actualizada exitosamente!' });
      await loadData();
    } catch (err: any) {
      console.error('Error saving routes:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al guardar la ruta.' });
    } finally {
      setIsSavingRoute(false);
    }
  };

  // Open Settle Modal (Tab 4)
  const handleOpenSettleModal = (paymentItem: any) => {
    setSettlePaymentItem(paymentItem);
    const defDate = paymentItem.fecha_escaneo_cobrador
      ? String(paymentItem.fecha_escaneo_cobrador).slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    setSettleDeliveryDate(defDate);
  };

  // Confirm Settle QR Payment to Admin (Tab 4)
  const confirmSettleQrToAdmin = async () => {
    if (!effectiveUserId || !settlePaymentItem) return;

    setIsProcessing(true);

    try {
      const nowStr = settleDeliveryDate ? new Date(`${settleDeliveryDate}T12:00:00Z`).toISOString() : new Date().toISOString();
      const adminName = user?.nombre || user?.email?.split('@')[0] || 'Administración';

      // 1. Update cda_pagos_diarios
      await supabase
        .from('cda_pagos_diarios')
        .update({
          liquidado_admin: true,
          fecha_liquidacion_admin: nowStr,
          confirmado: true,
        })
        .eq('id', settlePaymentItem.id);

      // 2. Insert into cda_caja_efectivo_supervisor as settled
      await supabase.from('cda_caja_efectivo_supervisor').insert({
        user_id: effectiveUserId,
        pago_id: settlePaymentItem.id,
        agencia: settlePaymentItem.agencia,
        supervisor_nombre: settlePaymentItem.cobrador_nombre || 'Cobrador de Ruta',
        tipo_movimiento: 'ENTREGA_COBRADOR',
        monto: settlePaymentItem.monto,
        moneda: settlePaymentItem.moneda,
        fecha: nowStr,
        comentario: `Liquidación de efectivo PIN: ${settlePaymentItem.qr_token || settlePaymentItem.id} [Recibido en Caja Central por: ${adminName}]`,
      });

      confetti({ particleCount: 45, spread: 60 });
      setMessage({ type: 'success', text: `¡Recaudación de ${formatCurrency(settlePaymentItem.monto, settlePaymentItem.moneda)} (${settlePaymentItem.agencia}) liquidada a Administración exitosamente!` });
      setSettlePaymentItem(null);
      await loadData();
    } catch (err: any) {
      console.error('Error settling QR payment:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al liquidar el pago QR.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // QR Payments filtered
  const filteredQrPayments = useMemo(() => {
    return qrPayments.filter((item) => {
      const f = (item.fecha || item.created_at || '').slice(0, 10);
      const fScan = (item.fecha_escaneo_cobrador || '').slice(0, 10);
      const fLiq = (item.fecha_liquidacion_admin || '').slice(0, 10);
      const isUnsettled = !item.liquidado_admin;

      // Las recaudaciones pendientes o en ruta de ciclos anteriores siempre deben ser visibles para permitir su liquidación
      if (!isUnsettled && (liqFechaDesde || liqFechaHasta)) {
        const inOperativeRange = (!liqFechaDesde || f >= liqFechaDesde) && (!liqFechaHasta || f <= liqFechaHasta);
        const inScanRange = fScan && (!liqFechaDesde || fScan >= liqFechaDesde) && (!liqFechaHasta || fScan <= liqFechaHasta);
        const inSettlementRange = fLiq && (!liqFechaDesde || fLiq >= liqFechaDesde) && (!liqFechaHasta || fLiq <= liqFechaHasta);
        if (!inOperativeRange && !inScanRange && !inSettlementRange) return false;
      }

      if (liqCollectorFilter !== 'ALL' && item.cobrador_nombre !== liqCollectorFilter) return false;

      if (liqStatusFilter === 'pending' && (item.liquidado_admin || item.fecha_escaneo_cobrador)) return false;
      if (liqStatusFilter === 'scanned' && (!item.fecha_escaneo_cobrador || item.liquidado_admin)) return false;
      if (liqStatusFilter === 'liquidated' && !item.liquidado_admin) return false;

      return true;
    });
  }, [qrPayments, liqFechaDesde, liqFechaHasta, liqCollectorFilter, liqStatusFilter]);

  // Agency Coverage Matrix (Tab 3)
  const coverageMatrix = useMemo(() => {
    const collectorNameMap: Record<number, string> = {};
    collectors.forEach((c) => {
      collectorNameMap[c.id] = `${c.nombre} (@${c.usuario})`;
    });

    return agenciesList.map((ag) => {
      const assigned: string[] = [];
      Object.entries(routesMap).forEach(([cidStr, ags]) => {
        if (ags.includes(ag.nombre)) {
          assigned.push(collectorNameMap[Number(cidStr)] || `Cobrador ${cidStr}`);
        }
      });

      return {
        agencia: ag.nombre,
        cobradores: assigned,
        cubierta: assigned.length > 0,
      };
    });
  }, [agenciesList, routesMap, collectors]);

  // KPIs
  const totalCollectors = collectors.length;
  const activeCount = collectors.filter((c) => c.activo).length;
  const inactiveCount = totalCollectors - activeCount;
  const totalAgenciesInRoute = Object.values(routesMap).reduce((acc, curr) => acc + curr.length, 0);

  // Pending in-route QR collections awaiting admin liquidation
  const pendingRouteCount = useMemo(() => {
    return qrPayments.filter((p) => Boolean(p.fecha_escaneo_cobrador) && !p.liquidado_admin).length;
  }, [qrPayments]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Bike className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>Gestión y Liquidación de Cobradores</h2>
            <p className={UI_LOCK.headerSubtitle}>
              Administración de cobradores de ruta, asignación de agencias y liquidación de recaudaciones QR.
            </p>
          </div>
        </div>

        <button
          onClick={() => loadData()}
          disabled={isLoading}
          className={UI_LOCK.buttonSecondary}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Sincronizar</span>
        </button>
      </div>

      {message && (
        <div className={message.type === 'success' ? UI_LOCK.successBanner : UI_LOCK.errorBanner}>
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
          ) : (
            <XCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
          )}
          <span className="text-xs font-medium">{message.text}</span>
        </div>
      )}

      {/* Sub-tabs Bar */}
      <div id="tour-cobradores-tabs" className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-lg border border-slate-200/80 dark:border-white/10 w-fit max-w-full">
        <button
          onClick={() => setActiveTab('list')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'list'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Cobradores</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
            activeTab === 'list' ? 'bg-white/20 text-white' : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300'
          }`}>
            {totalCollectors}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('new')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'new'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Registrar Nuevo</span>
        </button>

        <button
          onClick={() => setActiveTab('routes')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'routes'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Asignación de Rutas</span>
        </button>

        <button
          onClick={() => setActiveTab('settlement')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
            activeTab === 'settlement'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Liquidación QR</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
            activeTab === 'settlement'
              ? 'bg-white/20 text-white'
              : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300'
          }`}>
            {pendingRouteCount}
          </span>
        </button>
      </div>

      {/* TAB 1: COBRADORES REGISTRADOS */}
      {activeTab === 'list' && (
        <div id="tour-cobradores-list" className="space-y-6">
          <div id="tour-cobradores-kpi" className={UI_LOCK.kpiBar}>
            <div className="p-4 text-center">
              <div className={UI_LOCK.kpiLabel}>Total Cobradores</div>
              <div className={UI_LOCK.kpiValue}>{totalCollectors}</div>
            </div>

            <div className="p-4 text-center">
              <div className={UI_LOCK.kpiLabel}>Activos en Servicio</div>
              <div className={UI_LOCK.kpiValue}>{activeCount}</div>
            </div>

            <div className="p-4 text-center">
              <div className={UI_LOCK.kpiLabel}>Inactivos / Pausa</div>
              <div className={UI_LOCK.kpiValue}>{inactiveCount}</div>
            </div>

            <div className="p-4 text-center">
              <div className={UI_LOCK.kpiLabel}>Agencias en Ruta</div>
              <div className={UI_LOCK.kpiValue}>{totalAgenciesInRoute}</div>
            </div>
          </div>

          <div className={UI_LOCK.filtersBar}>
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" strokeWidth={1.75} />
              <input
                type="text"
                placeholder="Buscar por nombre, @usuario, cédula..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`${UI_LOCK.input} pl-9 text-xs`}
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs text-slate-500 dark:text-zinc-400 shrink-0 font-medium">Filtrar:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className={`${UI_LOCK.select} text-xs`}
              >
                <option value="all">Todos los Estados</option>
                <option value="active">Solo Activos</option>
                <option value="inactive">Solo Inactivos</option>
              </select>
            </div>
          </div>

          {isLoading ? (
            <div className={`${UI_LOCK.card} text-center py-14`}>
              <RefreshCw className="w-7 h-7 text-indigo-600 animate-spin mx-auto mb-3" strokeWidth={1.75} />
              <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Cargando cobradores...</p>
            </div>
          ) : filteredCollectors.length === 0 ? (
            <div className={`${UI_LOCK.card} text-center py-14 space-y-3`}>
              <Bike className="w-10 h-10 text-slate-400 dark:text-zinc-500 mx-auto" strokeWidth={1.5} />
              <h4 className="text-base font-semibold text-slate-900 dark:text-zinc-50">No se encontraron cobradores</h4>
              <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mx-auto">
                Registra un nuevo cobrador desde la pestaña correspondiente para habilitar recaudaciones por ruta.
              </p>
              <button
                onClick={() => setActiveTab('new')}
                className={UI_LOCK.buttonPrimary}
              >
                <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Registrar Primer Cobrador</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCollectors.map((c) => {
                const assignedAgs = routesMap[c.id] || [];

                return (
                  <div
                    key={c.id}
                    className={`${UI_LOCK.cardCompact} flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-indigo-500/40`}
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 dark:text-zinc-50">{c.nombre}</span>

                        {c.activo ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 text-[10px] font-semibold">
                            Activo
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20 text-[10px] font-semibold">
                            Inactivo
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-500 dark:text-zinc-400 flex flex-wrap items-center gap-3">
                        <span>
                          Usuario: <strong className="text-slate-900 dark:text-zinc-100 font-mono">@{c.usuario}</strong>
                        </span>
                        <span>· Cédula: <strong className="text-slate-800 dark:text-zinc-200">{c.cedula_identidad || 'N/A'}</strong></span>
                        <span>· Teléfono: <strong className="text-slate-800 dark:text-zinc-200">{c.telefono || 'N/A'}</strong></span>
                        <span>· Registro: <strong className="text-slate-500 font-mono">{formatDate(c.created_at)}</strong></span>
                      </div>

                      <div className="pt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mr-1">Ruta ({assignedAgs.length}):</span>
                        {assignedAgs.length > 0 ? (
                          assignedAgs.map((ag) => (
                            <span
                              key={ag}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10 text-[10px] font-medium"
                            >
                              <Building2 className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                              <span>{ag}</span>
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-slate-500 dark:text-zinc-400 italic">Sin agencias asignadas</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-3 md:pt-0 border-t md:border-t-0 border-slate-200/80 dark:border-white/10 justify-end">
                      <button
                        onClick={() => handleOpenEdit(c)}
                        className={UI_LOCK.buttonSecondary}
                      >
                        <Edit2 className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" strokeWidth={1.75} />
                        <span>Editar</span>
                      </button>

                      <button
                        onClick={() => setDeleteCollectorItem(c)}
                        className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-colors border border-rose-200 dark:border-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Borrar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REGISTRAR NUEVO COBRADOR */}
      {activeTab === 'new' && (
        <div className={`${UI_LOCK.card} max-w-3xl mx-auto space-y-6`}>
          <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
            <div className={UI_LOCK.headerIconWrap}>
              <UserPlus className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Registrar Nuevo Cobrador de Ruta</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Crea credenciales de acceso para que el cobrador se autentique y liquide pagos QR en agencias.
              </p>
            </div>
          </div>

          <form onSubmit={handleRegisterNew} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase text-slate-500 dark:text-zinc-400 tracking-wider">
                  Datos Personales
                </h4>

                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Nombre Completo *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Carlos Mendoza"
                    value={newNombre}
                    onChange={(e) => setNewNombre(e.target.value)}
                    className={UI_LOCK.input}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Cédula de Identidad *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: V-12345678"
                    value={newCedula}
                    onChange={(e) => setNewCedula(e.target.value)}
                    className={UI_LOCK.input}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Teléfono / WhatsApp *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: 04141234567"
                    value={newTelefono}
                    onChange={(e) => setNewTelefono(e.target.value)}
                    className={UI_LOCK.input}
                  />
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase text-slate-500 dark:text-zinc-400 tracking-wider">
                  Credenciales de Acceso
                </h4>

                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Usuario (Login) *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: cmendoza"
                    value={newUsuario}
                    onChange={(e) => setNewUsuario(e.target.value)}
                    className={`${UI_LOCK.input} font-mono`}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Contraseña *</label>
                  <input
                    type="password"
                    required
                    placeholder="Mínimo 4 caracteres"
                    value={newClave}
                    onChange={(e) => setNewClave(e.target.value)}
                    className={UI_LOCK.input}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className={UI_LOCK.label}>Confirmar Contraseña *</label>
                  <input
                    type="password"
                    required
                    placeholder="Repita la contraseña"
                    value={newClaveConfirm}
                    onChange={(e) => setNewClaveConfirm(e.target.value)}
                    className={UI_LOCK.input}
                  />
                </div>

                <div className="pt-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={newActivo}
                      onChange={(e) => setNewActivo(e.target.checked)}
                      className="w-4 h-4 rounded accent-indigo-600"
                    />
                    <span>Cobrador Activo inmediatamente</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200/80 dark:border-white/10 space-y-3">
              <h4 className="text-xs font-semibold uppercase text-slate-500 dark:text-zinc-400 tracking-wider flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                <span>Asignación Inicial de Ruta (Opcional)</span>
              </h4>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-3 bg-slate-50 dark:bg-zinc-950 rounded-xl border border-slate-200/80 dark:border-white/10">
                {agenciesList.map((ag) => {
                  const isChecked = newSelectedAgencies.includes(ag.nombre);
                  return (
                    <label
                      key={ag.id}
                      className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors ${
                        isChecked
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 font-semibold'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setNewSelectedAgencies([...newSelectedAgencies, ag.nombre]);
                          } else {
                            setNewSelectedAgencies(newSelectedAgencies.filter((a) => a !== ag.nombre));
                          }
                        }}
                        className="rounded accent-indigo-600"
                      />
                      <span className="truncate">{ag.nombre}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="submit"
                disabled={isSubmittingNew}
                className={UI_LOCK.buttonPrimary}
              >
                <Save className="w-4 h-4" strokeWidth={1.75} />
                <span>{isSubmittingNew ? 'Registrando...' : 'Registrar Cobrador'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: ASIGNACIÓN DE RUTAS */}
      {activeTab === 'routes' && (
        <div className="space-y-6">
          <div className={`${UI_LOCK.card} space-y-5`}>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                <span>Asignación de Rutas por Cobrador</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                Selecciona el cobrador para vincular o actualizar las agencias bajo su responsabilidad de cobranza.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Seleccionar Cobrador</label>
              <select
                value={selectedCollectorForRoute || ''}
                onChange={(e) => setSelectedCollectorForRoute(Number(e.target.value))}
                className={`${UI_LOCK.select} sm:w-80`}
              >
                {collectors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.activo ? '[Activo]' : '[Inactivo]'} {c.nombre} (@{c.usuario})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-slate-500 dark:text-zinc-400 tracking-wider">
                  Agencias asignadas ({assignedAgenciesForRoute.length} de {agenciesList.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignedAgenciesForRoute(agenciesList.map((a) => a.nombre))}
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                  >
                    Seleccionar Todas
                  </button>
                  <span className="text-slate-300 dark:text-zinc-700">|</span>
                  <button
                    type="button"
                    onClick={() => setAssignedAgenciesForRoute([])}
                    className="text-xs text-slate-500 dark:text-zinc-400 hover:underline cursor-pointer"
                  >
                    Limpiar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 p-4 bg-slate-50 dark:bg-zinc-950 rounded-xl border border-slate-200/80 dark:border-white/10">
                {agenciesList.map((ag) => {
                  const isChecked = assignedAgenciesForRoute.includes(ag.nombre);
                  return (
                    <label
                      key={ag.id}
                      className={`flex items-center gap-2 p-2.5 rounded-lg text-xs cursor-pointer transition-colors border ${
                        isChecked
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-300 font-semibold'
                          : 'border-transparent text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setAssignedAgenciesForRoute([...assignedAgenciesForRoute, ag.nombre]);
                          } else {
                            setAssignedAgenciesForRoute(assignedAgenciesForRoute.filter((a) => a !== ag.nombre));
                          }
                        }}
                        className="rounded accent-indigo-600"
                      />
                      <span className="truncate">{ag.nombre}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                onClick={handleSaveRoute}
                disabled={isSavingRoute}
                className={UI_LOCK.buttonPrimary}
              >
                <Save className="w-4 h-4" strokeWidth={1.75} />
                <span>{isSavingRoute ? 'Guardando...' : 'Guardar Asignación de Ruta'}</span>
              </button>
            </div>
          </div>

          <div className={UI_LOCK.tableContainer}>
            <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10">
              <h4 className="text-xs font-semibold text-slate-600 dark:text-zinc-300 uppercase tracking-wider">
                Matriz General de Cobertura de Agencias
              </h4>
            </div>

            <div className="overflow-x-auto">
              <table className={UI_LOCK.table}>
                <thead className={UI_LOCK.tableThead}>
                  <tr>
                    <th className="py-3 px-4">Agencia</th>
                    <th className="py-3 px-4">Cobradores Asignados</th>
                    <th className="py-3 px-4 text-center">Estado de Cobertura</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
                  {coverageMatrix.map((row) => (
                    <tr key={row.agencia} className={UI_LOCK.tableTr}>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                        <span>{row.agencia}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-zinc-300">
                        {row.cobradores.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {row.cobradores.map((cn) => (
                              <span
                                key={cn}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 text-[10px] font-medium dark:border-white/10"
                              >
                                {cn}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-zinc-500 italic text-xs">Sin cobrador asignado</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {row.cubierta ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 text-[10px] font-semibold dark:border-emerald-500/20">
                            Cubierta
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 text-[10px] font-semibold dark:border-white/10">
                            Sin Cobertura
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: LIQUIDACIÓN DE RECAUDACIONES QR */}
      {activeTab === 'settlement' && (
        <div className="space-y-6">
          <div className={`${UI_LOCK.card} space-y-4`}>
            <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
              <span>Liquidación de Recaudaciones QR de Cobradores</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Monitorea pagos de taquilla con token QR, valida escaneos en ruta y liquida los fondos a administración central.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-1">
              <div className="space-y-1">
                <label className={UI_LOCK.label}>Desde</label>
                <input
                  type="date"
                  value={liqFechaDesde}
                  onChange={(e) => setLiqFechaDesde(e.target.value)}
                  className={UI_LOCK.input}
                />
              </div>

              <div className="space-y-1">
                <label className={UI_LOCK.label}>Hasta</label>
                <input
                  type="date"
                  value={liqFechaHasta}
                  onChange={(e) => setLiqFechaHasta(e.target.value)}
                  className={UI_LOCK.input}
                />
              </div>

              <div className="space-y-1">
                <label className={UI_LOCK.label}>Filtrar por Estado</label>
                <select
                  value={liqStatusFilter}
                  onChange={(e) => setLiqStatusFilter(e.target.value as any)}
                  className={UI_LOCK.select}
                >
                  <option value="all">Todos los Estados</option>
                  <option value="pending">Pendientes de Escaneo</option>
                  <option value="scanned">Escaneados en Ruta (Por Liquidar)</option>
                  <option value="liquidated">Liquidados a Admin</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className={UI_LOCK.label}>Cobrador</label>
                <select
                  value={liqCollectorFilter}
                  onChange={(e) => setLiqCollectorFilter(e.target.value)}
                  className={UI_LOCK.select}
                >
                  <option value="ALL">Todos los Cobradores</option>
                  {collectors.map((c) => (
                    <option key={c.id} value={c.nombre}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {filteredQrPayments.length === 0 ? (
            <div className={`${UI_LOCK.card} text-center py-14 space-y-2`}>
              <QrCode className="w-10 h-10 text-slate-400 dark:text-zinc-500 mx-auto" strokeWidth={1.5} />
              <h4 className="text-base font-semibold text-slate-900 dark:text-zinc-50">No hay recaudaciones QR</h4>
              <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mx-auto">
                No se registraron pagos con token QR de cobrador en el rango de fechas seleccionado.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQrPayments.map((p) => {
                const isLiquidated = Boolean(p.liquidado_admin);
                const isScanned = Boolean(p.fecha_escaneo_cobrador);

                return (
                  <div
                    key={p.id}
                    className={`${UI_LOCK.cardCompact} flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-indigo-500/40`}
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10 text-[10px] font-mono font-semibold">
                          PIN: {p.qr_token || `#${p.id}`}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-zinc-50">{p.agencia}</span>
                        <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">{formatDate(p.fecha || p.created_at)}</span>

                        {isLiquidated ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 text-[10px] font-semibold">
                            Liquidado a Admin
                          </span>
                        ) : isScanned ? (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20 text-[10px] font-semibold">
                            En Ruta (Escaneado)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10 text-[10px] font-semibold">
                            Pendiente de Escaneo
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-500 dark:text-zinc-400">
                        Cobrador: <strong className="text-slate-900 dark:text-zinc-200 font-medium">{p.cobrador_nombre || 'Asignado'}</strong> · {p.concepto || 'Recaudación en efectivo de taquilla'}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono mt-1">
                        {p.fecha_escaneo_cobrador && (
                          <div className="text-slate-600 dark:text-zinc-300 flex items-center gap-1">
                            <span>Escaneado:</span>
                            <strong>{formatDate(p.fecha_escaneo_cobrador)}</strong>
                          </div>
                        )}
                        {p.fecha_liquidacion_admin && (
                          <div className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1 bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 px-2 py-0.5 rounded-md dark:border-emerald-500/20">
                            <span>Entrega:</span>
                            <strong>{formatDate(p.fecha_liquidacion_admin)}</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex md:flex-col items-center md:items-end justify-between md:justify-center gap-2">
                      <div className="text-right">
                        <div className="text-lg font-bold text-slate-900 dark:text-zinc-50 font-mono tabular-nums">
                          {formatCurrency(p.monto, p.moneda)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 font-medium uppercase">{p.moneda}</div>
                      </div>

                      {!isLiquidated && (
                        <button
                          onClick={() => handleOpenSettleModal(p)}
                          disabled={isProcessing}
                          className={UI_LOCK.buttonPrimary}
                        >
                          <DollarSign className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Liquidar a Admin</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* EDIT COLLECTOR MODAL */}
      <ModalDrawer
        isOpen={Boolean(editCollectorItem)}
        onClose={() => setEditCollectorItem(null)}
        title={editCollectorItem ? `Editar Cobrador: ${editCollectorItem.nombre}` : 'Editar Cobrador'}
        icon={<Edit2 className="w-4 h-4" strokeWidth={1.75} />}
        size="md"
      >
        {editCollectorItem && (
          <form onSubmit={handleSubmitEdit} className="space-y-4">
            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Nombre Completo *</label>
              <input
                type="text"
                required
                value={editNombre}
                onChange={(e) => setEditNombre(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>

            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Cédula</label>
              <input
                type="text"
                value={editCedula}
                onChange={(e) => setEditCedula(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>

            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Teléfono</label>
              <input
                type="text"
                value={editTelefono}
                onChange={(e) => setEditTelefono(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>

            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Nueva Contraseña (opcional)</label>
              <input
                type="password"
                placeholder="••••••••"
                value={editClave}
                onChange={(e) => setEditClave(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={editActivo}
                onChange={(e) => setEditActivo(e.target.checked)}
                className="w-4 h-4 rounded accent-indigo-600"
              />
              <span>Cobrador Activo en Servicio</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditCollectorItem(null)}
                className={UI_LOCK.buttonSecondary}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isProcessing}
                className={UI_LOCK.buttonPrimary}
              >
                {isProcessing ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </form>
        )}
      </ModalDrawer>

      {/* DELETE COLLECTOR MODAL */}
      <ModalDrawer
        isOpen={Boolean(deleteCollectorItem)}
        onClose={() => setDeleteCollectorItem(null)}
        title="Eliminar Cobrador"
        subtitle={deleteCollectorItem ? `@${deleteCollectorItem.usuario} (${deleteCollectorItem.nombre})` : undefined}
        icon={<AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteCollectorItem(null)}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmitDelete}
              disabled={isProcessing}
              className={UI_LOCK.buttonDanger}
            >
              {isProcessing ? 'Eliminando...' : 'Sí, Eliminar'}
            </button>
          </div>
        }
      >
        <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
          Esta acción eliminará al cobrador y todas sus asignaciones de ruta de forma irreversible.
        </p>
      </ModalDrawer>

      {/* SETTLE QR COLLECTION MODAL */}
      <ModalDrawer
        isOpen={Boolean(settlePaymentItem)}
        onClose={() => setSettlePaymentItem(null)}
        title="Confirmar Recepción en Caja Central"
        subtitle="Registra el ingreso físico del dinero recaudado por el cobrador."
        icon={<CheckCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSettlePaymentItem(null)}
              disabled={isProcessing}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmSettleQrToAdmin}
              disabled={isProcessing}
              className={UI_LOCK.buttonPrimary}
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  <span>Liquidando...</span>
                </>
              ) : (
                <>
                  <CheckCheck className="w-4 h-4" strokeWidth={1.75} />
                  <span>Confirmar y Liquidar</span>
                </>
              )}
            </button>
          </div>
        }
      >
        {settlePaymentItem && (
          <div className="space-y-4">
            <div className="bg-slate-950 text-white border border-slate-900 rounded-xl p-5 text-center space-y-1">
              <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Monto Recaudado a Ingresar
              </div>
              <div className="text-3xl font-bold font-mono tabular-nums tracking-tight text-white">
                {formatCurrency(settlePaymentItem.monto, settlePaymentItem.moneda)}
              </div>
              <div className="text-[11px] text-slate-400 font-medium uppercase">
                {settlePaymentItem.moneda} · En Efectivo
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-xl p-4 text-xs">
              <div className="space-y-0.5">
                <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-zinc-400">Agencia Origen</span>
                <div className="font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-1.5 truncate">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{settlePaymentItem.agencia}</span>
                </div>
              </div>

              <div className="space-y-0.5">
                <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-zinc-400">Cobrador</span>
                <div className="font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-1.5 truncate">
                  <Bike className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{settlePaymentItem.cobrador_nombre || 'Asignado'}</span>
                </div>
              </div>

              <div className="space-y-0.5">
                <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-zinc-400">Comprobante / PIN</span>
                <div className="font-mono font-semibold text-slate-900 dark:text-zinc-100 truncate">
                  {settlePaymentItem.qr_token || `#${settlePaymentItem.id}`}
                </div>
              </div>

              <div className="space-y-0.5">
                <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-zinc-400">Fecha Registro</span>
                <div className="font-mono tabular-nums text-slate-700 dark:text-zinc-300">
                  {formatDate(settlePaymentItem.fecha || settlePaymentItem.created_at)}
                </div>
              </div>

              <div className="col-span-2 pt-2.5 border-t border-slate-200/80 dark:border-white/10 space-y-1.5">
                <label className={UI_LOCK.label}>Fecha de Entrega a Administración</label>
                <input
                  type="date"
                  value={settleDeliveryDate}
                  onChange={(e) => setSettleDeliveryDate(e.target.value)}
                  className={`${UI_LOCK.input} font-mono`}
                />
              </div>
            </div>

            <div className={UI_LOCK.infoBanner}>
              <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span className="text-xs">
                Al confirmar, este saldo se descargará de la custodia del cobrador y se asentará en Caja Central.
              </span>
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
};

