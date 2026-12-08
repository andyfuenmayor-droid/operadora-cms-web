import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, cleanAgencyName } from '../../utils/formatters';
import type { Agency, BetSystem, Currency, BankAccount, PaymentDevice, TaquillaUser, Grupo, CuadreDiarioConfig } from '../../types';
import {
  Building2,
  Plus,
  Search,
  Edit2,
  Trash2,
  Key,
  CreditCard,
  Layers,
  DollarSign,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  XCircle,
  Save,
  ShieldAlert,
  Sliders,
  CheckCheck,
  List,
  LayoutGrid,
  Smartphone,
  Users,
  UserCheck,
  Upload,
  Monitor,
  Coins,
  Tag,
  Check,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { recalculateAgencySales } from '../../utils/salesRecalculation';
import { logAuditEvent } from '../../utils/auditLogger';
import { loadCurrencies } from '../../utils/currencies';
import { loadSaaSActiveSystems } from '../../utils/sistemas';
import { loadSaaSGroups } from '../../utils/grupos';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';
import { BulkAgencyModal } from './BulkAgencyModal';

/**
 * Parsea y formatea las cuentas y dispositivos bancarios al modo Ultra Compacto:
 * Ejemplo: "2 - [CUENTA] BANESCO ( BS) | ANDYS FUENMAYOR" -> "Banesco (BS)"
 */
export const parseAccountDisplay = (
  raw: string,
  accounts: BankAccount[] = [],
  devices: PaymentDevice[] = []
) => {
  if (!raw || typeof raw !== 'string') return null;
  const str = raw.trim();
  if (!str || str === 'NINGUNA') return null;

  const idMatch = str.match(/^(\d+)\s*-\s*/);
  const idNum = idMatch ? parseInt(idMatch[1], 10) : null;
  const matchedAcc = idNum ? accounts.find((a) => a.id === idNum) : null;
  const matchedDev = idNum ? devices.find((d) => d.id === idNum) : null;

  const isPos =
    /pos|dispositivo|punto de venta/i.test(str) ||
    Boolean(matchedDev) ||
    Boolean(matchedAcc && /dispositivo|pos/i.test(matchedAcc.tipo_cuenta || ''));

  let banco = '';
  let tipoCuenta = '';
  let moneda = '';
  let titular = '';
  let numero = '';

  if (matchedAcc) {
    banco = matchedAcc.banco;
    tipoCuenta = matchedAcc.tipo_cuenta || '';
    moneda = (matchedAcc.moneda || '').trim().toUpperCase();
    titular = matchedAcc.titular || '';
    numero = matchedAcc.numero_cuenta || '';
  } else if (matchedDev) {
    banco = matchedDev.alias_nombre || matchedDev.nombre_dispositivo || matchedDev.alias || 'POS';
    tipoCuenta = 'POS';
    moneda = (matchedDev.moneda || '').trim().toUpperCase();
  } else {
    // Fallback parser from raw string
    const withoutId = str.replace(/^(\d+)\s*-\s*/, '');
    const parts = withoutId.split('|');
    const mainPart = parts[0].trim();
    titular = parts[1] ? parts[1].trim() : '';

    const monMatch = str.match(/\b(BS|USD|COP|EUR|USDT|VES)\b/i);
    moneda = monMatch ? monMatch[1].trim().toUpperCase() : '';

    const bracketMatches = mainPart.match(/\[([^\]]+)\]/g);
    if (bracketMatches) {
      bracketMatches.forEach((bm) => {
        const inner = bm.replace(/\[|\]/g, '').trim();
        if (/corriente|ahorro|pago\s*movil|zelle|pos/i.test(inner)) {
          tipoCuenta = inner;
        }
      });
    }

    banco = mainPart
      .replace(/\[[^\]]+\]/g, '')
      .replace(/\([^)]+\)/g, '')
      .replace(/DISPOSITIVO:\s*/i, '')
      .trim();
  }

  // Clean bank name
  if (isPos) {
    if (titular && titular.toUpperCase().includes('POS')) {
      banco = titular.replace(/\s*GLO$/i, '');
    } else if (!banco || /punto de venta/i.test(banco)) {
      banco = titular || 'POS Bancolombia';
    }
  }

  // Title case for bank
  banco = banco
    .toLowerCase()
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  if (isPos) {
    banco = banco.replace(/^(Pos|pos)\s*/i, 'POS ');
    if (!banco.startsWith('POS ')) banco = `POS ${banco}`;
  }

  // Format tipoCuenta cleanly
  let tipoClean = tipoCuenta.trim();
  if (/pago\s*m[oó]vil/i.test(tipoClean)) tipoClean = 'Pago Móvil';
  else if (/ahorros?/i.test(tipoClean)) tipoClean = 'Ahorro';
  else if (/corriente/i.test(tipoClean)) tipoClean = 'Corriente';
  else if (/zelle/i.test(tipoClean)) tipoClean = 'Zelle';
  else if (/dispositivo/i.test(tipoClean)) tipoClean = '';
  else if (tipoClean) {
    tipoClean = tipoClean
      .toLowerCase()
      .split(' ')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  // Short title with tipo de cuenta
  let shortTitle = '';
  if (isPos) {
    shortTitle = moneda ? `${banco} (${moneda})` : banco;
  } else if (tipoClean) {
    shortTitle = moneda ? `${banco} • ${tipoClean} (${moneda})` : `${banco} • ${tipoClean}`;
  } else {
    shortTitle = moneda ? `${banco} (${moneda})` : banco;
  }

  const tooltipParts = [shortTitle];
  if (titular) tooltipParts.push(`Titular: ${titular}`);
  if (numero) tooltipParts.push(`Nº: ${numero}`);
  if (idNum) tooltipParts.push(`ID: #${idNum}`);

  return {
    isPos,
    banco,
    tipoCuenta: tipoClean,
    moneda,
    titular,
    numero,
    shortTitle,
    tooltip: tooltipParts.join(' • '),
    id: idNum,
  };
};

export const parseAgencySystemCombos = (
  ag: Agency,
  allowedSystems?: string[],
  allowedCurrencies?: string[]
) => {
  const combos: { sistema: string; moneda: string; codigo?: string; comision?: number; participacion?: number }[] = [];
  let c: any = {};
  try {
    c = typeof ag.condiciones_sistemas === 'string' ? JSON.parse(ag.condiciones_sistemas) : (ag.condiciones_sistemas || {});
  } catch (_) {
    c = {};
  }

  if (c && typeof c === 'object') {
    Object.entries(c).forEach(([k, val]: [string, any]) => {
      if (val && typeof val === 'object') {
        const sys = val.sistema || (k.includes('_') ? k.split('_')[0] : k);
        const mon = val.moneda || (k.includes('_') ? k.split('_')[1] : '');
        if (sys && mon) {
          const monUpper = String(mon).trim().toUpperCase();
          if (!combos.some((item) => item.sistema.toUpperCase() === sys.toUpperCase() && item.moneda.toUpperCase() === monUpper)) {
            combos.push({
              sistema: sys,
              moneda: monUpper,
              codigo: val.codigo,
              comision: val.comision,
              participacion: val.participacion,
            });
          }
        }
      }
    });
  }

  if (combos.length === 0) {
    const sisArr = ag.sistemas ? ag.sistemas.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const fallbackMon = allowedCurrencies && allowedCurrencies.length > 0 ? [allowedCurrencies[0]] : ['USD'];
    const monArr = ag.monedas ? ag.monedas.split(',').map((m) => m.trim().toUpperCase()).filter(Boolean) : fallbackMon;
    sisArr.forEach((s) => {
      monArr.forEach((m) => {
        const legacy = c?.[s] || {};
        combos.push({
          sistema: s,
          moneda: m,
          codigo: legacy.codigo,
          comision: legacy.comision,
          participacion: legacy.participacion,
        });
      });
    });
  }

  // Filter against active tenant catalogs if provided
  return combos.filter((combo) => {
    if (allowedSystems && allowedSystems.length > 0) {
      const matchSys = allowedSystems.some((s) => s.trim().toUpperCase() === combo.sistema.trim().toUpperCase());
      if (!matchSys) return false;
    }
    if (allowedCurrencies && allowedCurrencies.length > 0) {
      const matchMon = allowedCurrencies.some((m) => m.trim().toUpperCase() === combo.moneda.trim().toUpperCase());
      if (!matchMon) return false;
    }
    return true;
  });
};

const ALL_CUADRE_TX_TYPES: { id: string; label: string }[] = [
  { id: 'EFECTIVO', label: 'Efectivo' },
  { id: 'PAGO_MOVIL', label: 'Pago Móvil' },
  { id: 'PUNTO_VENTA', label: 'Punto de Venta (POS)' },
  { id: 'TRANSFERENCIA', label: 'Transferencia' },
  { id: 'ZELLE', label: 'Zelle' },
  { id: 'BIOPAGO', label: 'BioPago' },
];

const DEFAULT_BILL_DENOMS: Record<string, number[]> = {
  BS: [500, 200, 100, 50, 20, 10, 5, 1],
  USD: [100, 50, 20, 10, 5, 2, 1],
  COP: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500],
};

function parseAssignedAgenciesList(val: any, fallbackId?: number | null): number[] {
  let ids: number[] = [];
  if (Array.isArray(val)) {
    ids = val.map((v) => Number(v)).filter((n) => !isNaN(n) && n > 0);
  } else if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        ids = parsed.map((v) => Number(v)).filter((n) => !isNaN(n) && n > 0);
      }
    } catch {
      ids = val.split(',').map((v) => Number(v.trim())).filter((n) => !isNaN(n) && n > 0);
    }
  }
  if (fallbackId && fallbackId > 0 && !ids.includes(fallbackId)) {
    ids.unshift(fallbackId);
  }
  return Array.from(new Set(ids));
}

function parseCuadreConfig(raw: any): CuadreDiarioConfig {
  const defaults: CuadreDiarioConfig = {
    tipos_transaccion: ['EFECTIVO', 'PAGO_MOVIL', 'PUNTO_VENTA', 'TRANSFERENCIA', 'ZELLE'],
    permitir_agencia_acceso: true,
    fondos_iniciales: {},
    denominaciones_por_moneda: { ...DEFAULT_BILL_DENOMS },
  };
  if (!raw) return defaults;
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== 'object') return defaults;
    return {
      tipos_transaccion:
        Array.isArray(obj.tipos_transaccion) && obj.tipos_transaccion.length > 0
          ? obj.tipos_transaccion
          : defaults.tipos_transaccion,
      permitir_agencia_acceso:
        obj.permitir_agencia_acceso !== undefined ? Boolean(obj.permitir_agencia_acceso) : true,
      fondos_iniciales:
        obj.fondos_iniciales && typeof obj.fondos_iniciales === 'object' ? obj.fondos_iniciales : {},
      denominaciones_por_moneda:
        obj.denominaciones_por_moneda && typeof obj.denominaciones_por_moneda === 'object'
          ? { ...DEFAULT_BILL_DENOMS, ...obj.denominaciones_por_moneda }
          : { ...DEFAULT_BILL_DENOMS },
    };
  } catch {
    return defaults;
  }
}

