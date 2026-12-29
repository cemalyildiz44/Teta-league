import { createPublicClient } from '@/utils/supabase/public';
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { calculateMarketValue, formatEuro, MarketValueInput } from "@/app/utils/marketValueCalculator";
import { getPositionLabel, formatPosition, formatPlatform, isGoalkeeperPosition } from "@/app/utils/positions";
import { computeCardOvr } from "@/lib/community-data";
import Season6ShareModals, { type Season6PlayerShareData } from "@/components/player/Season6ShareModals";

export const revalidate = 900; // 15 min safety net; match approvals, transfers and edits refresh the page right away (revalidatePath/Tag)

// Render each profile on its first visit and cache it (ISR); tabs are client-side, so no searchParams are read.
export async function generateStaticParams() {
  return [];
}
import TeamLogo from "@/components/TeamLogo";
import { avatarSrc } from '@/lib/avatar';
import ProfileTabs from './ProfileTabs';

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }) {
  const resolvedParams = await params;
  const username = decodeURIComponent(resolvedParams.username);
  return {
    title: `${username} | TETA League`,
  };
}

// Visuals removed as per market value requirement

export default async function PlayerProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const resolvedParams = await params;
  const paramVal = decodeURIComponent(resolvedParams.username);

  const supabase = createPublicClient();

  // Legacy UUID redirect
  const uuidRx = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRx.test(paramVal)) {
    const { data: lp } = await supabase.from("profiles").select("username").eq("id", paramVal).maybeSingle();
    if (lp?.username) redirect(`/oyuncular/${encodeURIComponent(lp.username)}`);
    else notFound();
  }

  // ── 1. Profile ─────────────────────────────────────────────────────
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, full_name, avatar_url, bio, primary_position, alternative_positions, platform, current_ea_player_id, discord_url, instagram_url, status, is_active, social_links")
    .ilike("username", paramVal)
    .maybeSingle();
  if (!profile) notFound();

  // Handle BANNED player account
  if (profile.status === 'BANNED') {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <div className="card-surface max-w-md w-full p-8 rounded-2xl border border-red-500/30 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto text-red-500">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-black text-white tracking-wide uppercase">BU HESAP YASAKLANMIŞTIR</h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            <span className="font-bold text-white">@{profile.username}</span> adlı oyuncunun hesabı TETA League kuralları gereğince yasaklanmıştır (BANLI).
          </p>
          <div className="pt-2">
            <Link prefetch={false} href="/oyuncular" className="px-5 py-2.5 bg-white/5 hover:bg-white/10 text-white rounded-lg text-xs font-bold inline-flex items-center gap-2 transition-colors">
              Oyuncu Listesine Dön
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ── 2. Parallel Fetches ────────────────────────────────────────────
  // Everything below depends only on profile.id, so it runs in one parallel round trip (the teams table is small,
  // so all teams are read up front instead of waiting for the ids found in the other results).
  const [
    { data: statsWithMatches },
    { data: allTeamsData },
    { data: membershipsData },
    { data: allSeasonsData },
    { data: allLeaguesData },
    { data: playerAchievementsData },
    { data: legacyStatsData },
    { data: dynamicTrophiesData }
  ] = await Promise.all([
    supabase
      .from("match_player_stats")
      .select("match_id, team_id, position, rating, goals, assists, shots, passes_made, pass_attempts, tackles_made, tackle_attempts, saves, goals_conceded, is_mom, red_cards, cleansheets_gk, cleansheets_def, matches!inner(id, home_team_id, away_team_id, home_score, away_score, season_id, league_id, played_at, status, fixtures(week_number))")
      .eq("player_id", profile.id)
      .eq("matches.status", "APPROVED"),
    supabase.from("teams").select("id, name, slug, logo_url, is_active"),
    supabase.from("team_memberships").select("team_id, league_id, season_id, joined_at, left_at").eq("player_id", profile.id).order("joined_at", { ascending: false }),
    supabase.from("seasons").select("id, name, slug, status"),
    supabase.from("leagues").select("id, name, level, season_id"),
    supabase.from('player_achievements').select('achievement_type, season_id, season_name, seasons(name, slug)').eq('player_id', profile.id),
    supabase.from('player_legacy_career_stats').select('team_id, team_name, season_name, league_name, matches_played, goals, assists, wins, draws, losses, clean_sheets, red_cards, rating_avg, market_value, notes').eq('player_id', profile.id).is('deleted_at', null).order('season_name', { ascending: false }),
    supabase.from('trophy_winners').select('id, awarded_at, notes, trophy:trophies(id, title, description, image_url, category, season_name, season:seasons(name))').eq('player_id', profile.id).order('awarded_at', { ascending: false })
  ]);

  const playerStats: any[] = statsWithMatches || [];
  const approvedMatches: any[] = playerStats.map((s: any) => s.matches);
  const dynamicTrophies = (dynamicTrophiesData || []) as any[];

  const legacyStats = legacyStatsData || [];
  const memberships = membershipsData || [];
  const activeMembership = memberships.find((m) => !m.left_at);
  const matchMap = new Map(approvedMatches.map((m) => [m.id, m]));
  const seasonsMap = new Map((allSeasonsData || []).map((s) => [s.id, s]));
  const leaguesMap = new Map((allLeaguesData || []).map((l) => [l.id, l]));

  // Teams
  const teamsMap = new Map((allTeamsData || []).map((t) => [t.id, t]));

  const activeTeamRaw = activeMembership ? teamsMap.get(activeMembership.team_id) : null;
  const activeTeam = (activeTeamRaw && activeTeamRaw.is_active !== false) ? activeTeamRaw : null;

  // ── 4. Aggregate ───────────────────────────────────────────────────
  let tM = 0, tG = 0, tA = 0, tR = 0, tRatedMatches = 0, tW = 0, tD = 0, tL = 0, tSh = 0, tPM = 0, tPA = 0, tTM = 0, tTA = 0, tSv = 0, tGC = 0, tMOM = 0, tRC = 0, tCGK = 0, tCDEF = 0;
  const slMap = new Map<string, any>();
  const matchLevel: any[] = [];

  for (const s of playerStats) {
    const m = matchMap.get(s.match_id);
    if (!m) continue;
    tM++; tG += s.goals || 0; tA += s.assists || 0;
    const rNum = parseFloat(s.rating);
    if (Number.isFinite(rNum)) {
      tR += rNum;
      tRatedMatches++;
    }
    tSh += s.shots || 0; tPM += s.passes_made || 0; tPA += s.pass_attempts || 0;
    tTM += s.tackles_made || 0; tTA += s.tackle_attempts || 0; tSv += s.saves || 0;
    tGC += s.goals_conceded || 0; tMOM += s.is_mom ? 1 : 0; tRC += s.red_cards || 0;
    tCGK += s.cleansheets_gk || 0; tCDEF += s.cleansheets_def || 0;

    const isHome = s.team_id === m.home_team_id;
    const my = isHome ? m.home_score : m.away_score;
    const opp = isHome ? m.away_score : m.home_score;
    let res: "W" | "D" | "L" = "D";
    if (my > opp) { res = "W"; tW++; }
    else if (my < opp) { res = "L"; tL++; }
    else { res = "D"; tD++; }

    matchLevel.push({
      matchId: m.id, playedAt: m.played_at, rating: Number.isFinite(rNum) ? rNum : 0,
      goals: s.goals || 0, assists: s.assists || 0, result: res,
      myScore: my, oppScore: opp, teamId: s.team_id,
      opponentId: isHome ? m.away_team_id : m.home_team_id,
      weekNumber: (m.fixtures as any)?.week_number, seasonId: m.season_id, leagueId: m.league_id,
      position: s.position, isMom: s.is_mom
    });

    if (m.season_id && m.league_id) {
      const k = `${m.season_id}_${m.league_id}_${s.team_id}`;
      if (!slMap.has(k)) {
        const sn = seasonsMap.get(m.season_id) || (m.seasons as any);
        const ln = leaguesMap.get(m.league_id) || (m.leagues as any);
        slMap.set(k, { seasonId: m.season_id, seasonName: sn?.name || "?", leagueId: m.league_id, leagueName: ln?.name || "?", teamId: s.team_id, matches: 0, goals: 0, assists: 0, wins: 0, ratingSum: 0, ratingCount: 0 });
      }
      const p = slMap.get(k)!;
      p.matches++; p.goals += s.goals || 0; p.assists += s.assists || 0;
      if (Number.isFinite(rNum)) {
        p.ratingSum += rNum;
        p.ratingCount++;
      }
      if (res === "W") p.wins++;
    }
  }

  // Market Value Calculation
  // We aggregate ratings strictly by season_id to prevent double counting
  // for players who played in multiple teams/leagues in the same season.
  // NULL (or non-numeric) ratings are skipped so they do not count as 0 in the season average.
  const mvSeasonStatsMap = new Map<string, { season_id: string, rating_sum: number, rating_count: number }>();
  for (const s of playerStats) {
    const m = matchMap.get(s.match_id);
    if (!m || !m.season_id) continue;
    const ratingValue = parseFloat(s.rating);
    if (Number.isFinite(ratingValue)) {
      if (!mvSeasonStatsMap.has(m.season_id)) {
        mvSeasonStatsMap.set(m.season_id, { season_id: m.season_id, rating_sum: 0, rating_count: 0 });
      }
      const mvS = mvSeasonStatsMap.get(m.season_id)!;
      mvS.rating_sum += ratingValue;
      mvS.rating_count++;
    }
  }

  const mvInput: MarketValueInput = {
    profile: { primary_position: profile.primary_position },
    careerStats: { matches_played: tM, wins: tW, draws: tD, losses: tL, goals: tG, assists: tA, cleansheets_gk: tCGK, cleansheets_def: tCDEF, red_cards: tRC },
    seasonStats: Array.from(mvSeasonStatsMap.values()),
    achievements: playerAchievementsData || []
  };
  const marketValue = calculateMarketValue(mvInput);

  const avgRating = tRatedMatches > 0 ? (tR / tRatedMatches).toFixed(2) : "0.00";
  const passAcc = tPA > 0 ? ((tPM / tPA) * 100).toFixed(0) : "0";
  const tackleAcc = tTA > 0 ? ((tTM / tTA) * 100).toFixed(0) : "0";

  // Recent 12
  const allMatchesSorted = [...matchLevel].sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime());
  const recent12 = allMatchesSorted.slice(0, 12);
  const r12Avg = recent12.length > 0 ? recent12.reduce((s, m) => s + m.rating, 0) / recent12.length : 0;
  const r12W = recent12.filter((m) => m.result === "W").length;
  const r12D = recent12.filter((m) => m.result === "D").length;
  const r12L = recent12.filter((m) => m.result === "L").length;

  // ── Combined Career Totals (Official + Granular Legacy Career) ────────
  const legacyTotalMatches = legacyStats.reduce((sum: number, l: any) => sum + (l.matches_played || 0), 0);
  const legacyTotalGoals = legacyStats.reduce((sum: number, l: any) => sum + (l.goals || 0), 0);
  const legacyTotalAssists = legacyStats.reduce((sum: number, l: any) => sum + (l.assists || 0), 0);
  const legacyTotalWins = legacyStats.reduce((sum: number, l: any) => sum + (l.wins || 0), 0);
  const legacyTotalDraws = legacyStats.reduce((sum: number, l: any) => sum + (l.draws || 0), 0);
  const legacyTotalLosses = legacyStats.reduce((sum: number, l: any) => sum + (l.losses || 0), 0);
  const legacyTotalRedCards = legacyStats.reduce((sum: number, l: any) => sum + (l.red_cards || 0), 0);
  const legacyTotalCleanSheets = legacyStats.reduce((sum: number, l: any) => sum + (l.clean_sheets || 0), 0);
  const legacyRatingProductSum = legacyStats.reduce((sum: number, l: any) => sum + ((Number(l.rating_avg) || 0) * (l.matches_played || 0)), 0);

  const combinedTotalMatches = tM + legacyTotalMatches;
  const combinedTotalGoals = tG + legacyTotalGoals;
  const combinedTotalAssists = tA + legacyTotalAssists;
  const combinedTotalWins = tW + legacyTotalWins;
  const combinedTotalDraws = tD + legacyTotalDraws;
  const combinedTotalLosses = tL + legacyTotalLosses;
  const combinedTotalRedCards = tRC + legacyTotalRedCards;

  // Weighted average rating calculation
  const combinedAvgRating = combinedTotalMatches > 0
    ? ((tR + legacyRatingProductSum) / combinedTotalMatches).toFixed(2)
    : "0.00";

  // ── Unified Season Stats (Official + Legacy) ──────────────────────────
  interface UnifiedSeasonStat {
    isLegacy: boolean;
    seasonName: string;
    leagueName: string;
    teamName: string;
    teamSlug?: string;
    teamLogo?: string | null;
    matches: number;
    goals: number;
    assists: number;
    avgRating: number;
    wins?: number;
    draws?: number;
    losses?: number;
    cleanSheets?: number;
    redCards?: number;
    marketValue?: number;
    notes?: string | null;
  }

  const officialSeasonCards: UnifiedSeasonStat[] = Array.from(slMap.values()).map((p) => {
    const t = teamsMap.get(p.teamId);
    return {
      isLegacy: false,
      seasonName: p.seasonName,
      leagueName: p.leagueName,
      teamName: t?.name || "?",
      teamSlug: t?.slug,
      teamLogo: t?.logo_url,
      matches: p.matches,
      goals: p.goals,
      assists: p.assists,
      avgRating: (p.ratingCount ?? p.matches) > 0 ? p.ratingSum / (p.ratingCount ?? p.matches) : 0,
      wins: p.wins
    };
  });

  const legacySeasonCards: UnifiedSeasonStat[] = legacyStats.map((l: any) => {
    const t = l.team_id ? teamsMap.get(l.team_id) : null;
    return {
      isLegacy: true,
      seasonName: l.season_name,
      leagueName: l.league_name,
      teamName: l.team_name,
      teamSlug: t?.slug,
      teamLogo: t?.logo_url,
      matches: l.matches_played,
      goals: l.goals,
      assists: l.assists,
      avgRating: Number(l.rating_avg) || 0,
      wins: l.wins,
      draws: l.draws,
      losses: l.losses,
      cleanSheets: l.clean_sheets,
      redCards: l.red_cards,
      marketValue: l.market_value,
      notes: l.notes
    };
  });

  const allSeasonStats: UnifiedSeasonStat[] = [...officialSeasonCards, ...legacySeasonCards]
    .sort((a, b) => b.seasonName.localeCompare(a.seasonName, "tr", { numeric: true }));

  // Career timeline (consolidate consecutive memberships + legacy career teams)
  interface TimelineItem {
    teamId?: string | null;
    leagueId?: string | null;
    seasonId?: string | null;
    teamName: string;
    teamSlug?: string;
    teamLogo?: string | null;
    joinedAt?: string;
    leftAt?: string | null;
    isCurrent: boolean;
    joinedFmt: string;
    leagueName: string | null;
    seasonName: string | null;
    isLegacy?: boolean;
    matches?: number;
    goals?: number;
    assists?: number;
  }

  const timeline: TimelineItem[] = [];
  for (const m of memberships) {
    const prev = timeline[timeline.length - 1];
    if (prev && prev.teamId === m.team_id && prev.leagueId === m.league_id && prev.seasonId === m.season_id) {
      // Merge consecutive memberships for same team, league and season
      if (new Date(m.joined_at) < new Date(prev.joinedAt!)) {
        prev.joinedAt = m.joined_at;
        prev.joinedFmt = new Date(m.joined_at).getFullYear().toString();
      }
      if (!m.left_at) {
        prev.isCurrent = true;
        prev.leftAt = null;
      }
    } else {
      const t = teamsMap.get(m.team_id);
      const lg = leaguesMap.get(m.league_id);
      const sn = seasonsMap.get(m.season_id);
      timeline.push({
        teamId: m.team_id,
        leagueId: m.league_id,
        seasonId: m.season_id,
        teamName: t?.name || "?",
        teamSlug: t?.slug,
        teamLogo: t?.logo_url,
        joinedAt: m.joined_at,
        leftAt: m.left_at,
        isCurrent: !m.left_at,
        joinedFmt: new Date(m.joined_at).getFullYear().toString(),
        leagueName: lg?.name || null,
        seasonName: sn?.name || null,
        isLegacy: false,
      });
    }
  }

  const legacyTimelineItems: TimelineItem[] = legacyStats.map((l: any) => {
    const t = l.team_id ? teamsMap.get(l.team_id) : null;
    return {
      teamId: l.team_id,
      teamName: l.team_name,
      teamSlug: t?.slug,
      teamLogo: t?.logo_url,
      isCurrent: false,
      isLegacy: true,
      joinedFmt: l.season_name,
      leagueName: l.league_name,
      seasonName: l.season_name,
      matches: l.matches_played,
      goals: l.goals,
      assists: l.assists,
    };
  });

  const fullTimeline: TimelineItem[] = [...timeline, ...legacyTimelineItems];

  const currentLeague = (activeTeam && activeMembership) ? leaguesMap.get(activeMembership.league_id) : null;

  // Valid dynamic personal trophies
  const validDynamicTrophies = dynamicTrophies.filter((dt: any) => dt && dt.trophy);

  const achievementCounts = {
    BALLON_DOR: 0,
    POTS: 0,
    TOTS: 0,
    TOTW: 0,
    MATCH_POTM: 0,
    MONTH_POTM: 0,
    KARMA_WINNER: 0,
    '1V1_WINNER': 0,
    NIGHT_CUP_WINNER: 0
  };

  if (playerAchievementsData) {
    playerAchievementsData.forEach((a: any) => {
      if (achievementCounts[a.achievement_type as keyof typeof achievementCounts] !== undefined) {
        achievementCounts[a.achievement_type as keyof typeof achievementCounts]++;
      }
    });
  }

  const ballonDorWins = (playerAchievementsData || [])
    .filter((a: any) => a.achievement_type === 'BALLON_DOR')
    .map((a: any) => {
      const sName = a.season_name || a.seasons?.name || (a.season_id ? seasonsMap.get(a.season_id)?.name : null) || 'Sezon';
      return {
        seasonId: a.season_id,
        seasonName: sName,
      };
    });

  const potsWins = (playerAchievementsData || [])
    .filter((a: any) => a.achievement_type === 'POTS')
    .map((a: any) => a.season_name || a.seasons?.name || (a.season_id ? seasonsMap.get(a.season_id)?.name : null) || 'Sezon');

  const totsWins = (playerAchievementsData || [])
    .filter((a: any) => a.achievement_type === 'TOTS')
    .map((a: any) => {
      const sName = a.season_name || a.seasons?.name || (a.season_id ? seasonsMap.get(a.season_id)?.name : null) || 'Sezon';
      return {
        seasonId: a.season_id,
        seasonName: sName,
      };
    });

  // Transfermarkt Stili Oyuncu Adı Altı Gerçek Kazanılan Kupalar / Başarılar
  interface PlayerTrophyBadge {
    id: string;
    label: string;
    icon: string;
    imageUrl?: string;
    count: number;
    highlight?: 'gold' | 'cyan' | 'purple' | 'emerald';
  }

  const earnedTrophies: PlayerTrophyBadge[] = [];

  // 1. Dinamik Bireysel Kupalar (trophy_winners)
  const dynamicBadgeMap = new Map<string, PlayerTrophyBadge>();
  for (const dt of validDynamicTrophies) {
    const trophy = dt.trophy;
    if (!trophy) continue;
    const existing = dynamicBadgeMap.get(trophy.id);
    if (existing) {
      existing.count += 1;
    } else {
      dynamicBadgeMap.set(trophy.id, {
        id: `trophy_${trophy.id}`,
        label: trophy.title,
        icon: '🏆',
        imageUrl: trophy.image_url || undefined,
        count: 1,
        highlight: 'gold',
      });
    }
  }
  dynamicBadgeMap.forEach((badge) => {
    earnedTrophies.push(badge);
  });

  // 2. Geriye Dönük Uyumluluk (Legacy Ballon d'Or / POTS / TOTS)
  if (ballonDorWins.length > 0 && !Array.from(dynamicBadgeMap.values()).some(b => b.label.toLowerCase().includes("ballon d'or"))) {
    earnedTrophies.push({
      id: 'legacy_ballon_dor',
      label: "Ballon d'Or",
      icon: '🏆',
      imageUrl: '/assets/achievements/ballon-dor.png',
      count: ballonDorWins.length,
      highlight: 'gold',
    });
  }

  if (achievementCounts.POTS > 0 && !Array.from(dynamicBadgeMap.values()).some(b => b.label.toUpperCase().includes("POTS"))) {
    earnedTrophies.push({
      id: 'legacy_pots',
      label: 'Sezonun Oyuncusu',
      icon: '👑',
      count: achievementCounts.POTS,
      highlight: 'gold',
    });
  }

  if (achievementCounts.TOTS > 0 && !Array.from(dynamicBadgeMap.values()).some(b => b.label.toUpperCase().includes("TOTS"))) {
    earnedTrophies.push({
      id: 'legacy_tots',
      label: 'TOTS — Team of the Season',
      icon: '🛡️',
      count: achievementCounts.TOTS,
      highlight: 'cyan',
    });
  }

  if (achievementCounts.MONTH_POTM > 0) {
    earnedTrophies.push({
      id: 'legacy_month_potm',
      label: 'Ayın Oyuncusu',
      icon: '⚡',
      count: achievementCounts.MONTH_POTM,
      highlight: 'purple',
    });
  }

  if (
    achievementCounts.TOTW > 0 &&
    !Array.from(dynamicBadgeMap.values()).some((b) =>
      /haftan[ıi]n\s+tak[ıi]m[ıi]|totw/i.test(b.label)
    )
  ) {
    earnedTrophies.push({
      id: 'legacy_totw',
      label: 'Haftanın Takımı',
      icon: '🌟',
      count: achievementCounts.TOTW,
      highlight: 'cyan',
    });
  }

  // ── Season 6 Shareable FC Card & Wrapped Story Data ────────────────
  const activeSeasonObj =
    (allSeasonsData || []).find((s: any) => s.status === 'ACTIVE') ||
    (allSeasonsData || []).find((s: any) => /season\s*6|sezon\s*6/i.test(s.name || '')) ||
    null;
  const targetSeasonId = activeSeasonObj?.id || null;
  const s6MatchLevel = targetSeasonId
    ? matchLevel.filter((ml) => ml.seasonId === targetSeasonId)
    : matchLevel;
  const s6StatsRows = targetSeasonId
    ? playerStats.filter((ps: any) => matchMap.get(ps.match_id)?.season_id === targetSeasonId)
    : playerStats;

  const useS6 = s6MatchLevel.length > 0;
  const shareRows = useS6 ? s6StatsRows : playerStats;
  const shareMatches = useS6 ? s6MatchLevel : matchLevel;

  let shM = 0, shW = 0, shD = 0, shL = 0, shG = 0, shA = 0, shR = 0, shRCnt = 0;
  let shPM = 0, shPA = 0, shSv = 0, shGC = 0, shCGK = 0, shCDEF = 0, shMOM = 0;
  for (const sr of shareRows) {
    shM++;
    shG += sr.goals || 0;
    shA += sr.assists || 0;
    const rn = parseFloat(sr.rating);
    if (Number.isFinite(rn) && rn > 0) { shR += rn; shRCnt++; }
    shPM += sr.passes_made || 0;
    shPA += sr.pass_attempts || 0;
    shSv += sr.saves || 0;
    shGC += sr.goals_conceded || 0;
    shCGK += sr.cleansheets_gk || 0;
    shCDEF += sr.cleansheets_def || 0;
    if (sr.is_mom) shMOM++;
  }
  for (const sm of shareMatches) {
    if (sm.result === 'W') shW++;
    else if (sm.result === 'L') shL++;
    else shD++;
  }

  const posCode = formatPosition(profile.primary_position || 'MO');
  const shareIsGk = isGoalkeeperPosition(posCode);
  const shAvgRating = shRCnt > 0 ? Number((shR / shRCnt).toFixed(2)) : 0;
  const shCleanSheets = shareIsGk ? shCGK : shCDEF;

  const s6LastMatchLeagueId =
    [...s6MatchLevel].sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime())[0]?.leagueId || null;
  const s6LeagueObj = (s6LastMatchLeagueId ? leaguesMap.get(s6LastMatchLeagueId) : null) || currentLeague;
  const shareLeagueLevel = s6LeagueObj
    ? s6LeagueObj.level === 1 || s6LeagueObj.name?.toLowerCase().includes('süper')
      ? 1
      : 2
    : 0;

  const shareSeasonMatch = activeSeasonObj?.name?.match(/season\s*(\d+)|sezon\s*(\d+)/i);
  const shareSeasonLabel = useS6
    ? shareSeasonMatch
      ? `SEZON ${shareSeasonMatch[1] || shareSeasonMatch[2]}`
      : 'SEZON 6'
    : 'KARİYER';

  const season6ShareData: Season6PlayerShareData = {
    username: profile.username,
    fullName: profile.full_name,
    avatarUrl: (profile.avatar_url ? avatarSrc(profile.avatar_url, 512) : null) ?? null,
    positionCode: posCode,
    platform: formatPlatform(profile.platform),
    teamName: activeTeam?.name || 'Serbest Oyuncu',
    teamLogoUrl: activeTeam?.logo_url || null,
    leagueName: s6LeagueObj?.name || 'TETA League',
    leagueLevel: shareLeagueLevel,
    seasonLabel: shareSeasonLabel,
    isGoalkeeper: shareIsGk,
    ovr: computeCardOvr(shAvgRating, shM, shG, shA, shareIsGk, shCleanSheets),
    marketValueFormatted: formatEuro(marketValue.totalValue),
    matches: shM,
    wins: shW,
    draws: shD,
    losses: shL,
    winRate: shM > 0 ? Math.round((shW / shM) * 100) : 0,
    goals: shG,
    assists: shA,
    avgRating: shAvgRating,
    passAcc: shPA > 0 ? Math.round((shPM / shPA) * 100) : 0,
    saves: shSv,
    goalsConceded: shGC,
    cleanSheets: shCleanSheets,
    momCount: shMOM,
    hasTrophy: earnedTrophies.length > 0 || achievementCounts.MATCH_POTM > 0,
  };

  if (achievementCounts.MATCH_POTM > 0) {
    earnedTrophies.push({
      id: 'legacy_match_potm',
      label: 'Maçın Oyuncusu',
      icon: '🔥',
      count: achievementCounts.MATCH_POTM,
      highlight: 'cyan',
    });
  }


  return (
    <main className="min-h-screen bg-[#01060b] pt-8 pb-20">
      <div className="max-w-[1200px] mx-auto px-4 lg:px-6 page-enter">

        {/* ════════════════════════════════════════════════════════════ */}
        {/* HEADER — 3 Bölge: Sol (Bilgi), Orta (Kariyer), Sağ (Görsel) */}
        {/* ════════════════════════════════════════════════════════════ */}
        <section className="mb-6 grid grid-cols-1 md:grid-cols-[1fr_250px] lg:grid-cols-[1fr_220px_280px] xl:grid-cols-[1fr_260px_320px] gap-4 md:gap-6 items-stretch">

          {/* SOL: Oyuncu Bilgileri */}
          <div className="bg-[#03070c] border border-white/5 rounded-2xl p-6 lg:p-8 flex flex-col justify-center">
            <div className="flex gap-4 md:gap-6 items-start">
              <div className="w-24 h-24 md:w-28 md:h-28 rounded-2xl bg-[#0a1628] border border-white/10 overflow-hidden shrink-0 shadow-lg">
                {profile.avatar_url ? (
                  <img src={avatarSrc(profile.avatar_url, 256)} alt={profile.username} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#00e5ff]/10 to-transparent">
                    <span className="text-3xl md:text-4xl font-[900] text-[#00e5ff]/40">{profile.username.charAt(0).toUpperCase()}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-col flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  {profile.primary_position && (
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-[900] tracking-widest bg-[#00e5ff]/15 text-[#00e5ff] border border-[#00e5ff]/30 uppercase" title="Ana Pozisyon">
                      {getPositionLabel(profile.primary_position)}
                    </span>
                  )}
                  {profile.alternative_positions && profile.alternative_positions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-[700] text-gray-500 uppercase tracking-wider ml-1">YAN:</span>
                      {profile.alternative_positions.map((pos: string) => (
                        <span
                          key={pos}
                          className="px-2.5 py-0.5 rounded-md text-[10px] font-[700] tracking-wide bg-white/5 text-gray-300 border border-white/10 uppercase"
                          title={`Yan Pozisyon: ${getPositionLabel(pos)}`}
                        >
                          {getPositionLabel(pos)}
                        </span>
                      ))}
                    </div>
                  )}
                  {profile.platform && <span className="px-2.5 py-0.5 rounded-md text-[10px] font-[900] tracking-widest bg-white/5 text-gray-400 border border-white/10 uppercase">{profile.platform}</span>}
                  {(profile.status === 'SUSPENDED' || profile.is_active === false) && (
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-[900] tracking-widest bg-amber-500/15 text-amber-400 border border-amber-500/30 uppercase">
                      HESAP ASKIDA
                    </span>
                  )}
                </div>
                <h1 className="text-3xl md:text-4xl lg:text-[40px] font-[900] text-white tracking-tight uppercase leading-none truncate mb-2">
                  {profile.username}
                </h1>
                {profile.full_name && <p className="text-[#00e5ff] text-[14px] font-[700] tracking-wide mb-1.5">{profile.full_name}</p>}
                {profile.current_ea_player_id && <p className="text-[12px] text-gray-500 font-mono">EA ID: <span className="text-gray-400 font-[600]">{profile.current_ea_player_id}</span></p>}
                {earnedTrophies.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-white/5">
                    {earnedTrophies.map((tr) => (
                      <div
                        key={tr.id}
                        title={tr.id === 'tots' ? (tr.count > 1 ? `${tr.count}x TOTS — Team of the Season` : 'TOTS — Team of the Season') : `${tr.count}x ${tr.label}`}
                        className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs font-black transition-all cursor-default select-none ${
                          tr.highlight === 'gold'
                            ? 'bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-amber-500/10 border-amber-400/40 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
                            : tr.highlight === 'cyan'
                            ? 'bg-cyan-500/10 border-cyan-400/30 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
                            : tr.highlight === 'emerald'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                            : tr.highlight === 'purple'
                            ? 'bg-purple-500/10 border-purple-500/30 text-purple-400'
                            : 'bg-white/5 border-white/10 text-gray-300 hover:border-white/20'
                        }`}
                      >
                        {tr.imageUrl ? (
                          <img
                            src={tr.imageUrl}
                            alt={tr.label}
                            className="h-7 w-auto object-contain shrink-0"
                          />
                        ) : (
                          <span className="text-base leading-none drop-shadow-sm">{tr.icon}</span>
                        )}
                        <span
                          className={`inline-flex items-center justify-center min-w-[22px] h-[18px] px-1.5 rounded-full text-[10px] font-black leading-none ${
                            tr.highlight === 'gold'
                              ? 'bg-amber-400 text-black shadow-sm font-black'
                              : tr.highlight === 'cyan'
                              ? 'bg-cyan-400 text-black shadow-sm font-black'
                              : 'bg-white/15 text-white'
                          }`}
                        >
                          {tr.count}x
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {profile.bio && (
              <div className="mt-6 pt-5 border-t border-white/5 text-[13px] text-gray-400 leading-relaxed font-medium">
                &quot;{profile.bio}&quot;
              </div>
            )}
            <Season6ShareModals data={season6ShareData} />
            {((profile.discord_url || profile.social_links?.discord) || (profile.instagram_url || profile.social_links?.instagram)) && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {(profile.discord_url || profile.social_links?.discord) && (
                  <a
                    href={profile.discord_url || profile.social_links?.discord}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#5865F2]/10 hover:bg-[#5865F2]/20 border border-[#5865F2]/30 transition-colors text-[#5865F2] text-[12px] font-[800] uppercase tracking-wider"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.419-2.1569 2.419zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.419-2.1568 2.419z"/>
                    </svg>
                    Discord
                  </a>
                )}
                {(profile.instagram_url || profile.social_links?.instagram) && (
                  <a
                    href={profile.instagram_url || profile.social_links?.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-pink-500/10 hover:bg-pink-500/20 border border-pink-500/30 transition-colors text-pink-400 text-[12px] font-[800] uppercase tracking-wider"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                    </svg>
                    Instagram
                  </a>
                )}
              </div>
            )}
          </div>

          {/* ORTA: Kulüp Bilgisi */}
          <div className="bg-[#03070c] border border-white/5 rounded-2xl p-6 lg:p-8 flex flex-col justify-center">
            {activeTeam ? (
              <div className="flex flex-col items-center text-center">
                <div className="mb-4">
                  <TeamLogo src={activeTeam.logo_url} name={activeTeam.name} size="xl" />
                </div>
                <Link prefetch={false} href={`/takim/${activeTeam.slug}`} className="text-[18px] md:text-[20px] font-[900] text-white hover:text-[#00e5ff] transition-colors uppercase tracking-wide">
                  {activeTeam.name}
                </Link>
                {currentLeague && <div className="text-[12px] font-[700] text-[#00e5ff]/70 mt-1.5 uppercase tracking-wider">{(currentLeague as any).name}</div>}
                <div className="mt-5 inline-flex px-4 py-1.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-[900] rounded-full uppercase tracking-widest">
                  Sözleşmeli
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center text-center opacity-60">
                <div className="w-20 h-20 rounded-full bg-white/[0.02] border border-white/10 mb-4 flex items-center justify-center text-4xl">🚫</div>
                <div className="text-[18px] font-[900] text-white tracking-wide uppercase">Kulüpsüz</div>
                <div className="mt-5 inline-flex px-4 py-1.5 bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10px] font-[900] rounded-full uppercase tracking-widest">
                  Serbest Oyuncu
                </div>
              </div>
            )}
          </div>

          {/* SAĞ: PİYASA DEĞERİ */}
          <div className="bg-[#03070c] border border-white/5 rounded-2xl p-6 lg:p-8 flex flex-col justify-center items-center text-center relative overflow-hidden h-full min-h-[220px]">
            <div className="absolute inset-0 bg-gradient-to-br from-[#00e5ff]/5 via-transparent to-transparent opacity-50" />
            <div className="text-[12px] font-[900] text-gray-500 tracking-[0.3em] uppercase mb-4 z-10">PİYASA DEĞERİ</div>
            <div className="text-4xl lg:text-5xl font-[900] text-[#00e5ff] tracking-tighter drop-shadow-[0_0_15px_rgba(0,229,255,0.3)] z-10">
              {formatEuro(marketValue.totalValue)}
            </div>

          </div>

        </section>

        {/* ════════════════════════════════════════════════════════════ */}
        {/* KARİYER STATS BAR                                            */}
        {/* ════════════════════════════════════════════════════════════ */}
        <section className="bg-white/[0.02] border border-white/5 rounded-2xl flex flex-wrap lg:flex-nowrap divide-x divide-y lg:divide-y-0 divide-white/5 overflow-hidden">
          {[
            { l: "TOPLAM MAÇ", v: combinedTotalMatches, c: "text-white" },
            { l: "GOL", v: combinedTotalGoals, c: "text-white" },
            { l: "ASİST", v: combinedTotalAssists, c: "text-white" },
            { l: "GALİBİYET", v: combinedTotalWins, c: "text-emerald-400" },
            { l: "ORT. RATING", v: combinedAvgRating, c: "text-[#00e5ff]" },
            { l: "KAZANILAN KUPA", v: validDynamicTrophies.length, c: "text-amber-400" },
          ].map((s, i) => (
            <div key={i} className="flex-1 min-w-[120px] px-4 py-6 flex flex-col items-center justify-center hover:bg-white/[0.04] transition-colors duration-150 group">
              <span className={`text-[28px] md:text-[32px] font-[900] leading-none mb-2 ${s.c} ${s.c.includes("00e5ff") ? "drop-shadow-[0_0_12px_rgba(0,229,255,0.4)]" : ""} group-hover:scale-105 transition-transform duration-200`}>
                {s.v}
              </span>
              <span className="text-[10px] font-[800] tracking-[0.15em] text-gray-500 uppercase text-center">{s.l}</span>
            </div>
          ))}
        </section>

        {/* TABS: switched client-side by ProfileTabs (all panels are rendered here, so the page stays cacheable) */}
        <ProfileTabs
          genel={(
                <div className="space-y-6">
                  {/* SON FORM (ÖZET GRAFİK) */}
                  <section>
                    <h2 className="text-[14px] font-[900] text-gray-500 tracking-widest uppercase mb-3">SON 12 MAÇ FORMU</h2>
                    {recent12.length > 0 ? (
                      <div className="bg-[#03070c] border border-white/5 rounded-2xl p-6 pt-10">
                        <div className="flex flex-col md:flex-row gap-8">
                          <div className="flex flex-col justify-center min-w-[160px]">
                            <div className="flex flex-col gap-2 text-[14px] font-[700]">
                              <div className="flex justify-between text-emerald-400"><span>Galibiyet</span><span>{r12W}</span></div>
                              <div className="flex justify-between text-amber-400"><span>Beraberlik</span><span>{r12D}</span></div>
                              <div className="flex justify-between text-red-400"><span>Mağlubiyet</span><span>{r12L}</span></div>
                              <div className="flex justify-between text-white mt-2 pt-2 border-t border-white/10"><span>Ort. Rating</span><span className="text-[#00e5ff] font-[900] text-[16px]">{r12Avg.toFixed(2)}</span></div>
                            </div>
                          </div>
                          <div className="flex-1 flex flex-col justify-end md:border-l border-white/5 md:pl-8 min-h-[120px]">
                            {/* One column per match, oldest to newest: rating bar, opponent logo and result. Hover/focus shows the details. */}
                            <div className="relative">
                              <div className="h-[110px]" aria-hidden="true" />
                              <div className="absolute inset-0 flex items-end justify-between gap-[3px]">
                                {recent12.slice().reverse().map((m, i, list) => {
                                  const h = m.rating > 0 ? Math.min(Math.max(((m.rating - 4) / 6) * 100, 8), 100) : 8;
                                  const bg = m.rating >= 8 ? "bg-[#00e5ff]" : m.rating >= 7 ? "bg-emerald-400" : m.rating >= 6 ? "bg-amber-400" : "bg-red-400";
                                  const opp = teamsMap.get(m.opponentId);
                                                                    const tipAlign = i < 2 ? "left-0" : i > list.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
                                  return (
                                    <Link
                                      key={m.matchId || i}
                                      href={`/mac/${m.matchId}`}
                                      prefetch={false}
                                      aria-label={`${opp?.name || "Rakip"} ${m.myScore}-${m.oppScore}, reyting ${m.rating > 0 ? m.rating.toFixed(1) : "yok"}`}
                                      className="group/bar relative flex-1 min-w-0 h-[110px] flex flex-col items-center justify-end outline-none"
                                    >
                                      <span className="text-[9px] font-[900] text-gray-400 mb-0.5 group-hover/bar:text-white">{m.rating > 0 ? m.rating.toFixed(1) : "–"}</span>
                                      <div className={`w-full ${bg} opacity-80 group-hover/bar:opacity-100 group-focus-visible/bar:opacity-100 transition-opacity rounded-t`} style={{ height: `${h}%` }} />
                                      <div className={`pointer-events-none absolute bottom-full mb-1 z-20 hidden group-hover/bar:block group-focus-visible/bar:block w-max max-w-[190px] rounded-lg border border-white/10 bg-[#060d18] px-3 py-2 text-[11px] font-[700] text-white shadow-xl ${tipAlign}`}>
                                        <span className="block text-gray-400">{m.weekNumber ? `${m.weekNumber}. hafta` : "Maç"}</span>
                                        <span className="block truncate">vs {opp?.name || "Rakip"}</span>
                                        <span className="block text-[13px] font-[900]">{m.myScore} - {m.oppScore}</span>
                                        <span className="block text-gray-300">{m.goals}G {m.assists}A{m.rating > 0 ? ` · ${m.rating.toFixed(1)}` : ""}{m.isMom ? " · MOM" : ""}</span>
                                      </div>
                                    </Link>
                                  );
                                })}
                              </div>
                            </div>
                            <div className="flex justify-between gap-[3px] mt-2">
                              {recent12.slice().reverse().map((m, i) => {
                                const opp = teamsMap.get(m.opponentId);
                                const resClass = m.result === "W" ? "bg-emerald-400/20 text-emerald-300" : m.result === "D" ? "bg-amber-400/20 text-amber-300" : "bg-red-400/20 text-red-300";
                                return (
                                  <div key={m.matchId || i} className="flex-1 min-w-0 flex flex-col items-center gap-1">
                                    <TeamLogo src={opp?.logo_url} name={opp?.name} className="w-4 h-4 sm:w-5 sm:h-5" />
                                    <span className={`text-[9px] font-[900] rounded px-1 ${resClass}`}>{m.result === "W" ? "G" : m.result === "D" ? "B" : "M"}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-[#03070c] border border-white/5 rounded-2xl px-6 py-8 text-center text-[12px] font-[700] text-gray-600">Henüz maç verisi yok.</div>
                    )}
                  </section>

                  {/* DETAYLI İSTATİSTİKLER */}
                  <section>
                    <h2 className="text-[14px] font-[900] text-gray-500 tracking-widest uppercase mb-3">DETAYLI İSTATİSTİKLER</h2>
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-4 gap-4">
                      {[
                        { label: "ŞUT", value: tSh, sub: null },
                        { label: "PAS İSABETİ", value: `${passAcc}%`, sub: `${tPM}/${tPA}` },
                        { label: "MÜDAHALE", value: `${tackleAcc}%`, sub: `${tTM}/${tTA}` },
                        { label: "KURTARIŞ", value: tSv, sub: null },
                        { label: "YENEN GOL", value: tGC, sub: null, danger: true },
                        { label: "KIRMIZI KART", value: combinedTotalRedCards, sub: null, danger: true },
                        { label: "MAÇIN ADAMI", value: tMOM, sub: null, accent: true },
                        { label: "TOPLAM KATKI", value: combinedTotalGoals + combinedTotalAssists, sub: `${combinedTotalGoals}G + ${combinedTotalAssists}A` },
                      ].map((s, i) => (
                        <div key={i} className="bg-[#03070c] border border-white/5 rounded-2xl p-5 hover:border-[#00e5ff]/30 hover:shadow-[0_0_15px_rgba(0,229,255,0.08)] hover:-translate-y-1 transition-all duration-200 text-center">
                          <div className="text-[10px] font-[900] tracking-[0.15em] text-gray-600 uppercase mb-2">{s.label}</div>
                          <div className={`text-[24px] font-[900] leading-none ${(s as any).danger ? "text-red-400" : (s as any).accent ? "text-amber-400" : "text-white"}`}>
                            {s.value}
                          </div>
                          {s.sub && <div className="text-[11px] font-[700] text-gray-500 mt-1.5">{s.sub}</div>}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
          )}
          maclar={(
                <div className="space-y-4">
                  <h2 className="text-[14px] font-[900] text-gray-500 tracking-widest uppercase mb-3">TÜM MAÇ GEÇMİŞİ</h2>
                  {allMatchesSorted.length > 0 ? (
                    <div className="bg-[#03070c] border border-white/5 rounded-2xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left min-w-[640px]">
                          <thead className="text-[10px] text-gray-500 uppercase font-[900] tracking-widest border-b border-white/5 bg-[#01060b]">
                            <tr>
                              <th className="py-3 pl-6 pr-3">TARİH</th>
                              <th className="px-3 py-3 text-center">HF</th>
                              <th className="px-3 py-3">RAKİP</th>
                              <th className="px-3 py-3 text-center">SKOR</th>
                              <th className="px-3 py-3 text-center text-[#00e5ff]">RTG</th>
                              <th className="px-3 py-3 text-center">G</th>
                              <th className="px-3 py-3 text-center">A</th>
                              <th className="pl-3 pr-6 py-3 text-center">MOM</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.03]">
                            {allMatchesSorted.map((m) => {
                              const opp = teamsMap.get(m.opponentId);
                              const rc = m.result === "W" ? "text-emerald-400" : m.result === "L" ? "text-red-400" : "text-amber-400";
                              return (
                                <tr key={m.matchId} className="hover:bg-white/[0.04] transition-colors text-[13px] group">
                                  <td className="py-3 pl-6 pr-3">
                                    <Link prefetch={false} href={`/mac/${m.matchId}`} className="font-[700] text-gray-400 hover:text-white transition-colors">
                                      {new Date(m.playedAt).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" })}
                                    </Link>
                                  </td>
                                  <td className="px-3 py-3 text-center font-[900] text-gray-600">{m.weekNumber || "-"}</td>
                                  <td className="px-3 py-3">
                                    <Link prefetch={false} href={opp?.slug ? `/takim/${opp.slug}` : "#"} className="flex items-center gap-3">
                                      <TeamLogo src={opp?.logo_url} name={opp?.name} size="xs" className="group-hover:scale-110 transition-transform duration-200" />
                                      <span className="font-[800] text-gray-300 group-hover:text-[#00e5ff] transition-colors truncate">{opp?.name || "?"}</span>
                                    </Link>
                                  </td>
                                  <td className="px-3 py-3 text-center">
                                    <span className={`font-[900] tracking-wide ${rc}`}>{m.myScore} - {m.oppScore}</span>
                                  </td>
                                  <td className="px-3 py-3 text-center">
                                    <span className={`font-[900] ${m.rating >= 8 ? "text-[#00e5ff]" : m.rating >= 7 ? "text-emerald-400" : m.rating >= 6 ? "text-amber-400" : "text-red-400"}`}>{m.rating.toFixed(1)}</span>
                                  </td>
                                  <td className="px-3 py-3 text-center font-[900] text-white">{m.goals || <span className="text-gray-700">-</span>}</td>
                                  <td className="px-3 py-3 text-center font-[900] text-white">{m.assists || <span className="text-gray-700">-</span>}</td>
                                  <td className="pl-3 pr-6 py-3 text-center">{m.isMom ? <span className="text-amber-400 text-[11px]">⭐</span> : <span className="text-gray-700">-</span>}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#03070c] border border-white/5 rounded-2xl px-6 py-12 text-center text-[13px] font-[700] text-gray-600">Henüz resmi maç bulunmuyor.</div>
                  )}
                </div>
          )}
          sezonlar={(
                <div className="space-y-4">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-[14px] font-[900] text-gray-500 tracking-widest uppercase">SEZON PERFORMANSLARI</h2>
                    {allSeasonStats.length > 0 && (
                      <span className="text-[11px] font-bold text-gray-600 font-mono">
                        {allSeasonStats.length} SEZON KAYDI
                      </span>
                    )}
                  </div>

                  {allSeasonStats.length > 0 ? (
                    <div className="bg-[#03070c] border border-white/10 rounded-2xl overflow-hidden shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
                      <div className="overflow-x-auto custom-scrollbar">
                        <table className="w-full text-left min-w-[760px] border-collapse">
                          <thead className="bg-[#01060b] border-b border-white/10 text-[11px] font-[900] text-gray-400 tracking-wider uppercase">
                            <tr>
                              <th className="py-4 pl-6 pr-4">SEZON</th>
                              <th className="py-4 px-4">KULÜP</th>
                              <th className="py-4 px-4 text-center">MAÇ</th>
                              <th className="py-4 px-4 text-center">GOL</th>
                              <th className="py-4 px-4 text-center">ASİST</th>
                              <th className="py-4 px-4 text-center text-[#00e5ff]">ORT. REYTING</th>
                              <th className="py-4 pr-6 pl-4 text-center text-emerald-400">KATKI / MAÇ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.04]">
                            {allSeasonStats.map((s, idx) => {
                              const contribution = s.matches > 0
                                ? ((s.goals + s.assists) / s.matches).toFixed(2)
                                : "-";
                              const formattedRating = s.avgRating > 0
                                ? s.avgRating.toFixed(2)
                                : "-";

                              return (
                                <tr
                                  key={idx}
                                  className="hover:bg-white/[0.02] transition-colors group"
                                >
                                  {/* SEZON */}
                                  <td className="py-4 pl-6 pr-4">
                                    <div className="flex flex-col">
                                      <span className="text-[14px] font-[900] text-white tracking-wide group-hover:text-white transition-colors">
                                        {s.seasonName}
                                      </span>
                                      <div className="flex items-center gap-2 mt-0.5">
                                        <span className={`text-[11px] font-[800] uppercase tracking-wider ${s.isLegacy ? 'text-amber-400/90' : 'text-gray-400'}`}>
                                          {s.leagueName}
                                        </span>
                                        {s.isLegacy && (
                                          <span className="px-1.5 py-0.5 rounded text-[10px] font-[900] tracking-widest bg-amber-500/10 text-amber-400 border border-amber-500/30 uppercase">
                                            ARŞİV
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>

                                  {/* KULÜP */}
                                  <td className="py-4 px-4">
                                    <div className="flex items-center gap-3">
                                      <TeamLogo src={s.teamLogo} name={s.teamName} size="lg" />
                                      {s.teamSlug ? (
                                        <Link prefetch={false}
                                          href={`/takim/${s.teamSlug}`}
                                          className="font-[800] text-[13px] text-zinc-200 hover:text-[#00e5ff] transition-colors truncate max-w-[180px]"
                                        >
                                          {s.teamName}
                                        </Link>
                                      ) : (
                                        <span className="font-[800] text-[13px] text-zinc-200 truncate max-w-[180px]">
                                          {s.teamName}
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  {/* MAÇ */}
                                  <td className="py-4 px-4 text-center">
                                    <span className="text-[15px] font-[900] text-white">
                                      {s.matches}
                                    </span>
                                  </td>

                                  {/* GOL */}
                                  <td className="py-4 px-4 text-center">
                                    <span className="text-[15px] font-[900] text-white">
                                      {s.goals}
                                    </span>
                                  </td>

                                  {/* ASİST */}
                                  <td className="py-4 px-4 text-center">
                                    <span className="text-[15px] font-[900] text-white">
                                      {s.assists}
                                    </span>
                                  </td>

                                  {/* ORT. REYTING */}
                                  <td className="py-4 px-4 text-center">
                                    <span className="inline-block px-2.5 py-1 rounded-lg font-[900] text-[13px] font-mono bg-[#00e5ff]/10 text-[#00e5ff] border border-[#00e5ff]/25 drop-shadow-[0_0_8px_rgba(0,229,255,0.2)]">
                                      {formattedRating}
                                    </span>
                                  </td>

                                  {/* KATKI / MAÇ */}
                                  <td className="py-4 pr-6 pl-4 text-center">
                                    <span className="font-[900] text-[14px] font-mono text-emerald-400">
                                      {contribution}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#03070c] border border-white/5 rounded-2xl px-6 py-12 text-center text-[13px] font-[700] text-gray-600">Henüz sezon istatistiği bulunmuyor.</div>
                  )}
                </div>
          )}
          kariyer={(
                <div className="space-y-4">
                  <h2 className="text-[14px] font-[900] text-gray-500 tracking-widest uppercase mb-3">TAKIM GEÇMİŞİ</h2>
                  {fullTimeline.length > 0 ? (
                    <div className="bg-[#03070c] border border-white/5 rounded-2xl p-8 lg:p-10">
                      <div className="flex flex-col relative before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-0.5 before:bg-gradient-to-b before:from-[#00e5ff]/50 before:via-white/10 before:to-transparent">
                        {fullTimeline.map((e, idx) => (
                          <div key={idx} className="relative flex gap-6 pb-10 last:pb-0 group">
                            <div className={`w-8 h-8 rounded-full border-4 flex items-center justify-center shrink-0 z-10 ${e.isCurrent ? "border-[#00e5ff] bg-[#00e5ff]/10" : e.isLegacy ? "border-amber-500/50 bg-amber-500/10 ring-2 ring-amber-500/20" : "border-[#03070c] bg-gray-800 ring-2 ring-white/10"} transition-colors`}>
                              <div className={`w-2 h-2 rounded-full ${e.isCurrent ? "bg-[#00e5ff]" : e.isLegacy ? "bg-amber-400" : "bg-white/30"}`} />
                            </div>
                            <div className="flex flex-col min-w-0 flex-1 pt-0.5">
                              <div className="flex items-center gap-3 mb-1">
                                <span className={`text-[16px] font-[900] ${e.isLegacy ? "text-amber-400" : "text-[#00e5ff]/80"}`}>{e.joinedFmt}</span>
                                {e.isCurrent && <span className="text-[10px] font-[900] tracking-widest text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded uppercase">AKTİF KULÜP</span>}
                                {e.isLegacy && <span className="text-[10px] font-[900] tracking-widest text-amber-400 bg-amber-500/10 px-2 py-1 rounded border border-amber-500/20 uppercase">ESKİ DÖNEM</span>}
                              </div>
                              <div className="flex items-center justify-between gap-4 bg-white/[0.02] border border-white/5 rounded-xl p-4 mt-2 max-w-lg hover:bg-white/[0.04] transition-colors">
                                <div className="flex items-center gap-4 min-w-0">
                                  <TeamLogo src={e.teamLogo} name={e.teamName} size="lg" />
                                  <div className="flex flex-col min-w-0">
                                    {e.teamSlug ? (
                                      <Link prefetch={false} href={`/takim/${e.teamSlug}`} className="text-[18px] font-[900] text-white hover:text-[#00e5ff] transition-colors leading-tight truncate">
                                        {e.teamName}
                                      </Link>
                                    ) : (
                                      <span className="text-[18px] font-[900] text-white leading-tight truncate">
                                        {e.teamName}
                                      </span>
                                    )}
                                    {e.leagueName && <span className="text-[12px] font-[700] text-gray-500 mt-1 uppercase truncate">{e.leagueName}</span>}
                                  </div>
                                </div>
                                {e.isLegacy && e.matches !== undefined && (
                                  <div className="text-right shrink-0">
                                    <div className="text-[10px] font-bold text-gray-500 uppercase">{e.matches} MAÇ</div>
                                    <div className="text-xs font-black text-emerald-400">{e.goals}G <span className="text-gray-600 font-normal">/</span> {e.assists}A</div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#03070c] border border-white/5 rounded-2xl px-6 py-12 text-center text-[13px] font-[700] text-gray-600">Henüz takım geçmişi bulunmuyor.</div>
                  )}
                </div>
          )}
          basarilar={(
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-[14px] font-[900] text-gray-400 tracking-widest uppercase flex items-center gap-2">
                        <span className="w-1.5 h-4 bg-amber-400 rounded-full" />
                        KİŞİSEL BAŞARILAR VE KUPALAR
                      </h2>
                      <p className="text-[12px] text-gray-500 font-medium mt-0.5">
                        Bu oyuncuya özel olarak takdim edilen resmi lig kupaları ve bireysel başarılar
                      </p>
                    </div>
                    {validDynamicTrophies.length > 0 && (
                      <span className="self-start sm:self-auto px-3 py-1 rounded-full text-xs font-black bg-amber-500/10 text-amber-400 border border-amber-500/20 uppercase tracking-wider font-mono">
                        {validDynamicTrophies.length} Ödül
                      </span>
                    )}
                  </div>

                  {validDynamicTrophies.length > 0 ? (() => {
                    const groupedDynamicTrophies = Array.from(
                      validDynamicTrophies.reduce((map: Map<string, any>, dt: any) => {
                        const tid = dt.trophy?.id || dt.id;
                        if (!map.has(tid)) {
                          map.set(tid, {
                            id: dt.id,
                            trophy: dt.trophy,
                            count: 0,
                            awarded_at: dt.awarded_at,
                            notes: [] as string[],
                          });
                        }
                        const entry = map.get(tid);
                        entry.count += 1;
                        if (dt.notes && !entry.notes.includes(dt.notes)) {
                          entry.notes.push(dt.notes);
                        }
                        if (dt.awarded_at && (!entry.awarded_at || new Date(dt.awarded_at) > new Date(entry.awarded_at))) {
                          entry.awarded_at = dt.awarded_at;
                        }
                        return map;
                      }, new Map<string, any>()).values()
                    );

                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        {groupedDynamicTrophies.map((item: any) => {
                          const tr = item.trophy;
                          const seasonDisplay = tr?.season?.name || tr?.season_name;
                          const dateDisplay = item.awarded_at
                            ? new Intl.DateTimeFormat('tr-TR', {
                                timeZone: 'Europe/Istanbul',
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              }).format(new Date(item.awarded_at))
                            : null;

                          return (
                            <div
                              key={item.id}
                              className="group relative bg-[#03070c] border border-white/5 hover:border-amber-400/40 rounded-2xl p-6 flex flex-col items-center justify-between text-center transition-all duration-300 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)] hover:-translate-y-0.5 overflow-hidden"
                            >
                              <div className="absolute inset-0 bg-gradient-to-b from-amber-500/10 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

                              {/* Top row: Category badge & Repeat Count (1x, 2x, etc.) */}
                              <div className="w-full flex items-center justify-between mb-3 gap-2">
                                {tr?.category ? (
                                  <span className="text-[10px] font-black tracking-widest uppercase px-2.5 py-0.5 rounded-full bg-white/5 text-gray-400 border border-white/5 group-hover:border-amber-400/30 group-hover:text-amber-300 transition-colors truncate">
                                    {tr.category}
                                  </span>
                                ) : (
                                  <span />
                                )}
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-black shadow-sm font-mono shrink-0">
                                  {item.count}x
                                </span>
                              </div>

                              {/* Trophy visual */}
                              <div className="w-24 h-24 my-2 flex items-center justify-center relative">
                                {tr?.image_url ? (
                                  <img
                                    src={tr.image_url}
                                    alt={tr.title}
                                    className="max-h-full max-w-full object-contain filter drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)] group-hover:scale-105 transition-transform duration-300 select-none"
                                  />
                                ) : (
                                  <span className="text-5xl select-none">🏆</span>
                                )}
                              </div>

                              {/* Title, Season & Notes */}
                              <div className="mt-2 w-full">
                                <h3 className="text-[14px] font-[900] text-white tracking-wide uppercase line-clamp-2 group-hover:text-amber-300 transition-colors">
                                  {tr?.title || 'Kupa'}
                                </h3>
                                {seasonDisplay && (
                                  <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded bg-black/60 border border-white/10 text-[10px] font-black text-amber-300 uppercase tracking-wider">
                                    {seasonDisplay}
                                  </span>
                                )}
                                {tr?.description && (
                                  <p className="text-[11px] text-gray-400 font-medium line-clamp-2 mt-2 leading-relaxed">
                                    {tr.description}
                                  </p>
                                )}
                                {item.notes.length > 0 && (
                                  <div className="mt-3 pt-2.5 border-t border-white/5 text-[11px] font-semibold text-cyan-300/90 truncate" title={item.notes.join(' • ')}>
                                    🎖️ {item.notes.join(' • ')}
                                  </div>
                                )}
                                {dateDisplay && (
                                  <div className="text-[10px] text-gray-600 font-mono mt-1.5">
                                    {dateDisplay}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })() : (
                    <div className="bg-[#03070c] border border-white/5 rounded-2xl p-12 text-center flex flex-col items-center justify-center">
                      <div className="w-16 h-16 rounded-2xl bg-white/[0.02] border border-white/10 flex items-center justify-center text-3xl mb-4 text-gray-600">
                        🏆
                      </div>
                      <h3 className="text-base font-[900] text-white uppercase tracking-wide mb-1">
                        Henüz Kazanılmış Kupa Yok
                      </h3>
                      <p className="text-xs text-gray-500 font-medium max-w-sm">
                        Henüz bu oyuncuya atanmış resmi bir bireysel kupa veya başarı bulunmuyor.
                      </p>
                    </div>
                  )}
                </div>
          )}
        />
      </div>
    </main>
  );
}
