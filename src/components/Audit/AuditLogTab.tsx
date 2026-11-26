import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  fetchAuditLogs,
  type AuditLogEntry,
  logAuditEvent,
  extractAuditAmount,
  shortenAuditDescription,
  clearAuditLogsCache,
} from '../../utils/auditLogger';
import { realtimeBroadcast } from '../../utils/realtimeBroadcast';
import {
  ShieldCheck,
  Search,
  Filter,
  RefreshCw,
  Download,
  AlertTriangle,
  Info,
  Calendar,
  User,
  ArrowUpDown,
  X,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  Printer,
} from 'lucide-react';
import { UI_LOCK } from '../../styles/uiDesignLock';
import { ModalDrawer } from '../Common/ModalDrawer';

export const AuditLogTab: React.FC = () => {
  const { user, profile, effectiveUserId, systemCycle } = useAuth();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCycle, setSelectedCycle] = useState<string>('CICLO_ACTUAL');
  const [selectedModule, setSelectedModule] = useState<string>('TODOS');
  const [selectedImpact, setSelectedImpact] = useState<string>('TODOS');
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);

  const loadLogs = async (forceRefresh = false) => {
    if (!effectiveUserId) return;
    setIsLoading(true);
    try {
      const data = await fetchAuditLogs(effectiveUserId, forceRefresh);
      setLogs(data);
    } catch (e) {
      console.error('Error loading audit logs:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();

    // Re-sync whenever a payment, expense, or agency is modified anywhere in the platform
    const unsub = realtimeBroadcast.subscribe('DATA_CHANGED', () => {
      loadLogs();
    });

    return () => {
      try {
        unsub();
      } catch (_) {}
    };
  }, [effectiveUserId]);

  // Distinct weeks detected in audit logs
  const distinctWeeks = useMemo(() => {
    const s = new Set<string>();
    logs.forEach((l) => {
      if (l.semana_ciclo) s.add(String(l.semana_ciclo));
    });
    if (systemCycle?.semana) s.add(String(systemCycle.semana));
    return Array.from(s).sort((a, b) => Number(b) - Number(a));
  }, [logs, systemCycle?.semana]);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      // 1. Cycle / Semana filter
      if (selectedCycle === 'CICLO_ACTUAL') {
        const activeSem = String(systemCycle?.semana || '');
        if (activeSem && l.semana_ciclo && String(l.semana_ciclo) !== activeSem) {
          return false;
        }
      } else if (selectedCycle !== 'TODOS') {
        if (String(l.semana_ciclo || '') !== selectedCycle) return false;
      }

      // 2. Module filter
      if (selectedModule !== 'TODOS' && l.modulo !== selectedModule) return false;

      // 3. Impact filter
      if (selectedImpact !== 'TODOS' && l.impacto_financiero !== selectedImpact) return false;

      // 4. Search query
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const inDesc = (l.descripcion || '').toLowerCase().includes(q);
        const inEnt = (l.entidad_afectada || '').toLowerCase().includes(q);
        const inUser = (l.usuario || '').toLowerCase().includes(q);
        const inAction = (l.tipo_accion || '').toLowerCase().includes(q);
        const inSem = (l.semana_ciclo || '').toLowerCase().includes(q);
        const inAmt = (extractAuditAmount(l)?.montoStr || '').toLowerCase().includes(q);
        return inDesc || inEnt || inUser || inAction || inSem || inAmt;
      }
      return true;
    });
  }, [logs, selectedCycle, systemCycle?.semana, selectedModule, selectedImpact, searchTerm]);

  // KPIs
  const highImpactCount = useMemo(
    () => logs.filter((l) => l.impacto_financiero === 'ALTO').length,
    [logs]
  );
  const affectedAgenciesCount = useMemo(() => {
    const s = new Set(
      logs.filter((l) => l.modulo === 'AGENCIAS').map((l) => l.entidad_afectada)
    );
    return s.size;
  }, [logs]);

  const handleExportCSV = () => {
    if (filteredLogs.length === 0) return;
    const headers = ['Fecha/Hora', 'Semana Ciclo', 'Usuario', 'Modulo', 'Accion', 'Entidad Afectada', 'Monto', 'Impacto', 'Descripcion'];
    const rows = filteredLogs.map((l) => {
      const amt = extractAuditAmount(l);
      return [
        `"${new Date(l.timestamp).toLocaleString('es-VE')}"`,
        `"${l.semana_ciclo ? `Semana ${l.semana_ciclo}` : 'N/A'}"`,
        `"${l.usuario}"`,
        `"${l.modulo}"`,
        `"${l.tipo_accion}"`,
        `"${l.entidad_afectada}"`,
        `"${amt ? amt.montoStr : '-'}"`,
        `"${l.impacto_financiero}"`,
        `"${(l.descripcion || '').replace(/"/g, '""')}"`,
      ];
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Log_Auditoria_Semana_${selectedCycle}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Imprimir Acta Oficial de Auditoría en formato PDF
  const handlePrintPDF = () => {
    if (filteredLogs.length === 0) return;

    const companyName = (profile?.nombre_banca || profile?.banca || 'CORPORACION CALENDARIO, CA').toUpperCase();
    const auditorName = user?.email || 'Administración';
    const ahora = new Date().toLocaleString('es-VE', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      window.print();
      return;
    }

    const rowsHtml = filteredLogs.map((l, idx) => {
      const fecha = new Date(l.timestamp).toLocaleString('es-VE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      const impactColor =
        l.impacto_financiero === 'ALTO'
          ? '#e11d48'
          : l.impacto_financiero === 'MEDIO'
          ? '#d97706'
          : '#2563eb';

      const impactBg =
        l.impacto_financiero === 'ALTO'
          ? '#ffe4e6'
          : l.impacto_financiero === 'MEDIO'
          ? '#fef3c7'
          : '#dbeafe';

      const amt = extractAuditAmount(l);

      return `
        <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'}; border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 7px 8px; font-family: monospace; font-size: 8.5pt; color: #334155; white-space: nowrap;">${fecha}</td>
          <td style="padding: 7px 8px; font-weight: bold; font-size: 8pt; color: #0284c7; text-align: center;">${l.semana_ciclo ? `Sem. ${l.semana_ciclo}` : '-'}</td>
          <td style="padding: 7px 8px; font-weight: bold; font-size: 8.5pt; color: #1e293b;">${l.modulo}</td>
          <td style="padding: 7px 8px; font-weight: 600; font-size: 8.5pt; color: #0f172a;">${l.entidad_afectada}</td>
          <td style="padding: 7px 8px; font-size: 8.5pt; color: #0f172a; line-height: 1.35;">${shortenAuditDescription(l.descripcion)}</td>
          <td style="padding: 7px 8px; font-weight: bold; font-family: monospace; font-size: 8.5pt; color: #047857; text-align: right; white-space: nowrap;">${amt ? amt.montoStr : '-'}</td>
          <td style="padding: 7px 8px; font-size: 8pt; color: #475569; font-family: monospace;">${l.usuario}</td>
          <td style="padding: 7px 8px; text-align: center;">
            <span style="display: inline-block; padding: 2px 7px; border-radius: 9999px; font-size: 7.5pt; font-weight: 800; text-transform: uppercase; color: ${impactColor}; background: ${impactBg}; border: 1px solid ${impactColor}40;">
              ${l.impacto_financiero}
            </span>
          </td>
        </tr>
      `;
    }).join('');

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Acta y Registro Oficial de Auditoria - ${companyName}</title>
          <meta charset="utf-8" />
          <style>
            @page {
              size: letter landscape;
              margin: 1.2cm;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              color: #0f172a;
              background: #fff;
              font-size: 9pt;
              line-height: 1.35;
              margin: 0;
              padding: 0;
            }
            .header {
              border-bottom: 2px solid #0f172a;
              padding-bottom: 10px;
              margin-bottom: 14px;
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
            }
            .company {
              font-size: 14pt;
              font-weight: 900;
              letter-spacing: -0.02em;
              color: #0f172a;
              margin: 0 0 2px 0;
            }
            .doc-title {
              font-size: 11pt;
              font-weight: 800;
              color: #047857;
              text-transform: uppercase;
              letter-spacing: 0.04em;
              margin: 0 0 2px 0;
            }
            .doc-sub {
              font-size: 8pt;
              color: #64748b;
              margin: 0;
            }
            .kpis {
              display: grid;
              grid-template-columns: repeat(4, 1fr);
              gap: 10px;
              margin-bottom: 14px;
            }
            .kpi-box {
              background: #f8fafc;
              border: 1px solid #cbd5e1;
              border-radius: 8px;
              padding: 8px 10px;
            }
            .kpi-lbl {
              font-size: 7pt;
              font-weight: 700;
              text-transform: uppercase;
              color: #64748b;
            }
            .kpi-val {
              font-size: 11pt;
              font-weight: 900;
              color: #0f172a;
              margin-top: 1px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 16px;
            }
            th {
              background: #0f172a;
              color: #fff;
              font-size: 8pt;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 0.03em;
              padding: 7px 8px;
              text-align: left;
            }
            .signatures {
              margin-top: 35px;
              display: grid;
              grid-template-columns: 1fr 1fr 1fr;
              gap: 40px;
              page-break-inside: avoid;
            }
            .sig-line {
              border-top: 1px solid #334155;
              padding-top: 5px;
              text-align: center;
              font-size: 8pt;
            }
            .sig-title {
              font-weight: 800;
              color: #0f172a;
            }
            .sig-sub {
              color: #64748b;
              font-size: 7.5pt;
            }
            .footer {
              margin-top: 18px;
              border-top: 1px dashed #cbd5e1;
              padding-top: 8px;
              display: flex;
              justify-content: space-between;
              font-size: 7.5pt;
              color: #64748b;
              page-break-inside: avoid;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="company">${companyName}</h1>
              <div class="doc-title">Bitácora Oficial de Seguridad Financiera y Auditoría</div>
              <p class="doc-sub">Registro inmutable de trazabilidad de cambios en condiciones, comisiones, participaciones y cierres</p>
            </div>
            <div style="text-align: right; font-size: 8pt; color: #475569;">
              <div><strong>Fecha de Emisión:</strong> ${ahora}</div>
              <div><strong>Usuario Auditor:</strong> ${auditorName}</div>
              <div><strong>Filtro Activo:</strong> Módulo: ${selectedModule} • Impacto: ${selectedImpact}</div>
            </div>
          </div>

          <div class="kpis">
            <div class="kpi-box">
              <div class="kpi-lbl">Total Registros Auditados</div>
              <div class="kpi-val">${filteredLogs.length}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-lbl">Eventos de Alto Impacto</div>
              <div class="kpi-val" style="color: #e11d48;">${filteredLogs.filter((l) => l.impacto_financiero === 'ALTO').length}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-lbl">Agencias Involucradas</div>
              <div class="kpi-val" style="color: #047857;">${new Set(filteredLogs.filter((l) => l.modulo === 'AGENCIAS').map((l) => l.entidad_afectada)).size}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-lbl">Estado de Certificación</div>
              <div class="kpi-val" style="color: #059669; font-size: 9.5pt;">AUDITADO Y SELLADO</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 13%;">Fecha / Hora</th>
                <th style="width: 7%; text-align: center;">Semana</th>
                <th style="width: 8%;">Módulo</th>
                <th style="width: 13%;">Entidad Afectada</th>
                <th style="width: 28%;">Descripción de la Operación</th>
                <th style="width: 11%; text-align: right;">Monto</th>
                <th style="width: 11%;">Usuario</th>
                <th style="width: 9%; text-align: center;">Impacto</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div class="signatures">
            <div>
              <div class="sig-line">
                <div class="sig-title">Auditor Contable / Administrador</div>
                <div class="sig-sub">${auditorName}</div>
              </div>
            </div>
            <div>
              <div class="sig-line">
                <div class="sig-title">Control de Operaciones y Sistemas</div>
                <div class="sig-sub">Validación y Verificación Técnica</div>
              </div>
            </div>
            <div>
              <div class="sig-line">
                <div class="sig-title">Dirección General / Gerencia</div>
                <div class="sig-sub">${companyName}</div>
              </div>
            </div>
          </div>

          <div class="footer">
            <span>Bitácora de Auditoría Oficial • Sistema Integrado Multibanca Express CMS</span>
            <span>Documento Oficial Certificado • Trazabilidad Inmutable</span>
          </div>
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 2000);
    }, 350);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div id="tour-auditoria-header" className={UI_LOCK.headerCard}>
        <div className="flex items-start gap-3">
          <div className={UI_LOCK.headerIconWrap}>
            <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>Bitácora Oficial de Seguridad Financiera</span>
            </div>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight flex items-center gap-2 flex-wrap">
              <span>Registro de Auditoría y Cambios</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-mono tabular-nums">
                {logs.length} eventos
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-2xl">
              Trazabilidad inmutable de cambios en agencias, comisiones, participaciones, recálculos de ventas y movimientos.
            </p>
          </div>
        </div>

        <div className={UI_LOCK.headerActions}>
          <button
            onClick={handlePrintPDF}
            disabled={filteredLogs.length === 0}
            className={UI_LOCK.buttonSecondary}
            title="Imprimir Acta y Bitácora Oficial en PDF"
          >
            <Printer className="w-4 h-4" strokeWidth={1.75} />
            <span>Imprimir PDF</span>
          </button>
          <button
            onClick={handleExportCSV}
            disabled={filteredLogs.length === 0}
            className={UI_LOCK.buttonPrimary}
          >
            <FileSpreadsheet className="w-4 h-4" strokeWidth={1.75} />
            <span>Exportar CSV</span>
          </button>
          <button
            onClick={() => loadLogs(true)}
            disabled={isLoading}
            className={UI_LOCK.buttonRefresh}
            title="Actualizar y Sincronizar"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-600' : ''}`} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Unified 3-KPI Divider Bar */}
      <div className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl shadow-xs grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-white/10 overflow-hidden">
        <div className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <div className={UI_LOCK.kpiLabel}>Total Eventos</div>
            <div className={UI_LOCK.kpiValue}>{logs.length}</div>
          </div>
          <Clock className="w-4 h-4 text-slate-400 dark:text-zinc-500" strokeWidth={1.75} />
        </div>
        <div className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <div className={UI_LOCK.kpiLabel}>Impacto Alto</div>
            <div className={UI_LOCK.kpiValue}>{highImpactCount}</div>
          </div>
          <AlertTriangle className="w-4 h-4 text-rose-500 dark:text-rose-400" strokeWidth={1.75} />
        </div>
        <div className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <div className={UI_LOCK.kpiLabel}>Agencias Auditadas</div>
            <div className={UI_LOCK.kpiValue}>{affectedAgenciesCount}</div>
          </div>
          <ShieldCheck className="w-4 h-4 text-slate-400 dark:text-zinc-500" strokeWidth={1.75} />
        </div>
      </div>

      {/* 2. Cycle / Period Filter Selector */}
      <div className={UI_LOCK.filtersBar}>
        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          <span className="font-medium text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 mr-1">
            <Calendar className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
            <span>Ciclo:</span>
          </span>

          <button
            onClick={() => setSelectedCycle('CICLO_ACTUAL')}
            className={selectedCycle === 'CICLO_ACTUAL' ? UI_LOCK.filterPillActive : UI_LOCK.filterPillInactive}
          >
            Ciclo Actual (Semana {systemCycle?.semana})
          </button>

          <button
            onClick={() => setSelectedCycle('TODOS')}
            className={selectedCycle === 'TODOS' ? UI_LOCK.filterPillActive : UI_LOCK.filterPillInactive}
          >
            Histórico Completo ({logs.length})
          </button>

          {distinctWeeks
            .filter((w) => w !== String(systemCycle?.semana))
            .map((w) => (
              <button
                key={w}
                onClick={() => setSelectedCycle(w)}
                className={selectedCycle === w ? UI_LOCK.filterPillActive : UI_LOCK.filterPillInactive}
              >
                Semana {w}
              </button>
            ))}
        </div>

        <div className="text-xs text-slate-500 dark:text-zinc-400 font-mono tabular-nums">
          Eventos en vista: <strong className="text-slate-900 dark:text-zinc-50">{filteredLogs.length}</strong>
        </div>
      </div>

      {/* 3. Search & Module Filter Bar */}
      <div className={UI_LOCK.filtersBar}>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
          <input
            type="text"
            placeholder="Buscar por agencia, usuario, descripción o acción..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`${UI_LOCK.input} pl-9`}
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {['TODOS', 'AGENCIAS', 'VENTAS', 'PAGOS', 'GASTOS', 'CIERRES'].map((mod) => (
            <button
              key={mod}
              onClick={() => setSelectedModule(mod)}
              className={selectedModule === mod ? UI_LOCK.filterPillActive : UI_LOCK.filterPillInactive}
            >
              {mod}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-lg border border-slate-200/80 dark:border-white/10">
          {['TODOS', 'ALTO', 'MEDIO', 'BAJO'].map((imp) => (
            <button
              key={imp}
              onClick={() => setSelectedImpact(imp)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                selectedImpact === imp
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              {imp}
            </button>
          ))}
        </div>
      </div>

      {/* 4. Table of Events */}
      <div id="tour-auditoria-table" className={UI_LOCK.tableContainer}>
        {filteredLogs.length === 0 ? (
          <div className="py-12 text-center text-slate-500 dark:text-zinc-400 text-xs">
            {isLoading
              ? 'Cargando eventos de auditoría...'
              : 'No se encontraron registros de auditoría para este ciclo o filtros aplicados.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={`${UI_LOCK.table} min-w-[760px]`}>
              <thead className={UI_LOCK.tableThead}>
                <tr>
                  <th className="py-3 px-3.5">Fecha / Hora</th>
                  <th className="py-3 px-3 text-center">Semana</th>
                  <th className="py-3 px-3">Módulo</th>
                  <th className="py-3 px-3">Entidad Afectada</th>
                  <th className="py-3 px-3">Descripción</th>
                  <th className="py-3 px-3 text-right">Monto</th>
                  <th className="py-3 px-3">Usuario</th>
                  <th className="py-3 px-3 text-center">Impacto</th>
                  <th className="py-3 px-3 text-right">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 text-xs">
                {filteredLogs.map((l) => (
                  <tr key={l.id || l.timestamp} className={UI_LOCK.tableRow}>
                    <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-600 dark:text-zinc-300 text-[11px] whitespace-nowrap">
                      {new Date(l.timestamp).toLocaleString('es-VE', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 font-mono">
                        {l.semana_ciclo ? `Sem. ${l.semana_ciclo}` : '-'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10">
                        {l.modulo}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-zinc-50 truncate max-w-[150px]">
                      {l.entidad_afectada}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-300 text-xs max-w-[260px] truncate" title={l.descripcion}>
                      {shortenAuditDescription(l.descripcion)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-right text-slate-900 dark:text-zinc-50 whitespace-nowrap">
                      {extractAuditAmount(l)?.montoStr || <span className="text-slate-400 dark:text-zinc-600 font-sans font-normal">-</span>}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-zinc-400 text-[11px] truncate max-w-[140px]" title={l.usuario}>
                      {l.usuario}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase border ${
                        l.impacto_financiero === 'ALTO'
                          ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                          : l.impacto_financiero === 'MEDIO'
                          ? 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/10'
                          : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                      }`}>
                        {l.impacto_financiero}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {(l.valor_anterior || l.valor_nuevo) ? (
                        <button
                          onClick={() => setSelectedEntry(l)}
                          className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-[11px] font-medium text-slate-800 dark:text-zinc-200 transition-colors cursor-pointer"
                        >
                          Ver JSON
                        </button>
                      ) : (
                        <span className="text-slate-400 dark:text-zinc-600 text-[10px]">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* JSON Comparison ModalDrawer */}
      <ModalDrawer
        isOpen={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        title="Detalle de Modificación"
        subtitle={selectedEntry ? `${selectedEntry.entidad_afectada} · ${selectedEntry.tipo_accion}` : undefined}
        icon={<ShieldCheck className="w-4 h-4" strokeWidth={1.75} />}
        size="xl"
        footer={
          <div className="flex justify-end">
            <button
              onClick={() => setSelectedEntry(null)}
              className={UI_LOCK.buttonSecondary}
            >
              Cerrar
            </button>
          </div>
        }
      >
        {selectedEntry && (
          <div className="space-y-4 text-xs">
            <div className={UI_LOCK.cardSubtle}>
              <strong className="text-slate-900 dark:text-zinc-100">Descripción:</strong>{' '}
              <span className="text-slate-600 dark:text-zinc-300">{selectedEntry.descripcion}</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">Valor Anterior</span>
                <pre className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-rose-200 dark:border-rose-500/20 text-slate-800 dark:text-zinc-200 font-mono text-[11px] overflow-x-auto max-h-72">
                  {JSON.stringify(selectedEntry.valor_anterior, null, 2) || 'N/A'}
                </pre>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Valor Nuevo</span>
                <pre className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-500/20 text-slate-800 dark:text-zinc-200 font-mono text-[11px] overflow-x-auto max-h-72">
                  {JSON.stringify(selectedEntry.valor_nuevo, null, 2) || 'N/A'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
};
