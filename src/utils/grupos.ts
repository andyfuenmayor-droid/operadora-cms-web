import { supabase } from '../lib/supabase';
import type { Grupo } from '../types';
import type { CurrencyConfig } from './currencies';

/**
 * Persiste el catálogo de grupos de un suscriptor SaaS tanto en LocalStorage
 * como en Supabase config_sistema (parametro = 'catalogo_grupos').
 */
export async function saveSaaSGroups(userId: string, updatedList: Grupo[]): Promise<void> {
  if (!userId) return;

  const localKey = `operadora_catalogo_grupos_${userId}`;
  const sanitizedList = updatedList
    .filter((g) => g && (!g.user_id || g.user_id === userId))
    .map((g) => ({ ...g, user_id: userId }));

  try {
    localStorage.setItem(localKey, JSON.stringify(sanitizedList));
    localStorage.setItem(`cms_grupos_${userId}`, JSON.stringify(sanitizedList));
    // Purgar clave global heredada que mezclaba grupos entre distintos SaaS en el mismo navegador
    localStorage.removeItem('operadora_catalogo_grupos_backup');
    localStorage.removeItem('operadora_catalogo_grupos_default');
  } catch (e) {
    console.warn('Error guardando grupos en localStorage:', e);
  }

  try {
    const payload = JSON.stringify(sanitizedList);
    const { error: upErr } = await supabase.from('config_sistema').upsert(
      {
        user_id: userId,
        parametro: 'catalogo_grupos',
        valor: payload,
      },
      { onConflict: 'user_id,parametro' }
    );

    if (upErr) {
      const { data: existing } = await supabase
        .from('config_sistema')
        .select('parametro')
        .eq('user_id', userId)
        .eq('parametro', 'catalogo_grupos')
        .maybeSingle();

      if (existing) {
        await supabase
          .from('config_sistema')
          .update({ valor: payload })
          .eq('user_id', userId)
          .eq('parametro', 'catalogo_grupos');
      } else {
        await supabase
          .from('config_sistema')
          .insert({
            user_id: userId,
            parametro: 'catalogo_grupos',
            valor: payload,
          });
      }
    }
  } catch (dbErr) {
    console.warn('Excepción guardando catalogo_grupos en config_sistema:', dbErr);
  }
}

/**
 * Carga el catálogo de grupos de forma estrictamente aislada por suscriptor SaaS (userId).
 * Respeta catálogos vacíos ([]) para cuentas que operan sin intermediarios/grupos
 * y garantiza que las monedas asignadas correspondan a las monedas habilitadas del SaaS.
 */
