import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import type { BetSystem, MasterSystem } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import {
  Layers,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Edit2,
  Tag,
  FileSpreadsheet,
  Percent,
  TrendingUp,
  Wallet,
  Eye,
  EyeOff,
  Sparkles,
  Globe,
  RotateCcw
} from 'lucide-react';
import {
  loadSystemKeywords,
  saveSystemKeywords,
  DEFAULT_SYSTEM_KEYWORDS,
  type SystemKeywordsMap,
  type SystemKeywordConfig
} from '../../utils/systemKeywords';
import { loadCurrencies, type CurrencyConfig } from '../../utils/currencies';
import {
  loadMasterSystems,
  contributeMasterSystem,
  loadAllSaaSSystems,
  toggleSystemActiveStatus
} from '../../utils/sistemas';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';

export const SystemsTab: React.FC = () => {
  const { effectiveUserId } = useAuth();
  const [systems, setSystems] = useState<BetSystem[]>([]);
  const [masterSystems, setMasterSystems] = useState<MasterSystem[]>([]);
  const [activeCurrencies, setActiveCurrencies] = useState<CurrencyConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [systemFilter, setSystemFilter] = useState<'TODOS' | 'ACTIVOS' | 'OCULTOS'>('TODOS');

  // New System Form States
  const [nombre, setNombre] = useState('');
  const [colVenta, setColVenta] = useState('');
  const [colPremio, setColPremio] = useState('');
  const [colAgencia, setColAgencia] = useState('');
  const [comisionComercializador, setComisionComercializador] = useState('0');
  const [participacionComercializador, setParticipacionComercializador] = useState('0');
  const [saldoInicialBs, setSaldoInicialBs] = useState('0');
  const [saldoInicialUsd, setSaldoInicialUsd] = useState('0');
  const [saldoInicialCop, setSaldoInicialCop] = useState('0');
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Keywords & Edit States
  const [systemKeywords, setSystemKeywords] = useState<SystemKeywordsMap>(DEFAULT_SYSTEM_KEYWORDS);
  const [editingSystem, setEditingSystem] = useState<BetSystem | null>(null);
  const [editColVenta, setEditColVenta] = useState('');
  const [editColPremio, setEditColPremio] = useState('');
  const [editColAgencia, setEditColAgencia] = useState('');
  const [editComisionComercializador, setEditComisionComercializador] = useState('0');
  const [editParticipacionComercializador, setEditParticipacionComercializador] = useState('0');
  const [editSaldoInicialBs, setEditSaldoInicialBs] = useState('0');
  const [editSaldoInicialUsd, setEditSaldoInicialUsd] = useState('0');
  const [editSaldoInicialCop, setEditSaldoInicialCop] = useState('0');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchSystems = useCallback(async () => {
    if (!effectiveUserId) return;
    setLoading(true);
    try {
      const [loadedSystems, keywordsMap, currs, masters] = await Promise.all([
        loadAllSaaSSystems(effectiveUserId),
        loadSystemKeywords(effectiveUserId),
        loadCurrencies(effectiveUserId),
        loadMasterSystems(),
      ]);

      setActiveCurrencies(currs);
      setSystems(loadedSystems);
      setSystemKeywords(keywordsMap);
      setMasterSystems(masters);
    } catch (err: any) {
      console.error('Error fetching systems:', err);
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId]);

  useEffect(() => {
    fetchSystems();
  }, [fetchSystems]);

  // Auto-fill suggested column names when typing or selecting system name
  const handleNombreChange = (val: string) => {
    setNombre(val);
    setShowSuggestions(true);
    const upper = val.trim().toUpperCase();

    // Check if matches master system
    const matchedMaster = masterSystems.find(m => m.nombre_sistema.toUpperCase() === upper);
    if (matchedMaster) {
      if (!colVenta) setColVenta(matchedMaster.col_venta);
      if (!colPremio) setColPremio(matchedMaster.col_premio);
      if (!colAgencia) setColAgencia(matchedMaster.col_agencia);
      return;
    }

    if (upper.includes('KENO')) {
      if (!colVenta) setColVenta('Total accepted');
      if (!colPremio) setColPremio('Total paid');
      if (!colAgencia) setColAgencia('Agent');
    } else if (upper.includes('GATO')) {
      if (!colVenta) setColVenta('VENTAS');
      if (!colPremio) setColPremio('PREMIOS');
      if (!colAgencia) setColAgencia('USUARIO');
    } else if (upper.includes('BET')) {
      if (!colVenta) setColVenta('Venta');
      if (!colPremio) setColPremio('Premio');
      if (!colAgencia) setColAgencia('Nombre');
    }
  };

  const handleSelectMasterSuggestion = (m: MasterSystem) => {
    setNombre(m.nombre_sistema);
    setColAgencia(m.col_agencia);
    setColVenta(m.col_venta);
    setColPremio(m.col_premio);
    setShowSuggestions(false);
  };

  const handleAddSystem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNombre = nombre.trim().toUpperCase();
    if (!cleanNombre) {
      setErrorMsg('Por favor ingrese el nombre del sistema.');
      return;
    }

    const existingSys = systems.find((s) => s.nombre_sistema.toUpperCase() === cleanNombre);
    if (existingSys && existingSys.activo !== false) {
      setErrorMsg(`El sistema '${cleanNombre}' ya está registrado y activo.`);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (existingSys && existingSys.activo === false) {
        // Reactivar el sistema oculto
        await toggleSystemActiveStatus(effectiveUserId!, cleanNombre, true);
      } else {
        // Insertar nuevo sistema
        const { error } = await supabase.from('sistemas').insert({
          nombre_sistema: cleanNombre,
          user_id: effectiveUserId,
          activo: true,
        });
        if (error) throw error;
      }

      // Save custom keywords and commercializer configurations
      const updatedKeywords: SystemKeywordsMap = {
        ...systemKeywords,
        [cleanNombre]: {
          venta: colVenta.trim() || 'Venta',
          premio: colPremio.trim() || 'Premio',
          agencia: colAgencia.trim() || 'Agencia',
          comision_comercializador: Number(comisionComercializador) || 0,
          participacion_comercializador: Number(participacionComercializador) || 0,
          saldo_inicial_bs: Number(saldoInicialBs) || 0,
          saldo_inicial_usd: Number(saldoInicialUsd) || 0,
          saldo_inicial_cop: Number(saldoInicialCop) || 0,
          activo: true,
        },
      };

      if (effectiveUserId) {
        await saveSystemKeywords(effectiveUserId, updatedKeywords);
      }
      setSystemKeywords(updatedKeywords);

      setSuccessMsg(`✅ Proveedor '${cleanNombre}' guardado y activado exitosamente en el ecosistema.`);
      setNombre('');
      setColVenta('');
      setColPremio('');
      setColAgencia('');
      setComisionComercializador('0');
      setParticipacionComercializador('0');
      setSaldoInicialBs('0');
      setSaldoInicialUsd('0');
      setSaldoInicialCop('0');
      setShowSuggestions(false);
      await fetchSystems();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar el sistema.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (s: BetSystem) => {
    if (!effectiveUserId) return;
    const isCurrentlyActive = s.activo !== false;
    const actionLabel = isCurrentlyActive ? 'ocultar' : 'reactivar';

    if (isCurrentlyActive) {
      if (!window.confirm(`¿Está seguro de ocultar/desactivar el proveedor '${s.nombre_sistema}'? Dejará de aparecer en ventas, agencias y taquillas para este usuario, pero conservará su historial intacto.`)) {
        return;
      }
    }

    setSaving(true);
    try {
      await toggleSystemActiveStatus(effectiveUserId, s.nombre_sistema, !isCurrentlyActive);
      setSystems((prev) =>
        prev.map((item) =>
          item.nombre_sistema.toUpperCase() === s.nombre_sistema.toUpperCase()
            ? { ...item, activo: !isCurrentlyActive }
            : item
        )
      );
      setSuccessMsg(
        isCurrentlyActive
          ? `👁️‍🗨️ Sistema '${s.nombre_sistema}' ocultado correctamente. Ya no aparecerá en ventas, agencias ni taquillas.`
          : `✅ Sistema '${s.nombre_sistema}' reactivado exitosamente.`
      );
    } catch (err: any) {
      alert(`Error al ${actionLabel}: ${err?.message || 'Error desconocido'}`);
      setErrorMsg(`Error al ${actionLabel}: ${err?.message || 'Error desconocido'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenEdit = (s: BetSystem) => {
    setEditingSystem(s);
    const conf: SystemKeywordConfig = systemKeywords[s.nombre_sistema] || {
      venta: 'Venta',
      premio: 'Premio',
      agencia: 'Agencia',
      comision_comercializador: 0,
      participacion_comercializador: 0,
      saldo_inicial_bs: 0,
      saldo_inicial_usd: 0,
      saldo_inicial_cop: 0,
    };
    setEditColVenta(conf.venta || '');
    setEditColPremio(conf.premio || '');
    setEditColAgencia(conf.agencia || '');
    setEditComisionComercializador(String(conf.comision_comercializador ?? 0));
    setEditParticipacionComercializador(String(conf.participacion_comercializador ?? 0));
    setEditSaldoInicialBs(String(conf.saldo_inicial_bs ?? 0));
    setEditSaldoInicialUsd(String(conf.saldo_inicial_usd ?? 0));
    setEditSaldoInicialCop(String(conf.saldo_inicial_cop ?? 0));
  };

  const handleSaveEditKeywords = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSystem || !effectiveUserId) return;
    setSaving(true);

    try {
      const updatedKeywords: SystemKeywordsMap = {
        ...systemKeywords,
        [editingSystem.nombre_sistema]: {
          venta: editColVenta.trim() || 'Venta',
          premio: editColPremio.trim() || 'Premio',
          agencia: editColAgencia.trim() || 'Agencia',
          comision_comercializador: Number(editComisionComercializador) || 0,
          participacion_comercializador: Number(editParticipacionComercializador) || 0,
          saldo_inicial_bs: Number(editSaldoInicialBs) || 0,
          saldo_inicial_usd: Number(editSaldoInicialUsd) || 0,
          saldo_inicial_cop: Number(editSaldoInicialCop) || 0,
          activo: editingSystem.activo !== false,
        },
      };

      await saveSystemKeywords(effectiveUserId, updatedKeywords);
      setSystemKeywords(updatedKeywords);
      setSuccessMsg(`✅ Configuración de '${editingSystem.nombre_sistema}' actualizada correctamente.`);
      setEditingSystem(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al actualizar configuración de proveedor.');
    } finally {
      setSaving(false);
    }
  };

  const filteredSystems = useMemo(() => {
    if (systemFilter === 'ACTIVOS') return systems.filter((s) => s.activo !== false);
    if (systemFilter === 'OCULTOS') return systems.filter((s) => s.activo === false);
    return systems;
  }, [systems, systemFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Layers className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>Gestión de Sistemas y Proveedores</h2>
            <p className={UI_LOCK.headerSubtitle}>
              Comisión comercializador, participación, saldos iniciales y mapeo de columnas para importación.
            </p>
          </div>
        </div>
        <button
          onClick={fetchSystems}
          disabled={loading}
          className={UI_LOCK.buttonRefresh}
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} strokeWidth={1.75} />
        </button>
      </div>

      {/* Form: Add System */}
      <div id="tour-sistemas-form" className={UI_LOCK.formContainer}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-2">
          <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
          <span>Habilitar Sistema / Proveedor desde el Catálogo Padre</span>
        </h3>

        <form onSubmit={handleAddSystem} className="space-y-4">
          <div id="tour-sistemas-form-inputs" className="space-y-3">
            <div className={UI_LOCK.cardSubtle}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                <label className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                  <span>Sistemas Disponibles en el Catálogo Padre:</span>
                </label>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Haz clic en un sistema para seleccionarlo y configurar condiciones
                </span>
              </div>

              {masterSystems.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  {masterSystems.map((m) => {
                    const isRegistered = systems.some(
                      (s) => s.nombre_sistema.toUpperCase() === m.nombre_sistema.toUpperCase() && s.activo !== false
                    );
                    const isSelected = nombre.toUpperCase() === m.nombre_sistema.toUpperCase();
                    return (
                      <button
                        key={m.nombre_sistema}
                        type="button"
                        onClick={() => handleSelectMasterSuggestion(m)}
                        className={`text-xs px-3 py-1.5 rounded-lg font-mono font-semibold transition-colors cursor-pointer flex items-center gap-1.5 border ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : isRegistered
                            ? 'bg-slate-200/80 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-400 dark:bg-zinc-900 dark:text-zinc-200 dark:border-white/10'
                        }`}
                      >
                        <span>+{m.nombre_sistema}</span>
                        {isRegistered && <span className="text-[10px] opacity-75 font-sans">(Activo)</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-zinc-400">Cargando catálogo padre desde la base de datos...</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
                  <span>Sistema Seleccionado *</span>
                </label>
                <input
                  type="text"
                  value={nombre}
                  readOnly
                  placeholder="Elige un sistema arriba"
                  className={`${UI_LOCK.input} font-mono font-semibold uppercase bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                  <Tag className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Columna Agencia</span>
                </label>
                <input
                  type="text"
                  value={colAgencia || (nombre ? 'Agencia' : '')}
                  readOnly
                  placeholder="Automática"
                  className={`${UI_LOCK.input} font-mono bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                  <Tag className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Columna Ventas</span>
                </label>
                <input
                  type="text"
                  value={colVenta || (nombre ? 'Venta' : '')}
                  readOnly
                  placeholder="Automática"
                  className={`${UI_LOCK.input} font-mono bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                  <Tag className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Columna Premios</span>
                </label>
                <input
                  type="text"
                  value={colPremio || (nombre ? 'Premio' : '')}
                  readOnly
                  placeholder="Automática"
                  className={`${UI_LOCK.input} font-mono bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
                />
              </div>
            </div>
          </div>

          <div id="tour-sistemas-form-conditions" className={UI_LOCK.cardSubtle}>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-2 mb-3">
              <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Condiciones del Comercializador y Saldos Iniciales</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-zinc-300 flex items-center gap-1">
                  <Percent className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>% Comisión Comercializador</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={comisionComercializador}
                  onChange={(e) => setComisionComercializador(e.target.value)}
                  placeholder="0.00 %"
                  className={`${UI_LOCK.input} font-mono tabular-nums`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-zinc-300 flex items-center gap-1">
                  <Percent className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>% Participación Comercializador</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={participacionComercializador}
                  onChange={(e) => setParticipacionComercializador(e.target.value)}
                  placeholder="0.00 %"
                  className={`${UI_LOCK.input} font-mono tabular-nums`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-zinc-300 flex items-center gap-1">
                  <Wallet className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Saldo Inicial (BS)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={saldoInicialBs}
                  onChange={(e) => setSaldoInicialBs(e.target.value)}
                  placeholder="0.00 Bs."
                  className={`${UI_LOCK.input} font-mono tabular-nums`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-zinc-300 flex items-center gap-1">
                  <Wallet className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Saldo Inicial (USD)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={saldoInicialUsd}
                  onChange={(e) => setSaldoInicialUsd(e.target.value)}
                  placeholder="0.00 $"
                  className={`${UI_LOCK.input} font-mono tabular-nums`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-zinc-300 flex items-center gap-1">
                  <Wallet className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                  <span>Saldo Inicial (COP)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={saldoInicialCop}
                  onChange={(e) => setSaldoInicialCop(e.target.value)}
                  placeholder="0.00 COP"
                  className={`${UI_LOCK.input} font-mono tabular-nums`}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Las cabeceras de importación están certificadas por SaaS Master. Configura aquí comisiones y saldos.
            </p>
            <button
              type="submit"
              disabled={saving || !nombre}
              className={`${UI_LOCK.buttonPrimary} w-full sm:w-auto`}
            >
              {saving ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Plus className="w-4 h-4" strokeWidth={1.75} />
                  <span>Habilitar Sistema</span>
                </>
              )}
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className={UI_LOCK.errorBanner}>
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
            <span className="text-xs font-medium">{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className={UI_LOCK.successBanner}>
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <span className="text-xs font-medium">{successMsg}</span>
          </div>
        )}
      </div>

      {/* Systems Table */}
      <div id="tour-sistemas-table" className={UI_LOCK.tableContainer}>
        <div className="p-4 border-b border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
              Sistemas Registrados y Proveedores ({filteredSystems.length})
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Los sistemas ocultos conservan su historial sin aparecer en selectores operativos.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-lg border border-slate-200/80 dark:border-white/10">
            <button
              onClick={() => setSystemFilter('TODOS')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                systemFilter === 'TODOS'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              Todos ({systems.length})
            </button>
            <button
              onClick={() => setSystemFilter('ACTIVOS')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                systemFilter === 'ACTIVOS'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              Activos ({systems.filter((s) => s.activo !== false).length})
            </button>
            <button
              onClick={() => setSystemFilter('OCULTOS')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                systemFilter === 'OCULTOS'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              Ocultos ({systems.filter((s) => s.activo === false).length})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={UI_LOCK.table}>
            <thead className={UI_LOCK.tableThead}>
              <tr>
                <th className="py-3 px-3.5 w-14">ID</th>
                <th className="py-3 px-3.5 min-w-[150px]">Sistema / Proveedor</th>
                <th className="py-3 px-3.5 min-w-[150px]">Comisión Comercializador</th>
                <th className="py-3 px-3.5 min-w-[160px]">Participación Comercializador</th>
                <th className="py-3 px-3.5 min-w-[180px]">Saldos Iniciales (Arrastre)</th>
                <th className="py-3 px-3.5 min-w-[180px]">Palabras Clave Archivos</th>
                <th className="py-3 px-3.5 text-right w-28">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
              {filteredSystems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-zinc-400">
                    {systemFilter === 'OCULTOS'
                      ? 'No hay sistemas ocultos actualmente.'
                      : systemFilter === 'ACTIVOS'
                      ? 'No hay sistemas activos registrados.'
                      : 'No hay sistemas registrados aún.'}
                  </td>
                </tr>
              ) : (
                filteredSystems.map((s) => {
                  const conf = systemKeywords[s.nombre_sistema] || DEFAULT_SYSTEM_KEYWORDS[s.nombre_sistema] || {
                    venta: 'Venta',
                    premio: 'Premio',
                    agencia: 'Agencia',
                    comision_comercializador: 0,
                    participacion_comercializador: 0,
                    saldo_inicial_bs: 0,
                    saldo_inicial_usd: 0,
                    saldo_inicial_cop: 0,
                  };

                  const comPct = Number(conf.comision_comercializador || 0);
                  const partPct = Number(conf.participacion_comercializador || 0);
                  const bsInit = Number(conf.saldo_inicial_bs || 0);
                  const usdInit = Number(conf.saldo_inicial_usd || 0);
                  const copInit = Number(conf.saldo_inicial_cop || 0);
                  const isActive = s.activo !== false;

                  return (
                    <tr
                      key={s.id}
                      className={`${UI_LOCK.tableRow} ${!isActive ? 'opacity-60' : ''}`}
                    >
                      <td className="py-3 px-3.5 font-mono tabular-nums text-slate-500 dark:text-zinc-400">#{s.id}</td>
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-zinc-50 text-sm">
                            {s.nombre_sistema}
                          </span>
                          {isActive ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400">
                              Activo
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-zinc-800 dark:border-white/10 dark:text-zinc-400">
                              Oculto
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 border border-slate-200/80 dark:border-white/10 font-mono tabular-nums font-semibold text-xs">
                          <span>{comPct.toFixed(2)}%</span>
                        </span>
                      </td>

                      <td className="py-3 px-3.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 border border-slate-200/80 dark:border-white/10 font-mono tabular-nums font-semibold text-xs">
                          <span>{partPct.toFixed(2)}%</span>
                        </span>
                      </td>

                      <td className="py-3 px-3.5 font-mono tabular-nums">
                        <div className="flex flex-col gap-0.5 text-[11px] text-slate-900 dark:text-zinc-200">
                          <span>
                            <span className="text-slate-500 dark:text-zinc-400">BS:</span> {formatCurrency(bsInit, 'BS')}
                          </span>
                          <span>
                            <span className="text-slate-500 dark:text-zinc-400">USD:</span> {formatCurrency(usdInit, 'USD')}
                          </span>
                          <span>
                            <span className="text-slate-500 dark:text-zinc-400">COP:</span> {formatCurrency(copInit, 'COP')}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 text-[11px] font-mono">
                        <div className="flex flex-col gap-0.5 text-slate-700 dark:text-zinc-300">
                          <span>ID: <strong className="text-slate-900 dark:text-zinc-100">{conf.agencia || 'Agent / Nombre'}</strong></span>
                          <span>Venta: <strong className="text-slate-900 dark:text-zinc-100">{conf.venta || 'Venta'}</strong></span>
                          <span>Premio: <strong className="text-slate-900 dark:text-zinc-100">{conf.premio || 'Premio'}</strong></span>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenEdit(s)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                            title="Editar configuración y palabras clave"
                          >
                            <Edit2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>

                          {isActive ? (
                            <button
                              onClick={() => handleToggleActive(s)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                              title="Ocultar sistema"
                            >
                              <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleToggleActive(s)}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 transition-colors cursor-pointer"
                              title="Reactivar sistema"
                            >
                              <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit System ModalDrawer */}
      <ModalDrawer
        isOpen={Boolean(editingSystem)}
        onClose={() => setEditingSystem(null)}
        title={editingSystem ? `Configurar Proveedor: ${editingSystem.nombre_sistema}` : 'Configurar Proveedor'}
        subtitle="Ajusta condiciones de liquidación, saldos iniciales y columnas de importación."
        icon={<FileSpreadsheet className="w-4 h-4" strokeWidth={1.75} />}
        size="lg"
      >
        {editingSystem && (
          <form onSubmit={handleSaveEditKeywords} className="space-y-4">
            <div className={UI_LOCK.cardSubtle}>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mb-3">
                <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Condiciones de Liquidación</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={UI_LOCK.label}>% Comisión Comercializador</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={editComisionComercializador}
                    onChange={(e) => setEditComisionComercializador(e.target.value)}
                    className={`${UI_LOCK.input} font-mono tabular-nums`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={UI_LOCK.label}>% Participación Comercializador</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={editParticipacionComercializador}
                    onChange={(e) => setEditParticipacionComercializador(e.target.value)}
                    className={`${UI_LOCK.input} font-mono tabular-nums`}
                  />
                </div>
              </div>
            </div>

            <div className={UI_LOCK.cardSubtle}>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mb-3">
                <Wallet className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Saldos Iniciales de Arrastre con el Proveedor</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(activeCurrencies.length === 0 || activeCurrencies.some((c) => c.codigo === 'BS')) && (
                  <div className="space-y-1">
                    <label className={UI_LOCK.label}>Saldo BS</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editSaldoInicialBs}
                      onChange={(e) => setEditSaldoInicialBs(e.target.value)}
                      className={`${UI_LOCK.input} font-mono tabular-nums`}
                    />
                  </div>
                )}

                {(activeCurrencies.length === 0 || activeCurrencies.some((c) => c.codigo === 'USD')) && (
                  <div className="space-y-1">
                    <label className={UI_LOCK.label}>Saldo USD</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editSaldoInicialUsd}
                      onChange={(e) => setEditSaldoInicialUsd(e.target.value)}
                      className={`${UI_LOCK.input} font-mono tabular-nums`}
                    />
                  </div>
                )}

                {(activeCurrencies.length === 0 || activeCurrencies.some((c) => c.codigo === 'COP')) && (
                  <div className="space-y-1">
                    <label className={UI_LOCK.label}>Saldo COP</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editSaldoInicialCop}
                      onChange={(e) => setEditSaldoInicialCop(e.target.value)}
                      className={`${UI_LOCK.input} font-mono tabular-nums`}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className={UI_LOCK.cardSubtle}>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mb-3">
                <Tag className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Columnas de Archivos (Excel / CSV / PDF)</span>
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Columna de Agencia / ID</label>
                  <input
                    type="text"
                    value={editColAgencia}
                    onChange={(e) => setEditColAgencia(e.target.value)}
                    placeholder="Ej: Agent, Nombre, USUARIO"
                    className={`${UI_LOCK.input} font-mono`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Columna de Ventas</label>
                  <input
                    type="text"
                    required
                    value={editColVenta}
                    onChange={(e) => setEditColVenta(e.target.value)}
                    placeholder="Ej: Total accepted, Venta, VENTAS"
                    className={`${UI_LOCK.input} font-mono`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={UI_LOCK.label}>Columna de Premios</label>
                  <input
                    type="text"
                    required
                    value={editColPremio}
                    onChange={(e) => setEditColPremio(e.target.value)}
                    placeholder="Ej: Total paid, Premio, PREMIOS"
                    className={`${UI_LOCK.input} font-mono`}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditingSystem(null)}
                className={UI_LOCK.buttonSecondary}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className={UI_LOCK.buttonPrimary}
              >
                {saving ? 'Guardando...' : 'Guardar Configuración'}
              </button>
            </div>
          </form>
        )}
      </ModalDrawer>
    </div>
  );
};
