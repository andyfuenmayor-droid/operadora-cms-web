import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { ALL_MODULES } from '../../utils/formatters';
import type { SubUserAccess, ModuleId } from '../../types';
import {
  Users,
  UserPlus,
  Shield,
  Key,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Search,
  Save,
  Lock
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';

const AVAILABLE_ROLES = [
  'Empleado',
  'Auditor Interno',
  'Auditor Externo',
  'Contador',
  'Administrador',
  'Gerente',
];

export const UsersTab: React.FC = () => {
  const { effectiveUserId, user, profile, allowedModules } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [subUsers, setSubUsers] = useState<SubUserAccess[]>([]);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals state
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [editUserItem, setEditUserItem] = useState<SubUserAccess | null>(null);
  const [deleteUserItem, setDeleteUserItem] = useState<SubUserAccess | null>(null);

  // New User Form State
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [newRol, setNewRol] = useState('Empleado');
  const [newAccesos, setNewAccesos] = useState<string[]>(['Inicio']);

  // Edit User Form State
  const [editRol, setEditRol] = useState('Empleado');
  const [editAccesos, setEditAccesos] = useState<string[]>(['Inicio']);

  const loadData = async () => {
    if (!effectiveUserId) return;
    setIsLoading(true);
    setMessage(null);

    try {
      const { data, error } = await supabase
        .from('usuarios_accesos')
        .select('*')
        .eq('parent_id', effectiveUserId)
        .order('email', { ascending: true });

      if (error) throw error;
      setSubUsers(data || []);
    } catch (err: any) {
      console.error('Error loading sub-users:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al cargar usuarios secundarios.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [effectiveUserId]);

  // Filtered sub-users
  const filteredUsers = useMemo(() => {
    if (!searchQuery.trim()) return subUsers;
    const q = searchQuery.toLowerCase();
    return subUsers.filter(
      (u) => u.email.toLowerCase().includes(q) || (u.rol || '').toLowerCase().includes(q)
    );
  }, [subUsers, searchQuery]);

  // Modules available to grant (must be within admin's own allowedModules)
  const assignableModules = useMemo<ModuleId[]>(() => {
    return ALL_MODULES.filter((m: ModuleId) => m !== 'Inicio' && allowedModules.includes(m));
  }, [allowedModules]);

  // Open New User Modal
  const handleOpenNew = () => {
    setNewEmail('');
    setNewPassword('');
    setNewPasswordConfirm('');
    setNewRol('Empleado');
    setNewAccesos(['Inicio', 'Pizarra de Confirmaciones', 'Estado de Cuenta']);
    setIsNewModalOpen(true);
  };

  // Submit New Sub-User
  const handleCreateSubUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId) return;

    if (!newEmail.trim() || !newPassword.trim()) {
      setMessage({ type: 'error', text: 'El correo y la contraseña son obligatorios.' });
      return;
    }

    if (newPassword.length < 6) {
      setMessage({ type: 'error', text: 'La contraseña debe tener al menos 6 caracteres.' });
      return;
    }

    if (newPassword !== newPasswordConfirm) {
      setMessage({ type: 'error', text: 'Las contraseñas no coinciden.' });
      return;
    }

    setIsProcessing(true);
    setMessage(null);

    try {
      // 1. Check duplicate in usuarios_accesos
      const { data: existing } = await supabase
        .from('usuarios_accesos')
        .select('id')
        .eq('email', newEmail.trim().toLowerCase());

      if (existing && existing.length > 0) {
        setMessage({ type: 'error', text: 'Este correo ya tiene accesos configurados.' });
        setIsProcessing(false);
        return;
      }

      // 2. Register user in Supabase Auth
      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email: newEmail.trim().toLowerCase(),
        password: newPassword.trim(),
      });

      let subUserId = authData?.user?.id;

      if (authErr && !subUserId) {
        // If user already exists in auth, check if we can link their ID
        const { data: profileCheck } = await supabase
          .from('perfiles')
          .select('id')
          .eq('email', newEmail.trim().toLowerCase())
          .single();

        if (profileCheck) {
          subUserId = profileCheck.id;
        } else {
          throw authErr;
        }
      }

      if (!subUserId) {
        throw new Error('No se pudo generar el identificador de usuario.');
      }

      // 3. Create or update profile
      await supabase.from('perfiles').upsert({
        id: subUserId,
        email: newEmail.trim().toLowerCase(),
        nombre_banca: profile?.nombre_banca || 'Multibanca Express',
        plan: profile?.plan || 'plan_control_maestro',
        status: 'activo',
        role: 'suscriptor_sub',
        rol: newRol.toLowerCase(),
        limite_agencias: profile?.limite_agencias || 5,
      });

      // 4. Insert access matrix in usuarios_accesos
      const finalAccesos = Array.from(new Set(['Inicio', ...newAccesos]));
      const { error: accessErr } = await supabase.from('usuarios_accesos').insert({
        id: subUserId,
        email: newEmail.trim().toLowerCase(),
        parent_id: effectiveUserId,
        rol: newRol,
        accesos: finalAccesos,
      });

      if (accessErr) throw accessErr;

      confetti({ particleCount: 50, spread: 60 });
      setMessage({ type: 'success', text: `¡Usuario ${newEmail} creado con éxito!` });

      setIsNewModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('Error creating sub-user:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al crear el usuario.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (u: SubUserAccess) => {
    setEditUserItem(u);
    setEditRol(u.rol || 'Empleado');
    setEditAccesos(u.accesos || ['Inicio']);
  };

  // Submit Edit Permissions
  const handleSaveEditPermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUserItem || !effectiveUserId) return;

    setIsProcessing(true);

    try {
      const finalAccesos = Array.from(new Set(['Inicio', ...editAccesos]));

      const { error } = await supabase
        .from('usuarios_accesos')
        .update({
          rol: editRol,
          accesos: finalAccesos,
        })
        .eq('id', editUserItem.id)
        .eq('parent_id', effectiveUserId);

      if (error) throw error;

      setMessage({ type: 'success', text: `Permisos de ${editUserItem.email} actualizados.` });
      setEditUserItem(null);
      await loadData();
    } catch (err: any) {
      console.error('Error updating permissions:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al actualizar permisos.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Delete Sub-User
  const handleDeleteSubUser = async () => {
    if (!deleteUserItem || !effectiveUserId) return;
    setIsProcessing(true);

    try {
      // 1. Delete from usuarios_accesos
      await supabase
        .from('usuarios_accesos')
        .delete()
        .eq('id', deleteUserItem.id)
        .eq('parent_id', effectiveUserId);

      // 2. Deactivate profile
      await supabase
        .from('perfiles')
        .update({ status: 'inactivo' })
        .eq('id', deleteUserItem.id);

      setMessage({ type: 'success', text: `Usuario ${deleteUserItem.email} eliminado.` });
      setDeleteUserItem(null);
      await loadData();
    } catch (err: any) {
      console.error('Error deleting sub-user:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al eliminar el usuario.' });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={UI_LOCK.headerCard}>
        <div className="flex items-center gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <Users className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className={UI_LOCK.headerTitle}>Gestión de Usuarios y Accesos</h2>
            <p className={UI_LOCK.headerSubtitle}>
              Administra usuarios secundarios autorizados y personaliza sus permisos por módulo.
            </p>
          </div>
        </div>

        <div className={UI_LOCK.headerActions}>
          <button
            onClick={() => loadData()}
            disabled={isLoading}
            className={UI_LOCK.buttonSecondary}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>Actualizar</span>
          </button>

          <button
            id="tour-usuarios-btn"
            onClick={handleOpenNew}
            className={UI_LOCK.buttonPrimary}
          >
            <UserPlus className="w-4 h-4" strokeWidth={1.75} />
            <span>Nuevo Usuario</span>
          </button>
        </div>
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

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" strokeWidth={1.75} />
        <input
          type="text"
          placeholder="Buscar usuario por correo o rol..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className={`${UI_LOCK.input} pl-10 py-2.5`}
        />
      </div>

      {/* Users List */}
      {isLoading ? (
        <div className="text-center py-14 bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs">
          <RefreshCw className="w-7 h-7 text-indigo-600 animate-spin mx-auto mb-3" strokeWidth={1.75} />
          <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Cargando usuarios...</p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="text-center py-14 bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl space-y-3 shadow-xs px-4">
          <Users className="w-10 h-10 text-slate-400 dark:text-zinc-500 mx-auto" strokeWidth={1.5} />
          <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">No hay usuarios secundarios registrados</h4>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mx-auto">
            Puedes crear usuarios secundarios con contraseñas propias y restringir los módulos a los que tienen acceso.
          </p>
          <button
            onClick={handleOpenNew}
            className={UI_LOCK.buttonPrimary}
          >
            <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Crear Primer Usuario</span>
          </button>
        </div>
      ) : (
        <div id="tour-usuarios-list" className="space-y-3">
          {filteredUsers.map((u) => {
            const accList = u.accesos || ['Inicio'];

            return (
              <div
                key={u.id}
                className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 hover:border-indigo-500/40 rounded-xl p-4 sm:p-5 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900 dark:text-zinc-50">{u.email}</span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold border border-indigo-200/80 dark:border-indigo-500/20">
                      {u.rol || 'Empleado'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-zinc-400 pt-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                      Módulos Permitidos ({accList.length}):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {accList.map((m) => (
                        <span
                          key={m}
                          className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[10px] font-medium border border-slate-200/80 dark:border-white/10"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 md:pt-0 border-t md:border-t-0 border-slate-200/80 dark:border-white/10 justify-end">
                  <button
                    onClick={() => handleOpenEdit(u)}
                    className={UI_LOCK.buttonSecondary}
                  >
                    <Edit2 className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" strokeWidth={1.75} />
                    <span>Permisos</span>
                  </button>

                  <button
                    onClick={() => setDeleteUserItem(u)}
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

      {/* NEW SUB-USER MODAL DRAWER */}
      <ModalDrawer
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        title="Registrar Nuevo Usuario Secundario"
        icon={<UserPlus className="w-4 h-4" strokeWidth={1.75} />}
        size="lg"
      >
        <form onSubmit={handleCreateSubUser} className="space-y-4">
          <div className="space-y-1.5">
            <label className={UI_LOCK.label}>Correo Electrónico (Login) *</label>
            <input
              type="email"
              required
              placeholder="ejemplo@correo.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className={`${UI_LOCK.input} font-mono`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Contraseña *</label>
              <input
                type="password"
                required
                placeholder="Mínimo 6 caracteres"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>

            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Confirmar Contraseña *</label>
              <input
                type="password"
                required
                placeholder="Repita la contraseña"
                value={newPasswordConfirm}
                onChange={(e) => setNewPasswordConfirm(e.target.value)}
                className={UI_LOCK.input}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className={UI_LOCK.label}>Rol / Cargo</label>
            <select
              value={newRol}
              onChange={(e) => setNewRol(e.target.value)}
              className={UI_LOCK.select}
            >
              {AVAILABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-white/10">
            <label className={UI_LOCK.label}>Módulos y Vistas Autorizadas</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-slate-50 dark:bg-zinc-900 rounded-xl border border-slate-200/80 dark:border-white/10 max-h-56 overflow-y-auto">
              {assignableModules.map((m: ModuleId) => {
                const isChecked = newAccesos.includes(m);
                return (
                  <label
                    key={m}
                    className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors ${
                      isChecked
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 font-semibold'
                        : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => {
                        if (e.target.checked) setNewAccesos([...newAccesos, m]);
                        else setNewAccesos(newAccesos.filter((item) => item !== m));
                      }}
                      className="rounded accent-indigo-600"
                    />
                    <span className="truncate">{m}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => setIsNewModalOpen(false)}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className={UI_LOCK.buttonPrimary}
            >
              {isProcessing ? 'Creando...' : 'Crear Usuario'}
            </button>
          </div>
        </form>
      </ModalDrawer>

      {/* EDIT PERMISSIONS MODAL DRAWER */}
      <ModalDrawer
        isOpen={Boolean(editUserItem)}
        onClose={() => setEditUserItem(null)}
        title={editUserItem ? `Editar Permisos: ${editUserItem.email}` : 'Editar Permisos'}
        subtitle="Actualiza el rol y módulos autorizados."
        icon={<Shield className="w-4 h-4" strokeWidth={1.75} />}
        size="lg"
      >
        {editUserItem && (
          <form onSubmit={handleSaveEditPermissions} className="space-y-4">
            <div className="space-y-1.5">
              <label className={UI_LOCK.label}>Rol / Cargo</label>
              <select
                value={editRol}
                onChange={(e) => setEditRol(e.target.value)}
                className={UI_LOCK.select}
              >
                {AVAILABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-white/10">
              <label className={UI_LOCK.label}>Módulos y Vistas Autorizadas</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-slate-50 dark:bg-zinc-900 rounded-xl border border-slate-200/80 dark:border-white/10 max-h-56 overflow-y-auto">
                {assignableModules.map((m: ModuleId) => {
                  const isChecked = editAccesos.includes(m);
                  return (
                    <label
                      key={m}
                      className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors ${
                        isChecked
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 font-semibold'
                          : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) setEditAccesos([...editAccesos, m]);
                          else setEditAccesos(editAccesos.filter((item) => item !== m));
                        }}
                        className="rounded accent-indigo-600"
                      />
                      <span className="truncate">{m}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditUserItem(null)}
                className={UI_LOCK.buttonSecondary}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isProcessing}
                className={UI_LOCK.buttonPrimary}
              >
                {isProcessing ? 'Guardando...' : 'Guardar Permisos'}
              </button>
            </div>
          </form>
        )}
      </ModalDrawer>

      {/* DELETE MODAL DRAWER */}
      <ModalDrawer
        isOpen={Boolean(deleteUserItem)}
        onClose={() => setDeleteUserItem(null)}
        title="Eliminar Usuario"
        subtitle={deleteUserItem?.email}
        icon={<AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteUserItem(null)}
              className={UI_LOCK.buttonSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleDeleteSubUser}
              disabled={isProcessing}
              className={UI_LOCK.buttonDanger}
            >
              {isProcessing ? 'Eliminando...' : 'Sí, Eliminar'}
            </button>
          </div>
        }
      >
        <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
          Esta acción revocará todos los accesos del usuario y desactivará su cuenta de inmediato.
        </p>
      </ModalDrawer>
    </div>
  );
};

