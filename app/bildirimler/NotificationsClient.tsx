'use client';

import { useState } from 'react';
import Link from 'next/link';
import { markNotificationReadAction, markAllNotificationsReadAction } from '@/app/profil/team-actions';
import { acceptTeamInviteAction, rejectTeamInviteAction } from '@/app/profil/team-actions';
import { useConfirm, useToast } from '@/components/feedback/FeedbackProvider';
import { avatarSrc } from '@/lib/avatar';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  reference_type: string | null;
  reference_id: string;
  is_read: boolean;
  created_at: string;
  transfer?: { id: string; status: string; team_name?: string } | null;
  person?: { username: string; avatar_url: string | null } | null;
}

type Kind = 'OFFER' | 'ACCEPTED' | 'REJECTED' | 'KICKED' | 'LEFT' | 'EXPIRED' | 'OTHER';

const KIND_LABEL: Record<Kind, string> = {
  OFFER: 'Takım daveti',
  ACCEPTED: 'Davet kabul edildi',
  REJECTED: 'Davet reddedildi',
  KICKED: 'Oyuncu çıkarıldı',
  LEFT: 'Oyuncu ayrıldı',
  EXPIRED: 'Davet süresi doldu',
  OTHER: 'Bildirim',
};

const KIND_TONE: Record<Kind, string> = {
  OFFER: 'text-sky-300 bg-sky-500/10 border-sky-500/30',
  ACCEPTED: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  REJECTED: 'text-orange-300 bg-orange-500/10 border-orange-500/30',
  KICKED: 'text-red-300 bg-red-500/10 border-red-500/30',
  LEFT: 'text-yellow-300 bg-yellow-500/10 border-yellow-500/30',
  EXPIRED: 'text-gray-300 bg-white/5 border-white/15',
  OTHER: 'text-gray-300 bg-white/5 border-white/15',
};

const OFFER_STATUS_LABEL: Record<string, string> = {
  APPROVED: 'KABUL EDİLDİ',
  REJECTED: 'REDDEDİLDİ',
  CANCELLED: 'İPTAL EDİLDİ / SÜRESİ DOLDU',
};

function kindOf(n: NotificationItem): Kind {
  if (n.type === 'TRANSFER_OFFER') return 'OFFER';
  if (n.type === 'TRANSFER_ACCEPTED') return 'ACCEPTED';
  if (n.type === 'TRANSFER_REJECTED') return 'REJECTED';
  if (n.type === 'TRANSFER_KICKED') return 'KICKED';
  if (n.type === 'SYSTEM_MESSAGE' && n.reference_type === 'PLAYER_LEFT') return 'LEFT';
  if (n.type === 'SYSTEM_MESSAGE' && n.reference_type === 'TRANSFER_EXPIRED') return 'EXPIRED';
  return 'OTHER';
}

