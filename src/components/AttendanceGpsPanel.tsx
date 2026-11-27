import React, { useState } from 'react';
import { MapPin, CheckCircle2, AlertTriangle, LogIn, LogOut, LocateFixed } from 'lucide-react';
import type { CheckInRecord, WeeklyShift } from '../types';
import { apiRequest } from '../lib/api';

interface AttendanceGpsPanelProps {
  shifts: WeeklyShift[];
  checkIns: CheckInRecord[];
  onRefresh: () => Promise<void>;
}

export function AttendanceGpsPanel({ shifts, checkIns, onRefresh }: AttendanceGpsPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [simulateOffsite, setSimulateOffsite] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function performCheck(shift: WeeklyShift, action: 'check_in' | 'check_out', useDeviceGps: boolean) {
    setBusyId(shift.id);
    setStatusMessage(null);

    try {
      let lat = shift.siteLat + (simulateOffsite ? 0.0042 : 0.0002);
      let lng = shift.siteLng + (simulateOffsite ? 0.0038 : -0.0001);
      let gpsSource: 'device_gps' | 'site_simulator' = 'site_simulator';

      if (useDeviceGps && 'geolocation' in navigator) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 6000,
          });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
        gpsSource = 'device_gps';
      }

      const record = await apiRequest<CheckInRecord>('/api/checkins', {
        method: 'POST',
        body: JSON.stringify({
          shiftId: shift.id,
          action,
          lat,
          lng,
          gpsSource,
        }),
      });

      setStatusMessage(
        record.verifiedOnSite
          ? `${record.staffName} ${action === 'check_in' ? 'checked in' : 'checked out'} verified on-site (${record.distanceMeters}m from pin).`
          : `Location Alert: ${record.staffName} recorded ${record.distanceMeters}m outside ${record.siteName} geofence.`
      );
      await onRefresh();
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? err.message
          : 'Device GPS unavailable — use Verify at Site GPS button for preview testing.'
      );
    } finally {
      setBusyId(null);
    }
  }

  const actionableShifts = shifts.filter((s) => s.status !== 'completed');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1917]">
            Real-Time GPS Check-Ins & Site Attendance Security
          </h2>
          <p className="text-sm text-[#6E655E] mt-0.5">
            Verifies crew coordinates against client site geofence radius and dispatches urgent
            location alerts on mismatch.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#57504A] bg-white border border-[#E5E0DA] px-3 py-2 rounded-lg cursor-pointer">
          <input
            type="checkbox"
            checked={simulateOffsite}
            onChange={(e) => setSimulateOffsite(e.target.checked)}
            className="rounded border-[#DCD3C8]"
          />
          <span>Test Off-Site Geofence Alert (+450m offset)</span>
        </label>
      </div>

      {statusMessage && (
        <div className="px-4 py-3 text-xs bg-white border border-[#DCD3C8] rounded-xl text-[#1C1917]">
          {statusMessage}
        </div>
      )}

      {/* Active Shift Check-In Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {actionableShifts.length === 0 ? (
          <div className="col-span-full bg-white border border-[#E5E0DA] rounded-xl p-8 text-center text-xs text-[#6E655E]">
            All assigned shifts for this week are completed.
          </div>
        ) : (
          actionableShifts.map((shift) => {
            const isCheckedIn = shift.status === 'checked_in' || shift.status === 'alert';
            const nextAction = isCheckedIn ? 'check_out' : 'check_in';
            const isBusy = busyId === shift.id;

            return (
              <div
                key={shift.id}
                className="bg-white border border-[#E5E0DA] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#1C1917]">{shift.siteName}</p>
                      <p className="text-xs text-[#6E655E] mt-0.5">
                        {shift.staffName} · {shift.dayLabel} {shift.date}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        shift.status === 'checked_in'
                          ? 'text-emerald-700'
                          : shift.status === 'alert'
                            ? 'text-red-700'
                            : 'text-[#6E655E]'
                      }`}
                    >
                      {shift.status === 'checked_in'
                        ? 'On-Site'
                        : shift.status === 'alert'
                          ? 'Location Alert'
                          : 'Scheduled'}
                    </span>
                  </div>
                  <p className="text-xs text-[#57504A] mt-2">{shift.siteAddress}</p>
                  <p className="text-xs font-mono tabular-nums text-[#6E655E] mt-1">
                    Shift: {shift.startTime}–{shift.endTime} ({shift.scheduledHours}h)
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-[#EFEAE4]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => performCheck(shift, nextAction, true)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {nextAction === 'check_in' ? (
                      <LogIn className="w-3.5 h-3.5" />
                    ) : (
                      <LogOut className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isBusy
                        ? 'Verifying GPS...'
                        : nextAction === 'check_in'
                          ? 'GPS Check-In'
                          : 'GPS Check-Out'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => performCheck(shift, nextAction, false)}
                    title="Simulate site GPS coordinates for testing"
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF9F7] border border-[#DCD3C8] hover:bg-[#EFEAE4] rounded-lg transition-colors"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>Sim GPS</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Site Attendance Verification Log */}
      <div className="bg-white border border-[#E5E0DA] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E0DA] bg-[#FAF9F7]">
          <h3 className="text-sm font-semibold text-[#1C1917]">
            Verified Site Attendance Audit Log
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E0DA] text-[11px] font-semibold text-[#6E655E]">
                <th className="py-3 px-4">Staff Member</th>
                <th className="py-3 px-4">Site</th>
                <th className="py-3 px-3">Event</th>
                <th className="py-3 px-3">Coordinates</th>
                <th className="py-3 px-3 text-right">Distance</th>
                <th className="py-3 px-4">Verification</th>
                <th className="py-3 px-4">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAE4] text-xs">
              {checkIns.map((rec) => (
                <tr key={rec.id} className="hover:bg-[#FAF9F7]">
                  <td className="py-3 px-4 font-medium text-[#1C1917]">{rec.staffName}</td>
                  <td className="py-3 px-4 text-[#44403C]">{rec.siteName}</td>
                  <td className="py-3 px-3 text-[#44403C]">
                    {rec.action === 'check_in' ? 'Check-In' : 'Check-Out'}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-[#6E655E]">
                    {rec.lat.toFixed(4)}, {rec.lng.toFixed(4)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {rec.distanceMeters}m / {rec.geofenceRadiusM}m
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        rec.verifiedOnSite ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {rec.verifiedOnSite ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {rec.verifiedOnSite ? 'Verified On-Site' : 'Outside Geofence'}
                      </span>
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-[#6E655E]">
                    {new Date(rec.timestamp).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
