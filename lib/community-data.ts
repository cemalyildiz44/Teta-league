import { unstable_cache } from 'next/cache';
import { createPublicClient } from '@/utils/supabase/public';
import { fetchAllRows, fetchAllRowsByIds } from '@/lib/fetch-all-rows';
import { calculateMarketValue } from '@/app/utils/marketValueCalculator';
import { formatPosition, formatPlatform, isGoalkeeperPosition } from '@/app/utils/positions';
import { compareTeamStats } from '@/app/lig/utils';

export interface CommunityPlayer {
  id: string;
  username: string;
  fullName: string | null;
  avatarUrl: string | null;
  primaryPosition: string;
  platform: string;
  teamId: string | null;
  teamName: string;
  teamSlug: string | null;
  teamLogoUrl: string | null;
  leagueId: string | null;
  leagueName: string;
  leagueLevel: number; // 1 = Süper Lig, 2 = 1. Lig, 0 = Serbest
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  goals: number;
  assists: number;
  goalContribPerMatch: number;
  avgRating: number;
  shots: number;
  passesMade: number;
  passAttempts: number;
  passAcc: number;
  tacklesMade: number;
  tackleAttempts: number;
  tackleAcc: number;
  saves: number;
  goalsConceded: number;
  cleanSheets: number;
  momCount: number;
  redCards: number;
  marketValue: number;
  isGoalkeeper: boolean;
}

export interface CommunityTeam {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  leagueId: string;
  leagueName: string;
  leagueLevel: number;
  rank: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  avgGoalsFor: number;
  avgGoalsAgainst: number;
  cleanSheets: number;
  squadSize: number;
  totalMarketValue: number;
  avgSquadRating: number;
  topScorerName: string | null;
  topScorerGoals: number;
  form: Array<'W' | 'D' | 'L'>;
}

export interface SeasonCommunitySnapshot {
  seasonId: string;
  seasonName: string;
  seasonLabel: string;
  players: CommunityPlayer[];
  teams: CommunityTeam[];
}

export function computeCardOvr(avgRating: number, matches: number, goals: number, assists: number, isGk: boolean, cleanSheets: number): number {
  if (matches === 0 || avgRating <= 0) return 68;
  // Transparent EA-style OVR curve centered on real TETA ratings (6.0 -> ~74, 7.0 -> ~84, 8.0 -> ~93)
  const base = 74 + (avgRating - 6.0) * 9.5;
  const contribBonus = isGk
    ? Math.min(4, (cleanSheets / Math.max(1, matches)) * 5)
    : Math.min(4.5, ((goals * 1.15 + assists * 0.85) / Math.max(1, matches)) * 2.4);
  const sampleAdj = matches < 5 ? -2 : matches >= 15 ? 1 : 0;
  return Math.max(65, Math.min(99, Math.round(base + contribBonus + sampleAdj)));
}

