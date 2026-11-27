import type { PayrollRecord } from '../types';

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function padRight(str: string, width: number): string {
  if (str.length >= width) return str.slice(0, width - 1) + ' ';
  return str + ' '.repeat(width - str.length);
}

function padLeft(str: string, width: number): string {
  if (str.length >= width) return str.slice(0, width);
  return ' '.repeat(width - str.length) + str;
}

export function downloadPayrollCsv(records: PayrollRecord[], weekStart: string) {
  const headers = [
    'Employee',
    'Role',
    'Period',
    'Labor Law Rule',
    'Regular Hours',
    'Overtime Hours (1.5x)',
    'Double-Time Hours (2.0x)',
    'Hourly Rate ($)',
    'Regular Pay ($)',
    'Overtime Pay ($)',
    'Double-Time Pay ($)',
    'Client Tips ($)',
    'Travel Reimbursement ($)',
    'Gross Salary ($)',
    'GPS Verified Shifts',
    'Total Shifts',
    'GPS Alerts',
    'Status',
  ];

  const rows = records.map((r) => [
    r.staffName,
    r.role,
    r.periodLabel,
    r.laborLawLabel,
    r.regularHours.toFixed(2),
    r.overtimeHours.toFixed(2),
    r.doubleTimeHours.toFixed(2),
    r.hourlyRate.toFixed(2),
    r.regularPay.toFixed(2),
    r.overtimePay.toFixed(2),
    r.doubleTimePay.toFixed(2),
    r.tipsEarned.toFixed(2),
    r.travelReimbursement.toFixed(2),
    r.grossPay.toFixed(2),
    String(r.verifiedGpsShifts),
    String(r.totalShifts),
    String(r.gpsAlertCount),
    r.status,
  ]);

  const csvContent = [headers, ...rows]
    .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `jab-cleaning-payroll-${weekStart}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadPayrollPdf(records: PayrollRecord[], weekStart: string) {
  const totalGross = records.reduce((s, r) => s + r.grossPay, 0);
  const totalReg = records.reduce((s, r) => s + r.regularHours, 0);
  const totalOt = records.reduce((s, r) => s + r.overtimeHours, 0);
  const totalDt = records.reduce((s, r) => s + r.doubleTimeHours, 0);
  const totalTips = records.reduce((s, r) => s + r.tipsEarned, 0);
  const totalTravel = records.reduce((s, r) => s + r.travelReimbursement, 0);
  const ruleLabel = records[0]?.laborLawLabel || 'Federal FLSA (>40h/wk @ 1.5x)';

  const lines: string[] = [
    'JAB CLEANING SERVICE LLC - AUTOMATED PAYROLL REPORT',
    `Pay Period: Week of ${weekStart}   Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    `Labor Law Policy: ${ruleLabel}`,
    '----------------------------------------------------------------------------------------------------',
    `${padRight('Employee', 20)}${padRight('Role', 8)}${padLeft('Reg(h)', 8)}${padLeft('OT(h)', 7)}${padLeft('DT(h)', 7)}${padLeft('Tips', 9)}${padLeft('Travel', 9)}${padLeft('Gross($)', 11)}  ${padRight('GPS Audit', 11)}${padRight('Status', 9)}`,
    '----------------------------------------------------------------------------------------------------',
  ];

  for (const r of records) {
    const gpsSummary = `${r.verifiedGpsShifts}/${r.totalShifts}${r.gpsAlertCount > 0 ? '!' : ' OK'}`;
    lines.push(
      `${padRight(r.staffName, 20)}${padRight(r.role.toUpperCase(), 8)}${padLeft(r.regularHours.toFixed(1), 8)}${padLeft(r.overtimeHours.toFixed(1), 7)}${padLeft(r.doubleTimeHours.toFixed(1), 7)}${padLeft('$' + r.tipsEarned.toFixed(2), 9)}${padLeft('$' + r.travelReimbursement.toFixed(2), 9)}${padLeft('$' + r.grossPay.toFixed(2), 11)}  ${padRight(gpsSummary, 11)}${padRight(r.status.toUpperCase(), 9)}`
    );
  }

  lines.push('----------------------------------------------------------------------------------------------------');
  lines.push(
    `${padRight('TOTALS', 28)}${padLeft(totalReg.toFixed(1), 8)}${padLeft(totalOt.toFixed(1), 7)}${padLeft(totalDt.toFixed(1), 7)}${padLeft('$' + totalTips.toFixed(2), 9)}${padLeft('$' + totalTravel.toFixed(2), 9)}${padLeft('$' + totalGross.toFixed(2), 11)}`
  );
  lines.push('');
  lines.push('Notes: Travel reimbursement calculated at $0.67/km on approved fleet odometer logs.');
  lines.push('GPS Audit column reflects verified on-site geofence check-ins per scheduled shift.');

  // Build valid PDF-1.4 document with Courier monospace font for aligned columns
  const ops: string[] = ['BT', '/F1 9 Tf', '36 560 Td', '13 TL'];
  lines.forEach((line, idx) => {
    const escaped = escapePdfText(line);
    if (idx === 0) {
      ops.push(`(${escaped}) Tj`);
    } else {
      ops.push(`T* (${escaped}) Tj`);
    }
  });
  ops.push('ET');
  const streamContent = ops.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `jab-cleaning-payroll-${weekStart}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
