import type { SupabaseClient } from '@supabase/supabase-js';
import { describeTeamEvent, type TeamEventRow } from '@/lib/team-events';

// Admin view of what a player did on the site. Profile changes come from player_events (recorded by a trigger);
// everything else is read from the tables that already hold it and merged by time.

export type ActivityGroup = 'PROFIL' | 'TAKIM' | 'SOSYAL' | 'TURNUVA' | 'YONETIM';

export const GROUP_LABELS: Record<ActivityGroup, string> = {
  PROFIL: 'Profil',
  TAKIM: 'Takım / Transfer',
  SOSYAL: 'Sosyal',
  TURNUVA: 'Turnuva & Başarım',
  YONETIM: 'Yönetim',
};

export const GROUP_TONES: Record<ActivityGroup, string> = {
  PROFIL: 'text-violet-300 bg-violet-500/10 border-violet-500/30',
  TAKIM: 'text-sky-300 bg-sky-500/10 border-sky-500/30',
  SOSYAL: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  TURNUVA: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
  YONETIM: 'text-red-300 bg-red-500/10 border-red-500/30',
};

export interface ActivityItem {
  id: string;
  at: string;
  group: ActivityGroup;
  /** The player this is about */
  playerId: string | null;
  text: string;
  /** Extra line, e.g. the post text or the old and new value */
  detail?: string;
  backfill?: boolean;
}

interface PlayerEventRow {
  id: string;
  created_at: string;
  player_id: string;
  event_type: string;
  actor_id: string | null;
  details: { old?: unknown; new?: unknown; old_alt?: unknown; new_alt?: unknown; backfill?: boolean } | null;
}

const snippet = (value: string | null | undefined, max = 160) => {
  const text = (value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max) + '…' : text;
};

const show = (v: unknown) => (v === null || v === undefined || v === '' ? 'boş' : String(v));

function describeProfileEvent(e: PlayerEventRow, who: (id: string | null) => string): { text: string; detail?: string } {
  const d = e.details || {};
  const by = e.actor_id && e.actor_id !== e.player_id ? ` (${who(e.actor_id)} tarafından)` : '';
  switch (e.event_type) {
    case 'REGISTERED':
      return { text: 'Siteye kayıt oldu' };
    case 'USERNAME_CHANGED':
      return { text: `Kullanıcı adını değiştirdi${by}`, detail: `${show(d.old)} → ${show(d.new)}` };
    case 'NAME_CHANGED':
      return { text: `Adını değiştirdi${by}`, detail: `${show(d.old)} → ${show(d.new)}` };
    case 'AVATAR_CHANGED':
      return { text: d.old ? (d.new ? `Profil fotoğrafını değiştirdi${by}` : `Profil fotoğrafını kaldırdı${by}`) : `Profil fotoğrafı ekledi${by}` };
    case 'BIO_CHANGED':
      return { text: `Biyografisini güncelledi${by}`, detail: snippet(String(d.new ?? '')) || 'boş' };
    case 'POSITION_CHANGED': {
      const alt = JSON.stringify(d.old_alt) !== JSON.stringify(d.new_alt);
      return { text: `Mevkisini değiştirdi${by}`, detail: `${show(d.old)} → ${show(d.new)}${alt ? ' (alternatif mevkiler de değişti)' : ''}` };
    }
    case 'PLATFORM_CHANGED':
      return { text: `Platformunu değiştirdi${by}`, detail: `${show(d.old)} → ${show(d.new)}` };
    case 'EA_ID_CHANGED':
      return d.old ? { text: `EA ID'sini değiştirdi${by}`, detail: `${show(d.old)} → ${show(d.new)}` } : { text: `EA ID'sini girdi${by}`, detail: show(d.new) };
    case 'SOCIAL_LINKS_CHANGED':
      return { text: `Sosyal medya bağlantılarını güncelledi${by}` };
    case 'STATUS_CHANGED':
      return { text: `Hesap durumu değişti${by}`, detail: `${show(d.old)} → ${show(d.new)}` };
    case 'ACCOUNT_ACTIVE_CHANGED':
      return { text: `Hesap ${d.new ? 'aktifleştirildi' : 'pasifleştirildi'}${by}` };
    default:
      return { text: e.event_type };
  }
}

/**
 * Collects recent activity, newest first. With `playerId` it is that player's full timeline (including likes and admin
 * actions about them); without it, a site-wide feed that leaves out likes to stay readable.
 */
