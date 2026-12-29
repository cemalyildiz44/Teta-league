import { createPublicClient } from '@/utils/supabase/public';
import { MiniStatsClient, type MiniStatPlayer } from './MiniStatsClient';
import { getActiveSeason, getAllTeams } from '@/lib/fetchers';
import { fetchAllRows } from '@/lib/fetch-all-rows';

const MIN_MATCHES = 10;

interface StatRow {
  player_id: string;
  team_id: string;
  matches_played: number | null;
  goals: number | null;
  assists: number | null;
  cleansheets_gk: number | null;
  rating_sum: number | string | null;
  rating_count: number | null;
  profiles: { username?: string | null; status?: string | null } | { username?: string | null; status?: string | null }[] | null;
}

interface ActiveMembershipRow {
  player_id: string;
  team_id: string;
  joined_at: string | null;
}

export default async function MiniStats() {
  // Get active season (memoized)
  const activeSeason = await getActiveSeason();

  let topScorers: MiniStatPlayer[] = [];
  let topAssisters: MiniStatPlayer[] = [];
  let cleanSheetPlayers: MiniStatPlayer[] = [];
  let topRatedPlayers: MiniStatPlayer[] = [];

  if (activeSeason) {
    const supabase = createPublicClient();

    // Fetch all season player stats, active team memberships, and teams concurrently
    const [stats, activeMemberships, teams] = await Promise.all([
      fetchAllRows<StatRow>('mini-stats-season-rows', (from, to) =>
        supabase
          .from('player_team_season_stats')
          .select('goals, assists, cleansheets_gk, rating_sum, rating_count, matches_played, player_id, team_id, profiles(username, status)')
          .eq('season_id', activeSeason.id)
          .gt('matches_played', 0)
          .order('id')
          .range(from, to)
      ),
      fetchAllRows<ActiveMembershipRow>('mini-stats-active-memberships', (from, to) =>
        supabase
          .from('team_memberships')
          .select('player_id, team_id, joined_at')
          .eq('season_id', activeSeason.id)
          .is('left_at', null)
          .order('joined_at', { ascending: false })
          .range(from, to)
      ),
      getAllTeams(),
    ]);

    const teamMap = new Map(
      (teams || []).map((t: { id: string; name?: string | null; logo_url?: string | null }) => [t.id, t])
    );
    const activeTeamByPlayer = new Map<string, string>();
    for (const m of activeMemberships) {
      if (m.player_id && m.team_id && !activeTeamByPlayer.has(m.player_id)) {
        activeTeamByPlayer.set(m.player_id, m.team_id);
      }
    }

    if (stats.length > 0) {
      // Aggregate across teams per player in the active season so transferred players
      // keep their combined match count/totals and display their current active team.
      const byPlayer = new Map<
        string,
        {
          playerId: string;
          playerName: string;
          fallbackTeamId: string;
          fallbackTeamMatches: number;
          matchesPlayed: number;
          goals: number;
          assists: number;
          cleanSheetsGk: number;
          ratingSum: number;
          ratingCount: number;
        }
      >();

      for (const s of stats) {
        if (!s.player_id) continue;
        const prof = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
        if (prof?.status === 'BANNED') continue;

        const matches = Number(s.matches_played) || 0;
        const ratingCount = Number(s.rating_count) || 0;
        const ratingSum = parseFloat(String(s.rating_sum ?? '0')) || 0;

        let acc = byPlayer.get(s.player_id);
        if (!acc) {
          acc = {
            playerId: s.player_id,
            playerName: prof?.username || 'Bilinmiyor',
            fallbackTeamId: s.team_id,
            fallbackTeamMatches: matches,
            matchesPlayed: 0,
            goals: 0,
            assists: 0,
            cleanSheetsGk: 0,
            ratingSum: 0,
            ratingCount: 0,
          };
          byPlayer.set(s.player_id, acc);
        }

        acc.matchesPlayed += matches;
        acc.goals += Number(s.goals) || 0;
        acc.assists += Number(s.assists) || 0;
        acc.cleanSheetsGk += Number(s.cleansheets_gk) || 0;
        acc.ratingSum += Number.isFinite(ratingSum) ? ratingSum : 0;
        acc.ratingCount += ratingCount;

        if (matches > acc.fallbackTeamMatches) {
          acc.fallbackTeamMatches = matches;
          acc.fallbackTeamId = s.team_id;
        }
      }

      // Only players who have appeared in at least MIN_MATCHES (10) matches qualify
      const eligiblePlayers: MiniStatPlayer[] = [];
      for (const acc of byPlayer.values()) {
        if (acc.matchesPlayed < MIN_MATCHES) continue;
        const resolvedTeamId = activeTeamByPlayer.get(acc.playerId) || acc.fallbackTeamId;
        const teamInfo = teamMap.get(resolvedTeamId);
        const avgRating = acc.ratingCount > 0 ? acc.ratingSum / acc.ratingCount : 0;

        eligiblePlayers.push({
          playerId: acc.playerId,
          playerName: acc.playerName,
          teamId: resolvedTeamId,
          teamName: teamInfo?.name || 'Bilinmiyor',
          teamLogo: teamInfo?.logo_url || null,
          matchesPlayed: acc.matchesPlayed,
          goals: acc.goals,
          assists: acc.assists,
          // Goalkeeper clean sheets only — outfield defender clean sheets are excluded
          cleanSheets: acc.cleanSheetsGk,
          ratingCount: acc.ratingCount,
          rating: avgRating,
          ratingFormatted: avgRating > 0 ? avgRating.toFixed(2) : '0.00',
        });
      }

      topScorers = [...eligiblePlayers]
        .filter((s) => s.goals > 0)
        .sort((a, b) => b.goals - a.goals || a.matchesPlayed - b.matchesPlayed || b.rating - a.rating)
        .slice(0, 5);

      topAssisters = [...eligiblePlayers]
        .filter((s) => s.assists > 0)
        .sort((a, b) => b.assists - a.assists || a.matchesPlayed - b.matchesPlayed || b.rating - a.rating)
        .slice(0, 5);

      cleanSheetPlayers = [...eligiblePlayers]
        .filter((s) => s.cleanSheets > 0)
        .sort((a, b) => b.cleanSheets - a.cleanSheets || a.matchesPlayed - b.matchesPlayed || b.rating - a.rating)
        .slice(0, 5);

      topRatedPlayers = [...eligiblePlayers]
        .filter((s) => s.ratingCount > 0 && s.rating > 0)
        .sort((a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount)
        .slice(0, 5);
    }
  }

  return (
    <MiniStatsClient
      topScorers={topScorers}
      topAssisters={topAssisters}
      cleanSheetPlayers={cleanSheetPlayers}
      topRatedPlayers={topRatedPlayers}
      minMatches={MIN_MATCHES}
    />
  );
}
