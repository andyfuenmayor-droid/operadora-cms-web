import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Printer, X, Receipt, ShieldCheck, Building2, Filter, Layers } from 'lucide-react';
import type { ConsolidatedExpenseItem } from '../../utils/consolidations';

export interface AgencyExpensesActaModalProps {
  isOpen?: boolean;
  onClose: () => void;
  systemCycle: { semana: string; desde: string; hasta: string; tipo: string };
  userName?: string;
  companyName?: string;
  items: ConsolidatedExpenseItem[];
}

export const AgencyExpensesActaModal: React.FC<AgencyExpensesActaModalProps> = ({
  isOpen = true,
  onClose,
  systemCycle,
  userName = 'Administración',
  companyName = 'CORPORACION CALENDARIO, CA',
  items,
}) => {
  const [selectedCurrency, setSelectedCurrency] = useState<'ALL' | 'BS' | 'USD' | 'COP'>('ALL');
  const [selectedAgency, setSelectedAgency] = useState<string>('ALL');

  const todayFormatted = new Date().toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  // Extract unique agency names
  const agencyOptions = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.agencia) set.add(item.agencia.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [items]);

  // Filtered expenses
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchMon = selectedCurrency === 'ALL' || item.moneda === selectedCurrency;
      const matchAg = selectedAgency === 'ALL' || item.agencia.trim().toUpperCase() === selectedAgency;
      return matchMon && matchAg;
    });
  }, [items, selectedCurrency, selectedAgency]);

  // Global Totals by Currency
  const totalsByCurrency = useMemo(() => {
    const res: Record<string, { total: number; count: number }> = {
      BS: { total: 0, count: 0 },
      USD: { total: 0, count: 0 },
      COP: { total: 0, count: 0 },
    };

    items.forEach((item) => {
      if (res[item.moneda]) {
        res[item.moneda].total += Number(item.monto || 0);
        res[item.moneda].count += 1;
      }
    });

    return res;
  }, [items]);

  // Summary by Agency & Currency
  const agencySummaries = useMemo(() => {
    const map = new Map<string, { agencia: string; moneda: string; total: number; count: number }>();
    items.forEach((item) => {
      const key = `${item.agencia.trim().toUpperCase()}_${item.moneda}`;
      if (!map.has(key)) {
        map.set(key, {
          agencia: item.agencia.trim().toUpperCase(),
          moneda: item.moneda,
          total: 0,
          count: 0,
        });
      }
      const rec = map.get(key)!;
      rec.total += Number(item.monto || 0);
      rec.count += 1;
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [items]);

  const handlePrint = () => {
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
      alert('Error inicializando el motor de impresión.');
      return;
    }

    const rowsHtml = items
      .map(
        (r, idx) => `
      <tr>
        <td style="text-align: center; color: #64748b;">${idx + 1}</td>
        <td style="text-align: left; font-weight: bold;">${r.agencia}</td>
        <td style="text-align: center; font-weight: bold;">${r.moneda}</td>
        <td style="text-align: left;">${r.concepto || 'Gasto Operativo'}</td>
        <td style="text-align: center;">${r.fecha || '-'}</td>
        <td style="text-align: right; font-weight: 800; color: #b91c1c;">${formatCurrency(r.monto, r.moneda)}</td>
        <td style="text-align: center; color: #047857; font-weight: 600;">CONFIRMADO</td>
      </tr>
    `
      )
      .join('');

    const summariesHtml = ['BS', 'USD', 'COP']
      .map((mon) => {
        const d = totalsByCurrency[mon];
        if (!d) return '';
        return `
        <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; background: #f8fafc;">
          <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; margin-bottom: 4px; font-weight: bold;">
            <span style="font-size: 11px; color: #0f172a;">${mon}</span>
            <span style="font-size: 9px; color: #64748b;">${d.count} gasto(s)</span>
          </div>
          <div style="font-size: 13px; font-family: monospace; font-weight: 900; color: #b91c1c; text-align: center; padding: 4px 0;">
            ${formatCurrency(d.total, mon as any)}
          </div>
        </div>
      `;
      })
      .join('');

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Acta_Gastos_Agencias_${systemCycle.semana}_${systemCycle.desde}_al_${systemCycle.hasta}</title>
          <style>
            @page {
              size: portrait;
              margin: 10mm;
            }
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
              color: #0f172a;
              background: #ffffff;
              padding: 4px;
              font-size: 10px;
            }
            .header-wrap {
              text-align: center;
              border-bottom: 2px solid #0f172a;
              padding-bottom: 6px;
              margin-bottom: 10px;
            }
            .company-name {
              font-size: 14px;
              font-weight: 900;
              letter-spacing: 0.5px;
              text-transform: uppercase;
            }
            .acta-title {
              font-size: 12px;
              font-weight: 800;
              color: #b91c1c;
              margin-top: 2px;
              text-transform: uppercase;
            }
            .cycle-badge {
              font-size: 10px;
              font-weight: bold;
              color: #334155;
            }
            .meta-row {
              display: flex;
              justify-content: space-between;
              margin-top: 6px;
              font-size: 9.5px;
              color: #475569;
            }
            .section-header {
              font-size: 10px;
              font-weight: 800;
              text-transform: uppercase;
              border-bottom: 1px solid #94a3b8;
              padding-bottom: 2px;
              margin-top: 10px;
              margin-bottom: 6px;
              color: #1e293b;
            }
            .summary-cards-grid {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 8px;
              margin-bottom: 10px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              font-size: 9px;
              margin-bottom: 12px;
            }
            th {
              background: #f1f5f9;
              border-top: 1px solid #cbd5e1;
              border-bottom: 1.5px solid #0f172a;
              padding: 4px 5px;
              font-weight: 800;
              text-transform: uppercase;
            }
            td {
              border-bottom: 1px solid #e2e8f0;
              padding: 3.5px 5px;
              font-family: monospace;
            }
            .signatures-row {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 20px;
              text-align: center;
              margin-top: 20px;
              page-break-inside: avoid;
            }
            .sig-line {
              border-top: 1.2px solid #0f172a;
              padding-top: 3px;
              font-weight: bold;
              font-size: 9.5px;
            }
            .sig-role {
              font-size: 8.5px;
              color: #475569;
            }
          </style>
        </head>
        <body>
          <div class="header-wrap">
            <div class="company-name">MULTIBANCA EXPRESS</div>
            <div class="acta-title">ACTA OFICIAL DE GASTOS OPERATIVOS DE AGENCIAS</div>
            <div class="cycle-badge">
              SEMANA ${systemCycle.semana} (${systemCycle.desde} AL ${systemCycle.hasta})
            </div>
            <div class="meta-row">
              <span><strong>Suscriptor:</strong> ${companyName}</span>
              <span><strong>Emisión:</strong> ${todayFormatted}</span>
              <span><strong>Auditor Responsable:</strong> ${userName}</span>
            </div>
          </div>

          <div class="section-header">1. RESUMEN CONSOLIDADO DE GASTOS DE AGENCIAS POR MONEDA</div>
          <div class="summary-cards-grid">
            ${summariesHtml}
          </div>

          <div class="section-header">2. RELACIÓN DETALLADA DE COMPROBANTES DE GASTOS CONFIRMADOS (${items.length})</div>
          <table>
            <thead>
              <tr>
                <th style="width: 25px; text-align: center;">#</th>
                <th style="text-align: left;">Agencia</th>
                <th style="text-align: center;">Mon</th>
                <th style="text-align: left;">Concepto / Detalle</th>
                <th style="text-align: center;">Fecha</th>
                <th style="text-align: right;">Monto</th>
                <th style="text-align: center;">Estado</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div class="signatures-row">
            <div>
              <div class="sig-line">${userName}</div>
              <div class="sig-role">Auditor Responsable</div>
            </div>
            <div>
              <div class="sig-line">Supervisión de Agencias</div>
              <div class="sig-role">Verificación y Control</div>
            </div>
            <div>
              <div class="sig-line">Gerencia de Operaciones</div>
              <div class="sig-role">Aprobación Final</div>
            </div>
          </div>
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        document.body.removeChild(iframe);
      }, 2000);
    }, 300);
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-xs animate-fade-in font-sans">
      <div className="bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden text-slate-900 dark:text-zinc-50">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between bg-slate-50/70 dark:bg-zinc-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <Receipt className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-zinc-50 flex items-center gap-2">
                <span>Acta Oficial de Gastos de Agencias</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 font-semibold">
                  Semana {systemCycle.semana}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Erogaciones y gastos operativos confirmados en taquillas ({systemCycle.desde} al {systemCycle.hasta})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              title="Imprimir documento oficial en PDF"
            >
              <Printer className="w-4 h-4" strokeWidth={1.75} />
              <span>Imprimir / Guardar PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-50 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              title="Cerrar modal"
            >
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Section 1: Consolidated Cards */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 border-b border-slate-200/80 dark:border-white/10 pb-1.5 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
              <span>1. Total Gastos Operativos de Agencias por Moneda</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {['BS', 'USD', 'COP'].map((mon) => {
                const tot = totalsByCurrency[mon];
                if (!tot) return null;
                return (
                  <div key={mon} className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 space-y-1">
                    <div className="flex justify-between items-center text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      <span className="text-indigo-600 dark:text-indigo-400 font-mono">{mon}</span>
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono tabular-nums">{tot.count} comprobante(s)</span>
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-zinc-50">
                      {formatCurrency(tot.total, mon as any)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-zinc-900/60 p-3 rounded-xl border border-slate-200/80 dark:border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-zinc-400 font-semibold flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" strokeWidth={1.75} /> Filtros:
              </span>
              <div className="flex gap-1">
                {(['ALL', 'BS', 'USD', 'COP'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedCurrency(m)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold font-mono transition-colors cursor-pointer ${
                      selectedCurrency === m
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-50 bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10'
                    }`}
                  >
                    {m === 'ALL' ? 'Todas' : m}
                  </button>
                ))}
              </div>
            </div>

            <select
              value={selectedAgency}
              onChange={(e) => setSelectedAgency(e.target.value)}
              className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-xs text-slate-900 dark:text-zinc-50 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-600"
            >
              <option value="ALL">Todas las Agencias ({agencyOptions.length})</option>
              {agencyOptions.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>
          </div>

          {/* Section 3: Detailed Table */}
          <div className="border border-slate-200/80 dark:border-white/10 rounded-xl overflow-hidden bg-white dark:bg-zinc-950">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50/80 dark:bg-zinc-900/80 text-slate-500 dark:text-zinc-400 border-b border-slate-200/80 dark:border-white/10 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Agencia</th>
                    <th className="py-2.5 px-2 text-center">Moneda</th>
                    <th className="py-2.5 px-3">Concepto / Detalle</th>
                    <th className="py-2.5 px-3 text-center">Fecha</th>
                    <th className="py-2.5 px-3 text-right">Monto</th>
                    <th className="py-2.5 px-3 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-white/10 font-mono tabular-nums tracking-tight text-xs">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-zinc-400 font-sans">
                        No se encontraron gastos de agencias para los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors">
                        <td className="py-2 px-3 text-slate-900 dark:text-zinc-50 font-sans font-semibold">{item.agencia}</td>
                        <td className="py-2 px-2 text-center text-slate-700 dark:text-zinc-300 font-semibold">{item.moneda}</td>
                        <td className="py-2 px-3 text-slate-600 dark:text-zinc-300 font-sans">{item.concepto || 'Gasto Operativo'}</td>
                        <td className="py-2 px-3 text-center text-slate-500 dark:text-zinc-400">{item.fecha || '-'}</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-zinc-50">
                          {formatCurrency(item.monto, item.moneda)}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-sans font-semibold">
                            Confirmado
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-zinc-900/60 flex items-center justify-between">
          <div className="text-xs text-slate-500 dark:text-zinc-400 font-mono tabular-nums">
            Total mostrados: <strong className="text-slate-900 dark:text-zinc-50">{filteredItems.length}</strong> comprobante(s)
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-zinc-200 font-semibold text-xs transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
