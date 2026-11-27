import React, { useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Download,
  FileText,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import type { LaborLawConfig, LaborLawPreset, PayrollRecord, UserRole } from '../types';
import { apiRequest } from '../lib/api';
import { downloadPayrollCsv, downloadPayrollPdf } from '../lib/pdfExport';

interface PayrollPanelProps {
  payroll: PayrollRecord[];
  role: UserRole;
  weekStart: string;
  onRefresh: () => Promise<void>;
}

export function PayrollPanel({ payroll, role, weekStart, onRefresh }: PayrollPanelProps) {
  const [preset, setPreset] = useState<LaborLawPreset>('flsa_weekly');
  const [weeklyRegularCap, setWeeklyRegularCap] = useState(40);
  const [dailyOvertimeThreshold, setDailyOvertimeThreshold] = useState(8);
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(1.5);
  const [dailyDoubleTimeThreshold, setDailyDoubleTimeThreshold] = useState(12);
  const [doubleTimeMultiplier, setDoubleTimeMultiplier] = useState(2.0);
  const [generating, setGenerating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const weekRecords = payroll.filter((p) => p.weekStart === weekStart || payroll.length > 0);
  const displayRecords = weekRecords.length > 0 ? weekRecords : payroll;

  const totals = displayRecords.reduce(
    (acc, r) => ({
      regularHours: acc.regularHours + r.regularHours,
      overtimeHours: acc.overtimeHours + r.overtimeHours,
      doubleTimeHours: acc.doubleTimeHours + r.doubleTimeHours,
      tipsEarned: acc.tipsEarned + r.tipsEarned,
      travelReimbursement: acc.travelReimbursement + r.travelReimbursement,
      grossPay: acc.grossPay + r.grossPay,
      verifiedShifts: acc.verifiedShifts + r.verifiedGpsShifts,
      totalShifts: acc.totalShifts + r.totalShifts,
      alerts: acc.alerts + r.gpsAlertCount,
    }),
    {
      regularHours: 0,
      overtimeHours: 0,
      doubleTimeHours: 0,
      tipsEarned: 0,
      travelReimbursement: 0,
      grossPay: 0,
      verifiedShifts: 0,
      totalShifts: 0,
      alerts: 0,
    }
  );

  async function handleRecalculate() {
    setGenerating(true);
    setFeedbackMsg(null);
    const laborLaw: Partial<LaborLawConfig> =
      preset === 'custom'
        ? {
            preset: 'custom',
            weeklyRegularCap,
            dailyOvertimeThreshold,
            overtimeMultiplier,
            dailyDoubleTimeThreshold,
            doubleTimeMultiplier,
          }
        : { preset };

    try {
      await apiRequest('/api/payroll/generate', {
        method: 'POST',
        body: JSON.stringify({ weekStart, laborLaw }),
      });
      await onRefresh();
      setFeedbackMsg('Payroll recalculated from live shifts, GPS verification logs, tips, and approved mileage.');
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'Failed to recalculate payroll.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleStatusChange(id: string, status: 'draft' | 'approved' | 'processed') {
    setUpdatingId(id);
    try {
      await apiRequest(`/api/payroll/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1917]">
            Automated Payroll & Overtime Engine
          </h2>
          <p className="text-sm text-[#6E655E] mt-0.5">
            Calculates regular, overtime, double-time, client tips, and car km reimbursements from
            verified GPS shift logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => downloadPayrollCsv(displayRecords, weekStart)}
            disabled={displayRecords.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#DCD3C8] hover:bg-[#F5F2ED] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => downloadPayrollPdf(displayRecords, weekStart)}
            disabled={displayRecords.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#DCD3C8] hover:bg-[#F5F2ED] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Download PDF Report</span>
          </button>
          {role === 'admin' && (
            <button
              type="button"
              onClick={handleRecalculate}
              disabled={generating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
              <span>{generating ? 'Calculating...' : 'Run Automated Calculation'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-[#E5E0DA] rounded-xl p-4">
          <p className="text-xs text-[#6E655E]">Total Gross Payroll</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
            ${totals.grossPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-xs text-[#6E655E] mt-1">{displayRecords.length} active payees</p>
        </div>
        <div className="bg-white border border-[#E5E0DA] rounded-xl p-4">
          <p className="text-xs text-[#6E655E]">Regular Hours</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
            {totals.regularHours.toFixed(1)}h
          </p>
          <p className="text-xs text-[#6E655E] mt-1">Base straight-time</p>
        </div>
        <div className="bg-white border border-[#E5E0DA] rounded-xl p-4">
          <p className="text-xs text-[#6E655E]">Overtime & Double-Time</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-amber-700 mt-1">
            {(totals.overtimeHours + totals.doubleTimeHours).toFixed(1)}h
          </p>
          <p className="text-xs text-[#6E655E] mt-1">
            {totals.overtimeHours.toFixed(1)}h @ 1.5x · {totals.doubleTimeHours.toFixed(1)}h @ 2.0x
          </p>
        </div>
        <div className="bg-white border border-[#E5E0DA] rounded-xl p-4">
          <p className="text-xs text-[#6E655E]">Tips + Travel Reimb.</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
            ${(totals.tipsEarned + totals.travelReimbursement).toFixed(2)}
          </p>
          <p className="text-xs text-[#6E655E] mt-1">
            Tips ${totals.tipsEarned.toFixed(2)} · Km ${totals.travelReimbursement.toFixed(2)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E0DA] rounded-xl p-4">
          <p className="text-xs text-[#6E655E]">GPS Shift Audit</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
            {totals.verifiedShifts}/{totals.totalShifts}
          </p>
          <p className="text-xs text-[#6E655E] mt-1">
            {totals.alerts > 0 ? `${totals.alerts} geofence alert(s)` : 'All check-ins verified'}
          </p>
        </div>
      </div>

      {/* Labor Law Rule Selector (Admin) */}
      {role === 'admin' && (
        <div className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#7C4D1E]" />
              <h3 className="text-sm font-semibold text-[#1C1917]">
                Local Labor Law Overtime Policy
              </h3>
            </div>
            <span className="text-xs text-[#6E655E]">
              Active Rule: {displayRecords[0]?.laborLawLabel || 'Federal FLSA (>40h/wk @ 1.5x)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'flsa_weekly', label: 'Federal FLSA (>40h/wk @ 1.5x)' },
                { id: 'daily_weekly_ca', label: 'Daily + Weekly (>8h/day @ 1.5x, >12h @ 2.0x)' },
                { id: 'custom', label: 'Custom Jurisdiction Rules' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  preset === opt.id
                    ? 'border-[#7C4D1E] bg-[#7C4D1E]/10 text-[#5C3815]'
                    : 'border-[#E5E0DA] bg-[#FAF9F7] text-[#57504A] hover:text-[#1C1917]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-[#EFEAE4]">
              <div>
                <label className="block text-[11px] font-medium text-[#57504A] mb-1">
                  Weekly Regular Cap (h)
                </label>
                <input
                  type="number"
                  min={20}
                  max={60}
                  value={weeklyRegularCap}
                  onChange={(e) => setWeeklyRegularCap(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57504A] mb-1">
                  Daily OT Threshold (h)
                </label>
                <input
                  type="number"
                  min={4}
                  max={16}
                  value={dailyOvertimeThreshold}
                  onChange={(e) => setDailyOvertimeThreshold(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57504A] mb-1">
                  OT Multiplier (x)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={1.1}
                  max={3}
                  value={overtimeMultiplier}
                  onChange={(e) => setOvertimeMultiplier(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57504A] mb-1">
                  Double-Time After (h/day)
                </label>
                <input
                  type="number"
                  min={8}
                  max={20}
                  value={dailyDoubleTimeThreshold}
                  onChange={(e) => setDailyDoubleTimeThreshold(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57504A] mb-1">
                  Double-Time Mult (x)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={1.5}
                  max={3.5}
                  value={doubleTimeMultiplier}
                  onChange={(e) => setDoubleTimeMultiplier(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-md"
                />
              </div>
            </div>
          )}

          {feedbackMsg && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {feedbackMsg}
            </p>
          )}
        </div>
      )}

      {/* Payroll Ledger Table */}
      <div className="bg-white border border-[#E5E0DA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E0DA] bg-[#FAF9F7] text-[11px] font-semibold text-[#6E655E]">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-3 text-right">Rate</th>
                <th className="py-3 px-3 text-right">Reg (h)</th>
                <th className="py-3 px-3 text-right">OT (h)</th>
                <th className="py-3 px-3 text-right">DT (h)</th>
                <th className="py-3 px-3 text-right">Tips</th>
                <th className="py-3 px-3 text-right">Travel</th>
                <th className="py-3 px-3 text-right">Gross Pay</th>
                <th className="py-3 px-3">GPS Shift Verification</th>
                <th className="py-3 px-4">Status & Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAE4] text-sm">
              {displayRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-xs text-[#6E655E]">
                    No payroll records generated for this period yet.
                  </td>
                </tr>
              ) : (
                displayRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#FAF9F7] transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#1C1917]">{rec.staffName}</p>
                      <p className="text-xs text-[#6E655E]">
                        {rec.role === 'driver' ? 'Fleet Driver' : 'Cleaning Staff'} · {rec.periodLabel}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#44403C]">
                      ${rec.hourlyRate.toFixed(2)}/h
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                      {rec.regularHours.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-amber-700 font-medium">
                      {rec.overtimeHours.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#44403C]">
                      {rec.doubleTimeHours.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-emerald-700">
                      ${rec.tipsEarned.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#44403C]">
                      ${rec.travelReimbursement.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#1C1917]">
                      ${rec.grossPay.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <div className="flex items-center gap-1.5">
                        {rec.gpsAlertCount > 0 ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        )}
                        <span className="font-mono tabular-nums">
                          {rec.verifiedGpsShifts}/{rec.totalShifts} verified
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            rec.status === 'processed'
                              ? 'text-emerald-700'
                              : rec.status === 'approved'
                                ? 'text-[#7C4D1E]'
                                : 'text-[#6E655E]'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {rec.status === 'processed'
                              ? 'Processed'
                              : rec.status === 'approved'
                                ? 'Approved'
                                : 'Draft'}
                          </span>
                        </span>
                        {role === 'admin' && rec.status !== 'processed' && (
                          <button
                            type="button"
                            disabled={updatingId === rec.id}
                            onClick={() =>
                              handleStatusChange(
                                rec.id,
                                rec.status === 'draft' ? 'approved' : 'processed'
                              )
                            }
                            className="px-2.5 py-1 text-[11px] font-medium text-[#1C1917] border border-[#DCD3C8] hover:bg-[#F5F2ED] rounded-md transition-colors whitespace-nowrap"
                          >
                            {rec.status === 'draft' ? 'Approve' : 'Mark Paid'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
