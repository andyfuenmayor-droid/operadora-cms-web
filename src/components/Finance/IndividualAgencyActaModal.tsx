import React from 'react';
import { createPortal } from 'react-dom';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Printer, X, ShieldCheck, Building2, Store } from 'lucide-react';

export interface IndividualAgencyActaData {
  agencyName: string;
  agencyId?: number;
  periodo: string;
  fechaCierre?: string;
  moneda: string;
  saldoAnterior: number;
  ventaBruta: number;
  comision: number;
  premios: number;
  ventaNeta: number;
  participacionPct: number;
  participacionMonto: number;
  utilidadOperadora: number;
  cobros: number;
  gastos: number;
  saldoFinal: number;
  status: 'AL DÍA' | 'DEUDA PENDIENTE' | 'SALDO A FAVOR';
}

interface IndividualAgencyActaModalProps {
  isOpen?: boolean;
  onClose: () => void;
  actaData: IndividualAgencyActaData;
  userName?: string;
  companyName?: string;
}

export const IndividualAgencyActaModal: React.FC<IndividualAgencyActaModalProps> = ({
  isOpen = true,
  onClose,
  actaData,
  userName = 'Administración',
  companyName = 'CORPORACION CALENDARIO, CA',
}) => {
  if (!isOpen) return null;

  const todayFormatted = new Date().toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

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
      window.print();
      return;
    }

    const {
      agencyName,
      periodo,
      moneda,
      saldoAnterior,
      ventaBruta,
      comision,
      premios,
      ventaNeta,
      participacionPct,
      participacionMonto,
      utilidadOperadora,
      cobros,
      gastos,
      saldoFinal,
      status,
    } = actaData;

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Acta de Finiquito y Liquidación - ${agencyName} (${moneda})</title>
          <meta charset="utf-8" />
          <style>
            @page {
              size: letter portrait;
              margin: 1.5cm;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              color: #0f172a;
              background: #fff;
              font-size: 11pt;
              line-height: 1.4;
              margin: 0;
              padding: 0;
            }
            .header {
              border-bottom: 2px solid #0f172a;
              padding-bottom: 12px;
              margin-bottom: 16px;
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
            }
            .company {
              font-size: 16pt;
              font-weight: 900;
              letter-spacing: 0.5px;
            }
            .title {
              font-size: 12pt;
              font-weight: bold;
              color: #047857;
              text-transform: uppercase;
              margin-top: 2px;
            }
            .meta {
              text-align: right;
              font-size: 9pt;
              color: #475569;
            }
            .agency-box {
              background: #f8fafc;
              border: 1px solid #cbd5e1;
              border-radius: 8px;
              padding: 12px 16px;
              margin-bottom: 18px;
              display: flex;
              justify-content: space-between;
            }
            .agency-title {
              font-size: 13pt;
              font-weight: 900;
              color: #0f172a;
            }
            .agency-sub {
              font-size: 9pt;
              color: #64748b;
            }
            .status-badge {
              display: inline-block;
              padding: 4px 10px;
              border-radius: 20px;
              font-size: 9pt;
              font-weight: bold;
              text-transform: uppercase;
              background: ${saldoFinal > 0 ? '#fee2e2; color: #b91c1c;' : saldoFinal < 0 ? '#d1fae5; color: #047857;' : '#e2e8f0; color: #334155;'};
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 20px;
              font-size: 10pt;
            }
            th, td {
              padding: 8px 12px;
              border-bottom: 1px solid #e2e8f0;
            }
            th {
              background: #f1f5f9;
              font-weight: 800;
              text-transform: uppercase;
              font-size: 8pt;
              color: #475569;
              text-align: left;
            }
            td.mono {
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
              text-align: right;
            }
            tr.highlight {
              background: #f8fafc;
              font-weight: bold;
            }
            tr.final-row {
              background: #ecfdf5;
              border-top: 2px solid #047857;
              border-bottom: 2px solid #047857;
            }
            .final-amount {
              font-size: 13pt;
              font-weight: 900;
              color: ${saldoFinal > 0 ? '#b91c1c' : '#047857'};
            }
            .signatures {
              margin-top: 60px;
              display: flex;
              justify-content: space-between;
              page-break-inside: avoid;
            }
            .sign-box {
              width: 42%;
              text-align: center;
              border-top: 1px solid #0f172a;
              padding-top: 8px;
            }
            .sign-title {
              font-weight: bold;
              font-size: 10pt;
            }
            .sign-sub {
              font-size: 8pt;
              color: #64748b;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="company">${companyName}</div>
              <div class="title">Acta Oficial de Finiquito y Liquidación Semanal</div>
            </div>
            <div class="meta">
              <div><strong>Ciclo / Período:</strong> ${periodo}</div>
              <div><strong>Fecha de Emisión:</strong> ${todayFormatted}</div>
              <div><strong>Auditor / Responsable:</strong> ${userName}</div>
            </div>
          </div>

          <div class="agency-box">
            <div>
              <div class="agency-title">${agencyName}</div>
              <div class="agency-sub">Punto de Venta / Concesionario Autorizado • Moneda: <strong>${moneda}</strong></div>
            </div>
            <div>
              <span class="status-badge">${status}</span>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Concepto / Rubro Operativo</th>
                <th style="text-align: center;">Incidencia</th>
                <th style="text-align: right;">Monto Liquidado</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Saldo de Arrastre Anterior</strong></td>
                <td style="text-align: center;">Inicial</td>
                <td class="mono">${formatCurrency(saldoAnterior, moneda)}</td>
              </tr>
              <tr>
                <td>Venta Bruta Global</td>
                <td style="text-align: center;">Operativo</td>
                <td class="mono">${formatCurrency(ventaBruta, moneda)}</td>
              </tr>
              <tr>
                <td>Comisión Taquilla (-)</td>
                <td style="text-align: center;">Deducción</td>
                <td class="mono" style="color: #b91c1c;">-${formatCurrency(comision, moneda)}</td>
              </tr>
              <tr>
                <td>Premios Pagados en Taquilla (-)</td>
                <td style="text-align: center;">Deducción</td>
                <td class="mono" style="color: #b91c1c;">-${formatCurrency(premios, moneda)}</td>
              </tr>
              <tr class="highlight">
                <td><strong>Venta Neta del Ciclo</strong></td>
                <td style="text-align: center;">Venta - Com. - Premios</td>
                <td class="mono"><strong>${formatCurrency(ventaNeta, moneda)}</strong></td>
              </tr>
              ${
                participacionPct > 0
                  ? `
              <tr>
                <td>Participación Concesionario (${participacionPct}%)</td>
                <td style="text-align: center;">Abono Taquilla</td>
                <td class="mono" style="color: #047857;">+${formatCurrency(participacionMonto, moneda)}</td>
              </tr>
              `
                  : ''
              }
              <tr>
                <td>Cobros Ordinarios y Liquidaciones Taquilla (-)</td>
                <td style="text-align: center;">Cobro Registrado</td>
                <td class="mono" style="color: #0284c7;">-${formatCurrency(cobros, moneda)}</td>
              </tr>
              <tr>
                <td>Gastos de Agencia Deductibles (-)</td>
                <td style="text-align: center;">Gasto Aprobado</td>
                <td class="mono" style="color: #b91c1c;">-${formatCurrency(gastos, moneda)}</td>
              </tr>
              <tr class="final-row">
                <td><strong style="font-size: 11pt;">BALANCE FINAL A LIQUIDAR / SALDO DEFINITIVO</strong></td>
                <td style="text-align: center; font-weight: bold;">CIERRE AUDITADO</td>
                <td class="mono final-amount">${formatCurrency(saldoFinal, moneda)}</td>
              </tr>
            </tbody>
          </table>

          <div style="font-size: 8.5pt; color: #64748b; margin-top: 10px;">
            * Nota: El presente documento constituye el acta oficial de liquidación y finiquito para el período indicado. Ambas partes declaran la conformidad de los montos expresados.
          </div>

          <div class="signatures">
            <div class="sign-box">
              <div class="sign-title">Responsable de Taquilla / Concesionario</div>
              <div class="sign-sub">Firma y C.I. Conforme (${agencyName})</div>
            </div>
            <div class="sign-box">
              <div class="sign-title">Administración y Finanzas</div>
              <div class="sign-sub">Firma Autorizada • ${companyName}</div>
            </div>
          </div>
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => document.body.removeChild(iframe), 2000);
    }, 400);
  };

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs animate-fade-in">
      <div className="bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden text-slate-900 dark:text-zinc-50">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between bg-slate-50/70 dark:bg-zinc-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <Store className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-zinc-50">
                Acta de Finiquito y Liquidación
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {actaData.agencyName} • {actaData.periodo} • {actaData.moneda}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-50 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-xs font-mono tabular-nums">
          <div className="bg-slate-50/70 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl p-4 flex items-center justify-between font-sans">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-zinc-50">{actaData.agencyName}</div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">Punto de Venta Oficial • Moneda: {actaData.moneda}</div>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold uppercase border ${
                actaData.saldoFinal > 0
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                  : actaData.saldoFinal < 0
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-200/80 dark:border-white/10'
              }`}
            >
              {actaData.status}
            </span>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-white/10 rounded-xl p-4 space-y-2.5 shadow-xs">
            <div className="flex justify-between text-slate-500 dark:text-zinc-400">
              <span>Saldo Arrastre Anterior:</span>
              <span className="text-slate-900 dark:text-zinc-50 font-medium">{formatCurrency(actaData.saldoAnterior, actaData.moneda)}</span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-zinc-400">
              <span>Venta Bruta:</span>
              <span className="text-slate-900 dark:text-zinc-50 font-medium">{formatCurrency(actaData.ventaBruta, actaData.moneda)}</span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-zinc-400">
              <span>Comisión Taquilla (-):</span>
              <span className="text-slate-900 dark:text-zinc-50">-{formatCurrency(actaData.comision, actaData.moneda)}</span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-zinc-400">
              <span>Premios Pagados (-):</span>
              <span className="text-slate-900 dark:text-zinc-50">-{formatCurrency(actaData.premios, actaData.moneda)}</span>
            </div>
            <div className="flex justify-between text-slate-900 dark:text-zinc-50 font-semibold border-t border-slate-200/80 dark:border-white/10 pt-2">
              <span>Venta Neta Ciclo:</span>
              <span>{formatCurrency(actaData.ventaNeta, actaData.moneda)}</span>
            </div>
            {actaData.participacionPct > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Participación Concesionario ({actaData.participacionPct}%):</span>
                <span>+{formatCurrency(actaData.participacionMonto, actaData.moneda)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500 dark:text-zinc-400">
              <span>Cobros Ordinarios / Bancos (-):</span>
              <span className="text-slate-900 dark:text-zinc-50">-{formatCurrency(actaData.cobros, actaData.moneda)}</span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-zinc-400">
              <span>Gastos de Agencia (-):</span>
              <span className="text-slate-900 dark:text-zinc-50">-{formatCurrency(actaData.gastos, actaData.moneda)}</span>
            </div>
            <div className="flex justify-between items-center text-sm font-bold border-t border-slate-200/80 dark:border-white/10 pt-2.5 text-slate-900 dark:text-zinc-50">
              <span>Balance Final:</span>
              <span
                className={
                  actaData.saldoFinal > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : actaData.saldoFinal < 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-zinc-50'
                }
              >
                {formatCurrency(actaData.saldoFinal, actaData.moneda)}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-zinc-900/60">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-zinc-200 font-semibold text-xs transition-colors cursor-pointer"
          >
            Cerrar
          </button>
          <button
            onClick={handlePrint}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer shadow-xs"
          >
            <Printer className="w-4 h-4" strokeWidth={1.75} />
            <span>Imprimir / Exportar PDF</span>
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
