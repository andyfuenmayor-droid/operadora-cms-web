import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency } from '../../utils/formatters';
import { loadCurrencies, getCurrencyBadgeClasses, getCurrencyFlag, type CurrencyConfig } from '../../utils/currencies';
import { loadSaaSActiveSystems } from '../../utils/sistemas';
import { loadSaaSGroups, saveSaaSGroups, getNextGroupConsecutive } from '../../utils/grupos';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';
import type { Agency, BetSystem, Grupo } from '../../types';
import {
  Handshake,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  X,
  Save,
  Users,
  Store,
  Sliders,
  DollarSign,
  ShieldAlert,
  Percent,
  Check,
  Building2,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Table,
  LayoutGrid,
  Hash,
} from 'lucide-react';
import confetti from 'canvas-confetti';

export const GroupsTab: React.FC = () => {
  const { effectiveUserId } = useAuth();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // View mode & expandable rows state
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [expandedGroupIds, setExpandedGroupIds] = useState<number[]>([]);

  // Data states
  const [groups, setGroups] = useState<Grupo[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [systems, setSystems] = useState<BetSystem[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyConfig[]>([]);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Grupo | null>(null);

  // Form states
  const [nombreGrupo, setNombreGrupo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [responsable, setResponsable] = useState('');
  const [telefono, setTelefono] = useState('');
  const [emailAcceso, setEmailAcceso] = useState('');
  const [passwordAcceso, setPasswordAcceso] = useState('1234');
  const [selectedMonedas, setSelectedMonedas] = useState<string[]>([]);
  const [comisionDefault, setComisionDefault] = useState('15');
  const [participacionDefault, setParticipacionDefault] = useState('30');
  const [condicionesSistemas, setCondicionesSistemas] = useState<Record<string, { comision?: number; participacion?: number }>>({});
  const [saldoBs, setSaldoBs] = useState('0');
  const [saldoUsd, setSaldoUsd] = useState('0');
  const [saldoCop, setSaldoCop] = useState('0');
  const [saldosDinamicos, setSaldosDinamicos] = useState<Record<string, string>>({});

  // Tree Manager Modal state (Assign Agencies in Bulk)
  const [treeModalGroup, setTreeModalGroup] = useState<Grupo | null>(null);
  const [selectedAgencyIds, setSelectedAgencyIds] = useState<number[]>([]);
  const [treeSearch, setTreeSearch] = useState('');
  const [savingTree, setSavingTree] = useState(false);

  // Helper: Persist groups to both localStorage and Supabase config_sistema
  const saveGroupsPersistently = async (updatedList: Grupo[], userId: string) => {
    await saveSaaSGroups(userId, updatedList);
  };

  // Helper: Load groups from all storage tiers with currency sanitization
  const loadGroupsPersistently = async (userId: string, activeCurrs?: CurrencyConfig[]): Promise<Grupo[]> => {
    return await loadSaaSGroups(userId, activeCurrs);
  };

  // Load all data
  const loadData = useCallback(async () => {
    if (!effectiveUserId) return;
    setLoading(true);
    setMessage(null);

    try {
      // 1. Cargar divisas habilitadas del suscriptor SaaS
      const currList = await loadCurrencies(effectiveUserId);
      setCurrencies(currList);

      // 2. Cargar sistemas habilitados, agencias y catálogo de grupos
      const [sysList, agRes, loadedGroups] = await Promise.all([
        loadSaaSActiveSystems(effectiveUserId),
        supabase.from('agencias').select('*').eq('user_id', effectiveUserId).order('nombre_agencia', { ascending: true }),
        loadSaaSGroups(effectiveUserId, currList),
      ]);

      setSystems(sysList);
      setAgencies(agRes.data || []);
      setGroups(loadedGroups);
    } catch (err: any) {
      console.error('Error loading groups data:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al cargar datos.' });
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingGroup(null);
    setNombreGrupo('');
    setCodigo(getNextGroupConsecutive(groups));
    setResponsable('');
    setTelefono('');
    setEmailAcceso('');
    setPasswordAcceso('1234');
    const activeCodes = currencies.map((c) => c.codigo);
    setSelectedMonedas(activeCodes);
    setComisionDefault('15');
    setParticipacionDefault('30');
    setCondicionesSistemas({});
    setSaldoBs('0');
    setSaldoUsd('0');
    setSaldoCop('0');
    const initialDyn: Record<string, string> = {};
    activeCodes.forEach((c) => {
      initialDyn[c] = '0';
    });
    setSaldosDinamicos(initialDyn);
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (grp: Grupo) => {
    setEditingGroup(grp);
    setNombreGrupo(grp.nombre_grupo);
    setCodigo(grp.codigo || '');
    setResponsable(grp.responsable || '');
    setTelefono(grp.telefono || '');
    setEmailAcceso(grp.email_acceso || '');
    setPasswordAcceso(grp.password_acceso || '1234');
    const activeCodes = currencies.map((c) => c.codigo);
    const assigned = grp.monedas
      ? grp.monedas
          .split(',')
          .map((m) => m.trim().toUpperCase())
          .filter((m) => activeCodes.includes(m))
      : activeCodes;
    setSelectedMonedas(assigned.length > 0 ? assigned : activeCodes);
    setComisionDefault(String(grp.comision_pct_default ?? 15));
    setParticipacionDefault(String(grp.participacion_pct_default ?? 30));

    let conds: Record<string, any> = {};
    try {
      conds = typeof grp.condiciones_sistemas === 'string' ? JSON.parse(grp.condiciones_sistemas) : (grp.condiciones_sistemas || {});
    } catch (_) {
      conds = {};
    }
    setCondicionesSistemas(conds);

    let dynSaldos: Record<string, any> = {};
    try {
      dynSaldos = typeof grp.saldos_iniciales_json === 'string' ? JSON.parse(grp.saldos_iniciales_json) : (grp.saldos_iniciales_json || {});
    } catch (_) {
      dynSaldos = {};
    }
    const formattedDyn: Record<string, string> = {};
    if (grp.saldo_inicial_bs) formattedDyn['BS'] = String(grp.saldo_inicial_bs);
    if (grp.saldo_inicial_usd) formattedDyn['USD'] = String(grp.saldo_inicial_usd);
    if (grp.saldo_inicial_cop && activeCodes.includes('COP')) formattedDyn['COP'] = String(grp.saldo_inicial_cop);
    Object.entries(dynSaldos).forEach(([k, v]) => {
      if (activeCodes.includes(k)) {
        formattedDyn[k] = String(v);
      }
    });
    setSaldosDinamicos(formattedDyn);

    setIsModalOpen(true);
  };

  // Toggle Moneda selection
  const toggleMoneda = (code: string) => {
    setSelectedMonedas((prev) =>
      prev.includes(code) ? prev.filter((m) => m !== code) : [...prev, code]
    );
  };

  // Save Group (Create / Update)
  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNombre = nombreGrupo.trim().toUpperCase();
    if (!cleanNombre) {
      alert('Por favor ingrese el nombre del Grupo.');
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      const activeCodes = currencies.map((c) => c.codigo);
      const sanitizedMonedas = selectedMonedas.filter((m) => activeCodes.includes(m));
      const finalMonedas = sanitizedMonedas.length > 0 ? sanitizedMonedas : activeCodes;

      const parsedDynSaldos: Record<string, number> = {};
      finalMonedas.forEach((m) => {
        const num = parseFloat(saldosDinamicos[m] || '0');
        parsedDynSaldos[m] = isNaN(num) ? 0 : num;
      });

      const trimmedCod = codigo.trim();
      const formattedCodigo = trimmedCod
        ? /^\d+$/.test(trimmedCod)
          ? String(parseInt(trimmedCod, 10)).padStart(3, '0')
          : trimmedCod.toUpperCase()
        : getNextGroupConsecutive(groups);

      const payload: Partial<Grupo> = {
        user_id: effectiveUserId,
        nombre_grupo: cleanNombre,
        codigo: formattedCodigo,
        responsable: responsable.trim() || undefined,
        telefono: telefono.trim() || undefined,
        email_acceso: emailAcceso.trim().toLowerCase() || undefined,
        password_acceso: passwordAcceso.trim() || '1234',
        monedas: finalMonedas.join(','),
        comision_pct_default: parseFloat(comisionDefault) || 0,
        participacion_pct_default: parseFloat(participacionDefault) || 0,
        condiciones_sistemas: JSON.stringify(condicionesSistemas),
        saldo_inicial_bs: parsedDynSaldos['BS'] ?? 0,
        saldo_inicial_usd: parsedDynSaldos['USD'] ?? 0,
        saldo_inicial_cop: activeCodes.includes('COP') ? (parsedDynSaldos['COP'] ?? 0) : 0,
        saldos_iniciales_json: JSON.stringify(parsedDynSaldos),
        activo: editingGroup?.activo ?? true,
        agencias_ids: editingGroup?.agencias_ids || [],
      };

      const savedId = editingGroup?.id || Date.now();
      const updatedList = editingGroup
        ? groups.map((g) => (g.id === editingGroup.id ? ({ ...g, ...payload, id: g.id } as Grupo) : g))
        : [...groups, { ...payload, id: savedId } as Grupo];

      // Actualizar estado local de inmediato para respuesta instantánea en UI
      setGroups(updatedList);

      // Guardar de forma persistente en almacenamiento multicapa
      await saveGroupsPersistently(updatedList, effectiveUserId);

      // Intentar actualizar o insertar en tabla física si existe
      try {
        if (editingGroup) {
          await supabase
            .from('grupos')
            .update(payload)
            .eq('id', editingGroup.id)
            .eq('user_id', effectiveUserId);
        } else {
          await supabase
            .from('grupos')
            .insert({ ...payload, id: savedId });
        }
      } catch (_) {}

      confetti({ particleCount: 35, spread: 60 });
      setMessage({
        type: 'success',
        text: `✅ Grupo '${cleanNombre}' ${editingGroup ? 'actualizado' : 'creado'} exitosamente.`,
      });
      setIsModalOpen(false);
    } catch (err: any) {
      console.error('Error saving group:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al guardar el grupo.' });
    } finally {
      setSaving(false);
    }
  };

  // Open Tree Manager Modal (Bulk Agency Assignment)
  const handleOpenTreeManager = (grp: Grupo) => {
    setTreeModalGroup(grp);
    setTreeSearch('');
    // Find all agencies currently belonging to this group
    const daughterIds = agencies
      .filter((a) => (grp.agencias_ids && grp.agencias_ids.includes(a.id)) || a.grupo_id === grp.id || a.grupo_nombre?.toUpperCase() === grp.nombre_grupo.toUpperCase())
      .map((a) => a.id);
    setSelectedAgencyIds(daughterIds);
  };

  // Save Bulk Agency Assignment
  const handleSaveTreeAssignment = async () => {
    if (!treeModalGroup || !effectiveUserId) return;
    setSavingTree(true);

    try {
      const gId = treeModalGroup.id;
      const gNom = treeModalGroup.nombre_grupo;

      // 1. Guardar los IDs en el propio grupo y actualizar estado
      const updatedGroups = groups.map((g) => {
        if (g.id === gId) {
          return { ...g, agencias_ids: selectedAgencyIds };
        }
        return g;
      });
      setGroups(updatedGroups);
      await saveGroupsPersistently(updatedGroups, effectiveUserId);

      // 2. Intentar actualizar tabla agencias en Supabase si las columnas existen
      try {
        for (const ag of agencies) {
          const shouldBelong = selectedAgencyIds.includes(ag.id);
          const currentlyBelongs = (treeModalGroup.agencias_ids && treeModalGroup.agencias_ids.includes(ag.id)) || ag.grupo_id === gId || ag.grupo_nombre?.toUpperCase() === gNom.toUpperCase();

          if (shouldBelong && !currentlyBelongs) {
            await supabase
              .from('agencias')
              .update({ grupo_id: gId, grupo_nombre: gNom })
              .eq('id', ag.id)
              .eq('user_id', effectiveUserId);
          } else if (!shouldBelong && currentlyBelongs) {
            await supabase
              .from('agencias')
              .update({ grupo_id: null, grupo_nombre: null })
              .eq('id', ag.id)
              .eq('user_id', effectiveUserId);
          }
        }
      } catch (colErr) {
        console.warn('Columnas grupo_id/grupo_nombre no existen en tabla agencias, usando mapeo persistido en grupo:', colErr);
      }

      confetti({ particleCount: 30, spread: 50 });
      setMessage({
        type: 'success',
        text: `✅ Árbol del Grupo '${gNom}' actualizado: ${selectedAgencyIds.length} agencias asignadas.`,
      });
      setTreeModalGroup(null);
    } catch (err: any) {
      console.error('Error saving agency tree:', err);
      alert(`Error al guardar árbol: ${err?.message}`);
    } finally {
      setSavingTree(false);
    }
  };

  // Toggle active group status
  const handleToggleActive = async (grp: Grupo) => {
    try {
      const nextActive = !grp.activo;
      const updated = groups.map((g) => (g.id === grp.id ? { ...g, activo: nextActive } : g));
      setGroups(updated);
      await saveGroupsPersistently(updated, effectiveUserId);

      try {
        await supabase
          .from('grupos')
          .update({ activo: nextActive })
          .eq('id', grp.id)
          .eq('user_id', effectiveUserId);
      } catch (_) {}

      setMessage({
        type: 'success',
        text: `Grupo '${grp.nombre_grupo}' ${nextActive ? 'activado' : 'desactivado'}.`,
      });
    } catch (err: any) {
      alert(`Error: ${err?.message}`);
    }
  };

  // Delete group
  const handleDeleteGroup = async (grp: Grupo) => {
    if (!window.confirm(`¿Está seguro de eliminar el Grupo '${grp.nombre_grupo}'?`)) return;
    try {
      const updated = groups.filter((g) => g.id !== grp.id);
      setGroups(updated);
      await saveGroupsPersistently(updated, effectiveUserId);

      try {
        await supabase
          .from('grupos')
          .delete()
          .eq('id', grp.id)
          .eq('user_id', effectiveUserId);
      } catch (_) {}

      setMessage({
        type: 'success',
        text: `Grupo '${grp.nombre_grupo}' eliminado correctamente.`,
      });
    } catch (err: any) {
      alert(`Error: ${err?.message}`);
    }
  };

  // Toggle expand/collapse de agencias de un grupo
  const toggleExpandGroup = (groupId: number) => {
    setExpandedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const expandAllGroups = () => {
    setExpandedGroupIds(filteredGroups.map((g) => g.id));
  };

  const collapseAllGroups = () => {
    setExpandedGroupIds([]);
  };

  // Desvincular agencia individual de un grupo
  const handleRemoveAgencyFromGroup = async (grp: Grupo, ag: Agency) => {
    if (!window.confirm(`¿Desea desvincular la agencia '${ag.nombre_agencia}' del grupo '${grp.nombre_grupo}'?`)) {
      return;
    }
    if (!effectiveUserId) return;

    try {
      const nextIds = (grp.agencias_ids || []).filter((id) => id !== ag.id);
      const updatedGroups = groups.map((g) => (g.id === grp.id ? { ...g, agencias_ids: nextIds } : g));
      setGroups(updatedGroups);
      await saveGroupsPersistently(updatedGroups, effectiveUserId);

      try {
        await supabase
          .from('agencias')
          .update({ grupo_id: null, grupo_nombre: null })
          .eq('id', ag.id)
          .eq('user_id', effectiveUserId);
      } catch (_) {}

      setAgencies((prev) =>
        prev.map((item) => (item.id === ag.id ? { ...item, grupo_id: null, grupo_nombre: null } : item))
      );

      setMessage({
        type: 'success',
        text: `Agencia '${ag.nombre_agencia}' desvinculada del grupo '${grp.nombre_grupo}'.`,
      });
    } catch (err: any) {
      alert(`Error al desvincular agencia: ${err?.message}`);
    }
  };

  // Re-enumerar todos los grupos con código consecutivo correlativo (001, 002, 003...)
  const handleRenumberAllGroups = async () => {
    if (!effectiveUserId || groups.length === 0) return;
    if (!window.confirm('¿Desea re-asignar números consecutivos (001, 002, 003...) a todos los grupos en el orden actual?')) return;
    setSaving(true);
    try {
      const updated = groups.map((g, idx) => ({
        ...g,
        codigo: String(idx + 1).padStart(3, '0'),
      }));
      setGroups(updated);
      await saveGroupsPersistently(updated, effectiveUserId);
      setMessage({ type: 'success', text: 'Números consecutivos correlativos actualizados con éxito en todos los grupos.' });
    } catch (e: any) {
      setMessage({ type: 'error', text: 'Error al actualizar códigos: ' + (e?.message || e) });
    } finally {
      setSaving(false);
    }
  };

  // Filtered groups
  const filteredGroups = useMemo(() => {
    return groups.filter((g) => {
      const q = searchQuery.toLowerCase();
      return (
        g.nombre_grupo.toLowerCase().includes(q) ||
        (g.codigo && g.codigo.toLowerCase().includes(q)) ||
        (g.responsable && g.responsable.toLowerCase().includes(q))
      );
    });
  }, [groups, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Handshake className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>
              Gestión de Grupos (Intermediarios / Sub-Comercializadores)
            </h2>
            <p className={UI_LOCK.headerSubtitle}>
              Administra redes de agencias intermediadas, asigna comisiones de diferencial y liquida utilidades compartidas.
            </p>
          </div>
        </div>

        <div className={UI_LOCK.headerActions}>
          <button
            onClick={loadData}
            disabled={loading}
            className={UI_LOCK.buttonSecondary}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} strokeWidth={1.75} />
            <span className="hidden sm:inline">Refrescar</span>
          </button>

          <button
            onClick={handleRenumberAllGroups}
            disabled={saving || loading || groups.length === 0}
            className={UI_LOCK.buttonSecondary}
            title="Re-asignar números consecutivos 001, 002, 003... a todos los grupos"
          >
            <Hash className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" strokeWidth={1.75} />
            <span className="hidden sm:inline">Re-enumerar</span>
          </button>

          <button
            onClick={handleOpenCreate}
            className={UI_LOCK.buttonPrimary}
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>Nuevo Grupo</span>
          </button>
        </div>
      </div>

      {/* Message Alert */}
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

      {/* Search & Controls Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" strokeWidth={1.75} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por grupo, N° consecutivo o responsable..."
              className={`${UI_LOCK.input} pl-9 text-xs`}
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-lg border border-slate-200/80 dark:border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
              title="Vista de Tabla con Agencias Desplegables"
            >
              <Table className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tabla</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
              title="Vista en Tarjetas"
            >
              <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tarjetas</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-3 text-xs text-slate-500 dark:text-zinc-400 font-mono tabular-nums">
          <div className="flex items-center gap-2">
            <span>Grupos: <strong className="text-slate-900 dark:text-zinc-50">{groups.length}</strong></span>
            <span>·</span>
            <span>Activos: <strong className="text-emerald-600 dark:text-emerald-400">{groups.filter((g) => g.activo !== false).length}</strong></span>
            <span>·</span>
            <span>Agencias: <strong className="text-slate-900 dark:text-zinc-50">{agencies.filter((a) => Boolean(a.grupo_id || a.grupo_nombre) || groups.some((g) => g.agencias_ids?.includes(a.id))).length}</strong></span>
          </div>

          {viewMode === 'table' && filteredGroups.length > 0 && (
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200/80 dark:border-white/10 font-sans">
              <button
                type="button"
                onClick={expandAllGroups}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
              >
                Desplegar todas
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={collapseAllGroups}
                className="text-xs text-slate-500 dark:text-zinc-400 hover:underline font-medium cursor-pointer"
              >
                Colapsar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Groups Display */}
      {filteredGroups.length === 0 ? (
        <div className={`${UI_LOCK.card} p-12 text-center`}>
          <Handshake className="w-10 h-10 text-slate-400 dark:text-zinc-500 mx-auto mb-3" strokeWidth={1.5} />
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 mb-1">No hay grupos registrados</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto mb-5">
            Crea intermediarios o sub-comercializadores para agrupar agencias y liquidar comisiones diferenciales.
          </p>
          <button
            onClick={handleOpenCreate}
            className={UI_LOCK.buttonPrimary}
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>Crear Primer Grupo</span>
          </button>
        </div>
      ) : viewMode === 'table' ? (
        <div className={UI_LOCK.tableContainer}>
          <div className="overflow-x-auto">
            <table className={UI_LOCK.table}>
              <thead className={UI_LOCK.tableThead}>
                <tr>
                  <th className="py-3 px-3 text-center w-20">#</th>
                  <th className="py-3 px-3.5 min-w-[200px]">Grupo / Intermediario</th>
                  <th className="py-3 px-3 text-center w-28">Estado</th>
                  <th className="py-3 px-3 text-center min-w-[110px]">Comisión Base</th>
                  <th className="py-3 px-3 text-center min-w-[110px]">Participación</th>
                  <th className="py-3 px-3 min-w-[150px]">Divisas</th>
                  <th className="py-3 px-3 text-center min-w-[180px]">Agencias Hijas</th>
                  <th className="py-3 px-3.5 text-right min-w-[180px]">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
                {filteredGroups.map((grp) => {
                  const daughterAgencies = agencies.filter(
                    (a) =>
                      (grp.agencias_ids && grp.agencias_ids.includes(a.id)) ||
                      a.grupo_id === grp.id ||
                      a.grupo_nombre?.toUpperCase() === grp.nombre_grupo.toUpperCase()
                  );
                  const daughterCount = daughterAgencies.length;
                  const isExpanded = expandedGroupIds.includes(grp.id);

                  const activeCodes = currencies.length > 0 ? currencies.map((c) => c.codigo) : ['BS', 'USD'];
                  const grpMonedas = grp.monedas
                    ? grp.monedas
                        .split(',')
                        .map((m) => m.trim().toUpperCase())
                        .filter((m) => activeCodes.includes(m))
                    : activeCodes;

                  return (
                    <React.Fragment key={grp.id}>
                      <tr
                        className={`transition-colors ${
                          grp.activo === false
                            ? 'opacity-65'
                            : isExpanded
                            ? 'bg-indigo-50/40 dark:bg-indigo-950/20'
                            : UI_LOCK.tableRow
                        }`}
                      >
                        <td className="py-3.5 px-2 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleExpandGroup(grp.id)}
                              className={`p-1 rounded-md transition-colors cursor-pointer ${
                                isExpanded
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-zinc-800'
                              }`}
                              title={isExpanded ? 'Colapsar agencias' : 'Desplegar agencias'}
                            >
                              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            </button>
                            <span className="font-mono tabular-nums font-semibold text-xs text-slate-700 dark:text-zinc-300">
                              {grp.codigo || String(filteredGroups.indexOf(grp) + 1).padStart(3, '0')}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5">
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900 dark:text-zinc-50">
                                {grp.nombre_grupo}
                              </span>
                              {grp.codigo && (
                                <span
                                  className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10"
                                  title={`Grupo N° ${grp.codigo}`}
                                >
                                  {/^\d+$/.test(grp.codigo) ? `#${grp.codigo}` : grp.codigo}
                                </span>
                              )}
                            </div>
                            {grp.responsable && (
                              <span className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1">
                                <span>Resp:</span>
                                <strong className="text-slate-800 dark:text-zinc-200 font-medium">{grp.responsable}</strong>
                                {grp.telefono && <span className="text-slate-400 font-mono">· {grp.telefono}</span>}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              grp.activo !== false
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                            }`}
                          >
                            {grp.activo !== false ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <span className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-zinc-50">
                            {grp.comision_pct_default || 0}%
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <span className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-zinc-50">
                            {grp.participacion_pct_default || 0}%
                          </span>
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="flex flex-wrap gap-1">
                            {grpMonedas.map((m) => (
                              <span
                                key={m}
                                className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10"
                              >
                                {m}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => toggleExpandGroup(grp.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                              isExpanded
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-200 dark:border-white/10'
                            }`}
                          >
                            <Store className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>{daughterCount} {daughterCount === 1 ? 'agencia' : 'agencias'}</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5 opacity-60" />}
                          </button>
                        </td>

                        <td className="py-3.5 px-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenTreeManager(grp)}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/20 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                              title="Asignar agencias a este grupo"
                            >
                              <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span className="hidden sm:inline">Asignar</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenEdit(grp)}
                              className="p-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 transition-colors cursor-pointer"
                              title="Editar Grupo"
                            >
                              <Edit2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleActive(grp)}
                              className={`p-1.5 rounded-lg border border-slate-200/80 dark:border-white/10 transition-colors cursor-pointer ${
                                grp.activo !== false
                                  ? 'hover:bg-rose-50 text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400'
                                  : 'hover:bg-emerald-50 text-emerald-600 dark:text-emerald-400'
                              }`}
                              title={grp.activo !== false ? 'Desactivar Grupo' : 'Activar Grupo'}
                            >
                              <ShieldAlert className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteGroup(grp)}
                              className="p-1.5 rounded-lg border border-slate-200/80 dark:border-white/10 hover:bg-rose-50 text-slate-400 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition-colors cursor-pointer"
                              title="Eliminar Grupo"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-white/10">
                          <td colSpan={8} className="py-4 px-4 sm:px-6">
                            <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 p-4 shadow-xs space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
                                <div className="flex items-center gap-2.5">
                                  <div className="p-1.5 rounded-lg bg-slate-100 text-slate-600 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10">
                                    <Store className="w-4 h-4" strokeWidth={1.75} />
                                  </div>
                                  <div>
                                    <h5 className="text-xs font-semibold uppercase text-slate-900 dark:text-zinc-50 tracking-wider flex items-center gap-2">
                                      <span>Agencias Asignadas a {grp.nombre_grupo}</span>
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                                        {daughterCount}
                                      </span>
                                    </h5>
                                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                      El diferencial de comisión (overriding) se liquida a favor del grupo.
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleOpenTreeManager(grp)}
                                  className={UI_LOCK.buttonPrimary}
                                >
                                  <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>Gestionar Agencias</span>
                                </button>
                              </div>

                              {daughterCount === 0 ? (
                                <div className="py-6 text-center">
                                  <Store className="w-8 h-8 text-slate-400 dark:text-zinc-500 mx-auto mb-2 opacity-60" strokeWidth={1.5} />
                                  <p className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                                    Este grupo aún no tiene agencias hijas asignadas
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTreeManager(grp)}
                                    className={`${UI_LOCK.buttonSecondary} mt-3`}
                                  >
                                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    <span>Vincular Agencias</span>
                                  </button>
                                </div>
                              ) : (
                                <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-white/10">
                                  <table className={UI_LOCK.table}>
                                    <thead className={UI_LOCK.tableThead}>
                                      <tr>
                                        <th className="py-2.5 px-3 w-16">ID</th>
                                        <th className="py-2.5 px-3 min-w-[180px]">Agencia Hija</th>
                                        <th className="py-2.5 px-3 min-w-[130px]">Usuario Taquilla</th>
                                        <th className="py-2.5 px-3 text-center">Comisión Ag.</th>
                                        <th className="py-2.5 px-3 text-center">Participación Ag.</th>
                                        <th className="py-2.5 px-3 text-center">Diferencial</th>
                                        <th className="py-2.5 px-3 text-right w-20">Acción</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
                                      {daughterAgencies.map((ag) => {
                                        const agCom = Number(ag.comision || 0);
                                        const grpCom = Number(grp.comision_pct_default || 0);
                                        const overriding = grpCom - agCom;

                                        return (
                                          <tr key={ag.id} className={UI_LOCK.tableRow}>
                                            <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-zinc-400">#{ag.id}</td>
                                            <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-zinc-50 flex items-center gap-1.5">
                                              <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                                              <span>{ag.nombre_agencia}</span>
                                            </td>
                                            <td className="py-2.5 px-3 font-mono">
                                              {ag.usuario_taquilla ? (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium">
                                                  {ag.usuario_taquilla}
                                                </span>
                                              ) : (
                                                <span className="text-slate-400 text-[10px]">—</span>
                                              )}
                                            </td>
                                            <td className="py-2.5 px-3 text-center font-mono tabular-nums font-semibold text-slate-900 dark:text-zinc-100">
                                              {agCom}%
                                            </td>
                                            <td className="py-2.5 px-3 text-center font-mono tabular-nums font-semibold text-slate-900 dark:text-zinc-100">
                                              {Number(ag.participacion_ag || 0)}%
                                            </td>
                                            <td className="py-2.5 px-3 text-center font-mono tabular-nums font-semibold">
                                              <span
                                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] border ${
                                                  overriding > 0
                                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                                                    : overriding === 0
                                                    ? 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400 border-slate-200 dark:border-white/10'
                                                    : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                                                }`}
                                              >
                                                {overriding > 0 ? `+${overriding.toFixed(1)}%` : `${overriding.toFixed(1)}%`}
                                              </span>
                                            </td>
                                            <td className="py-2.5 px-3 text-right">
                                              <button
                                                type="button"
                                                onClick={() => handleRemoveAgencyFromGroup(grp, ag)}
                                                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                                                title={`Desvincular ${ag.nombre_agencia}`}
                                              >
                                                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                                              </button>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredGroups.map((grp) => {
            const daughterAgencies = agencies.filter(
              (a) =>
                (grp.agencias_ids && grp.agencias_ids.includes(a.id)) ||
                a.grupo_id === grp.id ||
                a.grupo_nombre?.toUpperCase() === grp.nombre_grupo.toUpperCase()
            );
            const daughterCount = daughterAgencies.length;
            const isExpanded = expandedGroupIds.includes(grp.id);

            const activeCodes = currencies.length > 0 ? currencies.map((c) => c.codigo) : ['BS', 'USD'];
            const grpMonedas = grp.monedas
              ? grp.monedas
                  .split(',')
                  .map((m) => m.trim().toUpperCase())
                  .filter((m) => activeCodes.includes(m))
              : activeCodes;

            return (
              <div
                key={grp.id}
                className={`${UI_LOCK.cardCompact} flex flex-col justify-between ${
                  grp.activo !== false ? '' : 'opacity-65'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-zinc-50">{grp.nombre_grupo}</span>
                        {grp.codigo && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10">
                            {/^\d+$/.test(grp.codigo) ? `#${grp.codigo}` : grp.codigo}
                          </span>
                        )}
                      </div>
                      {grp.responsable && (
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                          Resp: <strong className="text-slate-800 dark:text-zinc-200 font-medium">{grp.responsable}</strong>
                        </p>
                      )}
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                        grp.activo !== false
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                          : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                      }`}
                    >
                      {grp.activo !== false ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 my-3 p-2.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-medium block uppercase">Comisión Base</span>
                      <strong className="text-slate-900 dark:text-zinc-50 font-mono tabular-nums text-sm">{grp.comision_pct_default || 0}%</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-medium block uppercase">Participación</span>
                      <strong className="text-slate-900 dark:text-zinc-50 font-mono tabular-nums text-sm">{grp.participacion_pct_default || 0}%</strong>
                    </div>
                  </div>

                  <div className="mb-3">
                    <span className="text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase block mb-1">Divisas Activas</span>
                    <div className="flex flex-wrap gap-1">
                      {grpMonedas.map((m) => (
                        <span
                          key={m}
                          className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs py-2 border-t border-slate-200/70 dark:border-white/10">
                    <span className="text-slate-500 dark:text-zinc-400 flex items-center gap-1">
                      <Store className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                      <span>Agencias Hijas</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleExpandGroup(grp.id)}
                      className={`font-medium px-2 py-0.5 rounded-md transition-colors flex items-center gap-1 cursor-pointer ${
                        isExpanded
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200'
                      }`}
                    >
                      <span>{daughterCount} agencias</span>
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="my-2 p-2.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 space-y-2">
                      {daughterCount === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">No tiene agencias asignadas aún.</p>
                      ) : (
                        <div className="max-h-36 overflow-y-auto divide-y divide-slate-200/60 dark:divide-white/5 text-[11px]">
                          {daughterAgencies.map((ag) => (
                            <div key={ag.id} className="py-1 flex items-center justify-between">
                              <span className="font-medium text-slate-900 dark:text-zinc-100">{ag.nombre_agencia}</span>
                              <span className="text-slate-500 font-mono tabular-nums text-[10px]">Com: {ag.comision || 0}%</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10 mt-2">
                  <button
                    onClick={() => handleOpenTreeManager(grp)}
                    className={`${UI_LOCK.buttonSecondary} flex-1 text-xs py-1.5`}
                  >
                    <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Asignar ({daughterCount})</span>
                  </button>

                  <button
                    onClick={() => handleOpenEdit(grp)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 transition-colors cursor-pointer"
                    title="Editar Grupo"
                  >
                    <Edit2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>

                  <button
                    onClick={() => handleToggleActive(grp)}
                    className="p-1.5 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-500 hover:text-rose-600 dark:text-zinc-400 transition-colors cursor-pointer"
                    title={grp.activo !== false ? 'Desactivar Grupo' : 'Activar Grupo'}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>

                  <button
                    onClick={() => handleDeleteGroup(grp)}
                    className="p-1.5 rounded-lg border border-slate-200/80 dark:border-white/10 hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                    title="Eliminar Grupo"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL 1: CREAR / EDITAR GRUPO */}
      <ModalDrawer
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingGroup ? `Editar Grupo: ${editingGroup.nombre_grupo}` : 'Nuevo Grupo (Intermediario)'}
        subtitle="Define la configuración financiera y comisiones para esta red de agencias."
        icon={<Handshake className="w-4 h-4" strokeWidth={1.75} />}
        size="xl"
      >
        <form onSubmit={handleSaveGroup} className="space-y-5 text-xs">
          <div className="space-y-3">
            <h4 className="text-[11px] font-semibold uppercase text-slate-500 dark:text-zinc-400 tracking-wider flex items-center gap-1.5">
              <Building2 className="w-4 h-4" strokeWidth={1.75} />
              <span>1. Datos Generales del Grupo</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className={UI_LOCK.label}>Nombre del Grupo / Razón Social *</label>
                <input
                  type="text"
                  value={nombreGrupo}
                  onChange={(e) => setNombreGrupo(e.target.value)}
                  placeholder="Ej: GRUPO OCCIDENTE"
                  className={`${UI_LOCK.input} font-semibold uppercase`}
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300 uppercase tracking-wider">N° Consecutivo</label>
                  <button
                    type="button"
                    onClick={() => setCodigo(getNextGroupConsecutive(groups))}
                    className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer font-semibold"
                  >
                    Auto
                  </button>
                </div>
                <input
                  type="text"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  placeholder="Ej: 001"
                  className={`${UI_LOCK.input} font-mono font-semibold`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={UI_LOCK.label}>Responsable / Representante</label>
                <input
                  type="text"
                  value={responsable}
                  onChange={(e) => setResponsable(e.target.value)}
                  placeholder="Ej: Juan Pérez"
                  className={UI_LOCK.input}
                />
              </div>

              <div>
                <label className={UI_LOCK.label}>Teléfono / WhatsApp</label>
                <input
                  type="text"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="Ej: +58 414 1234567"
                  className={`${UI_LOCK.input} font-mono`}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
            <label className={UI_LOCK.label}>2. Divisas Autorizadas para el Grupo</label>
            <div className="flex flex-wrap gap-2">
              {currencies.map((c) => {
                const isSelected = selectedMonedas.includes(c.codigo);
                return (
                  <button
                    type="button"
                    key={c.codigo}
                    onClick={() => toggleMoneda(c.codigo)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-200/80 dark:border-white/10'
                    }`}
                  >
                    <span>{c.codigo}</span>
                    {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={2} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-200/80 dark:border-white/10">
            <h4 className="text-[11px] font-semibold uppercase text-slate-500 dark:text-zinc-400 tracking-wider flex items-center gap-1.5">
              <Percent className="w-4 h-4" strokeWidth={1.75} />
              <span>3. Porcentajes Base del Grupo</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={UI_LOCK.cardSubtle}>
                <label className={UI_LOCK.label}>% Comisión Pactada al Grupo *</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={comisionDefault}
                    onChange={(e) => setComisionDefault(e.target.value)}
                    className={`${UI_LOCK.input} font-mono tabular-nums font-semibold pr-8`}
                    required
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">%</span>
                </div>
              </div>

              <div className={UI_LOCK.cardSubtle}>
                <label className={UI_LOCK.label}>% Participación en Utilidad *</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={participacionDefault}
                    onChange={(e) => setParticipacionDefault(e.target.value)}
                    className={`${UI_LOCK.input} font-mono tabular-nums font-semibold pr-8`}
                    required
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">%</span>
                </div>
              </div>
            </div>

            {systems.length > 0 && (
              <div className={`${UI_LOCK.cardSubtle} space-y-2.5`}>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 uppercase block">
                  Condiciones Específicas por Sistema (Opcional)
                </span>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {systems.map((sys) => {
                    const curEntry = condicionesSistemas[sys.nombre_sistema] || {};
                    return (
                      <div
                        key={sys.nombre_sistema}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10"
                      >
                        <span className="font-semibold text-slate-900 dark:text-zinc-100 text-xs">{sys.nombre_sistema}</span>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-slate-500">Com:</span>
                            <input
                              type="number"
                              step="0.5"
                              placeholder={comisionDefault}
                              value={curEntry.comision ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCondicionesSistemas((prev) => ({
                                  ...prev,
                                  [sys.nombre_sistema]: {
                                    ...prev[sys.nombre_sistema],
                                    comision: val ? parseFloat(val) : undefined,
                                  },
                                }));
                              }}
                              className="w-16 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-zinc-50 font-mono text-right"
                            />
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-slate-500">Part:</span>
                            <input
                              type="number"
                              step="0.5"
                              placeholder={participacionDefault}
                              value={curEntry.participacion ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCondicionesSistemas((prev) => ({
                                  ...prev,
                                  [sys.nombre_sistema]: {
                                    ...prev[sys.nombre_sistema],
                                    participacion: val ? parseFloat(val) : undefined,
                                  },
                                }));
                              }}
                              className="w-16 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-zinc-50 font-mono text-right"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-200/80 dark:border-white/10">
            <h4 className="text-[11px] font-semibold uppercase text-slate-500 dark:text-zinc-400 tracking-wider flex items-center gap-1.5">
              <DollarSign className="w-4 h-4" strokeWidth={1.75} />
              <span>4. Saldos Iniciales / Arrastre del Grupo</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {selectedMonedas.map((cur) => (
                <div key={cur} className={UI_LOCK.cardSubtle}>
                  <label className={UI_LOCK.label}>Arrastre Inicial ({cur})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={saldosDinamicos[cur] || ''}
                    onChange={(e) =>
                      setSaldosDinamicos((prev) => ({
                        ...prev,
                        [cur]: e.target.value,
                      }))
                    }
                    placeholder="0.00"
                    className={`${UI_LOCK.input} font-mono tabular-nums`}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={saving}
              className={UI_LOCK.buttonPrimary}
            >
              <Save className="w-4 h-4" strokeWidth={1.75} />
              <span>{saving ? 'Guardando...' : editingGroup ? 'Actualizar Grupo' : 'Guardar Grupo'}</span>
            </button>
          </div>
        </form>
      </ModalDrawer>

      {/* MODAL 2: GESTOR DE ÁRBOL DE AGENCIAS */}
      <ModalDrawer
        isOpen={Boolean(treeModalGroup)}
        onClose={() => setTreeModalGroup(null)}
        title={treeModalGroup ? `Asignar Agencias: ${treeModalGroup.nombre_grupo}` : 'Asignar Agencias'}
        subtitle="Selecciona en lote las agencias que operan bajo este intermediario."
        icon={<Users className="w-4 h-4" strokeWidth={1.75} />}
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setTreeModalGroup(null)}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleSaveTreeAssignment}
              disabled={savingTree}
              className={UI_LOCK.buttonPrimary}
            >
              <CheckCheck className="w-4 h-4" strokeWidth={1.75} />
              <span>{savingTree ? 'Aplicando...' : `Aplicar Asignación (${selectedAgencyIds.length})`}</span>
            </button>
          </div>
        }
      >
        {treeModalGroup && (
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" strokeWidth={1.75} />
              <input
                type="text"
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                placeholder="Filtrar agencias por nombre..."
                className={`${UI_LOCK.input} pl-9 text-xs`}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
              <span>
                Seleccionadas: <strong className="text-slate-900 dark:text-zinc-50 font-mono">{selectedAgencyIds.length}</strong> de {agencies.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedAgencyIds(agencies.map((a) => a.id))}
                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                >
                  Marcar Todas
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => setSelectedAgencyIds([])}
                  className="text-xs text-slate-500 dark:text-zinc-400 hover:underline font-medium cursor-pointer"
                >
                  Desmarcar
                </button>
              </div>
            </div>

            <div className="border border-slate-200/80 dark:border-white/10 rounded-xl bg-slate-50/70 dark:bg-zinc-900 max-h-96 overflow-y-auto divide-y divide-slate-200/60 dark:divide-white/5 p-1">
              {agencies
                .filter((a) => a.nombre_agencia.toLowerCase().includes(treeSearch.toLowerCase()))
                .map((ag) => {
                  const isChecked = selectedAgencyIds.includes(ag.id);
                  const otherGroupObj = groups.find((g) => g.id !== treeModalGroup.id && g.agencias_ids?.includes(ag.id));
                  const currentOtherGroup = otherGroupObj
                    ? otherGroupObj.nombre_grupo
                    : ag.grupo_nombre && ag.grupo_nombre.toUpperCase() !== treeModalGroup.nombre_grupo.toUpperCase()
                    ? ag.grupo_nombre
                    : null;

                  return (
                    <label
                      key={ag.id}
                      className={`flex items-center justify-between p-3 rounded-lg cursor-pointer transition-colors ${
                        isChecked ? 'bg-indigo-50/80 dark:bg-indigo-500/15' : 'hover:bg-white dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            setSelectedAgencyIds((prev) =>
                              isChecked ? prev.filter((id) => id !== ag.id) : [...prev, ag.id]
                            );
                          }}
                          className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                        />
                        <div>
                          <span className="text-xs font-semibold text-slate-900 dark:text-zinc-50">{ag.nombre_agencia}</span>
                          {currentOtherGroup && (
                            <span className="text-[10px] text-slate-500 dark:text-zinc-400 block font-mono">
                              Actualmente en: {currentOtherGroup}
                            </span>
                          )}
                        </div>
                      </div>

                      <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono tabular-nums">
                        Com: {ag.comision || 0}% · Part: {ag.participacion_ag || 0}%
                      </span>
                    </label>
                  );
                })}
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
};
