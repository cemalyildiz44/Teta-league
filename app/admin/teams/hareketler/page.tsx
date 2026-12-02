import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { getCachedUser } from '@/lib/fetchers';
import {
  TEAM_EVENT_LABELS,
  TEAM_EVENT_TONES,
  describeTeamEvent,
  type TeamEventRow,
  type TeamEventType,
} from '@/lib/team-events';

export const metadata = {
  title: 'Takım Hareketleri | TETA League Admin',
};

interface PageProps {
  searchParams: Promise<{ team?: string; type?: string; q?: string }>;
}

const PAGE_LIMIT = 300;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TeamEventsPage({ searchParams }: PageProps) {
  const supabase = createClient(await cookies());

  const user = await getCachedUser();
  if (!user) redirect('/giris');
  const { data: adminRole } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .in('role', ['ADMIN', 'SUPER_ADMIN'])
    .eq('is_active', true)
    .maybeSingle();
  if (!adminRole) redirect('/');

  const params = await searchParams;
  const teamFilter = params.team && UUID_RE.test(params.team) ? params.team : '';
  const typeFilter = params.type && params.type in TEAM_EVENT_LABELS ? (params.type as TeamEventType) : '';
  const search = (params.q || '').trim().replace(/[%,()]/g, '').slice(0, 40);

  // A username search matches the player or the person who acted
  let personIds: string[] | null = null;
  if (search) {
    const { data: matches } = await supabase.from('profiles').select('id').ilike('username', `%${search}%`).limit(50);
    personIds = (matches || []).map((m) => m.id);
  }

  let query = supabase
    .from('team_events')
    .select('id, created_at, team_id, event_type, actor_id, player_id, details')
    .order('created_at', { ascending: false })
    .limit(PAGE_LIMIT);
  if (teamFilter) query = query.eq('team_id', teamFilter);
  if (typeFilter) query = query.eq('event_type', typeFilter);
  if (personIds) {
    query = personIds.length > 0
      ? query.or(`player_id.in.(${personIds.join(',')}),actor_id.in.(${personIds.join(',')})`)
      : query.eq('id', '00000000-0000-0000-0000-000000000000');
  }

  const [{ data: eventRows }, { data: teams }] = await Promise.all([
    query,
    supabase.from('teams').select('id, name').order('name', { ascending: true }),
  ]);
  const events = (eventRows || []) as TeamEventRow[];

  const teamName = new Map((teams || []).map((t) => [t.id, t.name as string]));
  const personSet = Array.from(new Set(events.flatMap((e) => [e.actor_id, e.player_id]).filter((id): id is string => !!id)));
  const names = new Map<string, string>();
  for (let i = 0; i < personSet.length; i += 100) {
    const { data: profiles } = await supabase.from('profiles').select('id, username').in('id', personSet.slice(i, i + 100));
    for (const p of profiles || []) names.set(p.id, '@' + p.username);
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-widest">TAKIM HAREKETLERİ</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Davet, kabul, ret, iptal, süre dolumu, ayrılma ve atma kayıtları. Bir iddiayı (&quot;atamadım&quot;, &quot;slotum gitti&quot;) buradan doğrulayabilirsin.
          </p>
        </div>
        <Link
          href="/admin/teams"
          className="shrink-0 px-4 py-2.5 rounded-xl border border-white/10 bg-white/5 text-zinc-300 text-xs font-black tracking-widest hover:bg-white/10 transition-colors"
        >
          &larr; TAKIMLAR
        </Link>
      </div>

      <form method="get" className="flex flex-wrap gap-3 mb-6">
        <select name="team" defaultValue={teamFilter} className="bg-[#0d1a2d] border border-white/10 rounded-lg px-3 py-2 text-sm text-white">
          <option value="">Tüm takımlar</option>
          {(teams || []).map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <select name="type" defaultValue={typeFilter} className="bg-[#0d1a2d] border border-white/10 rounded-lg px-3 py-2 text-sm text-white">
          <option value="">Tüm olaylar</option>
          {(Object.keys(TEAM_EVENT_LABELS) as TeamEventType[]).map((t) => (
            <option key={t} value={t}>{TEAM_EVENT_LABELS[t]}</option>
          ))}
        </select>
        <input
          name="q"
          defaultValue={search}
          placeholder="Oyuncu / kaptan adı"
          className="bg-[#0d1a2d] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 min-w-[200px]"
        />
        <button type="submit" className="px-5 py-2 rounded-lg bg-[#00e5ff]/10 border border-[#00e5ff]/30 text-[#00e5ff] text-xs font-black tracking-widest hover:bg-[#00e5ff]/20 transition-colors">
          FİLTRELE
        </button>
        {(teamFilter || typeFilter || search) && (
          <Link href="/admin/teams/hareketler" className="px-4 py-2 text-xs font-black tracking-widest text-zinc-400 hover:text-white">
            TEMİZLE
          </Link>
        )}
      </form>

      <div className="text-xs text-zinc-500 mb-3">
        {events.length} kayıt gösteriliyor{events.length === PAGE_LIMIT ? ` (en yeni ${PAGE_LIMIT}; filtreyi daraltarak eskilere ulaşabilirsin)` : ''}
      </div>

      {events.length === 0 ? (
        <div className="rounded-xl border border-white/5 bg-white/[0.02] p-8 text-center text-sm text-zinc-500">Bu filtreyle kayıt bulunamadı.</div>
      ) : (
        <div className="rounded-xl border border-white/5 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.03] text-[10px] tracking-widest uppercase text-zinc-500">
              <tr>
                <th className="text-left font-bold px-4 py-3 whitespace-nowrap">Tarih</th>
                <th className="text-left font-bold px-4 py-3">Takım</th>
                <th className="text-left font-bold px-4 py-3">Olay</th>
                <th className="text-left font-bold px-4 py-3">Açıklama</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {events.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="px-4 py-3 text-zinc-400 whitespace-nowrap text-xs">
                    {new Date(e.created_at).toLocaleDateString('tr-TR')}
                    <br />
                    {new Date(e.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="px-4 py-3 font-bold text-white whitespace-nowrap">{teamName.get(e.team_id) || '—'}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-black tracking-widest uppercase ${TEAM_EVENT_TONES[e.event_type]}`}>
                      {TEAM_EVENT_LABELS[e.event_type]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-300">
                    {describeTeamEvent(e, names)}
                    {e.details?.backfill && <span className="ml-2 text-[10px] text-zinc-600">(eski kayıttan oluşturuldu)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
