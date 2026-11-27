import React, { useState } from 'react';
import { Star, ShieldCheck, DollarSign, CheckCircle2, MessageSquare } from 'lucide-react';
import type { ClientFeedback, ServiceHistoryItem, StaffProfile, UserRole } from '../types';
import { apiRequest } from '../lib/api';

interface ClientPortalPanelProps {
  role: UserRole;
  serviceHistory: ServiceHistoryItem[];
  feedback: ClientFeedback[];
  staff: StaffProfile[];
  onRefresh: () => Promise<void>;
}

export function ClientPortalPanel({
  role,
  serviceHistory,
  feedback,
  staff,
  onRefresh,
}: ClientPortalPanelProps) {
  const [selectedServiceId, setSelectedServiceId] = useState(serviceHistory[0]?.id || '');
  const [rating, setRating] = useState(5);
  const [tipAmount, setTipAmount] = useState('25');
  const [comment, setComment] = useState('');
  const [staffId, setStaffId] = useState(staff[0]?.id || 'stf-maya');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canSubmitFeedback = role === 'client' || role === 'admin';

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedServiceId && serviceHistory[0]) {
      setSelectedServiceId(serviceHistory[0].id);
    }
    setSubmitting(true);
    setNotice(null);
    try {
      await apiRequest('/api/client/feedback', {
        method: 'POST',
        body: JSON.stringify({
          serviceId: selectedServiceId || serviceHistory[0]?.id,
          rating,
          tipAmount: Number(tipAmount) || 0,
          comment,
          staffId,
        }),
      });
      setComment('');
      setNotice('Thank you! Performance rating and staff tip recorded directly into payroll.');
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#1C1917]">
          Client Service History, Performance Feedback & Tips
        </h2>
        <p className="text-sm text-[#6E655E] mt-0.5">
          Audit GPS-verified cleaning visits, inspect task checklists, and reward top-performing
          crews with verified in-app tips.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Verified Service History */}
        <div className="lg:col-span-2 space-y-4">
          <h3 className="text-sm font-semibold text-[#1C1917]">
            Verified Service Visits ({serviceHistory.length})
          </h3>
          {serviceHistory.map((item) => (
            <div
              key={item.id}
              className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-base font-semibold text-[#1C1917]">{item.siteName}</h4>
                  <p className="text-xs text-[#6E655E] mt-0.5">
                    {item.date} · Crew: {item.crewNames.join(', ')} · {item.checkInTime}–
                    {item.checkOutTime}
                  </p>
                </div>
                {item.verifiedGps && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <ShieldCheck className="w-4 h-4" />
                    <span>GPS Verified Attendance</span>
                  </span>
                )}
              </div>

              <ul className="space-y-1.5 text-xs text-[#44403C]">
                {item.tasksCompleted.map((task, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#7C4D1E] mt-0.5 shrink-0" />
                    <span>{task}</span>
                  </li>
                ))}
              </ul>

              <p className="text-xs text-[#6E655E] pt-2 border-t border-[#EFEAE4]">
                Supervisor Note: {item.supervisorNote}
              </p>
            </div>
          ))}
        </div>

        {/* Feedback & Tips Submission + Recent Tips Feed */}
        <div className="space-y-6">
          {canSubmitFeedback && (
            <form
              onSubmit={handleSubmitFeedback}
              className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#7C4D1E]" />
                <h3 className="text-sm font-semibold text-[#1C1917]">
                  Rate Service & Add Staff Tip
                </h3>
              </div>

              {notice && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {notice}
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">
                  Service Visit
                </label>
                <select
                  value={selectedServiceId || serviceHistory[0]?.id || ''}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#DCD3C8] rounded-lg"
                >
                  {serviceHistory.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.siteName} ({s.date})
                    </option>
                  ))}
                </select>
              </div>

              {staff.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">
                    Credit Crew Member
                  </label>
                  <select
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD3C8] rounded-lg"
                  >
                    {staff.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1.5">
                  Performance Rating
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className="p-1.5 rounded-md hover:bg-[#FAF9F7]"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= rating
                            ? 'fill-[#7C4D1E] text-[#7C4D1E]'
                            : 'text-[#DCD3C8]'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-mono text-[#57504A]">{rating}/5</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">
                  Staff Tip ($)
                </label>
                <div className="flex items-center gap-2">
                  {['15', '25', '50'].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTipAmount(amt)}
                      className={`px-3 py-1.5 text-xs font-mono rounded-md border ${
                        tipAmount === amt
                          ? 'border-[#7C4D1E] bg-[#7C4D1E]/10 text-[#5C3815]'
                          : 'border-[#DCD3C8] bg-white text-[#57504A]'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={tipAmount}
                    onChange={(e) => setTipAmount(e.target.value)}
                    className="w-24 px-2.5 py-1.5 text-xs font-mono border border-[#DCD3C8] rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">
                  Feedback Notes
                </label>
                <textarea
                  rows={3}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share inspection feedback for the crew..."
                  className="w-full px-3 py-2 text-xs border border-[#DCD3C8] rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] disabled:opacity-60 rounded-lg transition-colors"
              >
                {submitting ? 'Sending...' : 'Submit Feedback & Tip'}
              </button>
            </form>
          )}

          <div className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Recent Client Feedback & Tips
            </h3>
            <div className="space-y-3">
              {feedback.map((fb) => (
                <div key={fb.id} className="p-3.5 rounded-lg bg-[#FAF9F7] border border-[#EFEAE4]">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#1C1917]">{fb.clientName}</span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-700">
                      <DollarSign className="w-3.5 h-3.5" />
                      {fb.tipAmount.toFixed(2)} tip
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6E655E] mt-0.5">
                    {fb.siteName} · {fb.staffName} · {fb.rating}/5 Stars
                  </p>
                  <p className="text-xs text-[#44403C] mt-2 leading-relaxed">"{fb.comment}"</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
