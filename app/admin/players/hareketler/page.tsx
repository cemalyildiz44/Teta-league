import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { getCachedUser } from '@/lib/fetchers';
import { avatarSrc } from '@/lib/avatar';
import { fetchPlayerActivity, GROUP_LABELS, GROUP_TONES, type ActivityGroup } from '@/lib/player-activity';

export const metadata = {
  title: 'Oyuncu Hareketleri | TETA League Admin',
};

interface PageProps {
  searchParams: Promise<{ q?: string; player?: string; group?: string }>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SHOWN = 300;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

type Candidate = { id: string; username: string; current_ea_player_id: string | null; avatar_url: string | null; matchedOld?: string };

export default async function PlayerActivityPage({ searchParams }: PageProps) {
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
  const q = (params.q || '').trim().replace(/[%,()*]/g, '').slice(0, 40);
  const group = params.group && params.group in GROUP_LABELS ? (params.group as ActivityGroup) : null;
  let playerId = params.player && UUID_RE.test(params.player) ? params.player : '';

  // A search matches usernames, current EA IDs and EA IDs the player used before
  let candidates: Candidate[] = [];
  if (q && !playerId) {
    const pastQuery = (field: 'details->>old' | 'details->>new') =>
      supabase.from('player_events').select('player_id, details').eq('event_type', 'EA_ID_CHANGED').ilike(field, `%${q}%`).limit(20);
    const [current, pastOld, pastNew] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, username, current_ea_player_id, avatar_url')
        .or(`username.ilike.%${q}%,current_ea_player_id.ilike.%${q}%`)
        .limit(12),
      pastQuery('details->>old'),
      pastQuery('details->>new'),
    ]);
    const past = { data: [...(pastOld.data || []), ...(pastNew.data || [])] };
    const found = new Map<string, Candidate>();
    for (const p of current.data || []) found.set(p.id, p as Candidate);
    const pastIds = Array.from(new Set((past.data || []).map((r) => r.player_id))).filter((id) => !found.has(id));
    if (pastIds.length > 0) {
      const { data: extra } = await supabase.from('profiles').select('id, username, current_ea_player_id, avatar_url').in('id', pastIds);
      for (const p of extra || []) {
        const hit = (past.data || []).find((r) => r.player_id === p.id)?.details as { old?: string; new?: string } | null;
        const old = [hit?.old, hit?.new].find((v) => v && v.toLowerCase().includes(q.toLowerCase()));
        found.set(p.id, { ...(p as Candidate), matchedOld: old || undefined });
      }
    }
    candidates = Array.from(found.values());
    if (candidates.length === 1) playerId = candidates[0].id;
  }

  let selected: { id: string; username: string; full_name: string | null; avatar_url: string | null; current_ea_player_id: string | null; platform: string | null; status: string | null; is_active: boolean | null; created_at: string } | null = null;
  if (playerId) {
    const { data } = await supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url, current_ea_player_id, platform, status, is_active, created_at')
      .eq('id', playerId)
      .maybeSingle();
    selected = data;
  }

  const showFeed = !(q && !selected && candidates.length !== 1);
  const { items, names } = showFeed ? await fetchPlayerActivity(supabase, { playerId: selected?.id }) : { items: [], names: new Map<string, string>() };
  const filtered = (group ? items.filter((i) => i.group === group) : items).slice(0, MAX_SHOWN);
  const counts = items.reduce<Record<string, number>>((acc, i) => ((acc[i.group] = (acc[i.group] || 0) + 1), acc), {});

  const link = (extra: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const merged = { q: q || undefined, player: selected?.id, group: group || undefined, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const s = sp.toString();
    return `/admin/players/hareketler${s ? '?' + s : ''}`;
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-black text-white tracking-widest">OYUNCU HAREKETLERİ</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Oyuncuların profil değişiklikleri, EA ID geçmişi, takım hareketleri, turnuva başvuruları, başarımları, rolleri ve yönetici işlemleri. Sosyal paylaşımlar için Sosyal Moderasyon sayfasına bak.
          </p>
        </div>
        <Link href="/admin/players" className="shrink-0 px-4 py-2.5 rounded-xl border border-white/10 bg-white/5 text-zinc-300 text-xs font-black tracking-widest hover:bg-white/10 transition-colors">
          &larr; OYUNCULAR
        </Link>
      </div>

      <form method="get" className="flex flex-wrap gap-3 mb-4">
        <input
          name="q"
          defaultValue={q}
          placeholder="Kullanıcı adı veya EA ID (eski ID'ler de aranır)"
          className="bg-[#0d1a2d] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 min-w-[280px] flex-1"
        />
        {group && <input type="hidden" name="group" value={group} />}
        <button type="submit" className="px-5 py-2 rounded-lg bg-[#00e5ff]/10 border border-[#00e5ff]/30 text-[#00e5ff] text-xs font-black tracking-widest hover:bg-[#00e5ff]/20 transition-colors">
          ARA
        </button>
        {(q || selected) && (
          <Link href="/admin/players/hareketler" className="px-4 py-2 text-xs font-black tracking-widest text-zinc-400 hover:text-white">
            TÜM SİTE
          </Link>
        )}
      </form>

      {q && !selected && candidates.length === 0 && (
        <div className="rounded-xl border border-white/5 bg-white/[0.02] p-6 text-sm text-zinc-500 mb-6">&quot;{q}&quot; için oyuncu bulunamadı (güncel ya da eski EA ID ve kullanıcı adı).</div>
      )}

      {q && !selected && candidates.length > 1 && (
        <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4 mb-6">
          <div className="text-[10px] font-bold tracking-widest uppercase text-zinc-500 mb-3">{candidates.length} oyuncu bulundu, birini seç</div>
          <div className="grid sm:grid-cols-2 gap-2">
            {candidates.map((c) => (
              <Link key={c.id} href={link({ player: c.id })} className="flex items-center gap-3 p-3 rounded-lg border border-white/5 bg-black/20 hover:border-[#00e5ff]/30 transition-colors">
                {c.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarSrc(c.avatar_url)} alt="" className="w-9 h-9 rounded-full object-cover" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#0a1628] flex items-center justify-center text-[11px] font-bold text-gray-500">{c.username.slice(0, 2).toUpperCase()}</div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">@{c.username}</div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    EA ID: {c.current_ea_player_id || '—'}
                    {c.matchedOld && <span className="text-amber-400"> · eski ID: {c.matchedOld}</span>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {selected && (
        <div className="rounded-xl border border-white/5 bg-[#0a1628] p-5 mb-6 flex flex-wrap items-center gap-5">
          {selected.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarSrc(selected.avatar_url)} alt="" className="w-14 h-14 rounded-full object-cover border border-white/10" />
          ) : (
            <div className="w-14 h-14 rounded-full bg-[#060d18] border border-white/10 flex items-center justify-center text-sm font-bold text-gray-500">{selected.username.slice(0, 2).toUpperCase()}</div>
          )}
          <div className="min-w-0">
            <Link href={`/oyuncular/${encodeURIComponent(selected.username)}`} className="text-lg font-black text-white hover:text-[#00e5ff] transition-colors">
              @{selected.username}
            </Link>
            <div className="text-xs text-zinc-400 mt-0.5">
              {selected.full_name ? selected.full_name + ' · ' : ''}Kayıt: {formatDate(selected.created_at)}
            </div>
          </div>
          <div className="flex flex-wrap gap-6 ml-auto text-xs">
            <div>
              <div className="text-[10px] font-bold tracking-widest uppercase text-zinc-500">Güncel EA ID</div>
              <div className="text-white font-bold mt-0.5">{selected.current_ea_player_id || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold tracking-widest uppercase text-zinc-500">Platform</div>
              <div className="text-white font-bold mt-0.5">{selected.platform || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold tracking-widest uppercase text-zinc-500">Hesap</div>
              <div className={`font-bold mt-0.5 ${selected.status === 'ACTIVE' && selected.is_active !== false ? 'text-emerald-400' : 'text-red-400'}`}>
                {selected.status || '—'}{selected.is_active === false ? ' · pasif' : ''}
              </div>
            </div>
          </div>
        </div>
      )}

      {showFeed && (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            <Link href={link({ group: undefined })} className={`px-3 py-1.5 rounded-lg border text-[11px] font-black tracking-widest uppercase transition-colors ${!group ? 'bg-[#00e5ff]/10 border-[#00e5ff]/40 text-[#00e5ff]' : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'}`}>
              Tümü ({items.length})
            </Link>
            {(Object.keys(GROUP_LABELS) as ActivityGroup[]).map((g) => (
              <Link key={g} href={link({ group: g })} className={`px-3 py-1.5 rounded-lg border text-[11px] font-black tracking-widest uppercase transition-colors ${group === g ? GROUP_TONES[g] : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'}`}>
                {GROUP_LABELS[g]} ({counts[g] || 0})
              </Link>
            ))}
          </div>

          {!selected && (
            <div className="text-xs text-zinc-500 mb-3">
              Tüm sitedeki son hareketler. Bir oyuncunun tam geçmişi için yukarıdan ara.
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-white/5 bg-white/[0.02] p-8 text-center text-sm text-zinc-500">Bu filtreyle hareket bulunamadı.</div>
          ) : (
            <div className="rounded-xl border border-white/5 overflow-hidden">
              <ul className="divide-y divide-white/5">
                {filtered.map((i) => (
                  <li key={i.id} className="flex gap-4 px-4 py-3 items-start">
                    <div className="w-[118px] shrink-0 text-[11px] text-zinc-500 pt-0.5">{formatDate(i.at)}</div>
                    <span className={`shrink-0 mt-0.5 px-2 py-0.5 rounded border text-[9px] font-black tracking-widest uppercase ${GROUP_TONES[i.group]}`}>{GROUP_LABELS[i.group]}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-zinc-200">
                        {!selected && i.playerId && (
                          <Link href={link({ player: i.playerId, group: undefined })} className="font-black text-white hover:text-[#00e5ff] mr-1.5">
                            {names.get(i.playerId) || 'Oyuncu'}
                          </Link>
                        )}
                        {i.text}
                        {i.backfill && <span className="ml-2 text-[10px] text-zinc-600">(eski kayıttan oluşturuldu)</span>}
                      </div>
                      {i.detail && <div className="text-xs text-zinc-500 mt-0.5 break-words">{i.detail}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {items.length > MAX_SHOWN && <div className="text-xs text-zinc-600 mt-3">En yeni {MAX_SHOWN} hareket gösteriliyor.</div>}
        </>
      )}
    </div>
  );
}