export async function fetchPlayerActivity(
  supabase: SupabaseClient,
  opts: { playerId?: string; perSource?: number }
): Promise<{ items: ActivityItem[]; names: Map<string, string> }> {
  const { playerId } = opts;
  const limit = opts.perSource ?? (playerId ? 150 : 60);
  const own = <T extends { eq: (c: string, v: string) => T }>(q: T, column: string) => (playerId ? q.eq(column, playerId) : q);

  const [profileEv, teamEv, posts, comments, likes, apps, achievements, roles, audits, reports] = await Promise.all([
    own(supabase.from('player_events').select('id, created_at, player_id, event_type, actor_id, details').order('created_at', { ascending: false }).limit(limit), 'player_id'),
    playerId
      ? supabase.from('team_events').select('id, created_at, team_id, event_type, actor_id, player_id, details').or(`player_id.eq.${playerId},actor_id.eq.${playerId}`).order('created_at', { ascending: false }).limit(limit)
      : supabase.from('team_events').select('id, created_at, team_id, event_type, actor_id, player_id, details').order('created_at', { ascending: false }).limit(limit),
    own(supabase.from('posts').select('id, author_id, content, is_deleted, deleted_at, delete_reason, created_at').order('created_at', { ascending: false }).limit(limit), 'author_id'),
    own(supabase.from('comments').select('id, author_id, content, is_deleted, created_at').order('created_at', { ascending: false }).limit(limit), 'author_id'),
    playerId ? supabase.from('likes').select('id, user_id, post_id, comment_id, created_at').eq('user_id', playerId).order('created_at', { ascending: false }).limit(limit) : Promise.resolve({ data: [] as { id: string; user_id: string; post_id: string | null; comment_id: string | null; created_at: string }[] }),
    own(supabase.from('tournament_applications').select('id, applicant_id, team_name, status, tournament_id, created_at').order('created_at', { ascending: false }).limit(limit), 'applicant_id'),
    own(supabase.from('player_achievements').select('id, player_id, achievement_type, season_name, awarded_at').order('awarded_at', { ascending: false }).limit(limit), 'player_id'),
    own(supabase.from('user_roles').select('id, user_id, role, team_id, granted_at, revoked_at').order('granted_at', { ascending: false }).limit(limit), 'user_id'),
    playerId ? supabase.from('audit_logs').select('id, actor_id, action, entity_type, entity_id, description, created_at').eq('entity_id', playerId).order('created_at', { ascending: false }).limit(limit) : Promise.resolve({ data: [] as { id: string; actor_id: string | null; action: string; entity_type: string; entity_id: string; description: string | null; created_at: string }[] }),
    playerId ? supabase.from('reports').select('id, reporter_id, reason, status, created_at').eq('reporter_id', playerId).order('created_at', { ascending: false }).limit(limit) : Promise.resolve({ data: [] as { id: string; reporter_id: string; reason: string | null; status: string; created_at: string }[] }),
  ]);

  const profileRows = (profileEv.data || []) as PlayerEventRow[];
  const teamRows = (teamEv.data || []) as TeamEventRow[];

  // Names of every player, actor, team and tournament mentioned
  const personIds = new Set<string>();
  for (const e of profileRows) { personIds.add(e.player_id); if (e.actor_id) personIds.add(e.actor_id); }
  for (const e of teamRows) { if (e.player_id) personIds.add(e.player_id); if (e.actor_id) personIds.add(e.actor_id); }
  for (const p of posts.data || []) personIds.add(p.author_id);
  for (const c of comments.data || []) personIds.add(c.author_id);
  for (const a of apps.data || []) personIds.add(a.applicant_id);
  for (const a of achievements.data || []) personIds.add(a.player_id);
  for (const r of roles.data || []) personIds.add(r.user_id);
  for (const a of audits.data || []) if (a.actor_id) personIds.add(a.actor_id);
  if (playerId) personIds.add(playerId);

  const names = new Map<string, string>();
  const ids = Array.from(personIds);
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await supabase.from('profiles').select('id, username').in('id', ids.slice(i, i + 100));
    for (const p of data || []) names.set(p.id, '@' + p.username);
  }
  const who = (id: string | null) => (id ? names.get(id) || 'bir kullanıcı' : 'sistem');

  const teamIds = Array.from(new Set([...(roles.data || []).map((r) => r.team_id), ...teamRows.map((e) => e.team_id)].filter((t): t is string => !!t)));
  const tournamentIds = Array.from(new Set((apps.data || []).map((a) => a.tournament_id).filter(Boolean)));
  const [teamsRes, tournamentsRes] = await Promise.all([
    teamIds.length ? supabase.from('teams').select('id, name').in('id', teamIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    tournamentIds.length ? supabase.from('tournaments').select('id, name').in('id', tournamentIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const teamName = new Map((teamsRes.data || []).map((t) => [t.id, t.name]));
  const tournamentName = new Map((tournamentsRes.data || []).map((t) => [t.id, t.name]));

  const items: ActivityItem[] = [];

  for (const e of profileRows) {
    const { text, detail } = describeProfileEvent(e, who);
    items.push({ id: 'pe-' + e.id, at: e.created_at, group: 'PROFIL', playerId: e.player_id, text, detail, backfill: !!e.details?.backfill });
  }
  for (const e of teamRows) {
    const team = teamName.get(e.team_id);
    items.push({
      id: 'te-' + e.id,
      at: e.created_at,
      group: 'TAKIM',
      playerId: e.player_id,
      text: describeTeamEvent(e, names),
      detail: team ? `Takım: ${team}` : undefined,
      backfill: !!e.details?.backfill,
    });
  }
  for (const p of posts.data || []) {
    items.push({
      id: 'po-' + p.id,
      at: p.created_at,
      group: 'SOSYAL',
      playerId: p.author_id,
      text: p.is_deleted ? 'Sosyalde paylaşım yaptı (sonradan silindi)' : 'Sosyalde paylaşım yaptı',
      detail: snippet(p.content) + (p.is_deleted && p.delete_reason ? ` — silme nedeni: ${p.delete_reason}` : ''),
    });
  }
  for (const c of comments.data || []) {
    items.push({ id: 'co-' + c.id, at: c.created_at, group: 'SOSYAL', playerId: c.author_id, text: c.is_deleted ? 'Yorum yaptı (sonradan silindi)' : 'Yorum yaptı', detail: snippet(c.content) });
  }
  for (const l of likes.data || []) {
    items.push({ id: 'li-' + l.id, at: l.created_at, group: 'SOSYAL', playerId: l.user_id, text: l.comment_id ? 'Bir yorumu beğendi' : 'Bir gönderiyi beğendi' });
  }
  for (const r of reports.data || []) {
    items.push({ id: 're-' + r.id, at: r.created_at, group: 'SOSYAL', playerId: r.reporter_id, text: 'Şikayet gönderdi', detail: snippet(r.reason) });
  }
  for (const a of apps.data || []) {
    const t = tournamentName.get(a.tournament_id);
    items.push({ id: 'ap-' + a.id, at: a.created_at, group: 'TURNUVA', playerId: a.applicant_id, text: `Turnuvaya başvurdu${t ? ': ' + t : ''}`, detail: `Takım adı: ${a.team_name} · Durum: ${a.status}` });
  }
  for (const a of achievements.data || []) {
    items.push({ id: 'ac-' + a.id, at: a.awarded_at, group: 'TURNUVA', playerId: a.player_id, text: 'Başarım kazandı', detail: `${a.achievement_type}${a.season_name ? ' · ' + a.season_name : ''}` });
  }
  for (const r of roles.data || []) {
    // Every account gets the PLAYER role at sign-up; it only repeats the registration, so it is left out
    if (r.role === 'PLAYER') continue;
    const team = r.team_id ? teamName.get(r.team_id) : null;
    const label = `${r.role}${team ? ' · ' + team : ''}`;
    items.push({ id: 'rg-' + r.id, at: r.granted_at, group: 'YONETIM', playerId: r.user_id, text: 'Rol verildi', detail: label });
    if (r.revoked_at) items.push({ id: 'rr-' + r.id, at: r.revoked_at, group: 'YONETIM', playerId: r.user_id, text: 'Rol geri alındı', detail: label });
  }
  for (const a of audits.data || []) {
    items.push({ id: 'au-' + a.id, at: a.created_at, group: 'YONETIM', playerId: a.entity_id, text: `Yönetici işlemi (${who(a.actor_id)})`, detail: a.description || a.action });
  }

  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { items, names };
}
