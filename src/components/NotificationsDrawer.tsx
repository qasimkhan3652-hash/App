import React, { useState } from 'react';
import { Bell, Send, AlertTriangle, Calendar, DollarSign, MessageSquare, Check, X } from 'lucide-react';
import type { AppNotification, NotificationCategory, UserRole } from '../types';
import { apiRequest } from '../lib/api';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  userId: string;
  role: UserRole;
  onRefresh: () => Promise<void>;
}

export function NotificationsDrawer({
  open,
  onClose,
  notifications,
  userId,
  role,
  onRefresh,
}: NotificationsDrawerProps) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('schedule_update');
  const [priority, setPriority] = useState<'urgent' | 'normal'>('urgent');
  const [targetRole, setTargetRole] = useState<UserRole | 'all'>('all');
  const [sending, setSending] = useState(false);

  if (!open) return null;

  async function handleSendAlert(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      await apiRequest('/api/notifications', {
        method: 'POST',
        body: JSON.stringify({ title, message, category, priority, targetRole }),
      });
      setTitle('');
      setMessage('');
      await onRefresh();
    } finally {
      setSending(false);
    }
  }

  async function handleMarkRead(id: string) {
    await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
    await onRefresh();
  }

  async function handleMarkAllRead() {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    await onRefresh();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]">
      <div className="w-full max-w-md bg-white h-full border-l border-[#E5E0DA] flex flex-col">
        <div className="px-5 py-4 border-b border-[#E5E0DA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#7C4D1E]" />
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Notifications & Urgent Alerts
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="text-xs text-[#7C4D1E] hover:underline"
            >
              Mark all read
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#6E655E] hover:bg-[#FAF9F7]"
              aria-label="Close notifications"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {role === 'admin' && (
          <form
            onSubmit={handleSendAlert}
            className="p-4 border-b border-[#E5E0DA] bg-[#FAF9F7] space-y-2.5"
          >
            <p className="text-xs font-semibold text-[#1C1917]">
              Broadcast Schedule Update or Location Alert
            </p>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Alert headline (e.g. Urgent Shift Change)"
              className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD3C8] rounded-lg"
            />
            <textarea
              rows={2}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Message to crew, drivers, or clients..."
              className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCD3C8] rounded-lg"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NotificationCategory)}
                className="px-2 py-1.5 text-[11px] bg-white border border-[#DCD3C8] rounded-md"
              >
                <option value="schedule_update">Schedule</option>
                <option value="location_alert">Location</option>
                <option value="payroll">Payroll</option>
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'urgent' | 'normal')}
                className="px-2 py-1.5 text-[11px] bg-white border border-[#DCD3C8] rounded-md"
              >
                <option value="urgent">Urgent</option>
                <option value="normal">Normal</option>
              </select>
              <select
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value as UserRole | 'all')}
                className="px-2 py-1.5 text-[11px] bg-white border border-[#DCD3C8] rounded-md"
              >
                <option value="all">All Portals</option>
                <option value="staff">Staff Only</option>
                <option value="driver">Drivers Only</option>
                <option value="client">Clients Only</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={sending}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] rounded-lg transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Dispatching...' : 'Send Notification'}</span>
            </button>
          </form>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[#EFEAE4]">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E655E]">No notifications yet.</div>
          ) : (
            notifications.map((n) => {
              const isRead = n.readBy.includes(userId);
              const Icon =
                n.category === 'location_alert'
                  ? AlertTriangle
                  : n.category === 'schedule_update'
                    ? Calendar
                    : n.category === 'payroll'
                      ? DollarSign
                      : MessageSquare;

              return (
                <div
                  key={n.id}
                  className={`p-4 space-y-1.5 ${isRead ? 'bg-white' : 'bg-[#FAF9F7]'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          n.priority === 'urgent' ? 'text-red-700' : 'text-[#7C4D1E]'
                        }`}
                      />
                      <p className="text-xs font-semibold text-[#1C1917]">{n.title}</p>
                    </div>
                    {!isRead && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(n.id)}
                        className="text-[11px] text-[#7C4D1E] hover:underline inline-flex items-center gap-0.5 shrink-0"
                      >
                        <Check className="w-3 h-3" />
                        <span>Read</span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#44403C] leading-relaxed">{n.message}</p>
                  <p className="text-[11px] font-mono text-[#8C8278]">
                    {n.priority === 'urgent' ? 'URGENT · ' : ''}
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
