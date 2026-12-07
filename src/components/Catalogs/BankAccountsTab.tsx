import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import type { BankAccount, PaymentDevice, Agency } from '../../types';
import {
  Landmark,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { formatCurrency, normalizarMoneda } from '../../utils/formatters';
import { loadCurrencies, type CurrencyConfig } from '../../utils/currencies';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';

export const BankAccountsTab: React.FC = () => {
  const { effectiveUserId } = useAuth();
  const [subTab, setSubTab] = useState<'cuentas' | 'dispositivos'>('cuentas');

  // Accounts state
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [devices, setDevices] = useState<PaymentDevice[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [availableCurrencies, setAvailableCurrencies] = useState<CurrencyConfig[]>([]);
  const [loading, setLoading] = useState(false);

  // Form Account State
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<number | null>(null);
  const [banco, setBanco] = useState('');
  const [titular, setTitular] = useState('');
  const [numeroCuenta, setNumeroCuenta] = useState('');
  const [moneda, setMoneda] = useState('BS');
  const [tipoCuenta, setTipoCuenta] = useState('CORRIENTE');
  const [agenciaAsignada, setAgenciaAsignada] = useState('TODAS');
  const [saldoInicial, setSaldoInicial] = useState<number | ''>(0);
  const [savingAccount, setSavingAccount] = useState(false);

  // Form Device State
  const [showDeviceModal, setShowDeviceModal] = useState(false);
  const [editingDeviceId, setEditingDeviceId] = useState<number | null>(null);
  const [aliasNombre, setAliasNombre] = useState('');
  const [tipoDispositivo, setTipoDispositivo] = useState('PUNTO DE VENTA (POS)');
  const [serialTid, setSerialTid] = useState('');
  const [cuentaAsociada, setCuentaAsociada] = useState('PRINCIPAL');
  const [deviceAgencia, setDeviceAgencia] = useState('TODAS');
  const [deviceMoneda, setDeviceMoneda] = useState('BS');
  const [deviceNotas, setDeviceNotas] = useState('');
  const [savingDevice, setSavingDevice] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchData = useCallback(async () => {
    if (!effectiveUserId) return;
    setLoading(true);

    try {
      // 1. Cuentas bancarias
      const { data: cbData } = await supabase
        .from('cuentas_bancarias')
        .select('*')
        .eq('user_id', effectiveUserId);

      const allCb = cbData || [];
      const pureAccounts = allCb.filter((c: any) => String(c.tipo_cuenta || '').toUpperCase() !== 'DISPOSITIVO DE PAGO');
      setAccounts(pureAccounts as BankAccount[]);

      // 2. Dispositivos (desde dispositivos_pago o cuentas_bancarias fallback)
      let parsedDevices: PaymentDevice[] = [];
      try {
        const { data: dispData } = await supabase
          .from('dispositivos_pago')
          .select('*')
          .eq('user_id', effectiveUserId);
        if (dispData && dispData.length > 0) {
          parsedDevices = dispData.map((d: any) => ({
            id: Number(d.id),
            alias_nombre: d.alias_nombre || d.nombre_dispositivo || 'POS',
            tipo_dispositivo: d.tipo_dispositivo || 'PUNTO DE VENTA (POS)',
            serial_tid: d.serial_tid || d.serial || 'S/N',
            cuenta_asociada: d.cuenta_asociada || 'PRINCIPAL',
            agencia_asignada: d.agencia_asignada || 'TODAS',
            moneda: d.moneda || 'BS',
            estatus: d.estatus || 'ACTIVO',
            notas: d.notas || '',
            user_id: d.user_id,
          }));
        }
      } catch (e) {
        console.warn('dispositivos_pago fetch err:', e);
      }

      // Fallback a cuentas con tipo DISPOSITIVO DE PAGO
      allCb
        .filter((c: any) => String(c.tipo_cuenta || '').toUpperCase() === 'DISPOSITIVO DE PAGO')
        .forEach((d: any) => {
          if (!parsedDevices.some((pd) => pd.id === Number(d.id))) {
            parsedDevices.push({
              id: Number(d.id),
              alias_nombre: d.titular || d.banco || 'POS TAQUILLA',
              tipo_dispositivo: String(d.banco || 'POS').replace('DISPOSITIVO: ', ''),
              serial_tid: d.numero_cuenta || 'S/N',
              cuenta_asociada: d.documento_titular || 'PRINCIPAL',
              agencia_asignada: d.agencia_asignada || 'TODAS',
              moneda: d.moneda || 'BS',
              estatus: d.estatus || 'ACTIVO',
              notas: d.notas || '',
              user_id: d.user_id,
            });
          }
        });

      setDevices(parsedDevices);

      // 3. Agencias para selector
      const { data: agData } = await supabase
        .from('agencias')
        .select('*')
        .eq('user_id', effectiveUserId)
        .order('id', { ascending: true });

      setAgencies((agData || []) as Agency[]);

      // 4. Cargar divisas activas del suscriptor
      const currs = await loadCurrencies(effectiveUserId);
      setAvailableCurrencies(currs);
      if (currs.length > 0) {
        setMoneda((prev) => (currs.some((c) => c.codigo === prev) ? prev : currs[0].codigo));
        setDeviceMoneda((prev) => (currs.some((c) => c.codigo === prev) ? prev : currs[0].codigo));
      }
    } catch (err: any) {
      console.error('Error loading bank data:', err);
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Sync agency cuentas_asignadas helper
  const syncAgencyAccounts = async (agencyName: string) => {
    if (!agencyName || ['TODAS', 'GENERAL', 'DISPONIBLE'].includes(agencyName.toUpperCase())) return;
    try {
      const { data: resCb } = await supabase
        .from('cuentas_bancarias')
        .select('id, banco, tipo_cuenta, moneda, titular, agencia_asignada')
        .eq('user_id', effectiveUserId);
      const { data: resDisp } = await supabase
        .from('dispositivos_pago')
        .select('id, nombre_dispositivo, alias, tipo_dispositivo, moneda, agencia_asignada')
        .eq('user_id', effectiveUserId);

      const items: string[] = [];
      (resCb || []).forEach((c: any) => {
        if (String(c.agencia_asignada || '').toUpperCase().trim() === agencyName.toUpperCase().trim()) {
          const tipoClean = c.tipo_cuenta ? ` [${c.tipo_cuenta}]` : '';
          const monClean = (c.moneda || '').trim().toUpperCase();
          items.push(`${c.id} - [CUENTA] ${c.banco}${tipoClean} (${monClean}) | ${c.titular || ''}`.trim());
        }
      });
      (resDisp || []).forEach((d: any) => {
        if (String(d.agencia_asignada || '').toUpperCase().trim() === agencyName.toUpperCase().trim()) {
          items.push(`${d.id} - [POS] ${d.nombre_dispositivo || d.alias || 'POS'} [${d.tipo_dispositivo || 'POS'}] (${(d.moneda || 'USD').trim().toUpperCase()})`);
        }
      });

      await supabase
        .from('agencias')
        .update({ cuentas_asignadas: items.length > 0 ? items.join(', ') : 'NINGUNA' })
        .ilike('nombre_agencia', agencyName.trim())
        .eq('user_id', effectiveUserId);
    } catch (e) {
      console.warn('Sync error:', e);
    }
  };

  // --- SAVE BANK ACCOUNT ---
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banco.trim() || !titular.trim() || !numeroCuenta.trim()) {
      setFeedback({ type: 'error', message: 'Por favor complete todos los campos obligatorios.' });
      return;
    }

    setSavingAccount(true);
    setFeedback(null);

    const payload = {
      banco: banco.trim().toUpperCase(),
      titular: titular.trim().toUpperCase(),
      numero_cuenta: numeroCuenta.trim(),
      moneda: normalizarMoneda(moneda),
      tipo_cuenta: tipoCuenta.trim().toUpperCase(),
      agencia_asignada: agenciaAsignada.trim().toUpperCase(),
      saldo_inicial: typeof saldoInicial === 'number' ? saldoInicial : 0,
      estatus: 'ACTIVA',
      user_id: effectiveUserId,
    };

    try {
      if (editingAccountId) {
        const { error } = await supabase
          .from('cuentas_bancarias')
          .update(payload)
          .eq('id', editingAccountId)
          .eq('user_id', effectiveUserId);
        if (error) throw error;
        setFeedback({ type: 'success', message: 'Cuenta bancaria actualizada con éxito.' });
      } else {
        const { error } = await supabase.from('cuentas_bancarias').insert(payload);
        if (error) throw error;
        setFeedback({ type: 'success', message: 'Cuenta bancaria registrada con éxito.' });
      }

      await syncAgencyAccounts(agenciaAsignada);
      setShowAccountModal(false);
      resetAccountForm();
      fetchData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Error al guardar cuenta.' });
    } finally {
      setSavingAccount(false);
    }
  };

  const resetAccountForm = () => {
    setEditingAccountId(null);
    setBanco('');
    setTitular('');
    setNumeroCuenta('');
    setMoneda(availableCurrencies[0]?.codigo || 'BS');
    setTipoCuenta('CORRIENTE');
    setAgenciaAsignada('TODAS');
    setSaldoInicial(0);
  };

  const handleEditAccount = (acc: BankAccount) => {
    setEditingAccountId(acc.id);
    setBanco(acc.banco);
    setTitular(acc.titular);
    setNumeroCuenta(acc.numero_cuenta);
    setMoneda(acc.moneda);
    setTipoCuenta(acc.tipo_cuenta || 'CORRIENTE');
    setAgenciaAsignada(acc.agencia_asignada || 'TODAS');
    setSaldoInicial(acc.saldo_inicial || 0);
    setShowAccountModal(true);
  };

  const handleDeleteAccount = async (id: number, bName: string) => {
    if (!window.confirm(`¿Está seguro de eliminar la cuenta de '${bName}'?`)) return;
    try {
      const { error } = await supabase
        .from('cuentas_bancarias')
        .delete()
        .eq('id', id)
        .eq('user_id', effectiveUserId);
      if (error) throw error;
      setAccounts((prev) => prev.filter((a) => a.id !== id));
      setFeedback({ type: 'success', message: `Cuenta '${bName}' eliminada.` });
    } catch (err: any) {
      alert(`Error al eliminar: ${err?.message}`);
    }
  };

  // --- SAVE PAYMENT DEVICE ---
  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aliasNombre.trim() || !serialTid.trim()) {
      setFeedback({ type: 'error', message: 'Por favor complete alias y serial/TID.' });
      return;
    }

    setSavingDevice(true);
    setFeedback(null);

    const payload = {
      alias_nombre: aliasNombre.trim().toUpperCase(),
      tipo_dispositivo: tipoDispositivo.trim().toUpperCase(),
      serial_tid: serialTid.trim(),
      cuenta_asociada: cuentaAsociada.trim(),
      agencia_asignada: deviceAgencia.trim().toUpperCase(),
      moneda: normalizarMoneda(deviceMoneda),
      estatus: 'ACTIVO',
      notas: deviceNotas.trim(),
      user_id: effectiveUserId,
    };

    try {
      if (editingDeviceId) {
        const { error } = await supabase
          .from('dispositivos_pago')
          .update(payload)
          .eq('id', editingDeviceId)
          .eq('user_id', effectiveUserId);
        if (error) throw error;
        setFeedback({ type: 'success', message: 'Dispositivo actualizado con éxito.' });
      } else {
        const { error } = await supabase.from('dispositivos_pago').insert(payload);
        if (error) throw error;
        setFeedback({ type: 'success', message: 'Dispositivo registrado con éxito.' });
      }

      await syncAgencyAccounts(deviceAgencia);
      setShowDeviceModal(false);
      resetDeviceForm();
      fetchData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Error al guardar dispositivo.' });
    } finally {
      setSavingDevice(false);
    }
  };

  const resetDeviceForm = () => {
    setEditingDeviceId(null);
    setAliasNombre('');
    setTipoDispositivo('PUNTO DE VENTA (POS)');
    setSerialTid('');
    setCuentaAsociada('PRINCIPAL');
    setDeviceAgencia('TODAS');
    setDeviceMoneda(availableCurrencies[0]?.codigo || 'BS');
    setDeviceNotas('');
  };

  const handleEditDevice = (dev: PaymentDevice) => {
    setEditingDeviceId(dev.id);
    setAliasNombre(dev.alias_nombre || dev.nombre_dispositivo || dev.alias || '');
    setTipoDispositivo(dev.tipo_dispositivo || 'POS');
    setSerialTid(dev.serial_tid || '');
    setCuentaAsociada(dev.cuenta_asociada || 'PRINCIPAL');
    setDeviceAgencia(dev.agencia_asignada || 'TODAS');
    setDeviceMoneda(dev.moneda || 'BS');
    setDeviceNotas(dev.notas || '');
    setShowDeviceModal(true);
  };

  const handleDeleteDevice = async (id: number, aName: string) => {
    if (!window.confirm(`¿Está seguro de eliminar el dispositivo '${aName}'?`)) return;
    try {
      const { error } = await supabase
        .from('dispositivos_pago')
        .delete()
        .eq('id', id)
        .eq('user_id', effectiveUserId);
      if (error) throw error;
      setDevices((prev) => prev.filter((d) => d.id !== id));
      setFeedback({ type: 'success', message: `Dispositivo '${aName}' eliminado.` });
    } catch (err: any) {
      alert(`Error al eliminar: ${err?.message}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Subtabs */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Landmark className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>Cuentas Bancarias y Puntos de Venta (POS)</h2>
            <p className={UI_LOCK.headerSubtitle}>
              Administración de cuentas bancarias de la operadora y dispositivos de cobro asignados a taquillas.
            </p>
          </div>
        </div>

        <div className={UI_LOCK.headerActions}>
          <button
            onClick={fetchData}
            disabled={loading}
            className={UI_LOCK.buttonRefresh}
            title="Actualizar"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Subtab Navigation Pills */}
      <div id="tour-cuentas-tabs" className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-lg border border-slate-200/80 dark:border-white/10 w-fit">
        <button
          onClick={() => setSubTab('cuentas')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-2 ${
            subTab === 'cuentas'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <Landmark className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Cuentas Bancarias ({accounts.length})</span>
        </button>

        <button
          onClick={() => setSubTab('dispositivos')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-2 ${
            subTab === 'dispositivos'
              ? 'bg-indigo-600 text-white font-semibold shadow-xs'
              : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Dispositivos POS / BioPago ({devices.length})</span>
        </button>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div className={feedback.type === 'success' ? UI_LOCK.successBanner : UI_LOCK.errorBanner}>
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" strokeWidth={1.75} />
          )}
          <span className="text-xs font-medium flex-1">{feedback.message}</span>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-100 cursor-pointer shrink-0">
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* SUBTAB 1: CUENTAS BANCARIAS */}
      {subTab === 'cuentas' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Cuentas Registradas ({accounts.length})
            </h3>
            <button
              id="tour-cuentas-btn"
              onClick={() => { resetAccountForm(); setShowAccountModal(true); }}
              className={UI_LOCK.buttonPrimary}
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>Nueva Cuenta</span>
            </button>
          </div>

          <div id="tour-cuentas-table" className={UI_LOCK.tableContainer}>
            <div className="overflow-x-auto">
              <table className={UI_LOCK.table}>
                <thead className={UI_LOCK.tableThead}>
                  <tr>
                    <th className="py-3 px-3 w-16">ID</th>
                    <th className="py-3 px-4">Banco / Entidad</th>
                    <th className="py-3 px-4">Titular</th>
                    <th className="py-3 px-4">N° Cuenta / Identificador</th>
                    <th className="py-3 px-3 text-center">Moneda</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Agencia Asignada</th>
                    <th className="py-3 px-4 text-right">Saldo Inicial</th>
                    <th className="py-3 px-3 text-center">Estatus</th>
                    <th className="py-3 px-4 text-right w-24">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
                  {accounts.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-500 dark:text-zinc-400 font-medium">
                        No hay cuentas bancarias registradas.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((a) => (
                      <tr key={a.id} className={UI_LOCK.tableRow}>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-zinc-400">#{a.id}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-zinc-50">{a.banco}</td>
                        <td className="py-3 px-4 text-slate-700 dark:text-zinc-300">{a.titular}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-900 dark:text-zinc-100">{a.numero_cuenta}</td>
                        <td className="py-3 px-3 text-center font-mono font-semibold text-slate-800 dark:text-zinc-200">{a.moneda}</td>
                        <td className="py-3 px-4 text-slate-500 dark:text-zinc-400">{a.tipo_cuenta || 'CORRIENTE'}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-medium text-[11px]">
                            {a.agencia_asignada || 'TODAS'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-zinc-50">
                          {formatCurrency(a.saldo_inicial || 0, a.moneda)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20">
                            {a.estatus || 'ACTIVA'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1">
                          <button
                            onClick={() => handleEditAccount(a)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                          <button
                            onClick={() => handleDeleteAccount(a.id, a.banco)}
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/15 text-slate-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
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

      {/* SUBTAB 2: DISPOSITIVOS (POS / BIOPAGO) */}
      {subTab === 'dispositivos' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Dispositivos de Cobro ({devices.length})
            </h3>
            <button
              onClick={() => { resetDeviceForm(); setShowDeviceModal(true); }}
              className={UI_LOCK.buttonPrimary}
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>Nuevo Dispositivo</span>
            </button>
          </div>

          <div className={UI_LOCK.tableContainer}>
            <div className="overflow-x-auto">
              <table className={UI_LOCK.table}>
                <thead className={UI_LOCK.tableThead}>
                  <tr>
                    <th className="py-3 px-3 w-16">ID</th>
                    <th className="py-3 px-4">Alias / Nombre</th>
                    <th className="py-3 px-4">Tipo Dispositivo</th>
                    <th className="py-3 px-4">Serial / TID</th>
                    <th className="py-3 px-4">Cuenta Asociada</th>
                    <th className="py-3 px-4">Agencia Asignada</th>
                    <th className="py-3 px-3 text-center">Moneda</th>
                    <th className="py-3 px-3 text-center">Estatus</th>
                    <th className="py-3 px-4 text-right w-24">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
                  {devices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500 dark:text-zinc-400 font-medium">
                        No hay dispositivos de cobro registrados.
                      </td>
                    </tr>
                  ) : (
                    devices.map((d) => (
                      <tr key={d.id} className={UI_LOCK.tableRow}>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-500 dark:text-zinc-400">#{d.id}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-zinc-50">{d.alias_nombre}</td>
                        <td className="py-3 px-4 text-slate-700 dark:text-zinc-300">{d.tipo_dispositivo}</td>
                        <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">{d.serial_tid}</td>
                        <td className="py-3 px-4 text-slate-500 dark:text-zinc-400">{d.cuenta_asociada || 'PRINCIPAL'}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-medium text-[11px]">
                            {d.agencia_asignada || 'TODAS'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-semibold text-slate-800 dark:text-zinc-200">{d.moneda}</td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20">
                            {d.estatus || 'ACTIVO'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1">
                          <button
                            onClick={() => handleEditDevice(d)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                          <button
                            onClick={() => handleDeleteDevice(d.id, d.alias_nombre || d.nombre_dispositivo || d.alias || 'POS')}
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/15 text-slate-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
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

      {/* MODAL: ADD / EDIT ACCOUNT */}
      <ModalDrawer
        isOpen={showAccountModal}
        onClose={() => setShowAccountModal(false)}
        title={editingAccountId ? 'Editar Cuenta Bancaria' : 'Nueva Cuenta Bancaria'}
        icon={<Landmark className="w-4 h-4" strokeWidth={1.75} />}
        size="md"
      >
        <form onSubmit={handleSaveAccount} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={UI_LOCK.label}>Banco / Entidad *</label>
              <input
                type="text"
                value={banco}
                onChange={(e) => setBanco(e.target.value)}
                required
                placeholder="Ej: BANESCO, MERCANTIL"
                className={`${UI_LOCK.input} uppercase`}
              />
            </div>
            <div>
              <label className={UI_LOCK.label}>Moneda *</label>
              <select
                value={moneda}
                onChange={(e) => setMoneda(e.target.value)}
                className={UI_LOCK.select}
              >
                {availableCurrencies.map((c) => (
                  <option key={c.codigo} value={c.codigo}>
                    {c.nombre || c.codigo} ({c.codigo})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={UI_LOCK.label}>Titular de la Cuenta *</label>
            <input
              type="text"
              value={titular}
              onChange={(e) => setTitular(e.target.value)}
              required
              placeholder="Nombre o Razón Social"
              className={`${UI_LOCK.input} uppercase`}
            />
          </div>

          <div>
            <label className={UI_LOCK.label}>Número de Cuenta / Teléfono / Email *</label>
            <input
              type="text"
              value={numeroCuenta}
              onChange={(e) => setNumeroCuenta(e.target.value)}
              required
              placeholder="0134... / 0414... (Pago Móvil) / Zelle"
              className={`${UI_LOCK.input} font-mono`}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={UI_LOCK.label}>Tipo de Cuenta</label>
              <select
                value={tipoCuenta}
                onChange={(e) => setTipoCuenta(e.target.value)}
                className={UI_LOCK.select}
              >
                <option value="CORRIENTE">Corriente</option>
                <option value="AHORROS">Ahorros</option>
                <option value="PAGO MÓVIL">Pago Móvil</option>
                <option value="ZELLE">Zelle</option>
              </select>
            </div>
            <div>
              <label className={UI_LOCK.label}>Agencia Asignada</label>
              <select
                value={agenciaAsignada}
                onChange={(e) => setAgenciaAsignada(e.target.value)}
                className={UI_LOCK.select}
              >
                <option value="TODAS">TODAS (General)</option>
                {agencies.map((ag) => (
                  <option key={ag.id} value={ag.nombre_agencia}>
                    {ag.nombre_agencia}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={UI_LOCK.label}>Saldo Inicial</label>
            <input
              type="number"
              step="0.01"
              value={saldoInicial}
              onChange={(e) => setSaldoInicial(e.target.value === '' ? '' : parseFloat(e.target.value))}
              className={`${UI_LOCK.input} font-mono tabular-nums`}
            />
          </div>

          <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAccountModal(false)}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingAccount}
              className={UI_LOCK.buttonPrimary}
            >
              {savingAccount ? 'Guardando...' : editingAccountId ? 'Actualizar' : 'Registrar Cuenta'}
            </button>
          </div>
        </form>
      </ModalDrawer>

      {/* MODAL: ADD / EDIT DEVICE */}
      <ModalDrawer
        isOpen={showDeviceModal}
        onClose={() => setShowDeviceModal(false)}
        title={editingDeviceId ? 'Editar Dispositivo POS' : 'Nuevo Dispositivo POS / BioPago'}
        icon={<Smartphone className="w-4 h-4" strokeWidth={1.75} />}
        size="md"
      >
        <form onSubmit={handleSaveDevice} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={UI_LOCK.label}>Alias / Identificador *</label>
              <input
                type="text"
                value={aliasNombre}
                onChange={(e) => setAliasNombre(e.target.value)}
                required
                placeholder="Ej: POS BANESCO 01"
                className={`${UI_LOCK.input} uppercase`}
              />
            </div>
            <div>
              <label className={UI_LOCK.label}>Tipo Dispositivo *</label>
              <select
                value={tipoDispositivo}
                onChange={(e) => setTipoDispositivo(e.target.value)}
                className={UI_LOCK.select}
              >
                <option value="PUNTO DE VENTA (POS)">PUNTO DE VENTA (POS)</option>
                <option value="BIOPAGO BDV">BIOPAGO BDV</option>
                <option value="QR DINÁMICO">QR DINÁMICO</option>
                <option value="DATÁFONO">DATÁFONO</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={UI_LOCK.label}>Serial / TID *</label>
              <input
                type="text"
                value={serialTid}
                onChange={(e) => setSerialTid(e.target.value)}
                required
                placeholder="TID-987654 / Serial"
                className={`${UI_LOCK.input} font-mono`}
              />
            </div>
            <div>
              <label className={UI_LOCK.label}>Moneda Cobro</label>
              <select
                value={deviceMoneda}
                onChange={(e) => setDeviceMoneda(e.target.value)}
                className={UI_LOCK.select}
              >
                {availableCurrencies.map((c) => (
                  <option key={c.codigo} value={c.codigo}>
                    {c.nombre || c.codigo} ({c.codigo})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={UI_LOCK.label}>Cuenta Banco Asociada</label>
              <input
                type="text"
                value={cuentaAsociada}
                onChange={(e) => setCuentaAsociada(e.target.value)}
                placeholder="Ej: BANESCO PRINCIPAL"
                className={UI_LOCK.input}
              />
            </div>
            <div>
              <label className={UI_LOCK.label}>Agencia Asignada</label>
              <select
                value={deviceAgencia}
                onChange={(e) => setDeviceAgencia(e.target.value)}
                className={UI_LOCK.select}
              >
                <option value="TODAS">TODAS (General)</option>
                {agencies.map((ag) => (
                  <option key={ag.id} value={ag.nombre_agencia}>
                    {ag.nombre_agencia}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={UI_LOCK.label}>Notas / Observaciones</label>
            <textarea
              value={deviceNotas}
              onChange={(e) => setDeviceNotas(e.target.value)}
              rows={2}
              placeholder="Ubicación física, operadora SIM, etc."
              className={UI_LOCK.input}
            />
          </div>

          <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowDeviceModal(false)}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingDevice}
              className={UI_LOCK.buttonPrimary}
            >
              {savingDevice ? 'Guardando...' : editingDeviceId ? 'Actualizar' : 'Registrar POS'}
            </button>
          </div>
        </form>
      </ModalDrawer>
    </div>
  );
};