export const AgenciesTab: React.FC = () => {
  const { user, effectiveUserId, profile, systemCycle } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [systems, setSystems] = useState<BetSystem[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [devices, setDevices] = useState<PaymentDevice[]>([]);
  const [groups, setGroups] = useState<Grupo[]>([]);

  // View Mode: 'linear' (Table, default) vs 'cards' (Grid)
  const [viewMode, setViewMode] = useState<'linear' | 'cards'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('cms_agencies_view_mode');
        if (saved === 'linear' || saved === 'cards') return saved;
      } catch (_) {}
    }
    return 'linear';
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals state
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [editModalAgency, setEditModalAgency] = useState<Agency | null>(null);
  const [deleteModalAgency, setDeleteModalAgency] = useState<Agency | null>(null);

  // Form fields (used for both New & Edit)
  const [formNombre, setFormNombre] = useState('');
  const [formSistemas, setFormSistemas] = useState<string[]>([]);
  const [formMonedas, setFormMonedas] = useState<string[]>([]);
  const [formSistemaMonedas, setFormSistemaMonedas] = useState<Record<string, string[]>>({});
  const [formComision, setFormComision] = useState('10');
  const [formParticipacion, setFormParticipacion] = useState('50');
  const [formCondicionesSistemas, setFormCondicionesSistemas] = useState<
    Record<string, { comision?: number | string; participacion?: number | string; codigo?: string; sistema?: string; moneda?: string }>
  >({});
  const [formCuentasAsignadas, setFormCuentasAsignadas] = useState<string[]>([]);
  const [formUsuarioTaquilla, setFormUsuarioTaquilla] = useState('');
  const [formClaveTaquilla, setFormClaveTaquilla] = useState('1234');
  const [formGrupoId, setFormGrupoId] = useState<number | null>(null);
  const [formGrupoNombre, setFormGrupoNombre] = useState<string>('');
  const [formCuadreActivo, setFormCuadreActivo] = useState<boolean>(false);
  const [formCuadreTxTypes, setFormCuadreTxTypes] = useState<string[]>([
    'EFECTIVO',
    'PAGO_MOVIL',
    'PUNTO_VENTA',
    'TRANSFERENCIA',
    'ZELLE',
  ]);
  const [formCuadreAllowAgency, setFormCuadreAllowAgency] = useState<boolean>(false);
  const [formCuadreFondos, setFormCuadreFondos] = useState<Record<string, string>>({});
  const [formCuadreDenoms, setFormCuadreDenoms] = useState<Record<string, string>>({});

  // Main section tabs: Agencias vs Supervisores de Taquilla
  const [activeMainTab, setActiveMainTab] = useState<'agencias' | 'supervisores'>('agencias');
  const [supSearchQuery, setSupSearchQuery] = useState('');
  const [revealedSupIds, setRevealedSupIds] = useState<string[]>([]);
  const [isSupModalOpen, setIsSupModalOpen] = useState(false);
  const [editingSupervisor, setEditingSupervisor] = useState<TaquillaUser | null>(null);
  const [supNombre, setSupNombre] = useState('');
  const [supUsuario, setSupUsuario] = useState('');
  const [supClave, setSupClave] = useState('');
  const [supActivo, setSupActivo] = useState(true);
  const [supAgenciesIds, setSupAgenciesIds] = useState<number[]>([]);
  const [supAutoEnableCuadre, setSupAutoEnableCuadre] = useState(true);
  const [supAgencyFilter, setSupAgencyFilter] = useState('');
  const [assignAgenciesSup, setAssignAgenciesSup] = useState<TaquillaUser | null>(null);
  const [assignSupAgIds, setAssignSupAgIds] = useState<number[]>([]);
  const [assignSupFilter, setAssignSupFilter] = useState('');
  const [assignAutoCuadre, setAssignAutoCuadre] = useState(true);
  const [selectedExistingSupToLink, setSelectedExistingSupToLink] = useState<string>('');

  // Terminal users state (Cajeros y Supervisores POS)
  const [taquillaUsers, setTaquillaUsers] = useState<TaquillaUser[]>([]);
  const [terminalUsersModalAgency, setTerminalUsersModalAgency] = useState<Agency | null>(null);

  // New terminal user form
  const [newUsuario, setNewUsuario] = useState('');
  const [newClave, setNewClave] = useState('');
  const [newNombreCajero, setNewNombreCajero] = useState('');
  const [newRol, setNewRol] = useState<'cajero' | 'supervisor' | 'supervisor_taquilla'>('supervisor_taquilla');
  const [newAssignedAgencies, setNewAssignedAgencies] = useState<number[]>([]);

  // Edit terminal user form
  const [editingUser, setEditingUser] = useState<TaquillaUser | null>(null);
  const [editRol, setEditRol] = useState<'cajero' | 'supervisor' | 'supervisor_taquilla'>('cajero');
  const [editClave, setEditClave] = useState('');
  const [editActivo, setEditActivo] = useState(true);
  const [editAssignedAgencies, setEditAssignedAgencies] = useState<number[]>([]);

  useEffect(() => {
    if (terminalUsersModalAgency) {
      setNewAssignedAgencies([terminalUsersModalAgency.id]);
    } else {
      setNewAssignedAgencies([]);
    }
  }, [terminalUsersModalAgency]);

  // Load all agencies and catalogs
  const loadData = async () => {
    if (!effectiveUserId) return;
    setIsLoading(true);
    setMessage(null);

    try {
      const dynamicConfigs = await loadCurrencies(effectiveUserId);
      const finalMonedas: Currency[] = dynamicConfigs.map((c) => ({
        id: c.id || 0,
        nombre_moneda: c.codigo,
        simbolo: c.simbolo,
      }));

      const [agRes, sisList, cbRes, dispRes, tuRes, loadedGrupos] = await Promise.all([
        supabase.from('agencias').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        loadSaaSActiveSystems(effectiveUserId),
        supabase.from('cuentas_bancarias').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        supabase.from('dispositivos_pago').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        supabase.from('taquilla_usuarios').select('*').eq('user_id', effectiveUserId).order('id', { ascending: true }),
        loadSaaSGroups(effectiveUserId, dynamicConfigs),
      ]);

      setGroups(loadedGrupos);
      setAgencies(agRes.data || []);
      setSystems(sisList);
      setCurrencies(finalMonedas);
      setBankAccounts(cbRes.data || []);
      setDevices(dispRes.data || []);
      setTaquillaUsers(tuRes.data || []);
    } catch (err: any) {
      console.error('Error loading agencies data:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al cargar los datos de agencias.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [effectiveUserId]);

  // Combined accounts & POS options for assignment multiselect
  const accountOptions = useMemo(() => {
    const list: string[] = [];

    bankAccounts.forEach((cb) => {
      const tipoClean = cb.tipo_cuenta ? ` [${cb.tipo_cuenta}]` : '';
      const monClean = (cb.moneda || '').trim().toUpperCase();
      const label = `${cb.id} - [CUENTA] ${cb.banco}${tipoClean} (${monClean}) | ${cb.titular}`;
      list.push(label);
    });

    devices.forEach((d) => {
      const label = `${d.id} - [POS] ${d.nombre_dispositivo || d.alias || 'POS'} [${d.tipo_dispositivo || 'POS'}] (${(d.moneda || 'USD').trim().toUpperCase()})`;
      list.push(label);
    });

    return list;
  }, [bankAccounts, devices]);

  // Check agency limit from SaaS subscription
  const agencyLimit = profile?.limite_agencias || 5;
  const isLimitReached = agencies.length >= agencyLimit;

  // Active system and currency names for catalog-based filtering
  const activeSysNames = useMemo(() => systems.map((s) => s.nombre_sistema.trim()), [systems]);
  const activeMonNames = useMemo(() => currencies.map((c) => c.nombre_moneda.trim().toUpperCase()), [currencies]);

  // Active combinations of (Sistema, Moneda)
  const activeCombinations = useMemo(() => {
    const list: { sistema: string; moneda: string; key: string }[] = [];
    systems.forEach((s) => {
      const sysName = s.nombre_sistema;
      const mons = formSistemaMonedas[sysName] || [];
      mons.forEach((m) => {
        list.push({
          sistema: sysName,
          moneda: m,
          key: `${sysName}_${m}`,
        });
      });
    });
    return list;
  }, [systems, formSistemaMonedas]);

  const toggleSystemCurrency = (sysName: string, monCode: string) => {
    setFormSistemaMonedas((prev) => {
      const currentMons = prev[sysName] || [];
      const isPresent = currentMons.includes(monCode);
      const updatedMons = isPresent
        ? currentMons.filter((m) => m !== monCode)
        : [...currentMons, monCode];

      const nextMap = {
        ...prev,
        [sysName]: updatedMons,
      };

      const nextActiveSystems = Object.keys(nextMap).filter((s) => nextMap[s]?.length > 0);
      const nextActiveCurrencies = Array.from(new Set(Object.values(nextMap).flat().filter(Boolean)));
      setFormSistemas(nextActiveSystems);
      setFormMonedas(nextActiveCurrencies);

      return nextMap;
    });
  };

  const toggleAllSystemsCurrency = (monCode: string, enable: boolean) => {
    setFormSistemaMonedas((prev) => {
      const nextMap: Record<string, string[]> = { ...prev };
      systems.forEach((s) => {
        const currentMons = nextMap[s.nombre_sistema] || [];
        if (enable) {
          if (!currentMons.includes(monCode)) {
            nextMap[s.nombre_sistema] = [...currentMons, monCode];
          }
        } else {
          nextMap[s.nombre_sistema] = currentMons.filter((m) => m !== monCode);
        }
      });
      const nextActiveSystems = Object.keys(nextMap).filter((s) => nextMap[s]?.length > 0);
      const nextActiveCurrencies = Array.from(new Set(Object.values(nextMap).flat().filter(Boolean)));
      setFormSistemas(nextActiveSystems);
      setFormMonedas(nextActiveCurrencies);
      return nextMap;
    });
  };

  // Open New Agency Modal
  const handleOpenNew = () => {
    if (isLimitReached) {
      setMessage({
        type: 'error',
        text: `Has alcanzado el límite de tu plan (${agencies.length}/${agencyLimit} agencias). Mejora tu suscripción en el Administrador Comercial.`,
      });
      return;
    }

    const availableMonedas = currencies.map((m) => m.nombre_moneda).filter(Boolean);
    const primaryMon = availableMonedas[0] || 'USD';

    const initMap: Record<string, string[]> = {};
    systems.forEach((s) => {
      initMap[s.nombre_sistema] = [primaryMon];
    });

    setFormNombre('');
    setFormSistemaMonedas(initMap);
    setFormSistemas(systems.map((s) => s.nombre_sistema));
    setFormMonedas([primaryMon]);
    setFormComision('10');
    setFormParticipacion('50');
    setFormCondicionesSistemas({});
    setFormCuentasAsignadas([]);
    setFormUsuarioTaquilla('');
    setFormClaveTaquilla('1234');
    setFormGrupoId(null);
    setFormGrupoNombre('');
    setFormCuadreActivo(false);
    setFormCuadreTxTypes(['EFECTIVO', 'PAGO_MOVIL', 'PUNTO_VENTA', 'TRANSFERENCIA', 'ZELLE']);
    setFormCuadreAllowAgency(false);
    setFormCuadreFondos({});
    setFormCuadreDenoms({});

    setIsNewModalOpen(true);
  };

  // Open Edit Agency Modal
  const handleOpenEdit = (ag: Agency) => {
    setEditModalAgency(ag);
    setFormNombre(ag.nombre_agencia);

    const activeSysList = systems.map((s) => s.nombre_sistema.trim());
    const activeMonList = currencies.map((c) => c.nombre_moneda.trim().toUpperCase());

    const rawSistemas = (ag.sistemas ? ag.sistemas.split(',').map((s) => s.trim()).filter(Boolean) : [])
      .filter((s) => activeSysList.length === 0 || activeSysList.some((act) => act.toUpperCase() === s.toUpperCase()));

    const rawMonedas = (ag.monedas ? ag.monedas.split(',').map((m) => m.trim().toUpperCase()).filter(Boolean) : [])
      .filter((m) => activeMonList.length === 0 || activeMonList.some((act) => act.toUpperCase() === m.toUpperCase()));

    let cond: Record<string, any> = {};
    try {
      cond = typeof ag.condiciones_sistemas === 'string'
        ? JSON.parse(ag.condiciones_sistemas)
        : ((ag.condiciones_sistemas as any) || {});
    } catch {
      cond = {};
    }

    const newSistemaMonedas: Record<string, string[]> = {};
    const newCondiciones: Record<string, any> = {};

    // 1. Scan cond for entries with explicit system & currency
    Object.entries(cond).forEach(([key, val]) => {
      if (!val || typeof val !== 'object') return;
      let sysPart = val.sistema;
      let monPart = val.moneda;

      if (!sysPart || !monPart) {
        if (key.includes('_')) {
          const parts = key.split('_');
          const potentialMon = parts[parts.length - 1].toUpperCase();
          if (currencies.some((c) => c.nombre_moneda === potentialMon)) {
            sysPart = parts.slice(0, -1).join('_');
            monPart = potentialMon;
          }
        }
      }

      if (sysPart && monPart) {
        monPart = monPart.toUpperCase();
        // Skip systems or currencies that were deleted from tenant's catalog
        const sysActive = activeSysList.length === 0 || activeSysList.some((act) => act.toUpperCase() === sysPart.toUpperCase());
        const monActive = activeMonList.length === 0 || activeMonList.some((act) => act.toUpperCase() === monPart.toUpperCase());
        if (!sysActive || !monActive) return;

        newSistemaMonedas[sysPart] = Array.from(new Set([...(newSistemaMonedas[sysPart] || []), monPart]));
        const comboKey = `${sysPart}_${monPart}`;
        newCondiciones[comboKey] = { ...val, sistema: sysPart, moneda: monPart };
      }
    });

    // 2. Handle systems from rawSistemas that were not explicitly bound to currencies in cond
    const defaultFallbackMon = activeMonList[0] || 'USD';
    rawSistemas.forEach((s) => {
      if (!newSistemaMonedas[s] || newSistemaMonedas[s].length === 0) {
        const assignedMons = rawMonedas.length > 0 ? [...rawMonedas] : [defaultFallbackMon];
        newSistemaMonedas[s] = assignedMons;
        assignedMons.forEach((m) => {
          const comboKey = `${s}_${m}`;
          const legacy = cond[s] || {};
          newCondiciones[comboKey] = { ...legacy, sistema: s, moneda: m };
        });
      } else {
        newSistemaMonedas[s].forEach((m) => {
          const comboKey = `${s}_${m}`;
          if (!newCondiciones[comboKey]) {
            newCondiciones[comboKey] = { ...(cond[s] || {}), sistema: s, moneda: m };
          }
        });
      }
    });

    // Also preserve legacy keys for fallback
    Object.keys(newCondiciones).forEach((k) => {
      const entry = newCondiciones[k];
      if (entry && entry.sistema && !newCondiciones[entry.sistema]) {
        newCondiciones[entry.sistema] = entry;
      }
    });

    setFormSistemaMonedas(newSistemaMonedas);
    setFormCondicionesSistemas(newCondiciones);
    setFormSistemas(rawSistemas);
    setFormMonedas(rawMonedas.length > 0 ? rawMonedas : (activeMonList.length > 0 ? [activeMonList[0]] : ['USD']));
    setFormComision(String(ag.comision !== undefined && ag.comision !== null ? ag.comision : 10));
    setFormParticipacion(String(ag.participacion_ag !== undefined && ag.participacion_ag !== null ? ag.participacion_ag : 0));

    setFormCuentasAsignadas(
      ag.cuentas_asignadas && ag.cuentas_asignadas !== 'NINGUNA'
        ? ag.cuentas_asignadas.split(',').map((c) => c.trim())
        : []
    );
    setFormUsuarioTaquilla(ag.usuario_taquilla || '');
    setFormClaveTaquilla(ag.clave_taquilla || '1234');
    setFormGrupoId(ag.grupo_id ?? null);
    setFormGrupoNombre(ag.grupo_nombre || '');
    setFormCuadreActivo(Boolean(ag.cuadre_diario_activo));
    const parsedCuadre = parseCuadreConfig(ag.cuadre_diario_config);
    setFormCuadreTxTypes(parsedCuadre.tipos_transaccion);
    setFormCuadreAllowAgency(parsedCuadre.permitir_agencia_acceso);
    const fondosStr: Record<string, string> = {};
    Object.entries(parsedCuadre.fondos_iniciales || {}).forEach(([k, v]) => {
      fondosStr[k.toUpperCase()] = String(v ?? 0);
    });
    setFormCuadreFondos(fondosStr);
    const denomsStr: Record<string, string> = {};
    Object.entries(parsedCuadre.denominaciones_por_moneda || {}).forEach(([k, v]) => {
      if (Array.isArray(v)) denomsStr[k.toUpperCase()] = v.join(', ');
    });
    setFormCuadreDenoms(denomsStr);
  };

  // Auto-fill taquilla username when agency name changes in New Modal
  const handleNameChange = (val: string) => {
    const clean = val.toUpperCase();
    setFormNombre(clean);
    if (!editModalAgency) {
      const userSug = `${clean.toLowerCase().replace(/[^a-z0-9]/g, '_')}_pos`;
      setFormUsuarioTaquilla(userSug);
    }
  };

  // Handlers for Terminal Users (Cajeros y Supervisores POS)
  const handleCreateTaquillaUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId || !terminalUsersModalAgency) return;

    if (!newUsuario.trim() || !newClave.trim()) {
      setMessage({ type: 'error', text: 'Usuario y clave requeridos.' });
      return;
    }

    setIsProcessing(true);
    try {
      const assignedIds =
        newRol === 'supervisor_taquilla'
          ? Array.from(
              new Set(
                newAssignedAgencies.length > 0 ? newAssignedAgencies : [terminalUsersModalAgency.id]
              )
            )
          : [terminalUsersModalAgency.id];

      const payload: any = {
        usuario: newUsuario.trim().toLowerCase(),
        clave: newClave.trim(),
        rol: newRol,
        agencia_id: assignedIds[0] || terminalUsersModalAgency.id,
        agencias_asignadas: assignedIds,
        nombre_cajero: newNombreCajero.trim() || undefined,
        activo: true,
        user_id: effectiveUserId,
      };

      let { error } = await supabase.from('taquilla_usuarios').insert(payload);
      if (error && (error.message?.includes('agencias_asignadas') || error.code === '42703')) {
        const { agencias_asignadas, ...safePayload } = payload;
        const retry = await supabase.from('taquilla_usuarios').insert(safePayload);
        error = retry.error;
      }
      if (error) throw error;

      confetti({ particleCount: 35, spread: 60 });
      const roleLabel =
        newRol === 'supervisor_taquilla' ? 'Supervisor de Taquilla / Ventas' : newRol;
      setMessage({ type: 'success', text: `Usuario '${newUsuario}' creado como ${roleLabel}.` });
      setNewUsuario('');
      setNewClave('');
      setNewNombreCajero('');
      setNewRol('supervisor_taquilla');
      setNewAssignedAgencies([terminalUsersModalAgency.id]);
      await loadData();
    } catch (err: any) {
      console.error('Error creating taquilla user:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al crear usuario.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUpdateTaquillaUser = async () => {
    if (!editingUser || !effectiveUserId) return;
    setIsProcessing(true);

    try {
      const assignedIds =
        editRol === 'supervisor_taquilla'
          ? Array.from(new Set(editAssignedAgencies))
          : editingUser.agencia_id
          ? [editingUser.agencia_id]
          : [];

      const payload: any = {
        rol: editRol,
        activo: editActivo,
        agencia_id: assignedIds[0] ?? editingUser.agencia_id ?? null,
        agencias_asignadas: assignedIds,
      };
      if (editClave.trim()) {
        payload.clave = editClave.trim();
      }

      let { error } = await supabase
        .from('taquilla_usuarios')
        .update(payload)
        .eq('id', editingUser.id)
        .eq('user_id', effectiveUserId);

      if (error && (error.message?.includes('agencias_asignadas') || error.code === '42703')) {
        const { agencias_asignadas, ...safePayload } = payload;
        const retry = await supabase
          .from('taquilla_usuarios')
          .update(safePayload)
          .eq('id', editingUser.id)
          .eq('user_id', effectiveUserId);
        error = retry.error;
      }

      if (error) throw error;

      setMessage({ type: 'success', text: `Usuario '${editingUser.usuario}' actualizado.` });
      setEditingUser(null);
      setEditClave('');
      await loadData();
    } catch (err: any) {
      console.error('Error updating taquilla user:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al actualizar usuario.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteTaquillaUser = async (userItem: TaquillaUser) => {
    if (!window.confirm(`¿Eliminar al usuario de taquilla '${userItem.usuario}' (${userItem.rol})?`)) return;
    setIsProcessing(true);

    try {
      const { error } = await supabase
        .from('taquilla_usuarios')
        .delete()
        .eq('id', userItem.id)
        .eq('user_id', effectiveUserId);

      if (error) throw error;

      setMessage({ type: 'success', text: `Usuario '${userItem.usuario}' eliminado.` });
      await loadData();
    } catch (err: any) {
      console.error('Error deleting taquilla user:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al eliminar usuario.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Save (Create or Update)
  const handleSaveAgency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId) return;

    const activeSystems = Object.keys(formSistemaMonedas).filter(
      (s) => formSistemaMonedas[s] && formSistemaMonedas[s].length > 0
    );
    const activeCurrencies = Array.from(
      new Set(Object.values(formSistemaMonedas).flat().filter(Boolean))
    );

    if (!formNombre.trim() || activeSystems.length === 0 || activeCurrencies.length === 0) {
      setMessage({ type: 'error', text: 'Debe ingresar el nombre y activar al menos un sistema con su moneda.' });
      return;
    }

    setIsProcessing(true);
    setMessage(null);

    try {
      const payload: any = {
        user_id: effectiveUserId,
        nombre_agencia: formNombre.trim().toUpperCase(),
        sistemas: activeSystems.join(', '),
        monedas: activeCurrencies.join(', '),
        comision: Number(formComision),
        participacion_ag: Number(formParticipacion),
        condiciones_sistemas: (() => {
          const cleaned: Record<string, any> = {};
          activeSystems.forEach((sys) => {
            const mons = formSistemaMonedas[sys] || [];
            mons.forEach((mon) => {
              const comboKey = `${sys}_${mon}`;
              const item = formCondicionesSistemas[comboKey] || formCondicionesSistemas[sys] || {};
              const entry: any = { sistema: sys, moneda: mon };
              if (item.codigo && String(item.codigo).trim()) {
                entry.codigo = String(item.codigo)
                  .split(',')
                  .map((c: string) => c.trim())
                  .filter(Boolean)
                  .join(', ');
              }
              if (item.comision !== undefined && item.comision !== null && item.comision !== '') {
                entry.comision = Number(item.comision);
              }
              if (item.participacion !== undefined && item.participacion !== null && item.participacion !== '') {
                entry.participacion = Number(item.participacion);
              }
              cleaned[comboKey] = entry;
              if (!cleaned[sys]) {
                cleaned[sys] = entry;
              }
            });
          });
          return JSON.stringify(cleaned);
        })(),
        cuentas_asignadas: formCuentasAsignadas.length > 0 ? formCuentasAsignadas.join(', ') : 'NINGUNA',
        usuario_taquilla: formUsuarioTaquilla.trim().toLowerCase(),
        clave_taquilla: formClaveTaquilla.trim(),
        grupo_id: formGrupoId,
        grupo_nombre: formGrupoNombre || null,
        cuadre_diario_activo: formCuadreActivo,
        cuadre_diario_config: (() => {
          const fondosClean: Record<string, number> = {};
          const denomsClean: Record<string, number[]> = {};
          activeCurrencies.forEach((mon) => {
            const mKey = mon.toUpperCase();
            const rawF = parseFloat(String(formCuadreFondos[mKey] ?? '0'));
            fondosClean[mKey] = !isNaN(rawF) && rawF >= 0 ? Math.round(rawF * 100) / 100 : 0;

            const rawD = formCuadreDenoms[mKey];
            if (rawD && rawD.trim()) {
              const parsedNums = rawD
                .split(',')
                .map((x) => parseFloat(x.trim()))
                .filter((n) => !isNaN(n) && n > 0)
                .sort((a, b) => b - a);
              denomsClean[mKey] =
                parsedNums.length > 0
                  ? Array.from(new Set(parsedNums))
                  : DEFAULT_BILL_DENOMS[mKey] || [100, 50, 20, 10, 5, 1];
            } else {
              denomsClean[mKey] = DEFAULT_BILL_DENOMS[mKey] || [100, 50, 20, 10, 5, 1];
            }
          });
          return {
            tipos_transaccion:
              formCuadreTxTypes.length > 0 ? formCuadreTxTypes : ['EFECTIVO', 'PAGO_MOVIL'],
            permitir_agencia_acceso: formCuadreAllowAgency,
            fondos_iniciales: fondosClean,
            denominaciones_por_moneda: denomsClean,
          };
        })(),
      };

      if (!editModalAgency) {
        payload.saldo_inicial_bs = 0;
        payload.saldo_inicial_usd = 0;
        payload.saldo_inicial_cop = 0;
      }

      let targetAgId: number;

      if (editModalAgency) {
        // Update existing agency with fallback if grupo columns not present yet
        let upErr: any;
        const res = await supabase
          .from('agencias')
          .update(payload)
          .eq('id', editModalAgency.id)
          .eq('user_id', effectiveUserId);
        upErr = res.error;
        if (upErr && (upErr.message?.includes('grupo_id') || upErr.message?.includes('cuadre_diario') || upErr.code === '42703')) {
          const { grupo_id, grupo_nombre, cuadre_diario_activo, cuadre_diario_config, ...safePayload } = payload;
          const retryRes = await supabase
            .from('agencias')
            .update(safePayload)
            .eq('id', editModalAgency.id)
            .eq('user_id', effectiveUserId);
          upErr = retryRes.error;
        }

        if (upErr) throw upErr;
        targetAgId = editModalAgency.id;

        // Auto-recalculate active cycle sales in carga_actual for this agency!
        const recalcRes = await recalculateAgencySales(effectiveUserId, {
          ...editModalAgency,
          ...payload,
        });

        // Audit Log
        await logAuditEvent({
          user_id: effectiveUserId,
          usuario: user?.email || 'Administración',
          modulo: 'AGENCIAS',
          tipo_accion: 'MODIFICAR_CONDICIONES_AGENCIA',
          entidad_afectada: formNombre,
          descripcion: `Agencia ${formNombre} actualizada. Participación global: ${formParticipacion}%, Comisión: ${formComision}%. ${
            recalcRes.updatedCount > 0
              ? `Se recalcularon ${recalcRes.updatedCount} ventas activas del ciclo.`
              : 'Sin ventas activas modificadas.'
          }`,
          impacto_financiero: 'ALTO',
          semana_ciclo: String(systemCycle?.semana || ''),
          ciclo_periodo: systemCycle?.desde && systemCycle?.hasta ? `${systemCycle.desde} al ${systemCycle.hasta}` : undefined,
          valor_anterior: {
            comision: editModalAgency.comision,
            participacion_ag: editModalAgency.participacion_ag,
            condiciones_sistemas: editModalAgency.condiciones_sistemas,
          },
          valor_nuevo: {
            comision: Number(formComision),
            participacion_ag: Number(formParticipacion),
            condiciones_sistemas: payload.condiciones_sistemas,
          },
        });

        setMessage({
          type: 'success',
          text: `¡Agencia ${formNombre} actualizada exitosamente! ${
            recalcRes.updatedCount > 0
              ? `(${recalcRes.updatedCount} ventas sincronizadas y recalculadas en el ciclo activo)`
              : ''
          }`,
        });
        setEditModalAgency(null);
      } else {
        // Insert new agency with fallback if grupo columns not present yet
        let insData: any;
        let insErr: any;
        const res = await supabase
          .from('agencias')
          .insert(payload)
          .select()
          .single();
        insData = res.data;
        insErr = res.error;
        if (insErr && (insErr.message?.includes('grupo_id') || insErr.message?.includes('cuadre_diario') || insErr.code === '42703')) {
          const { grupo_id, grupo_nombre, cuadre_diario_activo, cuadre_diario_config, ...safePayload } = payload;
          const retryRes = await supabase
            .from('agencias')
            .insert(safePayload)
            .select()
            .single();
          insData = retryRes.data;
          insErr = retryRes.error;
        }

        if (insErr) throw insErr;
        targetAgId = insData.id;

        await logAuditEvent({
          user_id: effectiveUserId,
          usuario: user?.email || 'Administración',
          modulo: 'AGENCIAS',
          tipo_accion: 'CREAR_AGENCIA',
          entidad_afectada: formNombre,
          descripcion: `Nueva agencia ${formNombre} registrada con comisión ${formComision}% y participación ${formParticipacion}%.`,
          impacto_financiero: 'MEDIO',
          semana_ciclo: String(systemCycle?.semana || ''),
          ciclo_periodo: systemCycle?.desde && systemCycle?.hasta ? `${systemCycle.desde} al ${systemCycle.hasta}` : undefined,
          valor_nuevo: payload,
        });

        confetti({ particleCount: 50, spread: 60 });
        setMessage({ type: 'success', text: `¡Agencia ${formNombre} registrada exitosamente!` });
        setIsNewModalOpen(false);
      }

      // Sync assigned bank accounts & devices (and clean up removed ones)
      const normalizedAgencyName = formNombre.trim().toUpperCase();
      const prevAgencyName = editModalAgency?.nombre_agencia
        ? editModalAgency.nombre_agencia.trim().toUpperCase()
        : normalizedAgencyName;

      const assignedBankIds = formCuentasAsignadas
        .filter((item) => !item.includes('[POS]'))
        .map((item) => parseInt(item.split(' - ')[0], 10))
        .filter((id) => !isNaN(id));

      const assignedDeviceIds = formCuentasAsignadas
        .filter((item) => item.includes('[POS]'))
        .map((item) => parseInt(item.split(' - ')[0], 10))
        .filter((id) => !isNaN(id));

      const allAssignedIds = Array.from(new Set([...assignedBankIds, ...assignedDeviceIds]));

      // 1. Limpiar cuentas y dispositivos que apuntaban a esta agencia y fueron removidos
      const agencyNamesToClean = Array.from(new Set([normalizedAgencyName, prevAgencyName].filter(Boolean)));
      for (const agName of agencyNamesToClean) {
        const { data: linkedAccounts } = await supabase
          .from('cuentas_bancarias')
          .select('id, agencia_asignada, metodos_aceptados')
          .eq('user_id', effectiveUserId);

        const staleBankIds = (linkedAccounts || [])
          .filter((acc: any) => {
            const idNum = Number(acc.id);
            if (assignedBankIds.includes(idNum) || allAssignedIds.includes(idNum)) return false;
            const accAg = String(acc.agencia_asignada || '').toUpperCase().trim();
            const metAcep = String(acc.metodos_aceptados || '').toUpperCase().trim();
            return accAg === agName || metAcep === `AGENCIA: ${agName}`;
          })
          .map((acc: any) => Number(acc.id));

        if (staleBankIds.length > 0) {
          await supabase
            .from('cuentas_bancarias')
            .update({ agencia_asignada: 'NINGUNA', metodos_aceptados: '' })
            .eq('user_id', effectiveUserId)
            .in('id', staleBankIds);
        }

        const { data: linkedDevices } = await supabase
          .from('dispositivos_pago')
          .select('id, agencia_asignada')
          .eq('user_id', effectiveUserId);

        const staleDeviceIds = (linkedDevices || [])
          .filter((d: any) => {
            const idNum = Number(d.id);
            if (assignedDeviceIds.includes(idNum)) return false;
            const dAg = String(d.agencia_asignada || '').toUpperCase().trim();
            return dAg === agName;
          })
          .map((d: any) => Number(d.id));

        if (staleDeviceIds.length > 0) {
          await supabase
            .from('dispositivos_pago')
            .update({ agencia_asignada: 'NINGUNA' })
            .eq('user_id', effectiveUserId)
            .in('id', staleDeviceIds);
        }
      }

      // 2. Actualizar cuentas y dispositivos actualmente asignados (solo si no son globales 'TODAS')
      if (assignedBankIds.length > 0) {
        await supabase
          .from('cuentas_bancarias')
          .update({ agencia_asignada: normalizedAgencyName, metodos_aceptados: `AGENCIA: ${normalizedAgencyName}` })
          .eq('user_id', effectiveUserId)
          .in('id', assignedBankIds);
      }

      if (assignedDeviceIds.length > 0) {
        await supabase
          .from('dispositivos_pago')
          .update({ agencia_asignada: normalizedAgencyName })
          .eq('user_id', effectiveUserId)
          .in('id', assignedDeviceIds);
      }

      // Sync credential in taquilla_usuarios
      if (formUsuarioTaquilla.trim() && formClaveTaquilla.trim()) {
        const { data: existingUser } = await supabase
          .from('taquilla_usuarios')
          .select('id')
          .ilike('usuario', formUsuarioTaquilla.trim())
          .eq('user_id', effectiveUserId);

        if (existingUser && existingUser.length > 0) {
          await supabase
            .from('taquilla_usuarios')
            .update({
              usuario: formUsuarioTaquilla.trim(),
              clave: formClaveTaquilla.trim(),
              agencia_id: targetAgId,
              nombre_cajero: formNombre,
              rol: 'agencia',
              activo: true,
            })
            .eq('id', existingUser[0].id);
        } else {
          await supabase.from('taquilla_usuarios').insert({
            user_id: effectiveUserId,
            usuario: formUsuarioTaquilla.trim(),
            clave: formClaveTaquilla.trim(),
            agencia_id: targetAgId,
            nombre_cajero: formNombre,
            rol: 'agencia',
            activo: true,
          });
        }
      }

      await loadData();
    } catch (err: any) {
      console.error('Error saving agency:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al guardar la agencia.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Delete Agency
  const handleDeleteAgency = async () => {
    if (!deleteModalAgency || !effectiveUserId) return;
    setIsProcessing(true);

    try {
      // 1. Delete taquilla user
      await supabase
        .from('taquilla_usuarios')
        .delete()
        .eq('agencia_id', deleteModalAgency.id)
        .eq('user_id', effectiveUserId);

      // 2. Unassign bank accounts
      await supabase
        .from('cuentas_bancarias')
        .update({ agencia_asignada: 'NINGUNA' })
        .eq('agencia_asignada', deleteModalAgency.nombre_agencia)
        .eq('user_id', effectiveUserId);

      // 3. Delete agency
      await supabase
        .from('agencias')
        .delete()
        .eq('id', deleteModalAgency.id)
        .eq('user_id', effectiveUserId);

      setMessage({ type: 'success', text: `Agencia ${deleteModalAgency.nombre_agencia} eliminada correctamente.` });
      setDeleteModalAgency(null);
      await loadData();
    } catch (err: any) {
      console.error('Error deleting agency:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al eliminar la agencia.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Handlers for dedicated Supervisores de Taquilla tab & modal
  const supervisoresTaquilla = useMemo(
    () => taquillaUsers.filter((u) => u.rol === 'supervisor_taquilla'),
    [taquillaUsers]
  );

  const filteredSupervisores = useMemo(() => {
    if (!supSearchQuery.trim()) return supervisoresTaquilla;
    const q = supSearchQuery.toLowerCase();
    return supervisoresTaquilla.filter((u) => {
      const ids = parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id);
      const agNames = ids
        .map((id) => agencies.find((a) => a.id === id)?.nombre_agencia || '')
        .join(' ')
        .toLowerCase();
      return (
        (u.usuario || '').toLowerCase().includes(q) ||
        (u.nombre_cajero || '').toLowerCase().includes(q) ||
        agNames.includes(q)
      );
    });
  }, [supervisoresTaquilla, supSearchQuery, agencies]);

  const handleOpenNewSupervisor = (preselectedAgencyId?: number) => {
    setEditingSupervisor(null);
    setSupNombre('');
    setSupUsuario('');
    setSupClave('123456');
    setSupActivo(true);
    setSupAutoEnableCuadre(true);
    setSupAgencyFilter('');
    setSupAgenciesIds(preselectedAgencyId ? [preselectedAgencyId] : []);
    setIsSupModalOpen(true);
  };

  const handleOpenEditSupervisor = (u: TaquillaUser) => {
    setEditingSupervisor(u);
    setSupNombre(u.nombre_cajero || '');
    setSupUsuario(u.usuario || '');
    setSupClave('');
    setSupActivo(u.activo ?? true);
    setSupAutoEnableCuadre(true);
    setSupAgencyFilter('');
    setSupAgenciesIds(parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id ?? undefined));
    setIsSupModalOpen(true);
  };

  const handleOpenAssignAgenciesModal = (u: TaquillaUser) => {
    setAssignAgenciesSup(u);
    setAssignSupAgIds(parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id ?? undefined));
    setAssignSupFilter('');
    setAssignAutoCuadre(true);
  };

  const handleSaveAssignedAgenciesToSup = async () => {
    if (!assignAgenciesSup || !effectiveUserId) return;
    setIsProcessing(true);
    setMessage(null);
    try {
      const assignedIds = Array.from(new Set(assignSupAgIds));
      const { error } = await supabase
        .from('taquilla_usuarios')
        .update({
          agencia_id: assignedIds[0] ?? null,
          agencias_asignadas: assignedIds,
        })
        .eq('id', assignAgenciesSup.id)
        .eq('user_id', effectiveUserId);
      if (error) throw error;

      if (assignAutoCuadre && assignedIds.length > 0) {
        await supabase
          .from('agencias')
          .update({ cuadre_diario_activo: true })
          .eq('user_id', effectiveUserId)
          .in('id', assignedIds);
      }

      setMessage({
        type: 'success',
        text: `Asignación actualizada para '${assignAgenciesSup.nombre_cajero || assignAgenciesSup.usuario}' (${assignedIds.length} taquilla${assignedIds.length === 1 ? '' : 's'}).`,
      });
      setAssignAgenciesSup(null);
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Error al asignar agencias al supervisor.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleToggleAgencyOnSupervisor = async (sup: TaquillaUser, agencyId: number, attach: boolean) => {
    if (!effectiveUserId) return;
    setIsProcessing(true);
    try {
      const currentIds = parseAssignedAgenciesList(sup.agencias_asignadas, sup.agencia_id ?? undefined);
      const nextIds = attach
        ? Array.from(new Set([...currentIds, agencyId]))
        : currentIds.filter((id) => id !== agencyId);

      const { error } = await supabase
        .from('taquilla_usuarios')
        .update({
          agencia_id: nextIds[0] ?? null,
          agencias_asignadas: nextIds,
        })
        .eq('id', sup.id)
        .eq('user_id', effectiveUserId);
      if (error) throw error;

      setSelectedExistingSupToLink('');
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Error al actualizar asignación del supervisor.' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveSupervisor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId) return;

    const cleanUser = supUsuario.trim().toLowerCase();
    if (!cleanUser) {
      setMessage({ type: 'error', text: 'Debe ingresar un usuario de acceso para el Supervisor.' });
      return;
    }
    if (!editingSupervisor && !supClave.trim()) {
      setMessage({ type: 'error', text: 'Debe ingresar una contraseña o PIN para el nuevo Supervisor.' });
      return;
    }

    setIsProcessing(true);
    setMessage(null);
    try {
      const assignedIds = Array.from(new Set(supAgenciesIds));
      if (editingSupervisor) {
        const payload: any = {
          usuario: cleanUser,
          nombre_cajero: supNombre.trim() || cleanUser,
          rol: 'supervisor_taquilla',
          activo: supActivo,
          agencia_id: assignedIds[0] ?? null,
          agencias_asignadas: assignedIds,
        };
        if (supClave.trim()) {
          payload.clave = supClave.trim();
        }
        const { error } = await supabase
          .from('taquilla_usuarios')
          .update(payload)
          .eq('id', editingSupervisor.id)
          .eq('user_id', effectiveUserId);
        if (error) throw error;
      } else {
        const payload: any = {
          user_id: effectiveUserId,
          usuario: cleanUser,
          clave: supClave.trim(),
          nombre_cajero: supNombre.trim() || cleanUser,
          rol: 'supervisor_taquilla',
          activo: supActivo,
          agencia_id: assignedIds[0] ?? null,
          agencias_asignadas: assignedIds,
        };
        const { error } = await supabase.from('taquilla_usuarios').insert(payload);
        if (error) throw error;
      }

      // Activar automáticamente Cuadre Diario en las taquillas seleccionadas si el check está marcado
      if (supAutoEnableCuadre && assignedIds.length > 0) {
        await supabase
          .from('agencias')
          .update({ cuadre_diario_activo: true })
          .eq('user_id', effectiveUserId)
          .in('id', assignedIds);
      }

      confetti({ particleCount: 40, spread: 60 });
      setMessage({
        type: 'success',
        text: editingSupervisor
          ? `Supervisor '${cleanUser}' actualizado (${assignedIds.length} taquilla${assignedIds.length === 1 ? '' : 's'}).`
          : `Supervisor de Taquilla '${cleanUser}' creado${assignedIds.length > 0 ? ` con ${assignedIds.length} taquilla${assignedIds.length === 1 ? '' : 's'}` : ' (puedes asignarle taquillas ahora con el botón Asignar Agencias)'}.`,
      });
      setIsSupModalOpen(false);
      setEditingSupervisor(null);
      await loadData();
    } catch (err: any) {
      console.error('Error saving supervisor_taquilla:', err);
      setMessage({ type: 'error', text: err?.message || 'Error al guardar el Supervisor de Taquilla.' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Filtered agencies
  const filteredAgencies = useMemo(() => {
    if (!searchQuery.trim()) return agencies;
    const q = searchQuery.toLowerCase();
    return agencies.filter((a) => {
      return (
        a.nombre_agencia.toLowerCase().includes(q) ||
        (a.sistemas || '').toLowerCase().includes(q) ||
        (a.monedas || '').toLowerCase().includes(q) ||
        (a.usuario_taquilla || '').toLowerCase().includes(q) ||
        (a.cuentas_asignadas || '').toLowerCase().includes(q) ||
        (a.cuentas_asignadas || '')
          .split(',')
          .some((acc) => parseAccountDisplay(acc, bankAccounts, devices)?.shortTitle.toLowerCase().includes(q))
      );
    });
  }, [agencies, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header & Quota Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2.5 tracking-tight">
            <span className={UI_LOCK.headerIconWrap}>
              <Building2 className="w-5 h-5" />
            </span>
            Gestión de Agencias
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Administración completa de agencias taquilleras, comisiones, monedas, cuentas asignadas y credenciales de acceso POS.
          </p>
        </div>

        <div id="tour-agencias-actions" className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => loadData()}
            disabled={isLoading}
            className={UI_LOCK.buttonSecondary + ' text-xs'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>

          <button
            onClick={() => setIsBulkOpen(true)}
            disabled={isLimitReached}
            className={UI_LOCK.buttonSecondary + ' text-xs'}
            title="Carga masiva de agencias mediante Excel, CSV o texto copiado"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            Carga Masiva
          </button>

          <button
            onClick={() => handleOpenNewSupervisor()}
            className={UI_LOCK.buttonSecondary + ' text-xs'}
            title="Crear un Supervisor de Taquilla con usuario y clave propios para 1 o varias taquillas"
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Nuevo Supervisor
          </button>

          <button
            onClick={handleOpenNew}
            disabled={isLimitReached}
            className={UI_LOCK.buttonPrimary + ' text-xs'}
          >
            <Plus className="w-4 h-4" />
            Nueva Agencia
          </button>
        </div>
      </div>

      {/* Pestañas Principales: Agencias vs Supervisores de Taquilla */}
      <div className="p-1.5 rounded-xl bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 shadow-xs flex flex-wrap items-center gap-1.5 w-fit">
        <button
          type="button"
          onClick={() => setActiveMainTab('agencias')}
          className={activeMainTab === 'agencias' ? UI_LOCK.tabActive : UI_LOCK.tabInactive}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Agencias ({agencies.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveMainTab('supervisores')}
          className={activeMainTab === 'supervisores' ? UI_LOCK.tabActive : UI_LOCK.tabInactive}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>Supervisores de Taquilla ({supervisoresTaquilla.length})</span>
        </button>
      </div>

      {/* Plan Quota Banner */}
      <div id="tour-agencias-quota" className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-50">
              Cuota de Agencias de tu Plan SaaS:{' '}
              <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-zinc-50">{agencies.length}</span> /{' '}
              <span className="font-mono tabular-nums">{agencyLimit}</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5">
              {isLimitReached && <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />}
              <span>
                {isLimitReached
                  ? 'Has utilizado el 100% del cupo de agencias disponible para tu suscripción actual.'
                  : `Tienes disponibilidad para registrar ${agencyLimit - agencies.length} agencia(s) adicional(es).`}
              </span>
            </p>
          </div>
        </div>

        <div className="w-full sm:w-48 bg-slate-100 dark:bg-zinc-800 rounded-full h-2 border border-slate-200/80 dark:border-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              isLimitReached ? 'bg-rose-600' : 'bg-indigo-600'
            }`}
            style={{ width: `${Math.min(100, (agencies.length / agencyLimit) * 100)}%` }}
          />
        </div>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-xl border flex items-center gap-3 text-xs sm:text-sm animate-fade-in ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400'
              : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-400'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {activeMainTab === 'agencias' ? (
      <>
      {/* Search Bar & View Mode Switcher */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
          <input
            type="text"
            placeholder="Buscar agencia por nombre, sistema, moneda, usuario POS..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-zinc-50 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600 transition-colors"
          />
        </div>

        {/* View Mode Toggle */}
        <div className="flex items-center gap-1 bg-white dark:bg-zinc-900/70 p-1 rounded-xl border border-slate-200/80 dark:border-white/10 shrink-0 self-end sm:self-auto shadow-xs">
          <button
            type="button"
            onClick={() => {
              setViewMode('linear');
              try { localStorage.setItem('cms_agencies_view_mode', 'linear'); } catch (_) {}
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'linear'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800'
            }`}
            title="Vista Tabla"
          >
            <List className="w-3.5 h-3.5" />
            <span>Tabla</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('cards');
              try { localStorage.setItem('cms_agencies_view_mode', 'cards'); } catch (_) {}
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'cards'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800'
            }`}
            title="Vista Tarjetas"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Tarjetas</span>
          </button>
        </div>
      </div>

      {/* Agencies Cards or Linear Table */}
      {isLoading ? (
        <div className="text-center py-14 bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs">
          <RefreshCw className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">Cargando agencias...</p>
        </div>
      ) : filteredAgencies.length === 0 ? (
        <div className="text-center py-14 bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs space-y-3">
          <Building2 className="w-10 h-10 text-slate-400 dark:text-zinc-500 mx-auto" strokeWidth={1.5} />
          <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-50">No se encontraron agencias</h4>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mx-auto">
            Registra tu primera agencia para comenzar a operar la plataforma multimoneda y taquilla web.
          </p>
          <button
            onClick={handleOpenNew}
            className={UI_LOCK.buttonPrimary + ' text-xs inline-flex'}
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar Agencia
          </button>
        </div>
      ) : viewMode === 'linear' ? (
        /* Tabla de Agencias */
        <div id="tour-agencias-table" className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-lg bg-slate-100 text-slate-600 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10">
                <Building2 className="w-4 h-4" />
              </span>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-zinc-50 uppercase tracking-wider">
                  Listado de Agencias ({filteredAgencies.length})
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  Resumen de configuración y accesos por agencia
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-mono tabular-nums text-[11px] font-semibold border border-slate-200/80 dark:border-white/10">
              {filteredAgencies.length} de {agencies.length} agencias
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse table-auto">
              <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-950/60 text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200/80 dark:border-white/10">
                <tr>
                  <th className="py-2.5 px-1.5 text-center w-9">#</th>
                  <th className="py-2.5 px-2">Agencia</th>
                  <th className="py-2.5 px-1.5 text-center">Com. / Part.</th>
                  <th className="py-2.5 px-2">Sistemas</th>
                  <th className="py-2.5 px-1.5 text-center">Mon.</th>
                  <th className="py-2.5 px-2">Cuentas / Bancos</th>
                  <th className="py-2.5 px-2">Acceso POS</th>
                  <th className="py-2.5 px-1.5 text-center w-24">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 font-mono tabular-nums">
                {filteredAgencies.map((ag) => {
                  const sisArr = ag.sistemas ? ag.sistemas.split(',').map((s) => s.trim()).filter(Boolean) : [];
                  const monArr = (ag.monedas ? ag.monedas.split(',').map((m) => m.trim().toUpperCase()).filter(Boolean) : [])
                    .filter((m) => activeMonNames.length === 0 || activeMonNames.includes(m));
                  const accArr =
                    ag.cuentas_asignadas && ag.cuentas_asignadas !== 'NINGUNA'
                      ? ag.cuentas_asignadas.split(',').map((c) => c.trim()).filter(Boolean)
                      : [];

                  return (
                    <tr key={ag.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors group">
                      {/* ID */}
                      <td className="py-2.5 px-2 text-center text-slate-500 dark:text-zinc-400 font-semibold font-mono text-[11px]">
                        #{ag.id}
                      </td>

                      {/* Agency Name */}
                      <td className="py-2.5 px-2 font-sans max-w-[140px]">
                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-slate-900 dark:text-zinc-50 text-xs leading-tight break-words">
                            {ag.nombre_agencia}
                          </span>
                          <div className="flex items-center gap-1 flex-wrap">
                            {ag.grupo_nombre && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 inline-flex items-center gap-1 font-mono font-medium" title={`Pertenece al Grupo ${ag.grupo_nombre}`}>
                                <Users className="w-2.5 h-2.5" />
                                {ag.grupo_nombre}
                              </span>
                            )}
                            {ag.cuadre_diario_activo && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 inline-flex items-center gap-1 font-semibold" title="Cuadre Diario y Caja Interna activos en Taquilla">
                                Cuadre Diario
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Comision / Participacion */}
                      <td className="py-2.5 px-2 text-center">
                        {(() => {
                          const combos = parseAgencySystemCombos(ag, activeSysNames, activeMonNames);
                          const hasCustom = combos.some(
                            (cb) =>
                              (cb.comision !== undefined && cb.comision !== null && (cb.comision as any) !== '') ||
                              (cb.participacion !== undefined && cb.participacion !== null && (cb.participacion as any) !== '')
                          );

                          if (!hasCustom) {
                            return (
                              <div className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px]">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-900 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-50 dark:border-white/10 font-semibold" title="Comisión General">
                                  {ag.comision}%
                                </span>
                                <span className="text-slate-400 dark:text-zinc-600">/</span>
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-900 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-50 dark:border-white/10 font-semibold" title="Participación de Agencia">
                                  {ag.participacion_ag}%
                                </span>
                              </div>
                            );
                          }

                          return (
                            <div className="flex flex-col items-center gap-1 font-mono tabular-nums text-[10px]">
                              {combos.map((combo) => {
                                const effCom = combo.comision !== undefined && combo.comision !== null ? combo.comision : ag.comision;
                                const effPart = combo.participacion !== undefined && combo.participacion !== null ? combo.participacion : ag.participacion_ag;

                                return (
                                  <div
                                    key={`${combo.sistema}_${combo.moneda}`}
                                    className="inline-flex items-center gap-1 whitespace-nowrap bg-slate-50 dark:bg-zinc-800/80 px-1.5 py-0.5 rounded border border-slate-200/80 dark:border-white/10"
                                    title={`${combo.sistema} (${combo.moneda}): Comisión ${effCom}% / Participación ${effPart}%`}
                                  >
                                    <span className="text-slate-600 dark:text-zinc-400 font-sans font-semibold text-[10px]">
                                      {combo.sistema} <span className="text-[9px] text-slate-400 dark:text-zinc-500">({combo.moneda})</span>:
                                    </span>
                                    <span className="text-slate-900 dark:text-zinc-50 font-bold" title={`Comisión en ${combo.sistema} ${combo.moneda}`}>
                                      {effCom}%
                                    </span>
                                    <span className="text-slate-400 dark:text-zinc-600">/</span>
                                    <span className="text-slate-900 dark:text-zinc-50 font-bold" title={`Participación en ${combo.sistema} ${combo.moneda}`}>
                                      {effPart}%
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Sistemas */}
                      <td className="py-2.5 px-2.5 font-sans">
                        <div className="flex flex-wrap gap-1 items-center">
                          {parseAgencySystemCombos(ag, activeSysNames, activeMonNames).map((combo) => (
                            <span
                              key={`${combo.sistema}_${combo.moneda}`}
                              title={combo.codigo ? `Equivalencia en ${combo.sistema} (${combo.moneda}): ${combo.codigo}` : `Sistema ${combo.sistema} (${combo.moneda})`}
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-50 dark:bg-zinc-800/80 text-slate-800 dark:text-zinc-100 border border-slate-200/80 dark:border-white/10 inline-flex items-center gap-1"
                            >
                              <Monitor className="w-3 h-3 text-slate-400 dark:text-zinc-400 shrink-0" />
                              <span>{combo.sistema}</span>
                              <span className="text-[9px] font-mono px-1 rounded bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10">
                                {combo.moneda}
                              </span>
                              {combo.codigo && (
                                <span className="text-[9px] font-mono text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-1 rounded border border-indigo-200/80 dark:border-indigo-500/30 max-w-[90px] truncate">
                                  {combo.codigo}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* Monedas */}
                      <td className="py-2.5 px-2 text-center font-sans">
                        <div className="flex flex-wrap gap-1 justify-center items-center">
                          {monArr.map((m) => (
                            <span
                              key={m}
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10 inline-flex items-center gap-1"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* Cuentas Bancarias / Dispositivos (Compacto sin scroll horizontal) */}
                      <td className="py-2.5 px-2 font-sans max-w-[160px]">
                        {accArr.length > 0 ? (
                          (() => {
                            const parsedFirst = parseAccountDisplay(accArr[0], bankAccounts, devices);
                            const remaining = accArr
                              .slice(1)
                              .map((a) => parseAccountDisplay(a, bankAccounts, devices)?.shortTitle || a);
                            const fullTooltip = accArr
                              .map((a) => {
                                const p = parseAccountDisplay(a, bankAccounts, devices);
                                return p ? p.tooltip : a;
                              })
                              .join('\n');

                            return (
                              <div className="flex flex-col gap-0.5 min-w-0" title={fullTooltip}>
                                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 dark:text-zinc-100 min-w-0">
                                  {parsedFirst?.isPos ? (
                                    <Smartphone className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                  ) : (
                                    <CreditCard className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                  )}
                                  <span className="truncate font-semibold">
                                    {parsedFirst?.shortTitle || accArr[0]}
                                  </span>
                                </div>
                                {accArr.length > 1 && (
                                  <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono truncate">
                                    +{accArr.length - 1} más ({remaining.join(', ')})
                                  </span>
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500 italic">Ningún método</span>
                        )}
                      </td>

                      {/* Acceso POS (Maestro + Sub-usuarios) */}
                      <td className="py-2.5 px-2 font-sans max-w-[145px]">
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-1 text-[11px] min-w-0">
                            <Key className="w-3 h-3 text-slate-400 dark:text-zinc-400 shrink-0" />
                            <span className="font-bold text-slate-900 dark:text-zinc-50 font-mono truncate">{ag.usuario_taquilla || 'N/A'}</span>
                            <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono shrink-0">({ag.clave_taquilla || '****'})</span>
                          </div>
                          {(() => {
                            const agUsers = taquillaUsers.filter((u) =>
                              parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id ?? undefined).includes(ag.id)
                            );
                            const cajerosCount = agUsers.filter((u) => u.rol === 'cajero').length;
                            const supervisoresCount = agUsers.filter(
                              (u) => u.rol === 'supervisor' || u.rol === 'supervisor_taquilla'
                            ).length;
                            return (
                              <button
                                type="button"
                                onClick={() => setTerminalUsersModalAgency(ag)}
                                className="inline-flex items-center gap-1 text-[10px] text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 font-semibold cursor-pointer hover:underline truncate"
                                title="Ver y gestionar cajeros y supervisores"
                              >
                                <Users className="w-3 h-3 shrink-0" />
                                {agUsers.length === 0 ? (
                                  <span className="truncate">+ Usuarios</span>
                                ) : (
                                  <span className="truncate">{agUsers.length} usr ({cajerosCount} caj, {supervisoresCount} sup)</span>
                                )}
                              </button>
                            );
                          })()}
                        </div>
                      </td>

                      {/* Acciones */}
                      <td className="py-2.5 px-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => setTerminalUsersModalAgency(ag)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-300 transition-all cursor-pointer border border-slate-200/80 dark:border-white/10"
                            title="Gestionar Cajeros y Supervisores POS"
                          >
                            <Users className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(ag)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-indigo-600 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-indigo-400 transition-all cursor-pointer border border-slate-200/80 dark:border-white/10"
                            title="Editar Agencia"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteModalAgency(ag)}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 dark:text-rose-400 transition-all cursor-pointer border border-rose-200/80 dark:border-rose-500/20"
                            title="Eliminar Agencia"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Vista Tarjetas (Grid) */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAgencies.map((ag) => {
            const sisArr = ag.sistemas ? ag.sistemas.split(',').map((s) => s.trim()) : [];
            const monArr = (ag.monedas ? ag.monedas.split(',').map((m) => m.trim().toUpperCase()) : [])
              .filter((m) => activeMonNames.length === 0 || activeMonNames.includes(m));
            const accArr =
              ag.cuentas_asignadas && ag.cuentas_asignadas !== 'NINGUNA'
                ? ag.cuentas_asignadas.split(',').map((c) => c.trim())
                : [];

            return (
              <div
                key={ag.id}
                className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 rounded-xl p-5 sm:p-6 transition-all shadow-xs space-y-4"
              >
                {/* Header Card */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 text-[10px] font-mono font-semibold border border-slate-200/80 dark:border-white/10">
                        #{ag.id}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-zinc-50">{ag.nombre_agencia}</h3>
                      {ag.grupo_nombre && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 font-mono font-medium inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {ag.grupo_nombre}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 flex flex-wrap items-center gap-2 font-mono tabular-nums">
                      {(() => {
                        const combos = parseAgencySystemCombos(ag, activeSysNames, activeMonNames);
                        const hasCustom = combos.some(
                          (cb) =>
                            (cb.comision !== undefined && cb.comision !== null && (cb.comision as any) !== '') ||
                            (cb.participacion !== undefined && cb.participacion !== null && (cb.participacion as any) !== '')
                        );

                        if (hasCustom) {
                          return (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-slate-500 dark:text-zinc-400 font-sans text-xs">Condiciones:</span>
                              {combos.map((combo) => {
                                const effCom = combo.comision !== undefined && combo.comision !== null ? combo.comision : ag.comision;
                                const effPart = combo.participacion !== undefined && combo.participacion !== null ? combo.participacion : ag.participacion_ag;

                                return (
                                  <span
                                    key={`${combo.sistema}_${combo.moneda}`}
                                    className="inline-flex items-center gap-1 bg-slate-50 dark:bg-zinc-800/80 px-2 py-0.5 rounded border border-slate-200/80 dark:border-white/10 text-[10px]"
                                    title={`${combo.sistema} (${combo.moneda}): Comisión ${effCom}% / Participación ${effPart}%`}
                                  >
                                    <strong className="text-slate-700 dark:text-zinc-300 font-sans">{combo.sistema} <span className="text-[9px] text-slate-400 dark:text-zinc-500">({combo.moneda})</span>:</strong>
                                    <span className="text-slate-900 dark:text-zinc-50 font-bold">{effCom}%</span>
                                    <span className="text-slate-400 dark:text-zinc-600">/</span>
                                    <span className="text-slate-900 dark:text-zinc-50 font-bold">{effPart}%</span>
                                  </span>
                                );
                              })}
                            </div>
                          );
                        }

                        return (
                          <>
                            <span>Comisión: <strong className="text-slate-900 dark:text-zinc-50">{ag.comision}%</strong></span>
                            <span>• Part. Ag: <strong className="text-slate-900 dark:text-zinc-50">{ag.participacion_ag}%</strong></span>
                          </>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenEdit(ag)}
                      className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-indigo-600 dark:text-indigo-400 transition-all cursor-pointer border border-slate-200/80 dark:border-white/10"
                      title="Editar Agencia"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => setDeleteModalAgency(ag)}
                      className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-all cursor-pointer border border-rose-200/80 dark:border-rose-500/20"
                      title="Eliminar Agencia"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Systems & Currencies Chips */}
                <div className="space-y-2 text-xs">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 block">Sistemas y Monedas:</span>
                    <div className="flex flex-wrap gap-1.5 items-center">
                      {parseAgencySystemCombos(ag, activeSysNames, activeMonNames).map((combo) => (
                        <span
                          key={`${combo.sistema}_${combo.moneda}`}
                          title={combo.codigo ? `Equivalencia en ${combo.sistema} (${combo.moneda}): ${combo.codigo}` : `Sistema ${combo.sistema} (${combo.moneda})`}
                          className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-zinc-800/80 text-slate-800 dark:text-zinc-200 text-[10px] font-semibold border border-slate-200/80 dark:border-white/10 inline-flex items-center gap-1.5"
                        >
                          <Monitor className="w-3 h-3 text-slate-400 dark:text-zinc-400" />
                          <span>{combo.sistema}</span>
                          <span className="text-[9px] font-mono px-1 rounded bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10">
                            {combo.moneda}
                          </span>
                          {combo.codigo && (
                            <span className="text-[9px] font-mono text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 rounded border border-indigo-200/80 dark:border-indigo-500/30">
                              {combo.codigo}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Assigned Accounts & POS (Ultra Compacto) */}
                <div className="text-xs space-y-1">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 block">
                    Cuentas Bancarias y Dispositivos de Cobro ({accArr.length}):
                  </span>
                  {accArr.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {accArr.map((acc) => {
                        const parsed = parseAccountDisplay(acc, bankAccounts, devices);
                        return (
                          <span
                            key={acc}
                            title={parsed?.tooltip || acc}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-zinc-800/80 text-slate-800 dark:text-zinc-200 text-xs font-semibold border border-slate-200/80 dark:border-white/10"
                          >
                            {parsed?.isPos ? (
                              <Smartphone className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            ) : (
                              <CreditCard className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            )}
                            <span>{parsed?.shortTitle || acc}</span>
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 italic">Ningún método asignado</span>
                  )}
                </div>

                {/* Credentials Banner */}
                <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <div className="flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
                    <span>
                      Acceso POS: <strong className="text-slate-900 dark:text-zinc-50 font-mono">{ag.usuario_taquilla || 'N/A'}</strong> (PIN: <strong className="text-slate-900 dark:text-zinc-50 font-mono">{ag.clave_taquilla || '****'}</strong>)
                    </span>
                  </div>

                  {(() => {
                    const agUsers = taquillaUsers.filter((u) => u.agencia_id === ag.id);
                    return (
                      <button
                        type="button"
                        onClick={() => setTerminalUsersModalAgency(ag)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/20 text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                      >
                        <Users className="w-3 h-3" />
                        <span>{agUsers.length} Usuarios POS</span>
                      </button>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}
      </>
      ) : (
        /* =========================================================================
           PESTAÑA DEDICADA: SUPERVISORES DE TAQUILLA (ESTILO GRUPOS)
           ========================================================================= */
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
              <input
                type="text"
                placeholder="Buscar supervisor por nombre, usuario o taquilla asignada..."
                value={supSearchQuery}
                onChange={(e) => setSupSearchQuery(e.target.value)}
                className="w-full bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-zinc-50 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600 transition-colors"
              />
            </div>

            <button
              type="button"
              onClick={() => handleOpenNewSupervisor()}
              className={UI_LOCK.buttonPrimary + ' text-xs shrink-0 w-full sm:w-auto'}
            >
              <Plus className="w-4 h-4" />
              Nuevo Supervisor de Taquilla
            </button>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl overflow-hidden shadow-xs">
            <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30">
                  <UserCheck className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-zinc-50 uppercase tracking-wider">
                    Supervisores de Taquilla / Ventas ({filteredSupervisores.length})
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                    Usuarios independientes con contraseña propia para supervisar 1 o varias taquillas (juntas o por separado) con Cuadre Diario y Contador de Billetes.
                  </p>
                </div>
              </div>
            </div>

            {filteredSupervisores.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-3">
                <UserCheck className="w-9 h-9 mx-auto text-slate-400 dark:text-zinc-500" strokeWidth={1.5} />
                <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-50">
                  No hay Supervisores de Taquilla registrados
                </h4>
                <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
                  Crea un Supervisor con su propio usuario y contraseña y asígnale una o varias taquillas para gestionar ventas diarias, conteo de transacciones, billetes y caja interna.
                </p>
                <button
                  type="button"
                  onClick={() => handleOpenNewSupervisor()}
                  className={UI_LOCK.buttonPrimary + ' text-xs inline-flex'}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Crear Primer Supervisor
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 text-slate-500 dark:text-zinc-400 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200/80 dark:border-white/10">
                    <tr>
                      <th className="py-3 px-4">Supervisor / Nombre</th>
                      <th className="py-3 px-4">Usuario Propio</th>
                      <th className="py-3 px-4">Clave / PIN</th>
                      <th className="py-3 px-4">Taquillas Asignadas</th>
                      <th className="py-3 px-3 text-center">Estado</th>
                      <th className="py-3 px-4 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {filteredSupervisores.map((sup) => {
                      const assignedIds = parseAssignedAgenciesList(sup.agencias_asignadas, sup.agencia_id ?? undefined);
                      const assignedAgs = assignedIds
                        .map((id) => agencies.find((a) => a.id === id))
                        .filter(Boolean) as Agency[];
                      const supIdStr = String(sup.id);
                      const isRevealed = revealedSupIds.includes(supIdStr);

                      return (
                        <tr key={supIdStr} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900 dark:text-zinc-50">
                              {sup.nombre_cajero || sup.usuario}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400">
                              Rol: Supervisor de Taquilla / Ventas
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            @{sup.usuario}
                          </td>
                          <td className="py-3 px-3 font-mono">
                            <div className="inline-flex items-center gap-2">
                              <span className="text-slate-700 dark:text-zinc-300">
                                {isRevealed ? sup.clave || '—' : '••••••'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedSupIds((prev) =>
                                    prev.includes(supIdStr) ? prev.filter((id) => id !== supIdStr) : [...prev, supIdStr]
                                  )
                                }
                                className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                {isRevealed ? 'Ocultar' : 'Ver'}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {assignedAgs.length === 0 ? (
                                <span className="text-slate-400 italic text-[11px]">Sin taquillas asignadas</span>
                              ) : (
                                assignedAgs.map((ag) => (
                                  <span
                                    key={ag.id}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                      ag.cuadre_diario_activo
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                                        : 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10'
                                    }`}
                                    title={ag.cuadre_diario_activo ? 'Cuadre Diario Activo' : 'Cuadre Diario Inactivo'}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        ag.cuadre_diario_activo ? 'bg-emerald-500' : 'bg-slate-400'
                                      }`}
                                    />
                                    {ag.nombre_agencia}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                sup.activo !== false
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                                  : 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30'
                              }`}
                            >
                              {sup.activo !== false ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                              <button
                                type="button"
                                onClick={() => handleOpenAssignAgenciesModal(sup)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 text-[11px] font-semibold cursor-pointer"
                                title="Asignar o quitar taquillas a este supervisor"
                              >
                                <Building2 className="w-3.5 h-3.5" />
                                <span>Asignar Agencias</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditSupervisor(sup)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-indigo-600 dark:bg-zinc-800 dark:hover:bg-indigo-500/15 dark:text-indigo-400 border border-slate-200/80 dark:border-white/10 cursor-pointer"
                                title="Editar Supervisor"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTaquillaUser(sup)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 dark:bg-zinc-800 dark:hover:bg-rose-500/15 dark:text-zinc-400 dark:hover:text-rose-400 border border-slate-200/80 dark:border-white/10 cursor-pointer"
                                title="Eliminar Supervisor"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          NEW & EDIT MODAL
      ========================================================================= */}
      {/* =========================================================================
          NEW & EDIT MODAL (REDISEÑADO CON TAMAÑO AMPLIADO Y ACTIVACIÓN POR MONEDA)
      ========================================================================= */}
      <ModalDrawer
        isOpen={Boolean(isNewModalOpen || editModalAgency)}
        onClose={() => {
          setIsNewModalOpen(false);
          setEditModalAgency(null);
        }}
        title={editModalAgency ? `Editar Agencia: ${editModalAgency.nombre_agencia}` : 'Registrar Nueva Agencia'}
        subtitle="Configuración de sistemas, monedas, comisiones y credenciales de taquilla POS"
        icon={<Building2 className="w-4 h-4" />}
        size="xl"
      >
        <form onSubmit={handleSaveAgency} className="space-y-5">
          {/* Nombre de la Agencia */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Nombre de la Agencia *</label>
            <input
              type="text"
              required
              placeholder="Ej: AGENCIA CENTRO 01"
              value={formNombre}
              onChange={(e) => handleNameChange(e.target.value)}
              className={UI_LOCK.input + ' font-semibold'}
            />
          </div>

          {/* Grupo / Intermediario Asignado */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Grupo / Intermediario Asignado:</span>
              </span>
              <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-normal">
                (Sub-Comercializador de red)
              </span>
            </label>
            <select
              value={formGrupoId ? String(formGrupoId) : ''}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  setFormGrupoId(null);
                  setFormGrupoNombre('');
                } else {
                  const selG = groups.find((g) => String(g.id) === val);
                  setFormGrupoId(selG ? selG.id : null);
                  setFormGrupoNombre(selG ? selG.nombre_grupo : '');
                }
              }}
              className={UI_LOCK.select}
            >
              <option value="">
                Ninguno (Agencia Directa de la Comercializadora)
              </option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre_grupo} {g.codigo ? `[#${g.codigo}]` : ''} {g.responsable ? `— (${g.responsable})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Sistemas & Monedas Matrix Selector */}
          <div className="space-y-3 p-4 bg-slate-50 dark:bg-zinc-900/70 rounded-xl border border-slate-200/80 dark:border-white/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-white/10">
              <div>
                <label className="text-xs font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Sistemas y Monedas Permitidos</span>
                </label>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Activa los sistemas y selecciona en qué moneda(s) opera cada uno para esta agencia.
                </p>
              </div>

              {/* Botones de acción rápida por moneda */}
              <div className="flex flex-wrap items-center gap-1.5">
                {currencies.map((m) => {
                  const monCode = (m.nombre_moneda || '').trim().toUpperCase();
                  if (!monCode) return null;
                  const allActive =
                    systems.length > 0 &&
                    systems.every((s) => (formSistemaMonedas[s.nombre_sistema] || []).includes(monCode));

                  return (
                    <button
                      key={monCode}
                      type="button"
                      onClick={() => toggleAllSystemsCurrency(monCode, !allActive)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold font-mono transition-all border cursor-pointer inline-flex items-center gap-1 ${
                        allActive
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border-slate-200/80 dark:border-white/10 hover:text-slate-900 dark:hover:text-zinc-100'
                      }`}
                      title={`Activar o desactivar ${monCode} en todos los sistemas`}
                    >
                      {allActive && <Check className="w-3 h-3" />}
                      {allActive ? `Todos en ${monCode}` : `+ ${monCode} a todos`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
              {systems.map((s) => {
                const sysName = s.nombre_sistema;
                const activeMons = formSistemaMonedas[sysName] || [];
                const isSystemActive = activeMons.length > 0;

                return (
                  <div
                    key={s.id}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                      isSystemActive
                        ? 'bg-white dark:bg-zinc-900 border-indigo-300 dark:border-indigo-500/40 shadow-xs'
                        : 'bg-slate-100/70 dark:bg-zinc-950/60 border-slate-200/80 dark:border-white/10 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isSystemActive}
                        onChange={(e) => {
                          if (e.target.checked) {
                            const defaultMons = formMonedas.length > 0
                              ? [...formMonedas]
                              : (currencies.length > 0 ? [currencies[0].nombre_moneda] : ['USD']);
                            setFormSistemaMonedas((prev) => {
                              const next = { ...prev, [sysName]: defaultMons };
                              const nextActiveSystems = Object.keys(next).filter((k) => next[k]?.length > 0);
                              const nextActiveCurrencies = Array.from(new Set(Object.values(next).flat().filter(Boolean)));
                              setFormSistemas(nextActiveSystems);
                              setFormMonedas(nextActiveCurrencies);
                              return next;
                            });
                          } else {
                            setFormSistemaMonedas((prev) => {
                              const next = { ...prev, [sysName]: [] };
                              const nextActiveSystems = Object.keys(next).filter((k) => next[k]?.length > 0);
                              const nextActiveCurrencies = Array.from(new Set(Object.values(next).flat().filter(Boolean)));
                              setFormSistemas(nextActiveSystems);
                              setFormMonedas(nextActiveCurrencies);
                              return next;
                            });
                          }
                        }}
                        className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
                      />
                      <span className="font-semibold text-xs text-slate-900 dark:text-zinc-50 truncate inline-flex items-center gap-1.5">
                        <Monitor className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400 shrink-0" />
                        {sysName}
                      </span>
                    </label>

                    {/* Píldoras de monedas para este sistema */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {currencies.map((m) => {
                        const monCode = (m.nombre_moneda || '').trim().toUpperCase();
                        if (!monCode) return null;
                        const isChecked = activeMons.includes(monCode);

                        return (
                          <button
                            key={monCode}
                            type="button"
                            onClick={() => toggleSystemCurrency(sysName, monCode)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold font-mono transition-all border cursor-pointer inline-flex items-center gap-1 ${
                              isChecked
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-slate-50 dark:bg-zinc-950 text-slate-500 dark:text-zinc-400 border-slate-200/80 dark:border-white/10 hover:text-slate-900 dark:hover:text-zinc-100'
                            }`}
                            title={`Activar/desactivar ${sysName} en ${monCode}`}
                          >
                            {isChecked && <Check className="w-2.5 h-2.5" />}
                            {monCode}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Equivalencias por Sistema y Moneda (Comisión y Mapeo) */}
          {activeCombinations.length > 0 && (
            <div className="space-y-3 p-4 bg-slate-50 dark:bg-zinc-900/70 rounded-xl border border-slate-200/80 dark:border-white/10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2 border-b border-slate-200/80 dark:border-white/10">
                <label className="text-xs font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Condiciones y Equivalencias por Sistema y Moneda ({activeCombinations.length})</span>
                </label>
                <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-normal">
                  Configura el código/ID y comisión particular de cada proveedor en su moneda
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                Personaliza la <strong>Comisión %</strong> y el <strong>código/ID en reporte</strong> para cada sistema y moneda. Si la comisión se deja vacía, se aplicará la <strong>Comisión % General</strong> ({formComision || 0}%).
              </p>

              <div className="space-y-3 pt-1">
                {activeCombinations.map(({ sistema: sysName, moneda: monCode, key: comboKey }) => {
                  const currentItem = formCondicionesSistemas[comboKey] || formCondicionesSistemas[sysName] || {};
                  const currentCodigo = currentItem?.codigo || '';
                  const currentComision =
                    currentItem?.comision !== undefined && currentItem?.comision !== null
                      ? String(currentItem.comision)
                      : '';
                  const currentParticipacion =
                    currentItem?.participacion !== undefined && currentItem?.participacion !== null
                      ? String(currentItem.participacion)
                      : '';

                  return (
                    <div
                      key={comboKey}
                      className="bg-white dark:bg-zinc-950/70 p-3.5 sm:p-4 rounded-xl border border-slate-200/80 dark:border-white/10 space-y-3 shadow-xs transition-all"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-zinc-50 text-xs sm:text-sm inline-flex items-center gap-1.5">
                            <Monitor className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
                            <span>{sysName}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10">
                            {monCode}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono tabular-nums">
                          Comisión efectiva: <strong className="text-slate-900 dark:text-zinc-50">{currentComision !== '' ? `${currentComision}%` : `${formComision || 0}% (General)`}</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 block">
                            ID / Usuario en Reporte ({sysName} {monCode})
                          </label>
                          <input
                            type="text"
                            placeholder={
                              sysName.toUpperCase().includes('GATO')
                                ? 'Ej: chucho@banklot.net o 502'
                                : sysName.toUpperCase().includes('BET')
                                ? 'Ej: MAXIMA CDA 02 T2'
                                : sysName.toUpperCase().includes('KENO')
                                ? 'Ej: MAXIMA CDA 02 T2 (5024)'
                                : `Ej: ID / Código en ${monCode}`
                            }
                            value={currentCodigo}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormCondicionesSistemas((prev) => ({
                                ...prev,
                                [comboKey]: {
                                  ...(prev[comboKey] || prev[sysName] || {}),
                                  codigo: val,
                                  sistema: sysName,
                                  moneda: monCode,
                                },
                              }));
                            }}
                            className={UI_LOCK.input + ' font-mono'}
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 block">
                            Comisión % para {sysName} {monCode}
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            placeholder={`General (${formComision || 0}%)`}
                            value={currentComision}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormCondicionesSistemas((prev) => {
                                const next = { ...prev };
                                const currentEntry = next[comboKey] || next[sysName] || {};
                                if (val === '') {
                                  const { comision, ...rest } = currentEntry;
                                  next[comboKey] = { ...rest, sistema: sysName, moneda: monCode };
                                } else {
                                  next[comboKey] = {
                                    ...currentEntry,
                                    comision: Number(val),
                                    sistema: sysName,
                                    moneda: monCode,
                                  };
                                }
                                return next;
                              });
                            }}
                            className={UI_LOCK.input + ' font-mono tabular-nums'}
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 block">
                            Participación Agencia % ({sysName} {monCode})
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            placeholder={`General (${formParticipacion || 0}%)`}
                            value={currentParticipacion}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormCondicionesSistemas((prev) => {
                                const next = { ...prev };
                                const currentEntry = next[comboKey] || next[sysName] || {};
                                if (val === '') {
                                  const { participacion, ...rest } = currentEntry;
                                  next[comboKey] = { ...rest, sistema: sysName, moneda: monCode };
                                } else {
                                  next[comboKey] = {
                                    ...currentEntry,
                                    participacion: Number(val),
                                    sistema: sysName,
                                    moneda: monCode,
                                  };
                                }
                                return next;
                              });
                            }}
                            className={UI_LOCK.input + ' font-mono tabular-nums'}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Commission and Participation (General) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Comisión % (General)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={formComision}
                onChange={(e) => setFormComision(e.target.value)}
                className={UI_LOCK.input + ' font-mono tabular-nums'}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Participación Agencia %</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={formParticipacion}
                onChange={(e) => setFormParticipacion(e.target.value)}
                className={UI_LOCK.input + ' font-mono tabular-nums'}
              />
            </div>
          </div>

          {/* Accounts & Devices Assignment */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
              Dispositivos de Cobro y Cuentas Bancarias Asignadas
            </label>
            <div className="p-3 bg-slate-50 dark:bg-zinc-900/70 rounded-xl border border-slate-200/80 dark:border-white/10 max-h-48 overflow-y-auto space-y-1.5">
              {accountOptions.length === 0 ? (
                <span className="text-xs text-slate-400 dark:text-zinc-500 italic">No hay cuentas ni dispositivos registrados.</span>
              ) : (
                accountOptions.map((opt) => {
                  const parsed = parseAccountDisplay(opt, bankAccounts, devices);
                  const optId = opt.match(/^(\d+)\s*-\s*/)?.[1];
                  const isChecked = formCuentasAsignadas.some((item) => {
                    const itemId = item.match(/^(\d+)\s*-\s*/)?.[1];
                    return optId && itemId ? optId === itemId : item.trim() === opt.trim();
                  });

                  return (
                    <label
                      key={opt}
                      title={parsed?.tooltip || opt}
                      className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer p-1.5 rounded-lg hover:bg-white dark:hover:bg-zinc-800/60 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            const withoutSame = formCuentasAsignadas.filter((item) => {
                              const itemId = item.match(/^(\d+)\s*-\s*/)?.[1];
                              return optId && itemId ? optId !== itemId : item.trim() !== opt.trim();
                            });
                            setFormCuentasAsignadas([...withoutSame, opt]);
                          } else {
                            setFormCuentasAsignadas(
                              formCuentasAsignadas.filter((item) => {
                                const itemId = item.match(/^(\d+)\s*-\s*/)?.[1];
                                return optId && itemId ? optId !== itemId : item.trim() !== opt.trim();
                              })
                            );
                          }
                        }}
                        className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
                      />
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        {parsed?.isPos ? (
                          <Smartphone className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        ) : (
                          <CreditCard className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        )}
                        <span className="font-semibold text-slate-900 dark:text-zinc-50 text-xs">
                          {parsed?.shortTitle || opt}
                        </span>
                        {parsed?.titular && (
                          <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                            — {parsed.titular}
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Cuadre Diario, Conteo de Transacciones y Caja Interna (Solo Taquilla) */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 space-y-3">
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={formCuadreActivo}
                onChange={(e) => setFormCuadreActivo(e.target.checked)}
                className="mt-0.5 rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-zinc-50">
                  Activar Cuadre Diario, Conteo de Transacciones y Caja Interna
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  Habilita en esta taquilla la carga diaria de ventas, conteo de transacciones por tipo, gastos, premios, contador de billetes y caja interna (100% aislado del cierre semanal del CMS).
                </p>
              </div>
            </label>

            {formCuadreActivo && (
              <div className="p-4 rounded-xl bg-white dark:bg-zinc-950/60 border border-indigo-200/70 dark:border-indigo-500/25 space-y-4">
                {/* Tipos de transacción */}
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 block">
                    Tipos de Transacción Habilitados para Conteo
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {ALL_CUADRE_TX_TYPES.map((tx) => {
                      const active = formCuadreTxTypes.includes(tx.id);
                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => {
                            setFormCuadreTxTypes((prev) =>
                              prev.includes(tx.id)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== tx.id)
                                  : prev
                                : [...prev, tx.id]
                            );
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border-slate-200/80 dark:border-white/10'
                          }`}
                        >
                          {tx.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Fondos iniciales y denominaciones por moneda asignada */}
                {(() => {
                  const activeMons = Array.from(
                    new Set(Object.values(formSistemaMonedas).flat().filter(Boolean))
                  );
                  if (activeMons.length === 0) return null;
                  return (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 block">
                          Fondo Base de Caja Interna (por Moneda)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {activeMons.map((mon) => {
                            const mKey = mon.toUpperCase();
                            return (
                              <div key={mKey} className="space-y-1">
                                <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 font-mono">
                                  Fondo Inicial {mKey}
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder="0.00"
                                  value={formCuadreFondos[mKey] ?? ''}
                                  onChange={(e) =>
                                    setFormCuadreFondos((prev) => ({ ...prev, [mKey]: e.target.value }))
                                  }
                                  className={UI_LOCK.input + ' font-mono tabular-nums text-xs'}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300 block">
                          Denominaciones del Contador de Billetes (separadas por coma)
                        </span>
                        <div className="space-y-2">
                          {activeMons.map((mon) => {
                            const mKey = mon.toUpperCase();
                            const fallbackStr = (DEFAULT_BILL_DENOMS[mKey] || [100, 50, 20, 10, 5, 1]).join(', ');
                            return (
                              <div key={mKey} className="space-y-1">
                                <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 font-mono">
                                  Billetes {mKey}
                                </label>
                                <input
                                  type="text"
                                  placeholder={fallbackStr}
                                  value={formCuadreDenoms[mKey] ?? fallbackStr}
                                  onChange={(e) =>
                                    setFormCuadreDenoms((prev) => ({ ...prev, [mKey]: e.target.value }))
                                  }
                                  className={UI_LOCK.input + ' font-mono text-xs'}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Supervisores asignados a esta agencia + acceso rápido */}
                {editModalAgency && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-slate-800 dark:text-zinc-100 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Supervisores de Taquilla con usuario propio asignados:</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const agId = editModalAgency.id;
                          setEditModalAgency(null);
                          setActiveMainTab('supervisores');
                          handleOpenNewSupervisor(agId);
                        }}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        + Crear Supervisor propio
                      </button>
                    </div>
                    {(() => {
                      const assignedSups = supervisoresTaquilla.filter((s) =>
                        parseAssignedAgenciesList(s.agencias_asignadas, s.agencia_id ?? undefined).includes(editModalAgency.id)
                      );
                      const unassignedSups = supervisoresTaquilla.filter(
                        (s) => !parseAssignedAgenciesList(s.agencias_asignadas, s.agencia_id ?? undefined).includes(editModalAgency.id)
                      );
                      return (
                        <div className="space-y-2">
                          {assignedSups.length === 0 ? (
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                              Aún no hay un Supervisor asignado a esta taquilla.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {assignedSups.map((s) => (
                                <span
                                  key={String(s.id)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 text-[11px] font-semibold"
                                >
                                  <span>{s.nombre_cajero || s.usuario}</span>
                                  <span className="font-mono text-[10px] opacity-80">@{s.usuario}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAgencyOnSupervisor(s, editModalAgency.id, false)}
                                    className="ml-0.5 text-emerald-700 hover:text-rose-600 dark:text-emerald-300 dark:hover:text-rose-400 cursor-pointer font-bold"
                                    title="Quitar esta taquilla del supervisor"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}

                          {unassignedSups.length > 0 && (
                            <div className="flex items-center gap-2 pt-1">
                              <select
                                value={selectedExistingSupToLink}
                                onChange={(e) => setSelectedExistingSupToLink(e.target.value)}
                                className="flex-1 bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-50"
                              >
                                <option value="">Asignar un Supervisor ya creado...</option>
                                {unassignedSups.map((s) => (
                                  <option key={String(s.id)} value={String(s.id)}>
                                    {s.nombre_cajero || s.usuario} (@{s.usuario})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!selectedExistingSupToLink || isProcessing}
                                onClick={() => {
                                  const found = unassignedSups.find((s) => String(s.id) === selectedExistingSupToLink);
                                  if (found) handleToggleAgencyOnSupervisor(found, editModalAgency.id, true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                + Asignar
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={formCuadreAllowAgency}
                    onChange={(e) => setFormCuadreAllowAgency(e.target.checked)}
                    className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
                  />
                  <span>Permitir acceso al Cuadre Diario también al Usuario Maestro de la Agencia (opcional; el Supervisor entra con su propio usuario)</span>
                </label>
              </div>
            )}
          </div>

          {/* POS Credentials (Acceso Maestro de la Agencia) */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 space-y-2.5">
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                Acceso Maestro de la Agencia (Rol Agencia)
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Credencial principal de esta agencia. Los Supervisores de Taquilla tienen su propio usuario y contraseña independientes en la pestaña <strong>Supervisores de Taquilla</strong>.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Usuario Maestro Agencia</label>
                <input
                  type="text"
                  required
                  value={formUsuarioTaquilla}
                  onChange={(e) => setFormUsuarioTaquilla(e.target.value)}
                  className={UI_LOCK.input + ' font-mono'}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">Clave / PIN Maestro</label>
                <input
                  type="text"
                  required
                  value={formClaveTaquilla}
                  onChange={(e) => setFormClaveTaquilla(e.target.value)}
                  className={UI_LOCK.input + ' font-mono'}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setIsNewModalOpen(false);
                setEditModalAgency(null);
              }}
              className={UI_LOCK.buttonSecondary + ' text-xs'}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className={UI_LOCK.buttonPrimary + ' text-xs'}
            >
              {isProcessing ? 'Guardando...' : editModalAgency ? 'Guardar Cambios' : 'Registrar Agencia'}
            </button>
          </div>
        </form>
      </ModalDrawer>

      {/* =========================================================================
          DELETE MODAL
      ========================================================================= */}
      <ModalDrawer
        isOpen={Boolean(deleteModalAgency)}
        onClose={() => setDeleteModalAgency(null)}
        title="¿Eliminar Agencia?"
        subtitle={deleteModalAgency?.nombre_agencia}
        icon={<AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
        size="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-zinc-300">
            Esta acción eliminará la agencia y sus credenciales de taquilla de forma irreversible.
          </p>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => setDeleteModalAgency(null)}
              className={UI_LOCK.buttonSecondary + ' text-xs'}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleDeleteAgency}
              disabled={isProcessing}
              className={UI_LOCK.buttonDanger + ' text-xs'}
            >
              {isProcessing ? 'Eliminando...' : 'Sí, Eliminar'}
            </button>
          </div>
        </div>
      </ModalDrawer>
      {/* =========================================================================
          TERMINAL USERS MODAL (Cajeros y Supervisores POS)
      ========================================================================= */}
      <ModalDrawer
        isOpen={Boolean(terminalUsersModalAgency)}
        onClose={() => {
          setTerminalUsersModalAgency(null);
          setEditingUser(null);
        }}
        title={terminalUsersModalAgency ? `Terminales POS: ${terminalUsersModalAgency.nombre_agencia}` : 'Terminales POS'}
        subtitle="Cajeros y Supervisores de Taquilla Web POS para esta agencia"
        icon={<Users className="w-4 h-4" />}
        size="lg"
      >
        {terminalUsersModalAgency && (
          <div className="space-y-5">
            {/* Acceso Principal de la Agencia */}
            <div className="p-3.5 bg-slate-50 dark:bg-zinc-900/70 rounded-xl border border-slate-200/80 dark:border-white/10 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Key className="w-4 h-4 text-slate-400 dark:text-zinc-400 shrink-0" />
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 text-[10px] uppercase font-semibold block">Acceso Maestro Agencia</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-zinc-50">{terminalUsersModalAgency.usuario_taquilla || 'Sin usuario'}</span>
                  <span className="text-slate-500 dark:text-zinc-400 font-mono text-[11px] ml-1">({terminalUsersModalAgency.clave_taquilla || '****'})</span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 text-[10px] font-semibold border border-emerald-200/80 dark:border-emerald-500/20">
                Rol: Agencia
              </span>
            </div>

            {/* List of sub-cashiers and supervisors */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    Usuarios Asignados (
                    {
                      taquillaUsers.filter((u) => {
                        const assignedIds = parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id);
                        return assignedIds.includes(terminalUsersModalAgency.id);
                      }).length
                    }
                    )
                  </span>
                </h4>
              </div>

              {(() => {
                const agUsers = taquillaUsers.filter((u) => {
                  const assignedIds = parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id);
                  return assignedIds.includes(terminalUsersModalAgency.id);
                });
                if (agUsers.length === 0) {
                  return (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-900/50 border border-dashed border-slate-200 dark:border-white/10 text-center text-xs text-slate-500 dark:text-zinc-400">
                      No hay cajeros ni supervisores adicionales registrados. Puedes crear uno abajo.
                    </div>
                  );
                }

                return (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {agUsers.map((u) => {
                      const isSupervisor = u.rol === 'supervisor';
                      const isSupTaquilla = u.rol === 'supervisor_taquilla';
                      const assignedIds = parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id);
                      const assignedNames = assignedIds
                        .map((id) => agencies.find((a) => a.id === id)?.nombre_agencia)
                        .filter(Boolean);
                      return (
                        <div
                          key={u.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 text-xs transition-colors"
                        >
                          <div className="space-y-0.5 min-w-0 pr-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-slate-900 dark:text-zinc-50">{u.usuario}</span>
                              <span
                                className={`text-[9px] px-2 py-0.5 rounded-md font-bold uppercase border ${
                                  isSupTaquilla
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                                    : isSupervisor
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30'
                                    : 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:border-white/10'
                                }`}
                              >
                                {isSupTaquilla ? 'Supervisor Taquilla' : u.rol}
                              </span>
                              {!u.activo && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20 font-semibold">
                                  Inactivo
                                </span>
                              )}
                            </div>
                            {u.nombre_cajero && (
                              <div className="text-[11px] text-slate-500 dark:text-zinc-400">{u.nombre_cajero}</div>
                            )}
                            {isSupTaquilla && assignedNames.length > 0 && (
                              <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium truncate">
                                Taquillas ({assignedNames.length}): {assignedNames.join(', ')}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => {
                                setEditingUser(u);
                                setEditRol(
                                  u.rol === 'supervisor_taquilla'
                                    ? 'supervisor_taquilla'
                                    : u.rol === 'supervisor'
                                    ? 'supervisor'
                                    : 'cajero'
                                );
                                setEditAssignedAgencies(parseAssignedAgenciesList(u.agencias_asignadas, u.agencia_id));
                                setEditActivo(u.activo ?? true);
                                setEditClave('');
                              }}
                              className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-slate-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="Modificar Rol, Taquillas o Clave"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteTaquillaUser(u)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title="Eliminar Usuario"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Create New User Form */}
            <form onSubmit={handleCreateTaquillaUser} className="p-4 bg-slate-50 dark:bg-zinc-900/70 rounded-xl border border-slate-200/80 dark:border-white/10 space-y-3">
              <span className="text-xs font-bold text-slate-900 dark:text-zinc-50 block">
                + Crear Nuevo Usuario de Taquilla (Usuario y Clave)
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 block mb-1">Rol</label>
                  <select
                    value={newRol}
                    onChange={(e) => setNewRol(e.target.value as any)}
                    className={UI_LOCK.select}
                  >
                    <option value="supervisor_taquilla">Supervisor de Taquilla / Ventas (Cuadre + Operación)</option>
                    <option value="cajero">Cajero (Operador POS)</option>
                    <option value="supervisor">Supervisor (Control y Pizarra)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 block mb-1">Nombre / Identificador</label>
                  <input
                    type="text"
                    placeholder="Ej: Supervisor Zona 1 / Juan"
                    value={newNombreCajero}
                    onChange={(e) => setNewNombreCajero(e.target.value)}
                    className={UI_LOCK.input}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 block mb-1">Usuario de Acceso *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: sup_taq1"
                    value={newUsuario}
                    onChange={(e) => setNewUsuario(e.target.value)}
                    className={UI_LOCK.input + ' font-mono'}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 block mb-1">Clave / PIN *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: 123456"
                    value={newClave}
                    onChange={(e) => setNewClave(e.target.value)}
                    className={UI_LOCK.input + ' font-mono'}
                  />
                </div>
              </div>

              {newRol === 'supervisor_taquilla' && (
                <div className="space-y-1.5 pt-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 block">
                    Taquillas Asignadas a este Supervisor ({newAssignedAgencies.length} seleccionada{newAssignedAgencies.length === 1 ? '' : 's'})
                  </label>
                  <div className="max-h-32 overflow-y-auto p-2 rounded-xl bg-white dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {agencies.map((agOpt) => {
                      const checked = newAssignedAgencies.includes(agOpt.id);
                      return (
                        <label
                          key={agOpt.id}
                          className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-zinc-300 p-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setNewAssignedAgencies((prev) =>
                                e.target.checked
                                  ? Array.from(new Set([...prev, agOpt.id]))
                                  : prev.length > 1
                                  ? prev.filter((id) => id !== agOpt.id)
                                  : prev
                              );
                            }}
                            className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
                          />
                          <span className="truncate font-medium">{agOpt.nombre_agencia}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-400 dark:text-zinc-500">
                    Si marcas varias taquillas, el supervisor podrá cuadrarlas por separado o juntas (consolidadas).
                  </p>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={isProcessing}
                  className={UI_LOCK.buttonPrimary + ' text-xs'}
                >
                  {isProcessing ? 'Creando...' : 'Crear Usuario'}
                </button>
              </div>
            </form>

            <div className="flex justify-end pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  setTerminalUsersModalAgency(null);
                  setEditingUser(null);
                }}
                className={UI_LOCK.buttonSecondary + ' text-xs'}
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </ModalDrawer>

      {/* Edit Single Terminal User Modal */}
      <ModalDrawer
        isOpen={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={editingUser ? `Editar Usuario: ${editingUser.usuario}` : 'Editar Usuario'}
        icon={<Key className="w-4 h-4" />}
        size="md"
      >
        {editingUser && (
          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 uppercase mb-1">Modificar Rol</label>
              <select
                value={editRol}
                onChange={(e) => setEditRol(e.target.value as any)}
                className={UI_LOCK.select}
              >
                <option value="supervisor_taquilla">Supervisor de Taquilla / Ventas (Cuadre + Operación)</option>
                <option value="cajero">Cajero (Operador POS)</option>
                <option value="supervisor">Supervisor (Control y Pizarra)</option>
              </select>
            </div>

            {editRol === 'supervisor_taquilla' && (
              <div className="space-y-1.5">
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 uppercase">
                  Taquillas Asignadas ({editAssignedAgencies.length})
                </label>
                <div className="max-h-36 overflow-y-auto p-2 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {agencies.map((agOpt) => {
                    const checked = editAssignedAgencies.includes(agOpt.id);
                    return (
                      <label
                        key={agOpt.id}
                        className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-zinc-300 p-1.5 rounded-lg hover:bg-white dark:hover:bg-zinc-900 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setEditAssignedAgencies((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, agOpt.id]))
                                : prev.length > 1
                                ? prev.filter((id) => id !== agOpt.id)
                                : prev
                            );
                          }}
                          className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
                        />
                        <span className="truncate font-medium">{agOpt.nombre_agencia}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-zinc-400 uppercase mb-1">Nueva Clave (opcional)</label>
              <input
                type="text"
                placeholder="dejar vacío = sin cambios"
                value={editClave}
                onChange={(e) => setEditClave(e.target.value)}
                className={UI_LOCK.input + ' font-mono'}
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editActivo}
                onChange={(e) => setEditActivo(e.target.checked)}
                className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
              />
              <span>Usuario Activo (Habilitado para Login)</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className={UI_LOCK.buttonSecondary + ' text-xs'}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleUpdateTaquillaUser}
                disabled={isProcessing}
                className={UI_LOCK.buttonPrimary + ' text-xs'}
              >
                {isProcessing ? 'Guardando...' : 'Actualizar'}
              </button>
            </div>
          </div>
        )}
      </ModalDrawer>

      {/* =========================================================================
          MODAL DEDICADO: CREAR / EDITAR SUPERVISOR DE TAQUILLA (ESTILO GRUPOS)
      ========================================================================= */}
      <ModalDrawer
        isOpen={isSupModalOpen}
        onClose={() => {
          setIsSupModalOpen(false);
          setEditingSupervisor(null);
        }}
        title={
          editingSupervisor
            ? `Editar Supervisor: ${editingSupervisor.nombre_cajero || editingSupervisor.usuario}`
            : 'Nuevo Supervisor de Taquilla / Ventas'
        }
        subtitle="Credenciales independientes con acceso a 1 o varias taquillas (juntas o por separado)"
        icon={<UserCheck className="w-4 h-4" />}
        size="lg"
      >
        <form onSubmit={handleSaveSupervisor} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
              Nombre / Identificador del Supervisor *
            </label>
            <input
              type="text"
              required
              placeholder="Ej: Juan Pérez — Supervisor Zona Norte"
              value={supNombre}
              onChange={(e) => setSupNombre(e.target.value)}
              className={UI_LOCK.input}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Usuario Propio de Acceso (Taquilla POS) *
              </label>
              <input
                type="text"
                required
                placeholder="Ej: sup_norte"
                value={supUsuario}
                onChange={(e) => setSupUsuario(e.target.value)}
                className={UI_LOCK.input + ' font-mono'}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {editingSupervisor ? 'Nueva Contraseña / PIN (opcional)' : 'Contraseña / PIN *'}
              </label>
              <input
                type="text"
                required={!editingSupervisor}
                placeholder={editingSupervisor ? 'Dejar vacío = sin cambios' : 'Ej: 123456'}
                value={supClave}
                onChange={(e) => setSupClave(e.target.value)}
                className={UI_LOCK.input + ' font-mono'}
              />
            </div>
          </div>

          {/* Selector multi-taquilla con buscador */}
          <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-white/10">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Taquillas que Supervisará ({supAgenciesIds.length} seleccionada{supAgenciesIds.length === 1 ? '' : 's'})
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSupAgenciesIds(agencies.map((a) => a.id))}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Marcar todas
                </button>
                <span className="text-slate-300 dark:text-zinc-700">|</span>
                <button
                  type="button"
                  onClick={() => setSupAgenciesIds([])}
                  className="font-medium text-slate-500 hover:text-slate-800 dark:text-zinc-400 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Filtrar taquillas..."
                value={supAgencyFilter}
                onChange={(e) => setSupAgencyFilter(e.target.value)}
                className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-zinc-50"
              />
            </div>

            <div className="max-h-52 overflow-y-auto p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 space-y-1">
              {agencies
                .filter((a) =>
                  !supAgencyFilter.trim()
                    ? true
                    : a.nombre_agencia.toLowerCase().includes(supAgencyFilter.toLowerCase())
                )
                .map((agOpt) => {
                  const checked = supAgenciesIds.includes(agOpt.id);
                  return (
                    <label
                      key={agOpt.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-white dark:hover:bg-zinc-900 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSupAgenciesIds((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, agOpt.id]))
                                : prev.filter((id) => id !== agOpt.id)
                            );
                          }}
                          className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
                        />
                        <span className="font-semibold text-slate-900 dark:text-zinc-50 truncate">
                          {agOpt.nombre_agencia}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {agOpt.monedas && (
                          <span className="text-[10px] font-mono text-slate-400">{agOpt.monedas}</span>
                        )}
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-semibold border ${
                            agOpt.cuadre_diario_activo
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                              : 'bg-slate-100 text-slate-500 border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-400 dark:border-white/10'
                          }`}
                        >
                          {agOpt.cuadre_diario_activo ? 'Cuadre ON' : 'Cuadre OFF'}
                        </span>
                      </div>
                    </label>
                  );
                })}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={supAutoEnableCuadre}
                onChange={(e) => setSupAutoEnableCuadre(e.target.checked)}
                className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
              />
              <span>Activar automáticamente &ldquo;Cuadre Diario&rdquo; en las taquillas seleccionadas</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={supActivo}
                onChange={(e) => setSupActivo(e.target.checked)}
                className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
              />
              <span>Supervisor Activo (habilitado para iniciar sesión en Taquilla POS)</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setIsSupModalOpen(false);
                setEditingSupervisor(null);
              }}
              className={UI_LOCK.buttonSecondary + ' text-xs'}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className={UI_LOCK.buttonPrimary + ' text-xs'}
            >
              {isProcessing ? 'Guardando...' : editingSupervisor ? 'Guardar Cambios' : 'Crear Supervisor'}
            </button>
          </div>
        </form>
      </ModalDrawer>

      {/* =========================================================================
          MODAL DEDICADO: ASIGNAR AGENCIAS A UN SUPERVISOR YA CREADO (ESTILO GRUPOS)
      ========================================================================= */}
      <ModalDrawer
        isOpen={Boolean(assignAgenciesSup)}
        onClose={() => setAssignAgenciesSup(null)}
        title={
          assignAgenciesSup
            ? `Asignar Taquillas: ${assignAgenciesSup.nombre_cajero || assignAgenciesSup.usuario}`
            : 'Asignar Taquillas'
        }
        subtitle={assignAgenciesSup ? `Usuario: @${assignAgenciesSup.usuario} • Selecciona 1 o varias taquillas` : ''}
        icon={<Building2 className="w-4 h-4" />}
        size="lg"
      >
        {assignAgenciesSup && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Taquillas seleccionadas: <span className="font-mono text-indigo-600 dark:text-indigo-400">{assignSupAgIds.length}</span>
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAssignSupAgIds(agencies.map((a) => a.id))}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Marcar todas
                </button>
                <span className="text-slate-300 dark:text-zinc-700">|</span>
                <button
                  type="button"
                  onClick={() => setAssignSupAgIds([])}
                  className="font-medium text-slate-500 hover:text-slate-800 dark:text-zinc-400 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar taquilla por nombre..."
                value={assignSupFilter}
                onChange={(e) => setAssignSupFilter(e.target.value)}
                className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-zinc-50"
              />
            </div>

            <div className="max-h-72 overflow-y-auto p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/10 space-y-1">
              {agencies
                .filter((a) =>
                  !assignSupFilter.trim()
                    ? true
                    : a.nombre_agencia.toLowerCase().includes(assignSupFilter.toLowerCase())
                )
                .map((agOpt) => {
                  const checked = assignSupAgIds.includes(agOpt.id);
                  return (
                    <label
                      key={agOpt.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-white dark:hover:bg-zinc-900 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setAssignSupAgIds((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, agOpt.id]))
                                : prev.filter((id) => id !== agOpt.id)
                            );
                          }}
                          className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
                        />
                        <span className="font-semibold text-slate-900 dark:text-zinc-50 truncate">
                          {agOpt.nombre_agencia}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {agOpt.monedas && <span className="text-[10px] font-mono text-slate-400">{agOpt.monedas}</span>}
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-semibold border ${
                            agOpt.cuadre_diario_activo
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                              : 'bg-slate-100 text-slate-500 border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-400 dark:border-white/10'
                          }`}
                        >
                          {agOpt.cuadre_diario_activo ? 'Cuadre ON' : 'Cuadre OFF'}
                        </span>
                      </div>
                    </label>
                  );
                })}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={assignAutoCuadre}
                onChange={(e) => setAssignAutoCuadre(e.target.checked)}
                className="rounded text-indigo-600 border-slate-300 dark:border-white/20 focus:ring-indigo-600"
              />
              <span>Activar automáticamente &ldquo;Cuadre Diario&rdquo; en las taquillas seleccionadas</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setAssignAgenciesSup(null)}
                className={UI_LOCK.buttonSecondary + ' text-xs'}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleSaveAssignedAgenciesToSup}
                className={UI_LOCK.buttonPrimary + ' text-xs'}
              >
                {isProcessing ? 'Guardando...' : 'Guardar Asignación'}
              </button>
            </div>
          </div>
        )}
      </ModalDrawer>

      {/* Modal de Carga Masiva */}
      <BulkAgencyModal
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        effectiveUserId={effectiveUserId || ''}
        userEmail={user?.email || 'Administración'}
        existingAgencies={agencies}
        systems={systems}
        currencies={currencies}
        groups={groups}
        agencyLimit={agencyLimit}
        systemCycle={systemCycle}
        onSuccess={async () => {
          await loadData();
          setMessage({
            type: 'success',
            text: '¡Carga masiva de agencias completada exitosamente!',
          });
        }}
      />
    </div>
  );
};
