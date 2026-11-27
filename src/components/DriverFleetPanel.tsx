import React, { useEffect, useState } from 'react';
import { Truck, Play, Pause, Radio, CheckCircle2, Clock, Plus } from 'lucide-react';
import type { CheckInRecord, ClientSite, DriverRoute, StaffProfile, UserRole, VehicleKmLog } from '../types';
import { apiRequest } from '../lib/api';
import { FleetLiveMap } from './FleetLiveMap';

interface DriverFleetPanelProps {
  mapsApiKey: string;
  role: UserRole;
  staff: StaffProfile[];
  sites: ClientSite[];
  checkIns: CheckInRecord[];
  routes: DriverRoute[];
  kmLogs: VehicleKmLog[];
  reimbursementRatePerKm: number;
  onRefresh: () => Promise<void>;
}

export function DriverFleetPanel({
  mapsApiKey,
  role,
  staff,
  sites,
  checkIns,
  routes,
  kmLogs,
  reimbursementRatePerKm,
  onRefresh,
}: DriverFleetPanelProps) {
  const [selectedRouteId, setSelectedRouteId] = useState(routes[0]?.id || '');
  const [playbackIndex, setPlaybackIndex] = useState<number | null>(null);
  const [playingPlayback, setPlayingPlayback] = useState(false);
  const [liveBroadcasting, setLiveBroadcasting] = useState(false);

  // Km Logging Form
  const drivers = staff.filter((s) => s.role === 'driver');
  const [driverId, setDriverId] = useState(drivers[0]?.id || '');
  const [startKm, setStartKm] = useState('48317');
  const [endKm, setEndKm] = useState('48358');
  const [routeSummary, setRouteSummary] = useState('');
  const [submittingKm, setSubmittingKm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRoute = routes.find((r) => r.id === selectedRouteId) || routes[0];

  useEffect(() => {
    if (!activeRoute && routes[0]) {
      setSelectedRouteId(routes[0].id);
    }
  }, [routes, activeRoute]);

  // Full-day route playback animation
  useEffect(() => {
    if (!playingPlayback || !activeRoute) return;
    const maxIdx = Math.max(0, activeRoute.breadcrumbs.length - 1);
    const timer = setInterval(() => {
      setPlaybackIndex((prev) => {
        const next = (prev === null ? 0 : prev) + 1;
        if (next > maxIdx) {
          setPlayingPlayback(false);
          return null;
        }
        return next;
      });
    }, 900);
    return () => clearInterval(timer);
  }, [playingPlayback, activeRoute]);

  // Real-time live GPS broadcast step
  useEffect(() => {
    if (!liveBroadcasting || !activeRoute) return;
    const timer = setInterval(async () => {
      const last = activeRoute.breadcrumbs[activeRoute.breadcrumbs.length - 1];
      if (!last) return;
      const target = activeRoute.stops[activeRoute.stops.length - 1];
      const dLat = target ? (target.lat - last.lat) * 0.25 : 0.0025;
      const dLng = target ? (target.lng - last.lng) * 0.25 : -0.0012;

      try {
        await apiRequest('/api/driver/location', {
          method: 'POST',
          body: JSON.stringify({
            routeId: activeRoute.id,
            lat: Number((last.lat + dLat).toFixed(5)),
            lng: Number((last.lng + dLng).toFixed(5)),
            speedKmh: 48 + Math.round(Math.random() * 14),
            heading: 345,
            stopLabel: 'Live GPS Telemetry',
          }),
        });
      } catch {
        setLiveBroadcasting(false);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [liveBroadcasting, activeRoute]);

  async function handleLogKm(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingKm(true);
    setError(null);
    try {
      await apiRequest('/api/driver/km-logs', {
        method: 'POST',
        body: JSON.stringify({
          driverId: driverId || drivers[0]?.id,
          startKm: Number(startKm),
          endKm: Number(endKm),
          routeSummary,
        }),
      });
      setRouteSummary('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log kilometres.');
    } finally {
      setSubmittingKm(false);
    }
  }

  async function handleApproveKm(id: string, status: 'approved' | 'reimbursed') {
    await apiRequest(`/api/driver/km-logs/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await onRefresh();
  }

  const computedPreviewKm = Math.max(0, Number(endKm) - Number(startKm));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1917]">
            Real-Time Full-Day Fleet Tracking & Mileage Reimbursement
          </h2>
          <p className="text-sm text-[#6E655E] mt-0.5">
            Live Google Maps vehicle route tracking, full-day breadcrumb playback, and odometer
            reimbursement logging (${reimbursementRatePerKm.toFixed(2)}/km).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {routes.length > 0 && (
            <select
              value={activeRoute?.id || ''}
              onChange={(e) => {
                setSelectedRouteId(e.target.value);
                setPlaybackIndex(null);
                setPlayingPlayback(false);
              }}
              className="px-3 py-2 text-xs font-medium bg-white border border-[#DCD3C8] rounded-lg"
            >
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.driverName} · {r.vehiclePlate} ({r.totalKm} km)
                </option>
              ))}
            </select>
          )}

          {activeRoute && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (playingPlayback) {
                    setPlayingPlayback(false);
                  } else {
                    setPlaybackIndex(0);
                    setPlayingPlayback(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#DCD3C8] hover:bg-[#F5F2ED] rounded-lg transition-colors"
              >
                {playingPlayback ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playingPlayback ? 'Pause Replay' : 'Replay Full-Day Route'}</span>
              </button>

              <button
                type="button"
                onClick={() => setLiveBroadcasting((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                  liveBroadcasting
                    ? 'bg-emerald-700 text-white'
                    : 'bg-[#7C4D1E] text-white hover:bg-[#5C3815]'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{liveBroadcasting ? 'Broadcasting Live GPS' : 'Stream Live Car GPS'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Interactive Google Map + Route Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-[#E5E0DA] rounded-xl p-5">
          <FleetLiveMap
            apiKey={mapsApiKey}
            sites={sites}
            checkIns={checkIns}
            routes={routes}
            selectedRouteId={activeRoute?.id || ''}
            playbackIndex={playbackIndex}
            heightClass="h-[440px]"
          />

          {activeRoute && activeRoute.breadcrumbs.length > 1 && (
            <div className="mt-4 pt-3 border-t border-[#EFEAE4] flex items-center gap-4">
              <span className="text-xs font-medium text-[#57504A] whitespace-nowrap">
                Route Timeline Scrubber
              </span>
              <input
                type="range"
                min={0}
                max={activeRoute.breadcrumbs.length - 1}
                value={playbackIndex ?? activeRoute.breadcrumbs.length - 1}
                onChange={(e) => {
                  setPlayingPlayback(false);
                  setPlaybackIndex(Number(e.target.value));
                }}
                className="flex-1 accent-[#7C4D1E]"
              />
              <span className="text-xs font-mono tabular-nums text-[#1C1917] whitespace-nowrap">
                Point {(playbackIndex ?? activeRoute.breadcrumbs.length - 1) + 1}/
                {activeRoute.breadcrumbs.length}
              </span>
            </div>
          )}
        </div>

        {/* Route Stops & Breadcrumb Feed */}
        <div className="bg-white border border-[#E5E0DA] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#7C4D1E]" />
                <h3 className="text-sm font-semibold text-[#1C1917]">
                  {activeRoute ? `${activeRoute.driverName}'s Route` : 'No Active Route'}
                </h3>
              </div>
              {activeRoute && (
                <span className="font-mono text-xs font-semibold text-[#7C4D1E]">
                  {activeRoute.totalKm.toFixed(1)} km
                </span>
              )}
            </div>

            {activeRoute ? (
              <div className="space-y-3">
                {activeRoute.stops.map((stop, idx) => (
                  <div
                    key={`${stop.siteId}-${idx}`}
                    className="p-3 rounded-lg border border-[#EFEAE4] bg-[#FAF9F7]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1C1917]">
                        0{idx + 1}. {stop.siteName}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          stop.status === 'completed'
                            ? 'text-emerald-700'
                            : stop.status === 'en_route'
                              ? 'text-[#7C4D1E]'
                              : 'text-[#6E655E]'
                        }`}
                      >
                        {stop.status === 'completed'
                          ? `Arrived ${stop.arrivedAt}`
                          : stop.status === 'en_route'
                            ? `ETA ${stop.eta}`
                            : `Planned ${stop.eta}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6E655E] mt-1">{stop.address}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#6E655E]">Select a driver route to inspect stops.</p>
            )}
          </div>

          {activeRoute && (
            <div className="mt-4 pt-3 border-t border-[#EFEAE4] text-xs text-[#6E655E]">
              Vehicle: <span className="font-medium text-[#1C1917]">{activeRoute.vehicleModel}</span> ·{' '}
              <span className="font-mono">{activeRoute.vehiclePlate}</span>
            </div>
          )}
        </div>
      </div>

      {/* Car Kilometres Logging & Reimbursement */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleLogKm}
          className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#7C4D1E]" />
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Log Car Kilometres for Reimbursement
            </h3>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {role === 'admin' && drivers.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Driver</label>
              <select
                value={driverId || drivers[0]?.id || ''}
                onChange={(e) => setDriverId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.vehiclePlate})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Start Odometer (km)</label>
              <input
                type="number"
                required
                value={startKm}
                onChange={(e) => setStartKm(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">End Odometer (km)</label>
              <input
                type="number"
                required
                value={endKm}
                onChange={(e) => setEndKm(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#DCD3C8] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#44403C] mb-1">Route & Stops Covered</label>
            <input
              type="text"
              required
              value={routeSummary}
              onChange={(e) => setRouteSummary(e.target.value)}
              placeholder="Congress Ave -> South Lamar -> Mueller Hub"
              className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
            />
          </div>

          <div className="flex items-center justify-between px-3 py-2.5 bg-[#FAF9F7] border border-[#EFEAE4] rounded-lg text-xs">
            <span className="text-[#6E655E]">Calculated Reimbursement</span>
            <span className="font-mono font-semibold text-[#1C1917]">
              {computedPreviewKm.toFixed(1)} km · $
              {(computedPreviewKm * reimbursementRatePerKm).toFixed(2)}
            </span>
          </div>

          <button
            type="submit"
            disabled={submittingKm}
            className="w-full py-2.5 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] disabled:opacity-60 rounded-lg transition-colors"
          >
            {submittingKm ? 'Submitting...' : 'Submit Kilometre Log'}
          </button>
        </form>

        <div className="lg:col-span-2 bg-white border border-[#E5E0DA] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E0DA] bg-[#FAF9F7]">
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Travel Reimbursement Ledger (${reimbursementRatePerKm.toFixed(2)}/km)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E0DA] text-[11px] font-semibold text-[#6E655E]">
                  <th className="py-3 px-4">Driver & Vehicle</th>
                  <th className="py-3 px-4">Route</th>
                  <th className="py-3 px-3 text-right">Odometer</th>
                  <th className="py-3 px-3 text-right">Distance</th>
                  <th className="py-3 px-3 text-right">Reimb.</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAE4] text-xs">
                {kmLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAF9F7]">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#1C1917]">{log.driverName}</p>
                      <p className="text-[11px] font-mono text-[#6E655E]">
                        {log.vehiclePlate} · {log.date}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[#44403C]">{log.routeSummary}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#6E655E]">
                      {log.startKm}→{log.endKm}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">
                      {log.distanceKm} km
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#1C1917]">
                      ${log.reimbursementAmount.toFixed(2)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            log.status === 'reimbursed' || log.status === 'approved'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {log.status === 'pending' ? (
                            <Clock className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {log.status === 'approved'
                              ? 'Approved'
                              : log.status === 'reimbursed'
                                ? 'Reimbursed'
                                : 'Pending'}
                          </span>
                        </span>
                        {role === 'admin' && log.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleApproveKm(log.id, 'approved')}
                            className="px-2 py-1 text-[11px] border border-[#DCD3C8] rounded hover:bg-[#F5F2ED]"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
