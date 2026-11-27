import React, { useState } from 'react';
import { Lock, ShieldCheck, Truck, UserCheck, Building2, ArrowRight } from 'lucide-react';
import type { AuthUser, UserRole } from '../types';
import {
  claimAdminAccount,
  loginAccount,
  registerPortalAccount,
  type ExtendedAuthStatus,
} from '../lib/api';

interface AuthGateProps {
  status: ExtendedAuthStatus;
  onAuthenticated: (user: AuthUser) => void;
}

type AuthTab = 'login' | 'claim_admin' | 'register_portal';

export function AuthGate({ status, onAuthenticated }: AuthGateProps) {
  const showClaimTab = !status.adminClaimed && !status.envPasscodeConfigured;
  const [tab, setTab] = useState<AuthTab>(showClaimTab ? 'claim_admin' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [portalRole, setPortalRole] = useState<Exclude<UserRole, 'admin'>>('staff');
  const [linkedProfileId, setLinkedProfileId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const staffOptions = status.staffDirectory.filter((s) => s.role === portalRole);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === 'claim_admin') {
        const res = await claimAdminAccount({ name, email, password });
        onAuthenticated(res.user);
      } else if (tab === 'login') {
        const res = await loginAccount({ email, password });
        onAuthenticated(res.user);
      } else {
        const res = await registerPortalAccount({
          name,
          email,
          password,
          role: portalRole,
          linkedProfileId: linkedProfileId || undefined,
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#1C1917] flex flex-col lg:flex-row">
      {/* Left Brand & Operations Overview Column */}
      <div className="lg:w-[46%] bg-[#EFEAE4] border-b lg:border-b-0 lg:border-r border-[#E2DAD0] p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-4">
            <img
              src="/assets/aistudio/IMG-20261002-WA0195_d5729a10.jpg"
              alt="JAB Cleaning Service LLC"
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-xl object-cover border border-[#D8CEC2]"
            />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[#1C1917]">
                JAB Cleaning Service LLC
              </h1>
              <p className="text-sm text-[#6E655E]">Workforce, Payroll & Fleet Command</p>
            </div>
          </div>

          <div className="mt-12 max-w-md space-y-5">
            <h2 className="text-3xl font-semibold tracking-tight text-[#1C1917] leading-tight">
              Accountability from morning dispatch to verified payroll.
            </h2>
            <p className="text-sm leading-relaxed text-[#57504A]">
              Unified HR management for weekly duty rosters, 1.5x overtime payroll automation,
              geofenced GPS shift check-ins, real-time full-day vehicle route tracking, client
              feedback & tips, and AES-256-GCM encrypted compliance records.
            </p>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-[#DCD3C8] grid grid-cols-2 gap-6 text-xs text-[#57504A]">
          <div>
            <p className="font-semibold text-[#1C1917] mb-1">Role-Isolated Portals</p>
            <p>HR Admin · Cleaning Crew · Fleet Drivers · Client Properties</p>
          </div>
          <div>
            <p className="font-semibold text-[#1C1917] mb-1">Security & Compliance</p>
            <p>AES-256-GCM Encrypted Vault · Scrypt Auth · Geofence Audit</p>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md bg-white border border-[#E5E0DA] rounded-xl p-7 lg:p-8">
          <div className="flex items-center gap-1 p-1 bg-[#F4F1EC] rounded-lg mb-6">
            {showClaimTab && (
              <button
                type="button"
                onClick={() => {
                  setTab('claim_admin');
                  setError(null);
                }}
                className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'claim_admin'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6E655E] hover:text-[#1C1917]'
                }`}
              >
                Claim HR Admin
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#6E655E] hover:text-[#1C1917]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register_portal');
                setError(null);
              }}
              className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'register_portal'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#6E655E] hover:text-[#1C1917]'
              }`}
            >
              Portal Signup
            </button>
          </div>

          <div className="mb-6">
            <h3 className="text-lg font-semibold text-[#1C1917]">
              {tab === 'claim_admin'
                ? 'Initialize HR Operations Admin'
                : tab === 'login'
                  ? 'Sign in to JAB Operations'
                  : 'Create Staff, Driver, or Client Login'}
            </h3>
            <p className="text-xs text-[#6E655E] mt-1">
              {tab === 'claim_admin'
                ? 'First-run setup: claim the primary HR Admin account. This one-time setup locks immediately after creation.'
                : tab === 'login'
                  ? status.envPasscodeConfigured
                    ? 'Enter your email and password or configured HR Admin passcode.'
                    : 'Enter your registered email and password.'
                  : 'Register a crew, driver, or client portal account and link it to an active JAB profile.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'register_portal' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1.5">
                    Select Portal Role
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'staff', label: 'Staff', icon: UserCheck },
                        { id: 'driver', label: 'Driver', icon: Truck },
                        { id: 'client', label: 'Client', icon: Building2 },
                      ] as const
                    ).map((r) => {
                      const Icon = r.icon;
                      const active = portalRole === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setPortalRole(r.id);
                            setLinkedProfileId('');
                          }}
                          className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                            active
                              ? 'border-[#7C4D1E] bg-[#7C4D1E]/10 text-[#5C3815]'
                              : 'border-[#E5E0DA] bg-white text-[#57504A] hover:bg-[#FAF9F7]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{r.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1.5">
                    Link Existing Roster / Property Profile (Optional)
                  </label>
                  <select
                    value={linkedProfileId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLinkedProfileId(val);
                      if (portalRole === 'client') {
                        const site = status.clientSites.find((s) => s.id === val);
                        if (site && !name) setName(site.clientName);
                      } else {
                        const person = staffOptions.find((s) => s.id === val);
                        if (person && !name) setName(person.name);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg focus:outline-none focus:border-[#7C4D1E]"
                  >
                    <option value="">Create new {portalRole} profile</option>
                    {portalRole === 'client'
                      ? status.clientSites.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.clientName} — {s.name}
                          </option>
                        ))
                      : staffOptions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.email})
                          </option>
                        ))}
                  </select>
                </div>
              </>
            )}

            {(tab === 'claim_admin' || tab === 'register_portal') && (
              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1.5">
                  Full Name / Organization
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tab === 'claim_admin' ? 'Jordan Brooks (HR Director)' : 'Maya Alvarez'}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg focus:outline-none focus:border-[#7C4D1E]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@jabcleaning.com"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg focus:outline-none focus:border-[#7C4D1E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1.5">
                Password {tab !== 'login' && '(min 6 characters)'}
              </label>
              <input
                type="password"
                required
                minLength={tab === 'login' ? 1 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg focus:outline-none focus:border-[#7C4D1E]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] disabled:opacity-60 rounded-lg transition-colors"
            >
              {tab === 'claim_admin' ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? 'Authenticating...'
                  : tab === 'claim_admin'
                    ? 'Claim HR Admin & Enter Workspace'
                    : tab === 'login'
                      ? 'Sign In'
                      : 'Create Portal Account'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