export async function loadSaaSGroups(userId: string, activeCurrencies?: CurrencyConfig[]): Promise<Grupo[]> {
  if (!userId) return [];

  const localKey = `operadora_catalogo_grupos_${userId}`;
  let loaded: Grupo[] = [];
  let foundInCloud = false;

  // Purgar claves globales heredadas sin userId para evitar fuga entre cuentas SaaS
  try {
    localStorage.removeItem('operadora_catalogo_grupos_backup');
    localStorage.removeItem('operadora_catalogo_grupos_default');
  } catch (_) {}

  // 1. Cargar desde config_sistema estrictamente para este userId
  try {
    const { data: cfgRow, error: cfgErr } = await supabase
      .from('config_sistema')
      .select('valor')
      .eq('user_id', userId)
      .eq('parametro', 'catalogo_grupos')
      .maybeSingle();

    if (!cfgErr && cfgRow && typeof cfgRow.valor === 'string') {
      const parsed = JSON.parse(cfgRow.valor);
      if (Array.isArray(parsed)) {
        foundInCloud = true;
        loaded = parsed.filter((g: any) => g && (!g.user_id || g.user_id === userId));
        try {
          localStorage.setItem(localKey, JSON.stringify(loaded));
          localStorage.setItem(`cms_grupos_${userId}`, JSON.stringify(loaded));
        } catch (_) {}
      }
    }
  } catch (e) {
    console.warn('Error leyendo catalogo_grupos de config_sistema:', e);
  }

  // 2. Solo si no existe registro en config_sistema, consultar tabla física grupos del mismo userId
  if (!foundInCloud) {
    try {
      const { data: tblData, error: tblErr } = await supabase
        .from('grupos')
        .select('*')
        .eq('user_id', userId)
        .order('nombre_grupo', { ascending: true });
      if (!tblErr && Array.isArray(tblData) && tblData.length > 0) {
        loaded = tblData.filter((g: any) => g && (!g.user_id || g.user_id === userId));
        try {
          localStorage.setItem(localKey, JSON.stringify(loaded));
          localStorage.setItem(`cms_grupos_${userId}`, JSON.stringify(loaded));
        } catch (_) {}
      }
    } catch (_) {}
  }

  // 3. Fallback a localStorage ESTRICTAMENTE aislado por userId (solo si la nube no tenía registro)
  if (!foundInCloud && loaded.length === 0) {
    try {
      const cached =
        localStorage.getItem(localKey) ||
        localStorage.getItem(`cms_grupos_${userId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const ownGroups = parsed.filter((g: any) => g && (!g.user_id || g.user_id === userId));
          if (ownGroups.length > 0) {
            loaded = ownGroups;
            saveSaaSGroups(userId, ownGroups).catch(() => {});
          }
        }
      }
    } catch (e) {
      console.warn('Error leyendo catalogo_grupos de localStorage:', e);
    }
  }

  // 4. Si este SaaS no tiene grupos/intermediarios configurados, devolver lista vacía (sin auto-crear datos de otro tenant)
  if (loaded.length === 0) {
    return [];
  }

  // 5. Determinar monedas válidas para este SaaS y sanitizar grupos existentes
  const validCodes =
    activeCurrencies && activeCurrencies.length > 0
      ? activeCurrencies.map((c) => c.codigo)
      : ['BS', 'USD'];

  let needsResave = false;
  loaded = loaded.map((grp, idx) => {
    const existingMons = grp.monedas
      ? grp.monedas.split(',').map((m) => m.trim().toUpperCase()).filter(Boolean)
      : [];
    const sanitizedMons = existingMons.filter((m) => validCodes.includes(m));
    const finalMons = sanitizedMons.length > 0 ? sanitizedMons : validCodes;
    const finalStr = finalMons.join(',');

    // Validar código consecutivo numérico (ej. "001", "002"...)
    let cleanCodigo = (grp.codigo || '').trim();
    if (!cleanCodigo || !/^\d+$/.test(cleanCodigo)) {
      cleanCodigo = String(idx + 1).padStart(3, '0');
    } else {
      cleanCodigo = String(parseInt(cleanCodigo, 10)).padStart(3, '0');
    }

    if (grp.monedas !== finalStr || grp.codigo !== cleanCodigo || grp.user_id !== userId) {
      needsResave = true;
    }

    return {
      ...grp,
      user_id: userId,
      monedas: finalStr,
      codigo: cleanCodigo,
    };
  });
  if (needsResave) {
    saveSaaSGroups(userId, loaded).catch(() => {});
  }

  return loaded;
}

/**
 * Calcula el siguiente número consecutivo correlativo para un Grupo (ej. "001", "002", ...).
 * Analiza todos los grupos existentes, extrae el número más alto y suma 1.
 * Si no existen grupos o ninguno tiene dígitos, retorna "001".
 */
export function getNextGroupConsecutive(existingGroups: Grupo[], minDigits: number = 3): string {
  let maxNum = 0;
  for (const g of existingGroups) {
    const codeStr = (g.codigo || '').trim();
    if (!codeStr) continue;

    // Buscar secuencias de dígitos en el código (ej. "001" -> 1, "02" -> 2, "GRP-03" -> 3)
    const matches = codeStr.match(/\d+/g);
    if (matches && matches.length > 0) {
      const lastNumStr = matches[matches.length - 1];
      const val = parseInt(lastNumStr, 10);
      if (!isNaN(val) && val > maxNum) {
        maxNum = val;
      }
    }
  }

  const nextVal = maxNum + 1;
  return String(nextVal).padStart(minDigits, '0');
}
