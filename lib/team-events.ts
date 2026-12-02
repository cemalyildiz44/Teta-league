// Team activity log (table team_events, written by the transfer functions in the database).

export type TeamEventType =
  | 'INVITE_SENT'
  | 'INVITE_ACCEPTED'
  | 'INVITE_REJECTED'
  | 'INVITE_CANCELLED'
  | 'INVITE_EXPIRED'
  | 'PLAYER_LEFT'
  | 'PLAYER_KICKED'
  | 'MEMBERSHIP_ENDED';

export interface TeamEventRow {
  id: string;
  created_at: string;
  team_id: string;
  event_type: TeamEventType;
  actor_id: string | null;
  player_id: string | null;
  details: { quota_exempt?: boolean; backfill?: boolean; by_admin?: boolean; reason?: string } | null;
}

export const TEAM_EVENT_LABELS: Record<TeamEventType, string> = {
  INVITE_SENT: 'Davet gönderildi',
  INVITE_ACCEPTED: 'Davet kabul edildi',
  INVITE_REJECTED: 'Davet reddedildi',
  INVITE_CANCELLED: 'Davet iptal edildi',
  INVITE_EXPIRED: 'Davetin süresi doldu',
  PLAYER_LEFT: 'Oyuncu ayrıldı',
  PLAYER_KICKED: 'Oyuncu çıkarıldı',
  MEMBERSHIP_ENDED: 'Üyelik sona erdi',
};

export const TEAM_EVENT_TONES: Record<TeamEventType, string> = {
  INVITE_SENT: 'text-sky-300 bg-sky-500/10 border-sky-500/30',
  INVITE_ACCEPTED: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  INVITE_REJECTED: 'text-orange-300 bg-orange-500/10 border-orange-500/30',
  INVITE_CANCELLED: 'text-gray-300 bg-white/5 border-white/15',
  INVITE_EXPIRED: 'text-gray-300 bg-white/5 border-white/15',
  PLAYER_LEFT: 'text-yellow-300 bg-yellow-500/10 border-yellow-500/30',
  PLAYER_KICKED: 'text-red-300 bg-red-500/10 border-red-500/30',
  MEMBERSHIP_ENDED: 'text-gray-400 bg-white/5 border-white/10',
};

/** One readable sentence, e.g. "vergidairesii davetini kabul etti (yeni oyuncu, slot yemedi)". */
export function describeTeamEvent(event: TeamEventRow, names: Map<string, string>): string {
  const player = event.player_id ? names.get(event.player_id) || 'Bir oyuncu' : 'Bir oyuncu';
  const actor = event.actor_id ? names.get(event.actor_id) || 'bir yetkili' : null;
  const exempt = event.details?.quota_exempt ? ' (yeni oyuncu, slot yemedi)' : '';
  switch (event.event_type) {
    case 'INVITE_SENT':
      return `${actor || 'Kaptan'}, ${player} oyuncusuna davet gönderdi${exempt}`;
    case 'INVITE_ACCEPTED':
      return `${player} daveti kabul etti ve kadroya katıldı${exempt}`;
    case 'INVITE_REJECTED':
      return `${player} daveti reddetti`;
    case 'INVITE_CANCELLED':
      return event.details?.reason === 'player accepted another offer'
        ? `${player} başka bir daveti kabul ettiği için bu davet iptal edildi`
        : `${player} için gönderilen davet iptal edildi`;
    case 'INVITE_EXPIRED':
      return `${player} davete 7 gün içinde cevap vermedi, davet iptal edildi ve slot geri verildi`;
    case 'PLAYER_LEFT':
      return `${player} takımdan ayrıldı`;
    case 'PLAYER_KICKED':
      return `${player}, ${actor || 'bir yetkili'} tarafından takımdan çıkarıldı`;
    case 'MEMBERSHIP_ENDED':
      return `${player} kadrodan ayrıldı (neden kayıtlı değil)`;
  }
}
