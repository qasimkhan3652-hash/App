import React, { useState } from 'react';
import { Calendar, Plus, Trash2, UserPlus, Building2, AlertCircle } from 'lucide-react';
import type { ClientSite, StaffProfile, UserRole, WeeklyShift } from '../types';
import { apiRequest } from '../lib/api';

interface WeeklySchedulePanelProps {
  role: UserRole;
  staff: StaffProfile[];
  sites: ClientSite[];
  shifts: WeeklyShift[];
  onRefresh: () => Promise<void>;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function WeeklySchedulePanel({
  role,
  staff,
  sites,
  shifts,
  onRefresh,
}: WeeklySchedulePanelProps) {
  const [adminTab, setAdminTab] = useState<'roster' | 'staff_crud' | 'sites_crud'>('roster');
  const [showShiftForm, setShowShiftForm] = useState(false);

  // Add Shift Form
  const [shiftStaffId, setShiftStaffId] = useState(staff[0]?.id || '');
  const [shiftSiteId, setShiftSiteId] = useState(sites[0]?.id || '');
  const [shiftDate, setShiftDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:00');
  const [shiftNotes, setShiftNotes] = useState('');

  // Add Staff Form
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('(512) 555-0177');
  const [newStaffRole, setNewStaffRole] = useState<'staff' | 'driver'>('staff');
  const [newStaffRate, setNewStaffRate] = useState('24');
  const [newVehiclePlate, setNewVehiclePlate] = useState('');
  const [newVehicleModel, setNewVehicleModel] = useState('');

  // Add Site Form
  const [siteName, setSiteName] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [siteLat, setSiteLat] = useState('30.2849');
  const [siteLng, setSiteLng] = useState('-97.7341');
  const [geofenceRadiusM, setGeofenceRadiusM] = useState('180');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAddShift(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest('/api/shifts', {
        method: 'POST',
        body: JSON.stringify({
          staffId: shiftStaffId || staff[0]?.id,
          siteId: shiftSiteId || sites[0]?.id,
          date: shiftDate,
          startTime,
          endTime,
          notes: shiftNotes,
        }),
      });
      setShiftNotes('');
      setShowShiftForm(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shift.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveShift(id: string) {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/shifts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove shift.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest('/api/staff', {
        method: 'POST',
        body: JSON.stringify({
          name: newStaffName,
          email: newStaffEmail,
          phone: newStaffPhone,
          role: newStaffRole,
          hourlyRate: Number(newStaffRate),
          vehiclePlate: newVehiclePlate || undefined,
          vehicleModel: newVehicleModel || undefined,
        }),
      });
      setNewStaffName('');
      setNewStaffEmail('');
      setNewVehiclePlate('');
      setNewVehicleModel('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add employee.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveStaff(id: string) {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/staff/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove employee.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest('/api/sites', {
        method: 'POST',
        body: JSON.stringify({
          name: siteName,
          clientName,
          clientEmail,
          address: siteAddress,
          lat: Number(siteLat),
          lng: Number(siteLng),
          geofenceRadiusM: Number(geofenceRadiusM),
        }),
      });
      setSiteName('');
      setClientName('');
      setClientEmail('');
      setSiteAddress('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add client site.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveSite(id: string) {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/sites/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove client site.');
    } finally {
      setBusy(false);
    }
  }

  const visibleRoster =
    role === 'admin'
      ? staff
      : staff.filter((m) => shifts.some((s) => s.staffId === m.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1917]">
            Weekly Duty Schedule & Admin Roster
          </h2>
          <p className="text-sm text-[#6E655E] mt-0.5">
            Monday–Sunday shift allocations with automatic 40h overtime tracking and Admin add/remove controls.
          </p>
        </div>

        {role === 'admin' && (
          <div className="flex items-center gap-1 p-1 bg-[#EFEAE4] rounded-lg">
            <button
              type="button"
              onClick={() => setAdminTab('roster')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                adminTab === 'roster' ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57504A]'
              }`}
            >
              Weekly Roster
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('staff_crud')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                adminTab === 'staff_crud' ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57504A]'
              }`}
            >
              Add / Remove Staff
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('sites_crud')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                adminTab === 'sites_crud' ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57504A]'
              }`}
            >
              Add / Remove Sites
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="px-4 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {adminTab === 'roster' && (
        <>
          {role === 'admin' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowShiftForm((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showShiftForm ? 'Close Shift Form' : 'Assign New Shift'}</span>
              </button>
            </div>
          )}

          {showShiftForm && role === 'admin' && (
            <form
              onSubmit={handleAddShift}
              className="bg-white border border-[#E5E0DA] rounded-xl p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">Staff / Driver</label>
                <select
                  value={shiftStaffId || staff[0]?.id || ''}
                  onChange={(e) => setShiftStaffId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#DCD3C8] rounded-lg"
                >
                  {staff.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">Client Site</label>
                <select
                  value={shiftSiteId || sites[0]?.id || ''}
                  onChange={(e) => setShiftSiteId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#DCD3C8] rounded-lg"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">Shift Date</label>
                <input
                  type="date"
                  required
                  value={shiftDate}
                  onChange={(e) => setShiftDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-[#DCD3C8] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">Start - End</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono border border-[#DCD3C8] rounded-lg"
                  />
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono border border-[#DCD3C8] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">Notes</label>
                <input
                  type="text"
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                  placeholder="Keycode / floor instructions"
                  className="w-full px-2.5 py-2 text-xs border border-[#DCD3C8] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1C1917] hover:bg-[#332E2A] rounded-lg transition-colors"
              >
                Save Shift
              </button>
            </form>
          )}

          {/* Weekly Roster Matrix */}
          <div className="bg-white border border-[#E5E0DA] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0DA] bg-[#FAF9F7] text-[11px] font-semibold text-[#6E655E]">
                    <th className="py-3 px-4 min-w-[180px]">Team Member</th>
                    {DAYS.map((day) => (
                      <th key={day} className="py-3 px-2.5 min-w-[130px]">
                        {day}
                      </th>
                    ))}
                    <th className="py-3 px-4 text-right min-w-[100px]">Weekly Hrs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAE4] text-xs">
                  {visibleRoster.map((member) => {
                    const memberShifts = shifts.filter((s) => s.staffId === member.id);
                    const totalHours = memberShifts.reduce(
                      (sum, s) => sum + (s.actualHours > 0 ? s.actualHours : s.scheduledHours),
                      0
                    );
                    const isOvertime = totalHours > member.regularWeeklyCap;

                    return (
                      <tr key={member.id} className="align-top hover:bg-[#FAF9F7]/60">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#1C1917]">{member.name}</p>
                          <p className="text-[11px] text-[#6E655E] mt-0.5">
                            {member.role === 'driver' ? 'Driver' : 'Cleaner'} · ${member.hourlyRate.toFixed(2)}/h
                          </p>
                        </td>
                        {DAYS.map((day) => {
                          const dayShifts = memberShifts.filter((s) => s.dayLabel === day);
                          return (
                            <td key={day} className="py-2.5 px-2">
                              {dayShifts.length === 0 ? (
                                <span className="text-[11px] text-[#B8AFA6]">—</span>
                              ) : (
                                <div className="space-y-1.5">
                                  {dayShifts.map((s) => (
                                    <div
                                      key={s.id}
                                      className={`p-2 rounded-lg border text-[11px] ${
                                        s.status === 'alert'
                                          ? 'bg-red-50 border-red-200 text-red-900'
                                          : s.status === 'checked_in'
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                            : 'bg-[#FAF9F7] border-[#E5E0DA] text-[#1C1917]'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-1">
                                        <span className="font-medium leading-tight line-clamp-2">
                                          {s.siteName}
                                        </span>
                                        {role === 'admin' && (
                                          <button
                                            type="button"
                                            title="Remove shift"
                                            onClick={() => handleRemoveShift(s.id)}
                                            className="text-[#8C8278] hover:text-red-700 shrink-0"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                      <p className="font-mono tabular-nums text-[10px] text-[#6E655E] mt-1">
                                        {s.startTime}–{s.endTime} ({s.scheduledHours}h)
                                      </p>
                                      <p className="text-[10px] mt-0.5 font-medium">
                                        {s.status === 'checked_in'
                                          ? 'On-Site Verified'
                                          : s.status === 'alert'
                                            ? 'Geofence Alert'
                                            : s.status === 'completed'
                                              ? 'Completed'
                                              : 'Scheduled'}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-3.5 px-4 text-right">
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              isOvertime ? 'text-amber-700' : 'text-[#1C1917]'
                            }`}
                          >
                            {totalHours.toFixed(1)}h
                          </span>
                          {isOvertime && (
                            <p className="text-[10px] text-amber-700 mt-0.5 flex items-center justify-end gap-1">
                              <AlertCircle className="w-3 h-3" />
                              <span>+{(totalHours - member.regularWeeklyCap).toFixed(1)}h OT</span>
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Admin Panel: Add & Remove Staff / Drivers */}
      {adminTab === 'staff_crud' && role === 'admin' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleAddStaff}
            className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-3.5 h-fit"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#7C4D1E]" />
              <h3 className="text-sm font-semibold text-[#1C1917]">Add Staff or Fleet Driver</h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="Sophia Reyes"
                className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Work Email</label>
              <input
                type="email"
                required
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
                placeholder="sophia@jabcleaning.com"
                className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">Role</label>
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as 'staff' | 'driver')}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg"
                >
                  <option value="staff">Cleaning Staff</option>
                  <option value="driver">Fleet Driver</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">Hourly Rate ($)</label>
                <input
                  type="number"
                  step="0.5"
                  min="15"
                  required
                  value={newStaffRate}
                  onChange={(e) => setNewStaffRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#DCD3C8] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Phone</label>
              <input
                type="text"
                value={newStaffPhone}
                onChange={(e) => setNewStaffPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
              />
            </div>
            {newStaffRole === 'driver' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">Vehicle Plate</label>
                  <input
                    type="text"
                    value={newVehiclePlate}
                    onChange={(e) => setNewVehiclePlate(e.target.value)}
                    placeholder="TX-JAB-804"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#DCD3C8] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">Vehicle Model</label>
                  <input
                    type="text"
                    value={newVehicleModel}
                    onChange={(e) => setNewVehicleModel(e.target.value)}
                    placeholder="Ford Transit"
                    className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
                  />
                </div>
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] rounded-lg transition-colors"
            >
              Add to Roster
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-[#E5E0DA] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5E0DA] bg-[#FAF9F7] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">
                Active Personnel Directory ({staff.length})
              </h3>
              <span className="text-xs text-[#6E655E]">Removing a member clears future shifts</span>
            </div>
            <div className="divide-y divide-[#EFEAE4]">
              {staff.map((m) => (
                <div
                  key={m.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF9F7]"
                >
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">{m.name}</p>
                    <p className="text-xs text-[#6E655E]">
                      {m.role === 'driver' ? `Driver (${m.vehiclePlate || 'Fleet'})` : 'Cleaning Staff'} ·{' '}
                      {m.email} · {m.phone}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono tabular-nums text-xs font-medium text-[#1C1917]">
                      ${m.hourlyRate.toFixed(2)}/hr
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemoveStaff(m.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Admin Panel: Add & Remove Client Sites */}
      {adminTab === 'sites_crud' && role === 'admin' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleAddSite}
            className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-3.5 h-fit"
          >
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#7C4D1E]" />
              <h3 className="text-sm font-semibold text-[#1C1917]">Add Client Property Site</h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Site Name</label>
              <input
                type="text"
                required
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="Westlake Executive Plaza"
                className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Client Organization</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Westlake Realty Partners"
                className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Street Address</label>
              <input
                type="text"
                required
                value={siteAddress}
                onChange={(e) => setSiteAddress(e.target.value)}
                placeholder="3600 Bee Caves Rd, Austin, TX"
                className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[#44403C] mb-1">Lat</label>
                <input
                  type="number"
                  step="0.0001"
                  value={siteLat}
                  onChange={(e) => setSiteLat(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#44403C] mb-1">Lng</label>
                <input
                  type="number"
                  step="0.0001"
                  value={siteLng}
                  onChange={(e) => setSiteLng(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#44403C] mb-1">Geofence (m)</label>
                <input
                  type="number"
                  min={50}
                  max={2000}
                  value={geofenceRadiusM}
                  onChange={(e) => setGeofenceRadiusM(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] rounded-lg transition-colors"
            >
              Add Property Site
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-[#E5E0DA] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5E0DA] bg-[#FAF9F7] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">
                Client Sites & Geofence Zones ({sites.length})
              </h3>
              <Calendar className="w-4 h-4 text-[#6E655E]" />
            </div>
            <div className="divide-y divide-[#EFEAE4]">
              {sites.map((site) => (
                <div
                  key={site.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF9F7]"
                >
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">{site.name}</p>
                    <p className="text-xs text-[#6E655E]">
                      {site.clientName} · {site.address}
                    </p>
                    <p className="text-[11px] font-mono text-[#8C8278] mt-0.5">
                      {site.lat.toFixed(4)}, {site.lng.toFixed(4)} · Geofence {site.geofenceRadiusM}m
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemoveSite(site.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