async function fetchRawSeasonCommunitySnapshot(): Promise<SeasonCommunitySnapshot | null> {
  const supabase = createPublicClient();

  // 1. Active (or latest) season
  let { data: season } = await supabase
    .from('seasons')
    .select('id, name, slug, status')
    .eq('status', 'ACTIVE')
    .maybeSingle();

  if (!season) {
    const { data: latest } = await supabase
      .from('seasons')
      .select('id, name, slug, status')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    season = latest;
  }
  if (!season) return null;

  const seasonNumMatch = season.name?.match(/season\s*(\d+)|sezon\s*(\d+)/i);
  const seasonLabel = seasonNumMatch
    ? `SEZON ${seasonNumMatch[1] || seasonNumMatch[2]}`
    : season.name?.toUpperCase() || 'SEZON';

  // 2. Parallel base tables for this season
  const [
    { data: leagues },
    { data: allTeams },
    { data: leagueTeams },
    { data: teamSeasonStats },
    approvedMatches,
    activeMemberships,
    allProfiles,
  ] = await Promise.all([
    supabase
      .from('leagues')
      .select('id, name, level, season_id')
      .eq('season_id', season.id)
      .order('level', { ascending: true }),
    supabase
      .from('teams')
      .select('id, name, slug, logo_url, is_active'),
    supabase
      .from('league_teams')
      .select('league_id, team_id, is_active')
      .eq('season_id', season.id),
    supabase
      .from('team_season_stats')
      .select('league_id, team_id, matches_played, wins, draws, losses, goals_for, goals_against, points')
      .eq('season_id', season.id),
    fetchAllRows<{
      id: string;
      league_id: string | null;
      home_team_id: string;
      away_team_id: string;
      home_score: number;
      away_score: number;
      played_at: string;
    }>('community-approved-matches', (from, to) =>
      supabase
        .from('matches')
        .select('id, league_id, home_team_id, away_team_id, home_score, away_score, played_at')
        .eq('season_id', season!.id)
        .eq('status', 'APPROVED')
        .order('id')
        .range(from, to)
    ),
    fetchAllRows<{
      player_id: string;
      team_id: string;
      league_id: string | null;
      joined_at: string;
    }>('community-active-memberships', (from, to) =>
      supabase
        .from('team_memberships')
        .select('player_id, team_id, league_id, joined_at')
        .eq('season_id', season!.id)
        .is('left_at', null)
        .order('joined_at', { ascending: false })
        .range(from, to)
    ),
    fetchAllRows<{
      id: string;
      username: string;
      full_name: string | null;
      avatar_url: string | null;
      primary_position: string | null;
      platform: string | null;
      status: string | null;
    }>('community-profiles', (from, to) =>
      supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url, primary_position, platform, status')
        .or('status.neq.BANNED,status.is.null')
        .order('id')
        .range(from, to)
    ),
  ]);

  const matchIds = approvedMatches.map((m) => m.id);
  const matchMap = new Map(approvedMatches.map((m) => [m.id, m]));
  const leagueMap = new Map((leagues || []).map((l) => [l.id, l]));
  const teamMap = new Map((allTeams || []).map((t) => [t.id, t]));
  const profileMap = new Map(
    allProfiles.filter((p) => p.status !== 'BANNED').map((p) => [p.id, p])
  );

  // Team -> primary league in this season
  const teamLeagueMap = new Map<string, { leagueId: string; leagueName: string; leagueLevel: number }>();
  for (const lt of leagueTeams || []) {
    if (lt.is_active === false && teamLeagueMap.has(lt.team_id)) continue;
    const lg = leagueMap.get(lt.league_id);
    if (!lg) continue;
    const level =
      lg.level === 1 || lg.name.toLowerCase().includes('süper') ? 1 : 2;
    teamLeagueMap.set(lt.team_id, {
      leagueId: lg.id,
      leagueName: lg.name,
      leagueLevel: level,
    });
  }

  // Player -> active team membership (most recent)
  const playerActiveTeam = new Map<string, { teamId: string; leagueId: string | null }>();
  for (const mem of activeMemberships) {
    if (!playerActiveTeam.has(mem.player_id)) {
      const tm = teamMap.get(mem.team_id);
      if (tm && tm.is_active !== false) {
        playerActiveTeam.set(mem.player_id, { teamId: mem.team_id, leagueId: mem.league_id });
      }
    }
  }

  // 3. Fetch all season match_player_stats and player_achievements in parallel
  const profileIds = Array.from(profileMap.keys());
  const [seasonStatsRows, achievementsRows] = await Promise.all([
    matchIds.length > 0
      ? fetchAllRowsByIds<{
          id: string;
          match_id: string;
          player_id: string | null;
          team_id: string | null;
          position: string | null;
          rating: number | string | null;
          goals: number | null;
          assists: number | null;
          shots: number | null;
          passes_made: number | null;
          pass_attempts: number | null;
          tackles_made: number | null;
          tackle_attempts: number | null;
          saves: number | null;
          goals_conceded: number | null;
          cleansheets_gk: number | null;
          cleansheets_def: number | null;
          red_cards: number | null;
          is_mom: boolean | null;
        }>('community-season-player-stats', matchIds, (chunk, from, to) =>
          supabase
            .from('match_player_stats')
            .select(
              'id, match_id, player_id, team_id, position, rating, goals, assists, shots, passes_made, pass_attempts, tackles_made, tackle_attempts, saves, goals_conceded, cleansheets_gk, cleansheets_def, red_cards, is_mom'
            )
            .in('match_id', chunk)
            .not('player_id', 'is', null)
            .order('id')
            .range(from, to)
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? fetchAllRowsByIds<{
          id: string;
          player_id: string;
          achievement_type: string;
          season_id: string | null;
        }>('community-achievements', profileIds, (chunk, from, to) =>
          supabase
            .from('player_achievements')
            .select('id, player_id, achievement_type, season_id')
            .in('player_id', chunk)
            .order('id')
            .range(from, to)
        )
      : Promise.resolve([]),
  ]);

  const achByPlayer = new Map<string, Array<{ achievement_type: string; season_id: string | null }>>();
  for (const a of achievementsRows) {
    const arr = achByPlayer.get(a.player_id) || [];
    arr.push({ achievement_type: a.achievement_type, season_id: a.season_id });
    achByPlayer.set(a.player_id, arr);
  }

  // 4. Aggregate Season 6 player stats
  interface PlayerAcc {
    matches: number;
    wins: number;
    draws: number;
    losses: number;
    goals: number;
    assists: number;
    ratingSum: number;
    ratingCount: number;
    shots: number;
    passesMade: number;
    passAttempts: number;
    tacklesMade: number;
    tackleAttempts: number;
    saves: number;
    goalsConceded: number;
    csGk: number;
    csDef: number;
    momCount: number;
    redCards: number;
    lastTeamId: string | null;
    lastPlayedMs: number;
    lastMatchPosition: string | null;
  }

  const accMap = new Map<string, PlayerAcc>();

  for (const s of seasonStatsRows) {
    if (!s.player_id || !profileMap.has(s.player_id)) continue;
    const m = matchMap.get(s.match_id);
    if (!m) continue;

    let acc = accMap.get(s.player_id);
    if (!acc) {
      acc = {
        matches: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goals: 0,
        assists: 0,
        ratingSum: 0,
        ratingCount: 0,
        shots: 0,
        passesMade: 0,
        passAttempts: 0,
        tacklesMade: 0,
        tackleAttempts: 0,
        saves: 0,
        goalsConceded: 0,
        csGk: 0,
        csDef: 0,
        momCount: 0,
        redCards: 0,
        lastTeamId: null,
        lastPlayedMs: 0,
        lastMatchPosition: null,
      };
      accMap.set(s.player_id, acc);
    }

    acc.matches++;
    acc.goals += s.goals || 0;
    acc.assists += s.assists || 0;
    acc.shots += s.shots || 0;
    acc.passesMade += s.passes_made || 0;
    acc.passAttempts += s.pass_attempts || 0;
    acc.tacklesMade += s.tackles_made || 0;
    acc.tackleAttempts += s.tackle_attempts || 0;
    acc.saves += s.saves || 0;
    acc.goalsConceded += s.goals_conceded || 0;
    acc.csGk += s.cleansheets_gk || 0;
    acc.csDef += s.cleansheets_def || 0;
    if (s.is_mom) acc.momCount++;
    acc.redCards += s.red_cards || 0;

    const rVal = typeof s.rating === 'number' ? s.rating : parseFloat(String(s.rating ?? ''));
    if (Number.isFinite(rVal) && rVal > 0) {
      acc.ratingSum += rVal;
      acc.ratingCount++;
    }

    const isHome = s.team_id === m.home_team_id;
    const my = isHome ? m.home_score : m.away_score;
    const opp = isHome ? m.away_score : m.home_score;
    if (my > opp) acc.wins++;
    else if (my < opp) acc.losses++;
    else acc.draws++;

    const playedMs = new Date(m.played_at || 0).getTime() || 0;
    if (playedMs >= acc.lastPlayedMs) {
      acc.lastPlayedMs = playedMs;
      acc.lastTeamId = s.team_id || null;
      acc.lastMatchPosition = s.position || null;
    }
  }

  const players: CommunityPlayer[] = [];

  for (const [playerId, acc] of accMap.entries()) {
    const prof = profileMap.get(playerId);
    if (!prof) continue;

    const activeMem = playerActiveTeam.get(playerId);
    const resolvedTeamId = activeMem?.teamId || acc.lastTeamId;
    const teamObj = resolvedTeamId ? teamMap.get(resolvedTeamId) : null;
    const lgInfo = resolvedTeamId ? teamLeagueMap.get(resolvedTeamId) : null;

    const primaryPos = formatPosition(prof.primary_position || acc.lastMatchPosition || 'MO');
    const isGk = isGoalkeeperPosition(primaryPos);
    const avgRating = acc.ratingCount > 0 ? Number((acc.ratingSum / acc.ratingCount).toFixed(2)) : 0;

    const mv = calculateMarketValue({
      profile: { primary_position: prof.primary_position },
      careerStats: {
        matches_played: acc.matches,
        wins: acc.wins,
        draws: acc.draws,
        losses: acc.losses,
        goals: acc.goals,
        assists: acc.assists,
        cleansheets_gk: acc.csGk,
        cleansheets_def: acc.csDef,
        red_cards: acc.redCards,
      },
      seasonStats:
        acc.ratingCount > 0
          ? [{ season_id: season.id, rating_sum: acc.ratingSum, rating_count: acc.ratingCount }]
          : [],
      achievements: achByPlayer.get(playerId) || [],
    });

    players.push({
      id: playerId,
      username: prof.username,
      fullName: prof.full_name,
      avatarUrl: prof.avatar_url,
      primaryPosition: primaryPos,
      platform: formatPlatform(prof.platform),
      teamId: teamObj?.id || null,
      teamName: teamObj?.name || 'Serbest Oyuncu',
      teamSlug: teamObj?.slug || null,
      teamLogoUrl: teamObj?.logo_url || null,
      leagueId: lgInfo?.leagueId || null,
      leagueName: lgInfo?.leagueName || 'Serbest',
      leagueLevel: lgInfo?.leagueLevel || 0,
      matches: acc.matches,
      wins: acc.wins,
      draws: acc.draws,
      losses: acc.losses,
      winRate: acc.matches > 0 ? Math.round((acc.wins / acc.matches) * 100) : 0,
      goals: acc.goals,
      assists: acc.assists,
      goalContribPerMatch:
        acc.matches > 0 ? Number(((acc.goals + acc.assists) / acc.matches).toFixed(2)) : 0,
      avgRating,
      shots: acc.shots,
      passesMade: acc.passesMade,
      passAttempts: acc.passAttempts,
      passAcc: acc.passAttempts > 0 ? Math.round((acc.passesMade / acc.passAttempts) * 100) : 0,
      tacklesMade: acc.tacklesMade,
      tackleAttempts: acc.tackleAttempts,
      tackleAcc: acc.tackleAttempts > 0 ? Math.round((acc.tacklesMade / acc.tackleAttempts) * 100) : 0,
      saves: acc.saves,
      goalsConceded: acc.goalsConceded,
      cleanSheets: isGk ? acc.csGk : acc.csDef,
      momCount: acc.momCount,
      redCards: acc.redCards,
      marketValue: mv.totalValue,
      isGoalkeeper: isGk,
    });
  }

  players.sort((a, b) => b.avgRating - a.avgRating || b.matches - a.matches || b.goals - a.goals);

  // 5. Build CommunityTeam[] per active league team
  const matchesByTeam = new Map<string, Array<{ playedAt: string; result: 'W' | 'D' | 'L'; cleanSheet: boolean }>>();
  for (const m of approvedMatches) {
    const pushFor = (tid: string, my: number, opp: number) => {
      const list = matchesByTeam.get(tid) || [];
      list.push({
        playedAt: m.played_at,
        result: my > opp ? 'W' : my < opp ? 'L' : 'D',
        cleanSheet: opp === 0,
      });
      matchesByTeam.set(tid, list);
    };
    pushFor(m.home_team_id, m.home_score, m.away_score);
    pushFor(m.away_team_id, m.away_score, m.home_score);
  }

  const playersByTeam = new Map<string, CommunityPlayer[]>();
  for (const p of players) {
    if (!p.teamId) continue;
    const list = playersByTeam.get(p.teamId) || [];
    list.push(p);
    playersByTeam.set(p.teamId, list);
  }

  const teams: CommunityTeam[] = [];
  for (const lg of leagues || []) {
    const level = lg.level === 1 || lg.name.toLowerCase().includes('süper') ? 1 : 2;
    const activeLeagueTeamIds = new Set(
      (leagueTeams || [])
        .filter((lt) => lt.league_id === lg.id && lt.is_active !== false)
        .map((lt) => lt.team_id)
    );

    const rows = Array.from(activeLeagueTeamIds)
      .map((tid) => {
        const tm = teamMap.get(tid);
        const st = (teamSeasonStats || []).find((s) => s.league_id === lg.id && s.team_id === tid);
        return {
          team_id: tid,
          team_name: tm?.name || '',
          matches_played: st?.matches_played || 0,
          wins: st?.wins || 0,
          draws: st?.draws || 0,
          losses: st?.losses || 0,
          goals_for: st?.goals_for || 0,
          goals_against: st?.goals_against || 0,
          points: st?.points || 0,
        };
      })
      .sort(compareTeamStats);

    rows.forEach((r, idx) => {
      const tm = teamMap.get(r.team_id);
      if (!tm) return;
      const squad = playersByTeam.get(r.team_id) || [];
      const totalVal = squad.reduce((sum, p) => sum + p.marketValue, 0);
      const ratedSquad = squad.filter((p) => p.avgRating > 0);
      const avgSquadRating =
        ratedSquad.length > 0
          ? Number((ratedSquad.reduce((s, p) => s + p.avgRating, 0) / ratedSquad.length).toFixed(2))
          : 0;
      const topScorer = [...squad].sort((a, b) => b.goals - a.goals || b.assists - a.assists)[0];

      const tMatches = (matchesByTeam.get(r.team_id) || []).sort(
        (a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime()
      );
      const cleanSheets = tMatches.filter((m) => m.cleanSheet).length;
      const form = tMatches.slice(0, 5).map((m) => m.result);

      teams.push({
        id: tm.id,
        name: tm.name,
        slug: tm.slug || '',
        logoUrl: tm.logo_url || null,
        leagueId: lg.id,
        leagueName: lg.name,
        leagueLevel: level,
        rank: idx + 1,
        matchesPlayed: r.matches_played,
        wins: r.wins,
        draws: r.draws,
        losses: r.losses,
        winRate: r.matches_played > 0 ? Math.round((r.wins / r.matches_played) * 100) : 0,
        goalsFor: r.goals_for,
        goalsAgainst: r.goals_against,
        goalDiff: r.goals_for - r.goals_against,
        points: r.points,
        avgGoalsFor:
          r.matches_played > 0 ? Number((r.goals_for / r.matches_played).toFixed(2)) : 0,
        avgGoalsAgainst:
          r.matches_played > 0 ? Number((r.goals_against / r.matches_played).toFixed(2)) : 0,
        cleanSheets,
        squadSize: squad.length,
        totalMarketValue: totalVal,
        avgSquadRating,
        topScorerName: topScorer && topScorer.goals > 0 ? topScorer.username : null,
        topScorerGoals: topScorer?.goals || 0,
        form,
      });
    });
  }

  return {
    seasonId: season.id,
    seasonName: season.name,
    seasonLabel,
    players,
    teams,
  };
}

export const getSeasonCommunitySnapshot = unstable_cache(
  async () => fetchRawSeasonCommunitySnapshot(),
  ['season-community-snapshot-v1'],
  {
    revalidate: 900,
    tags: ['player-rankings', 'public-statistics', 'public-team-page'],
  }
);
