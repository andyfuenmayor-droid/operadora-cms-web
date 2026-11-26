import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import type { MasterCurrency } from '../../types';
import {
  Coins,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Globe,
  Sparkles,
  Pencil,
  RotateCcw,
  X,
  Save,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  loadCurrencies,
  loadAllCurrencies,
  saveCurrencies,
  resetToDefaultCurrencies,
  normalizeCurrency,
  getCurrencyFlag,
  getCurrencyBadgeClasses,
  loadMasterCurrencies,
  contributeMasterCurrency,
  type CurrencyConfig,
} from '../../utils/currencies';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';

export const CurrenciesTab: React.FC = () => {
  const { effectiveUserId } = useAuth();
  const [currencies, setCurrencies] = useState<CurrencyConfig[]>([]);
  const [masterCurrencies, setMasterCurrencies] = useState<MasterCurrency[]>([]);
  const [loading, setLoading] = useState(false);
  const [currencyFilter, setCurrencyFilter] = useState<'TODAS' | 'ACTIVAS' | 'OCULTAS'>('TODAS');

  // Form states (Añadir)
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [simbolo, setSimbolo] = useState('');
  const [decimales, setDecimales] = useState('2');

  // Edit Modal state
  const [editingCurrency, setEditingCurrency] = useState<CurrencyConfig | null>(null);
  const [editCodigo, setEditCodigo] = useState('');
  const [editNombre, setEditNombre] = useState('');
  const [editSimbolo, setEditSimbolo] = useState('');
  const [editDecimales, setEditDecimales] = useState('2');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchCurrencies = useCallback(async () => {
    setLoading(true);
    try {
      const [list, masters] = await Promise.all([
        loadAllCurrencies(effectiveUserId),
        loadMasterCurrencies(),
      ]);
      setCurrencies(list);
      setMasterCurrencies(masters);
    } catch (err: any) {
      console.error('Error fetching currencies:', err);
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId]);

  useEffect(() => {
    fetchCurrencies();
  }, [fetchCurrencies]);

  const handleSelectMasterCurrency = (m: MasterCurrency) => {
    setCodigo(m.codigo);
    setNombre(m.nombre);
    setSimbolo(m.simbolo);
    setDecimales(String(m.decimales ?? 2));
  };

  const handleAddCurrency = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCodigo = normalizeCurrency(codigo.trim().toUpperCase());
    const cleanNombre = nombre.trim() || cleanCodigo;
    const cleanSimbolo = simbolo.trim() || cleanCodigo;
    const numDecimales = parseInt(decimales, 10) || 2;

    if (!cleanCodigo) {
      setErrorMsg('Por favor ingrese el código de la moneda (ej: USDT, EUR).');
      return;
    }

    const existing = currencies.find((c) => c.codigo === cleanCodigo);
    if (existing && existing.activo !== false) {
      setErrorMsg(`La moneda '${cleanCodigo}' ya está registrada y activa en el sistema.`);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let updatedList: CurrencyConfig[];

      if (existing && existing.activo === false) {
        // Reactivar divisa oculta
        updatedList = currencies.map((c) =>
          c.codigo === cleanCodigo
            ? { ...c, nombre: cleanNombre, simbolo: cleanSimbolo, decimales: numDecimales, activo: true }
            : c
        );
      } else {
        // Nueva divisa
        const newEntry: CurrencyConfig = {
          codigo: cleanCodigo,
          nombre: cleanNombre,
          simbolo: cleanSimbolo,
          decimales: numDecimales,
          es_default: false,
          activo: true,
        };
        updatedList = [...currencies, newEntry];
      }

      await saveCurrencies(updatedList, effectiveUserId);

      if (effectiveUserId) {

        try {
          await supabase.from('monedas').upsert({
            Nombre_Moneda: cleanCodigo,
            Simbolo: cleanSimbolo,
            user_id: effectiveUserId,
            activo: true,
          });
        } catch (_) {}
      }

      setCurrencies(updatedList);
      setSuccessMsg(`✅ Moneda '${cleanCodigo}' (${cleanNombre}) guardada y habilitada exitosamente en el ecosistema.`);
      setCodigo('');
      setNombre('');
      setSimbolo('');
      setDecimales('2');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar la moneda.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (curr: CurrencyConfig) => {
    setEditingCurrency(curr);
    setEditCodigo(curr.codigo);
    setEditNombre(curr.nombre || curr.codigo);
    setEditSimbolo(curr.simbolo || curr.codigo);
    setEditDecimales(String(curr.decimales ?? 2));
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCurrency) return;

    const cleanCodigo = normalizeCurrency(editCodigo.trim().toUpperCase());
    const cleanNombre = editNombre.trim() || cleanCodigo;
    const cleanSimbolo = editSimbolo.trim() || cleanCodigo;
    const numDecimales = parseInt(editDecimales, 10);

    if (!cleanCodigo) {
      setErrorMsg('El código de la moneda no puede estar vacío.');
      return;
    }

    if (
      cleanCodigo !== editingCurrency.codigo &&
      currencies.some((c) => c.codigo === cleanCodigo)
    ) {
      setErrorMsg(`Ya existe otra moneda registrada con el código '${cleanCodigo}'.`);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const oldCode = editingCurrency.codigo;
      const updatedList = currencies.map((c) => {
        if (c.codigo === oldCode) {
          return {
            ...c,
            codigo: cleanCodigo,
            nombre: cleanNombre,
            simbolo: cleanSimbolo,
            decimales: isNaN(numDecimales) ? 2 : numDecimales,
          };
        }
        return c;
      });

      await saveCurrencies(updatedList, effectiveUserId);

      if (effectiveUserId) {
        try {
          if (editingCurrency.id) {
            await supabase
              .from('monedas')
              .update({
                Nombre_Moneda: cleanCodigo,
                Simbolo: cleanSimbolo,
              })
              .eq('id', editingCurrency.id)
              .eq('user_id', effectiveUserId);
          } else {
            await supabase.from('monedas').upsert({
              Nombre_Moneda: cleanCodigo,
              Simbolo: cleanSimbolo,
              user_id: effectiveUserId,
            });
          }
        } catch (_) {}
      }

      setCurrencies(updatedList);
      setSuccessMsg(`✅ Moneda '${cleanCodigo}' (${cleanNombre}) actualizada correctamente.`);
      setEditingCurrency(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al actualizar la moneda.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActiveCurrency = async (curr: CurrencyConfig) => {
    const isCurrentlyActive = curr.activo !== false;

    if (isCurrentlyActive) {
      const activeCount = currencies.filter((c) => c.activo !== false).length;
      if (activeCount <= 1) {
        alert('No es posible ocultar la única moneda activa. El ecosistema requiere al menos una (1) divisa habilitada para operar.');
        return;
      }

      if (!window.confirm(`¿Está seguro de ocultar la divisa '${curr.codigo}' (${curr.nombre || curr.codigo})? Dejará de aparecer en ventas, agencias y cierres para este usuario, pero conservará su historial intacto.`)) {
        return;
      }
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const updatedList = currencies.map((c) =>
        c.codigo === curr.codigo ? { ...c, activo: !isCurrentlyActive } : c
      );
      await saveCurrencies(updatedList, effectiveUserId);

      if (effectiveUserId) {
        try {
          await supabase
            .from('monedas')
            .update({ activo: !isCurrentlyActive } as any)
            .eq('user_id', effectiveUserId)
            .eq('Nombre_Moneda', curr.codigo);
        } catch (_) {}
      }

      setCurrencies(updatedList);
      setSuccessMsg(
        isCurrentlyActive
          ? `👁️‍🗨️ Moneda '${curr.codigo}' ocultada exitosamente. Ya no aparecerá en selectores de ventas ni agencias.`
          : `✅ Moneda '${curr.codigo}' reactivada exitosamente.`
      );
    } catch (err: any) {
      alert(`Error al cambiar estado: ${err?.message}`);
      setErrorMsg(err?.message || 'Error al cambiar estado de la moneda.');
    } finally {
      setSaving(false);
    }
  };

  const filteredCurrencies = useMemo(() => {
    if (currencyFilter === 'ACTIVAS') return currencies.filter((c) => c.activo !== false);
    if (currencyFilter === 'OCULTAS') return currencies.filter((c) => c.activo === false);
    return currencies;
  }, [currencies, currencyFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Coins className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>Gestión Dinámica de Monedas y Divisas</h2>
            <p className={UI_LOCK.headerSubtitle}>
              Administra las monedas operativas de la comercializadora (fiat y cripto). Control independiente por banca.
            </p>
          </div>
        </div>
        <div className={UI_LOCK.headerActions}>
          <button
            onClick={fetchCurrencies}
            disabled={loading}
            className={UI_LOCK.buttonSecondary}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} strokeWidth={1.75} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Explanatory banner */}
      <div className={UI_LOCK.infoBanner}>
        <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" strokeWidth={1.75} />
        <div className="text-xs">
          <p className="font-semibold text-indigo-950 dark:text-indigo-200">Catálogo de Monedas Oficiales Centralizado</p>
          <p className="text-indigo-800/80 dark:text-indigo-300/80 mt-0.5 leading-relaxed">
            Las monedas están certificadas desde SaaS Master. Habilite o desactive las divisas activas de su comercializadora.
          </p>
        </div>
      </div>

      {/* Form: Add Currency from Master Catalog */}
      <div id="tour-monedas-form" className={UI_LOCK.formContainer}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-2">
          <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
          <span>Habilitar Moneda desde el Catálogo Padre</span>
        </h3>

        <form onSubmit={handleAddCurrency} className="space-y-4">
          <div className={UI_LOCK.cardSubtle}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
              <label className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                <span>Monedas Disponibles en el Catálogo Padre:</span>
              </label>
              <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                Haz clic en una divisa para seleccionarla y habilitarla
              </span>
            </div>

            {masterCurrencies.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {masterCurrencies.map((m) => {
                  const isRegistered = currencies.some((c) => c.codigo === m.codigo && c.activo !== false);
                  const isSelected = codigo.toUpperCase() === m.codigo.toUpperCase();
                  return (
                    <button
                      key={m.codigo}
                      type="button"
                      onClick={() => handleSelectMasterCurrency(m)}
                      className={`text-xs px-3 py-1.5 rounded-lg font-mono font-semibold transition-colors cursor-pointer flex items-center gap-1.5 border ${
                        isSelected
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : isRegistered
                          ? 'bg-slate-200/80 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-400 dark:bg-zinc-900 dark:text-zinc-200 dark:border-white/10'
                      }`}
                    >
                      <span>+{m.codigo}</span>
                      <span className="text-[11px] font-sans opacity-85">({m.nombre})</span>
                      {isRegistered && <span className="text-[10px] opacity-75 font-sans">(Activa)</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-zinc-400">Cargando catálogo maestro de monedas...</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className={UI_LOCK.label}>Código ISO / Siglas</label>
              <input
                type="text"
                value={codigo}
                readOnly
                placeholder="Elige una divisa arriba"
                className={`${UI_LOCK.input} font-mono font-semibold uppercase bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
                required
              />
            </div>

            <div>
              <label className={UI_LOCK.label}>Nombre de la Moneda</label>
              <input
                type="text"
                value={nombre}
                readOnly
                placeholder="Automático"
                className={`${UI_LOCK.input} bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
              />
            </div>

            <div>
              <label className={UI_LOCK.label}>Símbolo / Prefijo</label>
              <input
                type="text"
                value={simbolo}
                readOnly
                placeholder="Automático"
                className={`${UI_LOCK.input} font-mono bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
              />
            </div>

            <div>
              <label className={UI_LOCK.label}>Decimales</label>
              <input
                type="text"
                value={`${decimales} decimales`}
                readOnly
                className={`${UI_LOCK.input} font-mono bg-slate-50 dark:bg-zinc-900 cursor-not-allowed`}
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving || !codigo}
              className={UI_LOCK.buttonPrimary}
            >
              {saving ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Plus className="w-4 h-4" strokeWidth={1.75} />
                  <span>Habilitar Moneda</span>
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

      {/* Currencies Table */}
      <div id="tour-monedas-table" className={UI_LOCK.tableContainer}>
        <div className="p-4 border-b border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
              Monedas Registradas ({filteredCurrencies.length})
            </h4>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-lg border border-slate-200/80 dark:border-white/10">
            <button
              onClick={() => setCurrencyFilter('TODAS')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                currencyFilter === 'TODAS'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              Todas ({currencies.length})
            </button>
            <button
              onClick={() => setCurrencyFilter('ACTIVAS')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                currencyFilter === 'ACTIVAS'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              Activas ({currencies.filter((c) => c.activo !== false).length})
            </button>
            <button
              onClick={() => setCurrencyFilter('OCULTAS')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                currencyFilter === 'OCULTAS'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              Ocultas ({currencies.filter((c) => c.activo === false).length})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={UI_LOCK.table}>
            <thead className={UI_LOCK.tableThead}>
              <tr>
                <th className="py-3 px-4 w-32">Divisa</th>
                <th className="py-3 px-4">Nombre Oficial</th>
                <th className="py-3 px-4 w-28">Símbolo</th>
                <th className="py-3 px-4 w-28">Decimales</th>
                <th className="py-3 px-4 w-36">Estado</th>
                <th className="py-3 px-4 text-right w-28">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
              {filteredCurrencies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-zinc-400">
                    {currencyFilter === 'OCULTAS'
                      ? 'No hay monedas ocultas actualmente.'
                      : currencyFilter === 'ACTIVAS'
                      ? 'No hay monedas activas registradas.'
                      : 'No hay monedas registradas.'}
                  </td>
                </tr>
              ) : (
                filteredCurrencies.map((c) => {
                  const isActive = c.activo !== false;

                  return (
                    <tr
                      key={c.codigo}
                      className={`${UI_LOCK.tableRow} ${!isActive ? 'opacity-60' : ''}`}
                    >
                      <td className="py-3 px-4 font-mono font-semibold">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 border border-slate-200/80 dark:border-white/10 text-xs">
                          <Coins className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                          <span>{c.codigo}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-zinc-100">
                        {c.nombre || c.codigo}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-700 dark:text-zinc-300">
                        {c.simbolo || c.codigo}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                        {c.decimales ?? 2}
                      </td>
                      <td className="py-3 px-4">
                        {isActive ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20">
                            <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                            <span>Activa</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-zinc-800 dark:border-white/10 dark:text-zinc-400">
                            <EyeOff className="w-3 h-3" strokeWidth={1.75} />
                            <span>Oculta</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleStartEdit(c)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                            title={`Editar ${c.codigo}`}
                          >
                            <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>

                          {isActive ? (
                            <button
                              onClick={() => handleToggleActiveCurrency(c)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                              title="Ocultar divisa"
                            >
                              <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleToggleActiveCurrency(c)}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 transition-colors cursor-pointer"
                              title="Reactivar divisa"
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

      {/* Edit Currency ModalDrawer */}
      <ModalDrawer
        isOpen={Boolean(editingCurrency)}
        onClose={() => setEditingCurrency(null)}
        title={editingCurrency ? `Editar Moneda: ${editingCurrency.codigo}` : 'Editar Moneda'}
        subtitle="Modifica nomenclatura oficial, símbolo o precisión decimal para su comercializadora."
        icon={<Pencil className="w-4 h-4" strokeWidth={1.75} />}
        size="md"
      >
        {editingCurrency && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={UI_LOCK.label}>Código ISO / Siglas *</label>
                <input
                  type="text"
                  value={editCodigo}
                  onChange={(e) => setEditCodigo(e.target.value)}
                  placeholder="Ej: USDT"
                  className={`${UI_LOCK.input} font-mono font-semibold uppercase`}
                  required
                />
              </div>

              <div>
                <label className={UI_LOCK.label}>Nombre Oficial</label>
                <input
                  type="text"
                  value={editNombre}
                  onChange={(e) => setEditNombre(e.target.value)}
                  placeholder="Ej: Tether USD"
                  className={UI_LOCK.input}
                />
              </div>

              <div>
                <label className={UI_LOCK.label}>Símbolo / Prefijo</label>
                <input
                  type="text"
                  value={editSimbolo}
                  onChange={(e) => setEditSimbolo(e.target.value)}
                  placeholder="Ej: ₮, $, Bs."
                  className={`${UI_LOCK.input} font-mono`}
                />
              </div>

              <div>
                <label className={UI_LOCK.label}>Decimales</label>
                <select
                  value={editDecimales}
                  onChange={(e) => setEditDecimales(e.target.value)}
                  className={UI_LOCK.select}
                >
                  <option value="2">2 decimales (Estándar)</option>
                  <option value="0">0 decimales (Sin centavos)</option>
                  <option value="4">4 decimales (Precisión extendida)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditingCurrency(null)}
                className={UI_LOCK.buttonSecondary}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className={UI_LOCK.buttonPrimary}
              >
                <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{saving ? 'Guardando...' : 'Guardar Cambios'}</span>
              </button>
            </div>
          </form>
        )}
      </ModalDrawer>
    </div>
  );
};

