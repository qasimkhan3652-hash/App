/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Calendar,
  MapPin,
  Truck,
  Calculator,
  Building2,
  Lock,
  Bell,
  LogOut,
  Menu,
  X,
  ArrowUpRight,
  ShieldCheck,
  AlertTriangle,
  Star,
} from 'lucide-react';
import type { AuthUser, BootstrapPayload, UserRole } from './types';
import {
  fetchAuthStatus,
  fetchBootstrap,
  fetchPublicMapsConfig,
  setAuthToken,
  subscribeLiveEvents,
  type ExtendedAuthStatus,
} from './lib/api';
import { AuthGate } from './components/AuthGate';
import { WeeklySchedulePanel } from './components/WeeklySchedulePanel';
import { AttendanceGpsPanel } from './components/AttendanceGpsPanel';
import { DriverFleetPanel } from './components/DriverFleetPanel';
import { PayrollPanel } from './components/PayrollPanel';
import { ClientPortalPanel } from './components/ClientPortalPanel';
import { EncryptedVaultPanel } from './components/EncryptedVaultPanel';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { FleetLiveMap } from './components/FleetLiveMap';

type NavSection =
  | 'overview'
  | 'schedule'
  | 'attendance'
  | 'fleet'
  | 'payroll'
  | 'client'
  | 'vault';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, roles: ['admin', 'staff', 'driver', 'client'] },
  { id: 'schedule', label: 'Weekly Schedule', icon: Calendar, roles: ['admin', 'staff', 'driver'] },
  { id: 'attendance', label: 'GPS Attendance', icon: MapPin, roles: ['admin', 'staff', 'driver'] },
  { id: 'fleet', label: 'Fleet & Live Map', icon: Truck, roles: ['admin', 'driver'] },
  { id: 'payroll', label: 'Payroll & Reports', icon: Calculator, roles: ['admin', 'staff', 'driver'] },
  { id: 'client', label: 'Client Portal', icon: Building2, roles: ['admin', 'client'] },
  { id: 'vault', label: 'Encrypted Vault', icon: Lock, roles: ['admin', 'staff', 'driver', 'client'] },
];

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'HR Admin',
  staff: 'Cleaning Staff',
  driver: 'Fleet Driver',
  client: 'Client Portal',
};

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [mapsApiKey, setMapsApiKey] = useState('');
  const [authStatus, setAuthStatus] = useState<ExtendedAuthStatus | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Top-level Google Maps quota listener so banner persists across child unmounts
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const loadWorkspace = useCallback(async () => {
    const payload = await fetchBootstrap();
    setData(payload);
    setUser(payload.user);
  }, []);

  // Initial load: public Maps config + auth status
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [key, status] = await Promise.all([
          fetchPublicMapsConfig(),
          fetchAuthStatus(),
        ]);
        if (!active) return;
        setMapsApiKey(key);
        setAuthStatus(status);
        if (status.user) {
          setUser(status.user);
          await loadWorkspace();
        }
      } catch (err) {
        if (!active) return;
        setBootError(err instanceof Error ? err.message : 'Unable to connect to JAB Operations server.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadWorkspace]);

  // Real-time SSE updates while authenticated
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event === 'data_updated' || event === 'notification' || event === 'vehicle_location') {
        loadWorkspace().catch(() => {
          // ignore transient refresh failure
        });
      }
    });
    return unsubscribe;
  }, [user, loadWorkspace]);

  async function handleAuthenticated(authedUser: AuthUser) {
    setUser(authedUser);
    setBootError(null);
    setLoading(true);
    try {
      await loadWorkspace();
      setActiveSection(authedUser.role === 'client' ? 'client' : 'overview');
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Failed to load workspace.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setData(null);
    setNotificationsOpen(false);
    setActiveSection('overview');
    try {
      const freshStatus = await fetchAuthStatus();
      setAuthStatus(freshStatus);
    } catch {
      // keep existing status fallback
    }
  }

  const allowedNavItems = useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  }, [user]);

  useEffect(() => {
    if (user && allowedNavItems.length > 0 && !allowedNavItems.some((i) => i.id === activeSection)) {
      setActiveSection(allowedNavItems[0].id);
    }
  }, [user, allowedNavItems, activeSection]);

  const unreadCount = useMemo(() => {
    if (!data || !user) return 0;
    return data.notifications.filter((n) => !n.readBy.includes(user.id)).length;
  }, [data, user]);

  const weekStart = useMemo(() => {
    if (data?.shifts[0]?.weekStart) return data.shifts[0].weekStart;
    if (data?.payroll[0]?.weekStart) return data.payroll[0].weekStart;
    const now = new Date();
    const day = now.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diff);
    return monday.toISOString().slice(0, 10);
  }, [data]);

  const overviewStats = useMemo(() => {
    if (!data) {
      return {
        grossPayroll: 0,
        overtimeHours: 0,
        verifiedCheckIns: 0,
        totalCheckIns: 0,
        alertCheckIns: 0,
        fleetKm: 0,
        totalTips: 0,
        avgRating: '0.0',
      };
    }
    const grossPayroll = data.payroll.reduce((s, r) => s + r.grossPay, 0);
    const overtimeHours = data.payroll.reduce((s, r) => s + r.overtimeHours + r.doubleTimeHours, 0);
    const verifiedCheckIns = data.checkIns.filter((c) => c.verifiedOnSite).length;
    const alertCheckIns = data.checkIns.filter((c) => !c.verifiedOnSite).length;
    const fleetKm = data.kmLogs.reduce((s, k) => s + k.distanceKm, 0);
    const totalTips = data.feedback.reduce((s, f) => s + f.tipAmount, 0);
    const avgRating =
      data.feedback.length > 0
        ? (data.feedback.reduce((s, f) => s + f.rating, 0) / data.feedback.length).toFixed(1)
        : '5.0';

    return {
      grossPayroll,
      overtimeHours,
      verifiedCheckIns,
      totalCheckIns: data.checkIns.length,
      alertCheckIns,
      fleetKm,
      totalTips,
      avgRating,
    };
  }, [data]);

  const quotaBanner = quotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] text-[#1C1917]">
        {quotaBanner}
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="bg-white border border-[#E5E0DA] rounded-xl px-6 py-5 text-sm text-[#57504A]">
            Loading JAB Cleaning Service LLC Operations...
          </div>
        </div>
      </div>
    );
  }

  if (bootError && !user) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] text-[#1C1917]">
        {quotaBanner}
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md bg-white border border-red-200 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#1C1917]">Connection Error</h2>
            <p className="text-xs text-red-700">{bootError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium text-white bg-[#7C4D1E] rounded-lg"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !data) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] text-[#1C1917]">
        {quotaBanner}
        {authStatus ? (
          <AuthGate status={authStatus} onAuthenticated={handleAuthenticated} />
        ) : null}
      </div>
    );
  }

  const activeNavMeta = allowedNavItems.find((i) => i.id === activeSection) || allowedNavItems[0];

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#1C1917] flex flex-col">
      {quotaBanner}

      <div className="flex-1 flex min-h-0">
        {/* Desktop 240px Left Sidebar */}
        <aside className="hidden lg:flex lg:w-[240px] lg:shrink-0 lg:flex-col bg-[#F5F2ED] border-r border-[#E5E0DA]">
          <div className="p-5 border-b border-[#E5E0DA] flex items-center gap-3">
            <img
              src="/assets/aistudio/IMG-20261002-WA0195_d5729a10.jpg"
              alt="JAB Cleaning Service LLC"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg object-cover border border-[#D8CEC2] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#1C1917] truncate">JAB Cleaning</p>
              <p className="text-[11px] text-[#6E655E] truncate">HR, Payroll & Fleet</p>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-1">
            {allowedNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors text-left ${
                    active
                      ? 'bg-[#7C4D1E] text-white'
                      : 'text-[#44403C] hover:bg-[#EAE4DC] hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-[#E5E0DA] text-xs space-y-1">
            <p className="font-semibold text-[#1C1917] truncate">{user.name}</p>
            <p className="text-[11px] text-[#6E655E] truncate">
              {ROLE_LABELS[user.role]} · {user.email}
            </p>
          </div>
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden bg-black/25">
            <aside className="w-[260px] bg-[#F5F2ED] h-full border-r border-[#E5E0DA] flex flex-col">
              <div className="p-4 border-b border-[#E5E0DA] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/assets/aistudio/IMG-20261002-WA0195_d5729a10.jpg"
                    alt="JAB Cleaning Service LLC"
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-lg object-cover border border-[#D8CEC2]"
                  />
                  <span className="text-sm font-semibold text-[#1C1917]">JAB Cleaning</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-1.5 rounded-lg text-[#57504A] hover:bg-[#EAE4DC]"
                  aria-label="Close menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1">
                {allowedNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveSection(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors text-left ${
                        active
                          ? 'bg-[#7C4D1E] text-white'
                          : 'text-[#44403C] hover:bg-[#EAE4DC]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
            <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* 3-Zone Top Bar */}
          <header className="h-16 bg-white border-b border-[#E5E0DA] px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-[#E5E0DA] text-[#44403C] hover:bg-[#FAF9F7]"
                aria-label="Open navigation"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-sm lg:text-base font-semibold text-[#1C1917] truncate">
                  {activeNavMeta?.label || 'Overview'}
                </h1>
                <p className="text-[11px] text-[#6E655E] truncate">
                  {ROLE_LABELS[user.role]} · Week of {weekStart}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                className="relative inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF9F7] border border-[#DCD3C8] hover:bg-[#EFEAE4] rounded-lg transition-colors"
              >
                <Bell className="w-3.5 h-3.5 text-[#7C4D1E]" />
                <span className="hidden sm:inline">Notifications</span>
                {unreadCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-red-700">
                    ({unreadCount})
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#57504A] bg-white border border-[#DCD3C8] hover:bg-[#FAF9F7] rounded-lg transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
            {activeSection === 'overview' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-[#1C1917]">
                      Operations Command Overview
                    </h2>
                    <p className="text-sm text-[#6E655E] mt-0.5">
                      Live attendance security, weekly payroll exposure, fleet route mileage, and client
                      service ratings for JAB Cleaning Service LLC.
                    </p>
                  </div>
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {user.role !== 'client' ? (
                    <div className="bg-white border border-[#E5E0DA] rounded-xl p-5">
                      <p className="text-xs text-[#6E655E]">Weekly Gross Payroll</p>
                      <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
                        $
                        {overviewStats.grossPayroll.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </p>
                      <p className="text-xs text-[#6E655E] mt-1">
                        {overviewStats.overtimeHours.toFixed(1)}h overtime accounted
                      </p>
                    </div>
                  ) : (
                    <div className="bg-white border border-[#E5E0DA] rounded-xl p-5">
                      <p className="text-xs text-[#6E655E]">Verified Service Visits</p>
                      <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
                        {data.serviceHistory.length}
                      </p>
                      <p className="text-xs text-[#6E655E] mt-1">GPS site attendance confirmed</p>
                    </div>
                  )}

                  <div className="bg-white border border-[#E5E0DA] rounded-xl p-5">
                    <p className="text-xs text-[#6E655E]">GPS Attendance Verification</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
                      {overviewStats.verifiedCheckIns}/{overviewStats.totalCheckIns}
                    </p>
                    <p className="text-xs text-[#6E655E] mt-1">
                      {overviewStats.alertCheckIns > 0
                        ? `${overviewStats.alertCheckIns} geofence alert(s) active`
                        : 'All check-ins verified on-site'}
                    </p>
                  </div>

                  <div className="bg-white border border-[#E5E0DA] rounded-xl p-5">
                    <p className="text-xs text-[#6E655E]">Fleet Kilometres Logged</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
                      {overviewStats.fleetKm.toFixed(1)} km
                    </p>
                    <p className="text-xs text-[#6E655E] mt-1">
                      ${data.reimbursementRatePerKm.toFixed(2)}/km travel reimbursement
                    </p>
                  </div>

                  <div className="bg-white border border-[#E5E0DA] rounded-xl p-5">
                    <p className="text-xs text-[#6E655E]">Client Feedback & Tips</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#1C1917] mt-1">
                      {overviewStats.avgRating}/5 · ${overviewStats.totalTips.toFixed(0)}
                    </p>
                    <p className="text-xs text-[#6E655E] mt-1">
                      {data.feedback.length} client review(s) synced to payroll
                    </p>
                  </div>
                </div>

                {/* Live Fleet Map Preview + Alerts / Quick Actions */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {user.role === 'admin' || user.role === 'driver' ? (
                    <div className="lg:col-span-2 bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-[#1C1917]">
                            Real-Time Full-Day Fleet Route & Geofence Pins
                          </h3>
                          <p className="text-xs text-[#6E655E]">
                            Live GPS telemetry across active JAB vehicles and client properties
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSection('fleet')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#7C4D1E] hover:underline"
                        >
                          <span>Full Fleet Controls</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <FleetLiveMap
                        apiKey={mapsApiKey}
                        sites={data.sites}
                        checkIns={data.checkIns}
                        routes={data.routes}
                        selectedRouteId={data.routes[0]?.id || ''}
                        playbackIndex={null}
                        heightClass="h-[340px]"
                      />
                    </div>
                  ) : (
                    <div className="lg:col-span-2 bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#1C1917]">
                          {user.role === 'client'
                            ? 'Recent GPS-Verified Cleaning Visits'
                            : 'Assigned Weekly Shifts'}
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveSection(user.role === 'client' ? 'client' : 'attendance')
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#7C4D1E] hover:underline"
                        >
                          <span>{user.role === 'client' ? 'Rate & Tip Crew' : 'Check In Now'}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {user.role === 'client' ? (
                        <div className="space-y-3">
                          {data.serviceHistory.slice(0, 3).map((item) => (
                            <div
                              key={item.id}
                              className="p-4 rounded-lg border border-[#EFEAE4] bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-3"
                            >
                              <div>
                                <p className="text-sm font-semibold text-[#1C1917]">
                                  {item.siteName}
                                </p>
                                <p className="text-xs text-[#6E655E]">
                                  {item.date} · {item.crewNames.join(', ')} · {item.checkInTime}–
                                  {item.checkOutTime}
                                </p>
                              </div>
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                <ShieldCheck className="w-4 h-4" />
                                <span>GPS Verified</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {data.shifts.slice(0, 5).map((s) => (
                            <div
                              key={s.id}
                              className="p-3.5 rounded-lg border border-[#EFEAE4] bg-[#FAF9F7] flex items-center justify-between gap-3 text-xs"
                            >
                              <div>
                                <p className="font-semibold text-[#1C1917]">
                                  {s.siteName} · {s.dayLabel} ({s.date})
                                </p>
                                <p className="text-[#6E655E]">
                                  {s.startTime}–{s.endTime} ({s.scheduledHours}h) · {s.siteAddress}
                                </p>
                              </div>
                              <span className="font-mono text-[#7C4D1E] font-medium">
                                {s.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Urgent Alerts & Recent Tips */}
                  <div className="bg-white border border-[#E5E0DA] rounded-xl p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-[#1C1917]">
                          Live Alerts & Updates
                        </h3>
                        <button
                          type="button"
                          onClick={() => setNotificationsOpen(true)}
                          className="text-xs text-[#7C4D1E] hover:underline"
                        >
                          Open Drawer
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {data.notifications.slice(0, 4).map((n) => (
                          <div
                            key={n.id}
                            className="p-3 rounded-lg bg-[#FAF9F7] border border-[#EFEAE4] space-y-1"
                          >
                            <div className="flex items-center gap-1.5">
                              {n.priority === 'urgent' ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                              ) : (
                                <Bell className="w-3.5 h-3.5 text-[#7C4D1E] shrink-0" />
                              )}
                              <p className="text-xs font-semibold text-[#1C1917] truncate">
                                {n.title}
                              </p>
                            </div>
                            <p className="text-[11px] text-[#57504A] line-clamp-2">{n.message}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {data.feedback[0] && (
                      <div className="pt-3 border-t border-[#EFEAE4] space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#1C1917]">
                            <Star className="w-3.5 h-3.5 fill-[#7C4D1E] text-[#7C4D1E]" />
                            Latest Client Tip
                          </span>
                          <span className="font-mono font-semibold text-emerald-700">
                            +${data.feedback[0].tipAmount.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6E655E]">
                          {data.feedback[0].clientName} → {data.feedback[0].staffName}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'schedule' && (
              <WeeklySchedulePanel
                role={user.role}
                staff={data.staff}
                sites={data.sites}
                shifts={data.shifts}
                onRefresh={loadWorkspace}
              />
            )}

            {activeSection === 'attendance' && (
              <AttendanceGpsPanel
                shifts={data.shifts}
                checkIns={data.checkIns}
                onRefresh={loadWorkspace}
              />
            )}

            {activeSection === 'fleet' && (
              <DriverFleetPanel
                mapsApiKey={mapsApiKey}
                role={user.role}
                staff={data.staff}
                sites={data.sites}
                checkIns={data.checkIns}
                routes={data.routes}
                kmLogs={data.kmLogs}
                reimbursementRatePerKm={data.reimbursementRatePerKm}
                onRefresh={loadWorkspace}
              />
            )}

            {activeSection === 'payroll' && (
              <PayrollPanel
                payroll={data.payroll}
                role={user.role}
                weekStart={weekStart}
                onRefresh={loadWorkspace}
              />
            )}

            {activeSection === 'client' && (
              <ClientPortalPanel
                role={user.role}
                serviceHistory={data.serviceHistory}
                feedback={data.feedback}
                staff={data.staff}
                onRefresh={loadWorkspace}
              />
            )}

            {activeSection === 'vault' && (
              <EncryptedVaultPanel
                role={user.role}
                documents={data.documents}
                vaultKeyPersistent={data.vaultKeyPersistent}
                onRefresh={loadWorkspace}
              />
            )}
          </main>
        </div>
      </div>

      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={data.notifications}
        userId={user.id}
        role={user.role}
        onRefresh={loadWorkspace}
      />
    </div>
  );
}
