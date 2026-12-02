import { createClient } from '@/utils/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PlayerSearch } from './PlayerSearch';
import { RosterManagement } from './RosterManagement';
import { TeamSocialsForm } from './TeamSocialsForm';
import { TeamTransfersSection, TransferRecord } from './TeamTransfersSection';
import { TransferSlotBreakdown, type SlotItem } from './TransferSlotBreakdown';
import { TeamActivityCard } from './TeamActivityCard';
import type { TeamEventRow } from '@/lib/team-events';
import Link from 'next/link';
import TeamLogo from '@/components/TeamLogo';
import { getCachedUser } from '@/lib/fetchers';

export default async function TeamManagementPage() {
  const user = await getCachedUser();
  if (!user) redirect('/giris');

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  // Find active CAPTAIN role
  const { data: role } = await supabase
    .from('user_roles')
    .select('team_id')
    .eq('user_id', user.id)
    .eq('role', 'CAPTAIN')
    .eq('is_active', true)
    .maybeSingle();

  if (!role || !role.team_id) {
    redirect('/profil');
  }

  const teamId = role.team_id;

  // Offers nobody answered for 7 days are cancelled first, so the slot count below is up to date
  await supabase.rpc('expire_stale_team_offers');

  // Active Season
  const { data: activeSeason } = await supabase
    .from('seasons')
    .select('id, name, roster_min, roster_max')
    .eq('status', 'ACTIVE')
    .single();

  if (!activeSeason) {
    return <div className="p-8 text-center text-white">Aktif sezon bulunamadı.</div>;
  }

  // Active League for this team
  const { data: leagueTeam } = await supabase
    .from('league_teams')
    .select('league_id, leagues(name)')
    .eq('team_id', teamId)
    .eq('season_id', activeSeason.id)
    .maybeSingle();

  // Fetch active penalties for this team's current season
  const { data: teamPenalties } = await supabase
    .from('team_penalties')
    .select('id, penalty_type, points_deducted, violation_order, reason, issued_at, is_revoked')
    .eq('team_id', teamId)
    .eq('season_id', activeSeason.id)
    .eq('is_revoked', false)
    .order('issued_at', { ascending: false });

  // Team Details
  const { data: team } = await supabase
    .from('teams')
    .select('name, logo_url, stream_url, instagram_url, goal_music_url')
    .eq('id', teamId)
    .single();

  // Active Transfer Window (currently open and within valid start/end range)
  const nowIso = new Date().toISOString();
  const { data: window } = await supabase
    .from('transfer_windows')
    .select('id, is_open, start_date, end_date')
    .eq('season_id', activeSeason.id)
    .eq('is_open', true)
    .lte('start_date', nowIso)
    .gte('end_date', nowIso)
    .order('start_date', { ascending: false })
    .limit(1)
    .maybeSingle();
    
  const isWindowOpen = !!window;
  const transferWindowId = window?.id || null;

  // Transfer Slots (Option B)
  const { data: slotRows } = await supabase.rpc('get_team_transfer_slots', {
    p_team_id: teamId,
    p_season_id: activeSeason.id
  });
  type SlotRow = { total_slots: number; used_slots: number; remaining_slots: number; is_unlimited?: boolean };
  const slotData = (Array.isArray(slotRows) && slotRows.length > 0 ? slotRows[0] : null) as SlotRow | null;
  const isUnlimited = slotData?.is_unlimited ?? ((slotData?.total_slots ?? 0) >= 999);
  const transferSlots = {
    remaining: slotData?.remaining_slots ?? 5,
    total: slotData?.total_slots ?? 5,
    isUnlimited
  };

  // Roster (team_memberships)
  const { data: memberships } = await supabase
    .from('team_memberships')
    .select('id, joined_at, profiles:player_id(id, username, current_ea_player_id, avatar_url)')
    .eq('team_id', teamId)
    .eq('season_id', activeSeason.id)
    .is('left_at', null)
    .order('joined_at', { ascending: true });

  // Fetch all active captains for this team
  const { data: teamCaptains } = await supabase
    .from('user_roles')
    .select('user_id')
    .eq('team_id', teamId)
    .eq('role', 'CAPTAIN')
    .eq('is_active', true);

  const captainIds = (teamCaptains || []).map((c: { user_id: string }) => c.user_id);

  // Outgoing Transfers for this team and season
  const { data: teamTransfers } = await supabase
    .from('transfers')
    .select(`
      id,
      status,
      created_at,
      requested_by,
      player_id,
      quota_exempt,
      transfer_window_id,
      profiles:player_id (
        id,
        username,
        avatar_url,
        current_ea_player_id,
        primary_position
      ),
      from_team:from_team_id (
        id,
        name,
        logo_url
      )
    `)
    .eq('to_team_id', teamId)
    .eq('season_id', activeSeason.id)
    .order('created_at', { ascending: false });

  // Offers of the current window, split into those that use a slot and those that do not (new players)
  type SlotSource = { id: string; status: string; created_at: string; quota_exempt?: boolean | null; transfer_window_id?: string | null; profiles?: { username?: string } | { username?: string }[] | null };
  const slotItems: SlotItem[] = ((teamTransfers || []) as unknown as SlotSource[])
    .filter((t) => t.transfer_window_id === transferWindowId && (t.status === 'APPROVED' || t.status === 'PENDING_PLAYER'))
    .map((t) => ({
      id: t.id,
      username: (Array.isArray(t.profiles) ? t.profiles[0]?.username : t.profiles?.username) || 'oyuncu',
      status: t.status,
      quota_exempt: !!t.quota_exempt,
      created_at: t.created_at,
    }));

  // Latest team events (readable by this team's captains only, enforced by RLS)
  const { data: eventRows } = await supabase
    .from('team_events')
    .select('id, created_at, team_id, event_type, actor_id, player_id, details')
    .eq('team_id', teamId)
    .order('created_at', { ascending: false })
    .limit(15);
  const teamEvents = (eventRows || []) as TeamEventRow[];
  const eventPeople = Array.from(new Set(teamEvents.flatMap((e) => [e.actor_id, e.player_id]).filter((id): id is string => !!id)));
  const eventNames = new Map<string, string>();
  if (eventPeople.length > 0) {
    const { data: eventProfiles } = await supabase.from('profiles').select('id, username').in('id', eventPeople);
    for (const p of eventProfiles || []) eventNames.set(p.id, '@' + p.username);
  }

  return (
    <main className="min-h-screen bg-[#060d18] pt-24 pb-12">
      <div className="max-w-6xl mx-auto px-4 lg:px-6">
        
        {/* Header */}
        <div className="card-surface p-8 rounded-2xl border border-white/5 flex flex-col md:flex-row items-center gap-6 mb-8 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-[#00e5ff]/5 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/4" />
          
          <TeamLogo src={team?.logo_url} name={team?.name} size="xl" />

          <div className="text-center md:text-left flex-1">
            <h1 className="text-3xl font-black text-white tracking-widest">{team?.name}</h1>
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 mt-2">
              <span className="text-sm font-bold text-[#00e5ff] bg-[#00e5ff]/10 px-3 py-1 rounded border border-[#00e5ff]/20">
                {activeSeason.name}
              </span>
              <span className="text-sm font-medium text-gray-400">
                {(Array.isArray(leagueTeam?.leagues) ? leagueTeam?.leagues[0] : leagueTeam?.leagues as unknown as { name?: string } | null)?.name || 'Lig Atanmadı'}
              </span>
            </div>
            
            <div className="mt-4">
              <Link href={`/takim/yonet/maclar`} className="inline-block px-4 py-2 bg-[#00e5ff]/10 border border-[#00e5ff]/30 text-[#00e5ff] text-xs font-black rounded-lg tracking-widest hover:bg-[#00e5ff]/20 transition-all">
                MAÇLARI YÖNET &rarr;
              </Link>
            </div>
          </div>
          
          <div className="flex flex-col items-center md:items-end gap-2 mt-6 md:mt-0">
            <div className="flex items-center gap-6">
              <div className="text-right">
                <div className="text-[10px] font-bold text-gray-500 tracking-widest uppercase">Kadro Durumu</div>
                <div className="text-xl font-black text-white">
                  {memberships?.length || 0} <span className="text-sm text-gray-500">/ {activeSeason.roster_max}</span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold text-gray-500 tracking-widest uppercase">Transfer Slotu</div>
                <div className="text-xl font-black text-white font-mono">
                  {transferSlots.isUnlimited ? (
                    <span className="text-[#00e5ff]">SINIRSIZ</span>
                  ) : (
                    <>
                      {transferSlots.remaining} <span className="text-sm text-gray-500">/ {transferSlots.total}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="text-[10px] font-medium text-gray-500">Min: {activeSeason.roster_min}</div>
            {isWindowOpen ? (
              <span className="text-[10px] font-bold text-green-500 flex items-center gap-1 mt-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" /> TRANSFER AÇIK
              </span>
            ) : (
              <span className="text-[10px] font-bold text-red-500 mt-1">TRANSFER KAPALI</span>
            )}
          </div>
        </div>

        {/* Penalty Info (Read-only) */}
        {teamPenalties && teamPenalties.length > 0 && (
          <div className="card-surface p-6 rounded-2xl border border-red-500/20 bg-red-500/5 mb-8">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-red-400 text-lg">⚠</span>
              <h3 className="text-sm font-black text-red-400 tracking-widest uppercase">CEZA BİLGİSİ</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              <div className="bg-black/30 rounded-xl p-4 border border-white/5">
                <div className="text-[10px] font-bold text-gray-500 tracking-widest uppercase">Aktif Ceza</div>
                <div className="text-2xl font-black text-red-400 mt-1">{teamPenalties.length}</div>
              </div>
              <div className="bg-black/30 rounded-xl p-4 border border-white/5">
                <div className="text-[10px] font-bold text-gray-500 tracking-widest uppercase">Toplam Puan Kesintisi</div>
                <div className="text-2xl font-black text-orange-400 mt-1">
                  -{teamPenalties.reduce((sum, p) => sum + (p.points_deducted || 0), 0)}
                </div>
              </div>
              <div className="bg-black/30 rounded-xl p-4 border border-white/5">
                <div className="text-[10px] font-bold text-gray-500 tracking-widest uppercase">İhraç Durumu</div>
                <div className="text-2xl font-black mt-1">
                  {teamPenalties.some(p => p.penalty_type === 'EXPULSION') ? (
                    <span className="text-red-500">İHRAÇ</span>
                  ) : (
                    <span className="text-green-400">—</span>
                  )}
                </div>
              </div>
            </div>
            <div className="space-y-2">
              {teamPenalties.slice(0, 3).map(p => {
                const typeLabels: Record<string, string> = {
                  WARNING: 'UYARI',
                  POINTS_DEDUCTION: 'PUAN CEZASI',
                  EXPULSION: 'İHRAÇ',
                };
                const typeColors: Record<string, string> = {
                  WARNING: 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30',
                  POINTS_DEDUCTION: 'text-orange-400 bg-orange-500/10 border-orange-500/30',
                  EXPULSION: 'text-red-400 bg-red-500/10 border-red-500/30',
                };
                return (
                  <div key={p.id} className="flex items-center gap-3 p-3 bg-black/20 rounded-lg border border-white/5">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black tracking-widest border ${typeColors[p.penalty_type] || ''}`}>
                      {typeLabels[p.penalty_type] || p.penalty_type}
                    </span>
                    <span className="text-xs text-gray-500">#{p.violation_order}</span>
                    {p.points_deducted > 0 && (
                      <span className="text-xs text-orange-400 font-bold">-{p.points_deducted} puan</span>
                    )}
                    <span className="text-xs text-gray-400 flex-1 truncate">{p.reason}</span>
                    <span className="text-[10px] text-gray-600">{new Date(p.issued_at).toLocaleDateString('tr-TR')}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: Search & Roster & Socials */}
          <div className="lg:col-span-2 space-y-8">
            <TeamSocialsForm
              teamId={teamId}
              initialStreamUrl={team?.stream_url}
              initialInstagramUrl={team?.instagram_url}
              initialGoalMusicUrl={team?.goal_music_url}
            />

            <PlayerSearch 
              teamId={teamId} 
              seasonId={activeSeason.id} 
              transferWindowId={transferWindowId}
              isWindowOpen={isWindowOpen} 
            />
            
            <RosterManagement 
              memberships={memberships || []} 
              seasonId={activeSeason.id} 
              isWindowOpen={isWindowOpen}
              captainIds={captainIds}
            />
          </div>

          {/* Right Column: Transfers & Sent Offers */}
          <div className="space-y-4">
            <TransferSlotBreakdown
              items={slotItems}
              total={transferSlots.total}
              used={Math.max(0, transferSlots.total - transferSlots.remaining)}
              isUnlimited={transferSlots.isUnlimited}
            />
            <TeamTransfersSection
              transfers={(teamTransfers || []) as unknown as TransferRecord[]}
              isWindowOpen={isWindowOpen}
            />
            <TeamActivityCard events={teamEvents} names={eventNames} />
          </div>
        </div>

      </div>
    </main>
  );
}
