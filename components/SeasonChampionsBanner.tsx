import Link from 'next/link';
import { Trophy, ArrowUpRight } from 'lucide-react';
import { createPublicClient } from '@/utils/supabase/public';
import { getActiveSeason, getActiveLeagues, getAllTeams } from '@/lib/fetchers';
import { compareTeamStats } from '@/app/lig/utils';
import TeamLogo from '@/components/TeamLogo';

interface ChampionEntry {
  leagueId: string;
  leagueName: string;
  isTopTier: boolean;
  teamName: string;
  teamSlug: string;
  teamLogoUrl: string | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalDiff: number;
  points: number;
}

export default async function SeasonChampionsBanner() {
  const activeSeason = await getActiveSeason();
  if (!activeSeason) return null;

  const leagues = await getActiveLeagues(activeSeason.id);
  if (!leagues || leagues.length === 0) return null;

  const superLigLeague =
    leagues.find(
      (l) =>
        l.level === 1 ||
        l.name.toLowerCase().includes('süper') ||
        l.name.toLowerCase().includes('super')
    ) || leagues[0];

  const secondLeagueCandidate =
    leagues.find((l) => l.level === 2 || l.name.toLowerCase().includes('1.')) ||
    leagues.find((l) => l.id !== superLigLeague?.id) ||
    null;
  const secondLeague =
    secondLeagueCandidate && secondLeagueCandidate.id !== superLigLeague?.id
      ? secondLeagueCandidate
      : null;

  const targetLeagues = [superLigLeague, secondLeague].filter(Boolean) as typeof leagues;
  const targetLeagueIds = targetLeagues.map((l) => l.id);

  const supabase = createPublicClient();
  const nowIso = new Date().toISOString();

  // Only show the finale champions showcase when there are no upcoming scheduled fixtures left in this season
  const [allTeams, { data: allLeagueTeams }, { data: allStats }, { count: upcomingCount }] =
    await Promise.all([
      getAllTeams(),
      supabase
        .from('league_teams')
        .select('league_id, team_id')
        .in('league_id', targetLeagueIds)
        .eq('season_id', activeSeason.id)
        .eq('is_active', true),
      supabase
        .from('team_season_stats')
        .select('league_id, team_id, matches_played, wins, draws, losses, goals_for, goals_against, points')
        .in('league_id', targetLeagueIds)
        .eq('season_id', activeSeason.id),
      supabase
        .from('fixtures')
        .select('id', { count: 'exact', head: true })
        .eq('season_id', activeSeason.id)
        .eq('status', 'SCHEDULED')
        .gte('scheduled_at', nowIso),
    ]);

  if ((upcomingCount ?? 0) > 0) return null;

  const teamMap = new Map((allTeams || []).map((t) => [t.id, t]));
  const leagueTeamsData = allLeagueTeams || [];
  const statsData = allStats || [];

  const champions: ChampionEntry[] = [];

  for (const league of targetLeagues) {
    const activeIds = new Set(
      leagueTeamsData.filter((lt) => lt.league_id === league.id).map((lt) => lt.team_id)
    );
    const leagueStats = statsData
      .filter((s) => s.league_id === league.id && activeIds.has(s.team_id))
      .map((s) => ({
        ...s,
        team_name: teamMap.get(s.team_id)?.name || '',
      }))
      .sort(compareTeamStats);

    const leader = leagueStats[0];
    if (!leader || (leader.matches_played || 0) < 18) continue;

    const team = teamMap.get(leader.team_id);
    if (!team) continue;

    champions.push({
      leagueId: league.id,
      leagueName: league.name,
      isTopTier: league.id === superLigLeague?.id,
      teamName: team.name,
      teamSlug: team.slug || '',
      teamLogoUrl: team.logo_url || null,
      matchesPlayed: leader.matches_played || 0,
      wins: leader.wins || 0,
      draws: leader.draws || 0,
      losses: leader.losses || 0,
      goalDiff: (leader.goals_for || 0) - (leader.goals_against || 0),
      points: leader.points || 0,
    });
  }

  if (champions.length === 0) return null;

  // Derive short season label (e.g. "SEZON 6" from "TETA SEASON 6 | FC27")
  const seasonNumMatch = activeSeason.name?.match(/season\s*(\d+)|sezon\s*(\d+)/i);
  const seasonLabel = seasonNumMatch
    ? `SEZON ${seasonNumMatch[1] || seasonNumMatch[2]}`
    : activeSeason.name?.toUpperCase() || 'SEZON';

  return (
    <section aria-label={`${seasonLabel} Şampiyonları`} className="mx-auto max-w-[1500px] w-full px-4 lg:px-6 pt-8 sm:pt-10 md:pt-12">
      {/* Architectural Header */}
      <div className="flex items-center gap-2.5 sm:gap-3 mb-4 sm:mb-5">
        <div className="w-1.5 h-5 sm:h-6 bg-[#00e5ff] rounded-full shadow-[0_0_12px_#00e5ff] shrink-0" />
        <h2 className="text-lg sm:text-2xl font-[900] tracking-wider text-white uppercase flex items-center gap-2">
          <span>{seasonLabel}</span>
          <span className="text-[#00e5ff]">ŞAMPİYONLARI</span>
        </h2>
      </div>

      {/* Champion Showcase Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {champions.map((champ) => {
          const href = champ.teamSlug ? `/takim/${champ.teamSlug}` : '/ligler';
          const gdLabel = champ.goalDiff > 0 ? `+${champ.goalDiff}` : `${champ.goalDiff}`;

          return (
            <Link
              key={champ.leagueId}
              href={href}
              prefetch={false}
              className={`group relative overflow-hidden rounded-2xl border transition-all duration-300 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-4 ${
                champ.isTopTier
                  ? 'bg-gradient-to-br from-[#061824]/95 via-[#07101d]/92 to-[#050a14]/95 border-[#00e5ff]/30 hover:border-[#00e5ff]/65 shadow-[0_12px_36px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(0,229,255,0.2)]'
                  : 'bg-gradient-to-br from-[#1f0610]/95 via-[#110813]/92 to-[#070810]/95 border-[#ff0044]/30 hover:border-[#ff0044]/65 shadow-[0_12px_36px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,0,68,0.2)]'
              }`}
            >
              {/* Ambient Corner Glow */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -top-16 -left-16 w-56 h-56 rounded-full blur-3xl transition-opacity duration-300 opacity-75 group-hover:opacity-100 ${
                  champ.isTopTier
                    ? 'bg-[radial-gradient(circle,rgba(0,229,255,0.22)_0%,transparent_70%)]'
                    : 'bg-[radial-gradient(circle,rgba(255,0,68,0.22)_0%,transparent_70%)]'
                }`}
              />

              {/* Subtle Top Metallic Accent Line */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute top-0 left-0 right-0 h-[2px] ${
                  champ.isTopTier
                    ? 'bg-gradient-to-r from-[#00e5ff]/85 via-[#00e5ff]/35 to-transparent'
                    : 'bg-gradient-to-r from-[#ff0044]/85 via-[#ff0044]/35 to-transparent'
                }`}
              />

              {/* Mobile Top League Strip */}
              <div className="relative z-10 flex sm:hidden items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy
                    className={`w-3.5 h-3.5 shrink-0 ${
                      champ.isTopTier ? 'text-[#00e5ff]' : 'text-[#ff0044]'
                    }`}
                  />
                  <span
                    className={`text-[11px] font-black tracking-[0.18em] uppercase ${
                      champ.isTopTier ? 'text-[#00e5ff]' : 'text-[#ff0044]'
                    }`}
                  >
                    {champ.leagueName} ŞAMPİYONU
                  </span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-gray-500 shrink-0" />
              </div>

              {/* Main Row (Logo + Identity + Mobile Points) */}
              <div className="relative z-10 flex items-center justify-between gap-3 sm:gap-5 min-w-0 flex-1">
                <div className="flex items-center gap-3.5 sm:gap-5 min-w-0">
                  <div className="relative shrink-0">
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 rounded-full blur-xl opacity-50 ${
                        champ.isTopTier ? 'bg-[#00e5ff]/40' : 'bg-[#ff0044]/40'
                      }`}
                    />
                    <TeamLogo
                      src={champ.teamLogoUrl}
                      name={champ.teamName}
                      size="lg"
                      className="relative w-12 h-12 sm:w-16 sm:h-16 group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>

                  <div className="min-w-0">
                    {/* Desktop League Label */}
                    <div className="hidden sm:flex items-center gap-2 mb-1">
                      <Trophy
                        className={`w-3.5 h-3.5 shrink-0 ${
                          champ.isTopTier ? 'text-[#00e5ff]' : 'text-[#ff0044]'
                        }`}
                      />
                      <span
                        className={`text-[11px] font-black tracking-[0.22em] uppercase truncate ${
                          champ.isTopTier ? 'text-[#00e5ff]' : 'text-[#ff0044]'
                        }`}
                      >
                        {champ.leagueName} ŞAMPİYONU
                      </span>
                    </div>

                    <h3
                      className={`text-[17px] sm:text-2xl font-black text-white uppercase tracking-tight leading-tight break-words sm:truncate transition-colors ${
                        champ.isTopTier ? 'group-hover:text-cyan-100' : 'group-hover:text-rose-100'
                      }`}
                    >
                      {champ.teamName}
                    </h3>

                    <div className="mt-1 sm:mt-1.5 flex items-center gap-1 sm:gap-2 text-[10px] sm:text-xs font-mono text-gray-400 tabular-nums whitespace-nowrap">
                      <span>{champ.matchesPlayed}M</span>
                      <span className="text-white/20">/</span>
                      <span className="text-emerald-400/90 font-semibold">{champ.wins}G</span>
                      <span>{champ.draws}B</span>
                      <span>{champ.losses}M</span>
                      <span className="text-white/20">/</span>
                      <span className="text-gray-300">{gdLabel}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Points (+ Desktop Arrow) */}
                <div className="flex flex-col items-end shrink-0 pl-2">
                  <div className="flex items-start gap-1">
                    <span
                      className={`text-[28px] sm:text-4xl font-black leading-none tabular-nums tracking-tight ${
                        champ.isTopTier ? 'text-[#00e5ff]' : 'text-[#ff0044]'
                      }`}
                    >
                      {champ.points}
                    </span>
                    <ArrowUpRight className="hidden sm:block w-4 h-4 text-gray-500 group-hover:text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </div>
                  <span className="text-[10px] font-extrabold tracking-[0.2em] sm:tracking-[0.22em] text-gray-400 uppercase mt-1">
                    PUAN
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