export default function NotificationsClient({ notifications }: { notifications: NotificationItem[] }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [localNotifs, setLocalNotifs] = useState(notifications);
  const [resolving, setResolving] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const unreadCount = localNotifs.filter((n) => !n.is_read).length;
  const visible = filter === 'unread' ? localNotifs.filter((n) => !n.is_read) : localNotifs;

  const handleMarkRead = async (id: string, isRead: boolean) => {
    if (isRead) return;
    setLocalNotifs(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
    await markNotificationReadAction(id);
  };

  const handleMarkAllRead = async () => {
    const res = await markAllNotificationsReadAction();
    if (res && 'error' in res && res.error) {
      toast.error(res.error);
      return;
    }
    setLocalNotifs(prev => prev.map(n => ({ ...n, is_read: true })));
  };

  const handleAccept = async (e: React.MouseEvent, transferId: string, notifId: string) => {
    e.stopPropagation();
    if (!(await confirm({ message: 'Bu daveti kabul etmek ve takıma katılmak istiyor musun?', confirmLabel: 'Kabul Et' }))) return;
    setResolving(transferId);
    const res = await acceptTeamInviteAction(transferId);
    if (res?.error) toast.error(res.error);
    else if (res?.success) {
      toast.success(res.success);
      setLocalNotifs(prev => prev.map(n => n.id === notifId && n.transfer ? { ...n, is_read: true, transfer: { ...n.transfer, status: 'APPROVED' } } : n));
    }
    setResolving(null);
  };

  const handleReject = async (e: React.MouseEvent, transferId: string, notifId: string) => {
    e.stopPropagation();
    if (!(await confirm({ message: 'Bu daveti reddetmek istediğine emin misin?', confirmLabel: 'Reddet', danger: true }))) return;
    setResolving(transferId);
    const res = await rejectTeamInviteAction(transferId);
    if (res?.error) toast.error(res.error);
    else if (res?.success) {
      toast.success(res.success);
      setLocalNotifs(prev => prev.map(n => n.id === notifId && n.transfer ? { ...n, is_read: true, transfer: { ...n.transfer, status: 'REJECTED' } } : n));
    }
    setResolving(null);
  };

  if (localNotifs.length === 0) {
    return (
      <div className="bg-[#03070c] border border-white/5 rounded-2xl p-8 text-center">
        <div className="text-[14px] font-[700] text-gray-500 uppercase tracking-widest">Henüz bildirimin bulunmuyor.</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {([['all', 'Tümü'], ['unread', `Okunmamış (${unreadCount})`]] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-4 py-2 rounded-lg border text-[11px] font-[900] tracking-widest uppercase transition-colors ${
                filter === key ? 'bg-[#00e5ff]/10 border-[#00e5ff]/40 text-[#00e5ff]' : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {unreadCount > 0 && (
          <button
            onClick={handleMarkAllRead}
            className="text-[11px] font-[900] tracking-widest uppercase text-gray-400 hover:text-[#00e5ff] transition-colors"
          >
            Hepsini okundu yap
          </button>
        )}
      </div>

      {visible.length === 0 && (
        <div className="bg-[#03070c] border border-white/5 rounded-2xl p-8 text-center">
          <div className="text-[13px] font-[700] text-gray-500 uppercase tracking-widest">Okunmamış bildirimin yok.</div>
        </div>
      )}

      {visible.map(n => {
        const kind = kindOf(n);
        const isTransferOffer = kind === 'OFFER' && !!n.transfer;
        const isPendingTransfer = isTransferOffer && n.transfer?.status === 'PENDING_PLAYER';

        return (
          <div
            key={n.id}
            onClick={() => handleMarkRead(n.id, n.is_read)}
            className={`cursor-pointer transition-all border p-5 md:p-6 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${n.is_read ? 'bg-[#03070c] border-white/5 opacity-70 hover:opacity-100' : 'bg-white/5 border-white/10 shadow-[0_0_15px_rgba(255,255,255,0.03)]'}`}
          >
            <div className="flex items-start gap-4 min-w-0">
              {!n.is_read && <div className="w-2 h-2 rounded-full bg-[#00e5ff] mt-2 shrink-0 animate-pulse"></div>}
              <div className="min-w-0">
                <span className={`inline-block px-2 py-0.5 mb-2 rounded border text-[9px] font-[900] tracking-widest uppercase ${KIND_TONE[kind]}`}>
                  {KIND_LABEL[kind]}
                </span>
                {n.person && (
                  <Link prefetch={false}
                    href={`/oyuncular/${encodeURIComponent(n.person.username)}`}
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-2.5 mb-2 group w-fit"
                  >
                    {n.person.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img loading="lazy" decoding="async" src={avatarSrc(n.person.avatar_url)} alt="" className="w-9 h-9 rounded-full object-cover border border-white/10" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#0a1628] border border-white/10 flex items-center justify-center text-[11px] font-bold text-gray-500">
                        {n.person.username.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className="text-[14px] font-[900] text-white group-hover:text-[#00e5ff] transition-colors">@{n.person.username}</span>
                  </Link>
                )}
                <p className={`text-[13px] font-[700] leading-relaxed ${!n.is_read ? 'text-gray-200' : 'text-gray-500'}`}>{n.body}</p>
                <div className="text-[10px] font-[900] text-gray-600 tracking-widest uppercase mt-3">
                  {new Date(n.created_at).toLocaleDateString('tr-TR')} • {new Date(n.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </div>

            {isPendingTransfer && (
              <div className="flex gap-2 shrink-0">
                <button
                  onClick={(e) => handleAccept(e, n.reference_id, n.id)}
                  disabled={resolving === n.reference_id}
                  className="px-6 py-2.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 text-[10px] font-[900] tracking-widest uppercase rounded-xl transition-colors disabled:opacity-50"
                >
                  {resolving === n.reference_id ? '...' : 'KABUL ET'}
                </button>
                <button
                  onClick={(e) => handleReject(e, n.reference_id, n.id)}
                  disabled={resolving === n.reference_id}
                  className="px-6 py-2.5 bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 text-[10px] font-[900] tracking-widest uppercase rounded-xl transition-colors disabled:opacity-50"
                >
                  {resolving === n.reference_id ? '...' : 'REDDET'}
                </button>
              </div>
            )}

            {isTransferOffer && !isPendingTransfer && n.transfer && (
              <div className="px-4 py-2 bg-white/5 border border-white/10 text-gray-400 text-[10px] font-[900] tracking-widest uppercase rounded-lg shrink-0">
                {OFFER_STATUS_LABEL[n.transfer.status] || n.transfer.status}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
