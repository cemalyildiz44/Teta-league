"use client";

import { useState, useMemo, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Search, Shuffle, Link2, Check, ArrowUpRight, ChevronDown } from 'lucide-react';
import type { CommunityPlayer, CommunityTeam } from '@/lib/community-data';
import { formatEuro } from '@/app/utils/marketValueCalculator';
import TeamLogo from '@/components/TeamLogo';
import { avatarSrc } from '@/lib/avatar';

interface CompareClientProps {
  seasonLabel: string;
  players: CommunityPlayer[];
  teams: CommunityTeam[];
}

interface StatRowDef {
  label: string;
  aVal: number;
  bVal: number;
  aDisplay: string;
  bDisplay: string;
  lowerIsBetter?: boolean;
}

interface RadarAxis {
  label: string;
  aNorm: number; // 0..1
  bNorm: number; // 0..1
}

function clamp01(v: number): number {
  return Math.max(0.08, Math.min(1, v));
}

function RadarChart({
  axes,
  nameA,
  nameB,
}: {
  axes: RadarAxis[];
  nameA: string;
  nameB: string;
}) {
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 116;
  const count = axes.length;

  const pointAt = (idx: number, radius: number) => {
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / count;
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };
  };

  const polyPath = (vals: number[]) =>
    vals
      .map((v, i) => {
        const pt = pointAt(i, v * maxR);
        return `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      })
      .join(' ') + ' Z';

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[330px] h-auto overflow-visible">
        {/* Concentric hexagonal grid rings */}
        {[0.25, 0.5, 0.75, 1].map((ring) => (
          <path
            key={ring}
            d={polyPath(Array(count).fill(ring))}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={ring === 1 ? 1.4 : 1}
          />
        ))}

        {/* Radial spokes */}
        {axes.map((_, i) => {
          const outer = pointAt(i, maxR);
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="rgba(255,255,255,0.07)"
              strokeWidth="1"
            />
          );
        })}

        {/* Side A polygon (Cyan) */}
        <path
          d={polyPath(axes.map((a) => a.aNorm))}
          fill="rgba(0,229,255,0.18)"
          stroke="#00e5ff"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Side B polygon (Crimson) */}
        <path
          d={polyPath(axes.map((a) => a.bNorm))}
          fill="rgba(255,0,68,0.18)"
          stroke="#ff0044"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Vertex dots */}
        {axes.map((a, i) => {
          const pa = pointAt(i, a.aNorm * maxR);
          const pb = pointAt(i, a.bNorm * maxR);
          return (
            <g key={i}>
              <circle cx={pa.x} cy={pa.y} r="3.5" fill="#00e5ff" />
              <circle cx={pb.x} cy={pb.y} r="3.5" fill="#ff0044" />
            </g>
          );
        })}

        {/* Axis Labels */}
        {axes.map((a, i) => {
          const lp = pointAt(i, maxR + 24);
          return (
            <text
              key={a.label}
              x={lp.x}
              y={lp.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#94a3b8"
              fontSize="10"
              fontWeight="800"
              letterSpacing="1.2"
            >
              {a.label}
            </text>
          );
        })}
      </svg>

      {/* Minimal color key */}
      <div className="flex items-center gap-6 text-[11px] font-black tracking-wider uppercase mt-1">
        <span className="inline-flex items-center gap-2 text-[#00e5ff]">
          <span className="w-3 h-[2px] bg-[#00e5ff]" />
          <span className="truncate max-w-[140px]">{nameA}</span>
        </span>
        <span className="inline-flex items-center gap-2 text-[#ff0044]">
          <span className="w-3 h-[2px] bg-[#ff0044]" />
          <span className="truncate max-w-[140px]">{nameB}</span>
        </span>
      </div>
    </div>
  );
}

function InlineSwitcher<T extends { id: string }>({
  items,
  excludeId,
  accent,
  align,
  placeholder,
  onSelect,
  getLabel,
  getSub,
  renderThumb,
}: {
  items: T[];
  excludeId?: string;
  accent: 'cyan' | 'red';
  align: 'left' | 'right';
  placeholder: string;
  onSelect: (item: T) => void;
  getLabel: (item: T) => string;
  getSub: (item: T) => string;
  renderThumb: (item: T) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((it) => it.id !== excludeId)
      .filter((it) => {
        if (!q) return true;
        return getLabel(it).toLowerCase().includes(q) || getSub(it).toLowerCase().includes(q);
      })
      .slice(0, 30);
  }, [items, excludeId, query, getLabel, getSub]);

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => {
          setQuery('');
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1.5 text-[11px] font-black tracking-[0.18em] uppercase border-b pb-0.5 transition-colors cursor-pointer ${
          accent === 'cyan'
            ? 'text-[#00e5ff] border-[#00e5ff]/40 hover:border-[#00e5ff]'
            : 'text-[#ff0044] border-[#ff0044]/40 hover:border-[#ff0044]'
        }`}
      >
        DEĞİŞTİR
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className={`absolute top-[calc(100%+10px)] ${
            align === 'right' ? 'right-0' : 'left-0'
          } z-50 w-72 sm:w-80 bg-[#050c17]/98 backdrop-blur-xl border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.92)] overflow-hidden`}
        >
          <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-white/10 bg-[#02060d]">
            <Search className="w-3.5 h-3.5 text-gray-500 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              className="w-full bg-transparent text-xs font-bold text-white placeholder:text-gray-500 focus:outline-none"
            />
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.04]">
            {filtered.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-500">Sonuç bulunamadı.</div>
            ) : (
              filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelect(item);
                    setOpen(false);
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
                >
                  {renderThumb(item)}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black text-white uppercase truncate">
                      {getLabel(item)}
                    </div>
                    <div className="text-[11px] text-gray-400 truncate">{getSub(item)}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function CompareClient({ seasonLabel, players, teams }: CompareClientProps) {
  const [mode, setMode] = useState<'player' | 'team'>('player');
  const [copied, setCopied] = useState(false);

  const defaultPlayers = useMemo(() => {
    const qualified = players.filter((p) => p.matches >= 8);
    const pool = qualified.length >= 2 ? qualified : players;
    const sorted = [...pool].sort((a, b) => b.goals - a.goals || b.avgRating - a.avgRating);
    return [sorted[0] || null, sorted[1] || null] as const;
  }, [players]);

  const defaultTeams = useMemo(() => {
    const sl = teams.filter((t) => t.leagueLevel === 1);
    const el = teams.filter((t) => t.leagueLevel === 2);
    return [sl[0] || teams[0] || null, sl[1] || el[0] || teams[1] || null] as const;
  }, [teams]);

  const [playerAId, setPlayerAId] = useState<string>(defaultPlayers[0]?.id || '');
  const [playerBId, setPlayerBId] = useState<string>(defaultPlayers[1]?.id || '');
  const [teamAId, setTeamAId] = useState<string>(defaultTeams[0]?.id || '');
  const [teamBId, setTeamBId] = useState<string>(defaultTeams[1]?.id || '');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const tip = sp.get('tip');
    const a = sp.get('a');
    const b = sp.get('b');
    if (tip === 'takim') {
      setMode('team');
      if (a) {
        const found = teams.find((t) => t.slug === a || t.id === a);
        if (found) setTeamAId(found.id);
      }
      if (b) {
        const found = teams.find((t) => t.slug === b || t.id === b);
        if (found) setTeamBId(found.id);
      }
    } else if (tip === 'oyuncu') {
      setMode('player');
      if (a) {
        const found = players.find((p) => p.username.toLowerCase() === a.toLowerCase() || p.id === a);
        if (found) setPlayerAId(found.id);
      }
      if (b) {
        const found = players.find((p) => p.username.toLowerCase() === b.toLowerCase() || p.id === b);
        if (found) setPlayerBId(found.id);
      }
    }
  }, [players, teams]);

  const playerA = useMemo(() => players.find((p) => p.id === playerAId) || defaultPlayers[0], [players, playerAId, defaultPlayers]);
  const playerB = useMemo(() => players.find((p) => p.id === playerBId) || defaultPlayers[1], [players, playerBId, defaultPlayers]);
  const teamA = useMemo(() => teams.find((t) => t.id === teamAId) || defaultTeams[0], [teams, teamAId, defaultTeams]);
  const teamB = useMemo(() => teams.find((t) => t.id === teamBId) || defaultTeams[1], [teams, teamBId, defaultTeams]);

  const handleRandomize = () => {
    if (mode === 'player') {
      const pool = players.filter((p) => p.matches >= 5);
      const src = pool.length >= 2 ? pool : players;
      if (src.length < 2) return;
      const i1 = Math.floor(Math.random() * src.length);
      let i2 = Math.floor(Math.random() * src.length);
      while (i2 === i1) i2 = Math.floor(Math.random() * src.length);
      setPlayerAId(src[i1].id);
      setPlayerBId(src[i2].id);
    } else {
      if (teams.length < 2) return;
      const i1 = Math.floor(Math.random() * teams.length);
      let i2 = Math.floor(Math.random() * teams.length);
      while (i2 === i1) i2 = Math.floor(Math.random() * teams.length);
      setTeamAId(teams[i1].id);
      setTeamBId(teams[i2].id);
    }
  };

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('tip', mode === 'player' ? 'oyuncu' : 'takim');
    if (mode === 'player' && playerA && playerB) {
      url.searchParams.set('a', playerA.username);
      url.searchParams.set('b', playerB.username);
    } else if (mode === 'team' && teamA && teamB) {
      url.searchParams.set('a', teamA.slug || teamA.id);
      url.searchParams.set('b', teamB.slug || teamB.id);
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {}
  };

  const statRows: StatRowDef[] = useMemo(() => {
    if (mode === 'player' && playerA && playerB) {
      const bothGk = playerA.isGoalkeeper && playerB.isGoalkeeper;
      const rows: StatRowDef[] = [
        { label: 'ORTALAMA REYTİNG', aVal: playerA.avgRating, bVal: playerB.avgRating, aDisplay: playerA.avgRating.toFixed(2), bDisplay: playerB.avgRating.toFixed(2) },
        { label: 'OYNANAN MAÇ', aVal: playerA.matches, bVal: playerB.matches, aDisplay: String(playerA.matches), bDisplay: String(playerB.matches) },
        { label: 'GALİBİYET ORANI', aVal: playerA.winRate, bVal: playerB.winRate, aDisplay: `%${playerA.winRate}`, bDisplay: `%${playerB.winRate}` },
      ];
      if (bothGk) {
        rows.push(
          { label: 'KURTARIŞ', aVal: playerA.saves, bVal: playerB.saves, aDisplay: String(playerA.saves), bDisplay: String(playerB.saves) },
          { label: 'CLEAN SHEET', aVal: playerA.cleanSheets, bVal: playerB.cleanSheets, aDisplay: String(playerA.cleanSheets), bDisplay: String(playerB.cleanSheets) },
          { label: 'YENİLEN GOL', aVal: playerA.goalsConceded, bVal: playerB.goalsConceded, aDisplay: String(playerA.goalsConceded), bDisplay: String(playerB.goalsConceded), lowerIsBetter: true }
        );
      } else {
        rows.push(
          { label: 'GOL', aVal: playerA.goals, bVal: playerB.goals, aDisplay: String(playerA.goals), bDisplay: String(playerB.goals) },
          { label: 'ASİST', aVal: playerA.assists, bVal: playerB.assists, aDisplay: String(playerA.assists), bDisplay: String(playerB.assists) },
          { label: 'MAÇ BAŞI SKOR KATKISI', aVal: playerA.goalContribPerMatch, bVal: playerB.goalContribPerMatch, aDisplay: playerA.goalContribPerMatch.toFixed(2), bDisplay: playerB.goalContribPerMatch.toFixed(2) },
          { label: 'ŞUT', aVal: playerA.shots, bVal: playerB.shots, aDisplay: String(playerA.shots), bDisplay: String(playerB.shots) },
          { label: 'PAS İSABETİ', aVal: playerA.passAcc, bVal: playerB.passAcc, aDisplay: `%${playerA.passAcc}`, bDisplay: `%${playerB.passAcc}` },
          { label: 'TOP ÇALMA', aVal: playerA.tacklesMade, bVal: playerB.tacklesMade, aDisplay: String(playerA.tacklesMade), bDisplay: String(playerB.tacklesMade) }
        );
      }
      rows.push(
        { label: 'MAÇIN ADAMI', aVal: playerA.momCount, bVal: playerB.momCount, aDisplay: String(playerA.momCount), bDisplay: String(playerB.momCount) },
        { label: 'PİYASA DEĞERİ', aVal: playerA.marketValue, bVal: playerB.marketValue, aDisplay: formatEuro(playerA.marketValue), bDisplay: formatEuro(playerB.marketValue) }
      );
      return rows;
    }
    if (mode === 'team' && teamA && teamB) {
      return [
        { label: 'PUAN', aVal: teamA.points, bVal: teamB.points, aDisplay: String(teamA.points), bDisplay: String(teamB.points) },
        { label: 'GALİBİYET ORANI', aVal: teamA.winRate, bVal: teamB.winRate, aDisplay: `%${teamA.winRate}`, bDisplay: `%${teamB.winRate}` },
        { label: 'ATILAN GOL', aVal: teamA.goalsFor, bVal: teamB.goalsFor, aDisplay: String(teamA.goalsFor), bDisplay: String(teamB.goalsFor) },
        { label: 'YENİLEN GOL', aVal: teamA.goalsAgainst, bVal: teamB.goalsAgainst, aDisplay: String(teamA.goalsAgainst), bDisplay: String(teamB.goalsAgainst), lowerIsBetter: true },
        { label: 'AVERAJ', aVal: teamA.goalDiff, bVal: teamB.goalDiff, aDisplay: teamA.goalDiff > 0 ? `+${teamA.goalDiff}` : String(teamA.goalDiff), bDisplay: teamB.goalDiff > 0 ? `+${teamB.goalDiff}` : String(teamB.goalDiff) },
        { label: 'MAÇ BAŞI GOL', aVal: teamA.avgGoalsFor, bVal: teamB.avgGoalsFor, aDisplay: teamA.avgGoalsFor.toFixed(2), bDisplay: teamB.avgGoalsFor.toFixed(2) },
        { label: 'GOL YEMEDEN MAÇ', aVal: teamA.cleanSheets, bVal: teamB.cleanSheets, aDisplay: String(teamA.cleanSheets), bDisplay: String(teamB.cleanSheets) },
        { label: 'KADRO ORT. REYTİNG', aVal: teamA.avgSquadRating, bVal: teamB.avgSquadRating, aDisplay: teamA.avgSquadRating.toFixed(2), bDisplay: teamB.avgSquadRating.toFixed(2) },
        { label: 'TOPLAM KADRO DEĞERİ', aVal: teamA.totalMarketValue, bVal: teamB.totalMarketValue, aDisplay: formatEuro(teamA.totalMarketValue), bDisplay: formatEuro(teamB.totalMarketValue) },
      ];
    }
    return [];
  }, [mode, playerA, playerB, teamA, teamB]);

  const radarAxes: RadarAxis[] = useMemo(() => {
    if (mode === 'player' && playerA && playerB) {
      const maxG = Math.max(playerA.goals, playerB.goals, 10);
      const maxA = Math.max(playerA.assists, playerB.assists, 8);
      const maxV = Math.max(playerA.marketValue, playerB.marketValue, 2_000_000);
      const maxT = Math.max(playerA.tacklesMade, playerB.tacklesMade, 20);
      return [
        { label: 'REYTİNG', aNorm: clamp01((playerA.avgRating - 4.5) / 4.2), bNorm: clamp01((playerB.avgRating - 4.5) / 4.2) },
        { label: 'GOL', aNorm: clamp01(playerA.goals / maxG), bNorm: clamp01(playerB.goals / maxG) },
        { label: 'ASİST', aNorm: clamp01(playerA.assists / maxA), bNorm: clamp01(playerB.assists / maxA) },
        { label: 'PAS %', aNorm: clamp01(playerA.passAcc / 100), bNorm: clamp01(playerB.passAcc / 100) },
        { label: 'GAL %', aNorm: clamp01(playerA.winRate / 100), bNorm: clamp01(playerB.winRate / 100) },
        { label: 'DEĞER', aNorm: clamp01(playerA.marketValue / maxV), bNorm: clamp01(playerB.marketValue / maxV) },
      ].map((ax, i) =>
        i === 1 && playerA.isGoalkeeper && playerB.isGoalkeeper
          ? { label: 'SAVUNMA', aNorm: clamp01(playerA.tacklesMade / maxT), bNorm: clamp01(playerB.tacklesMade / maxT) }
          : ax
      );
    }
    if (mode === 'team' && teamA && teamB) {
      const maxP = Math.max(teamA.points, teamB.points, 45);
      const maxGF = Math.max(teamA.goalsFor, teamB.goalsFor, 45);
      const maxGA = Math.max(teamA.goalsAgainst, teamB.goalsAgainst, 40);
      const maxVal = Math.max(teamA.totalMarketValue, teamB.totalMarketValue, 15_000_000);
      return [
        { label: 'PUAN', aNorm: clamp01(teamA.points / maxP), bNorm: clamp01(teamB.points / maxP) },
        { label: 'HÜCUM', aNorm: clamp01(teamA.goalsFor / maxGF), bNorm: clamp01(teamB.goalsFor / maxGF) },
        { label: 'SAVUNMA', aNorm: clamp01(1 - teamA.goalsAgainst / (maxGA * 1.25)), bNorm: clamp01(1 - teamB.goalsAgainst / (maxGA * 1.25)) },
        { label: 'GAL %', aNorm: clamp01(teamA.winRate / 100), bNorm: clamp01(teamB.winRate / 100) },
        { label: 'REYTİNG', aNorm: clamp01((teamA.avgSquadRating - 5) / 3), bNorm: clamp01((teamB.avgSquadRating - 5) / 3) },
        { label: 'KADRO €', aNorm: clamp01(teamA.totalMarketValue / maxVal), bNorm: clamp01(teamB.totalMarketValue / maxVal) },
      ];
    }
    return [];
  }, [mode, playerA, playerB, teamA, teamB]);

  const scoreTally = useMemo(() => {
    let aWins = 0;
    let bWins = 0;
    for (const r of statRows) {
      if (r.aVal === r.bVal) continue;
      const aBetter = r.lowerIsBetter ? r.aVal < r.bVal : r.aVal > r.bVal;
      if (aBetter) aWins++;
      else bWins++;
    }
    return { aWins, bWins };
  }, [statRows]);

  return (
    <div className="space-y-10">
      {/* Frameless Top Broadcast Navigation Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-7">
          <button
            type="button"
            onClick={() => setMode('player')}
            className={`pb-3 -mb-[17px] text-sm font-[900] tracking-[0.18em] uppercase border-b-2 transition-colors cursor-pointer ${
              mode === 'player'
                ? 'text-[#00e5ff] border-[#00e5ff]'
                : 'text-gray-500 border-transparent hover:text-white'
            }`}
          >
            OYUNCU VS
          </button>
          <button
            type="button"
            onClick={() => setMode('team')}
            className={`pb-3 -mb-[17px] text-sm font-[900] tracking-[0.18em] uppercase border-b-2 transition-colors cursor-pointer ${
              mode === 'team'
                ? 'text-[#00e5ff] border-[#00e5ff]'
                : 'text-gray-500 border-transparent hover:text-white'
            }`}
          >
            TAKIM VS
          </button>
          <span className="hidden md:inline text-[11px] font-bold tracking-[0.22em] text-gray-600 uppercase">
            {seasonLabel}
          </span>
        </div>

        <div className="flex items-center gap-5 text-[11px] font-black tracking-[0.16em] uppercase">
          <button
            type="button"
            onClick={handleRandomize}
            className="inline-flex items-center gap-1.5 text-gray-300 hover:text-[#00e5ff] transition-colors cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            RASTGELE
          </button>
          <span className="text-white/15">|</span>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 text-gray-300 hover:text-[#00e5ff] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">LİNK KOPYALANDI</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5" />
                LİNK PAYLAŞ
              </>
            )}
          </button>
        </div>
      </div>

      {/* FULL-BLEED SPLIT-SCREEN BROADCAST VS STAGE (Zero boxed cards!) */}
      <section className="relative border-y border-white/10 py-8 sm:py-10 overflow-visible">
        {/* Dual stadium wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -left-24 top-0 bottom-0 w-1/2 bg-[radial-gradient(ellipse_at_left,rgba(0,229,255,0.16)_0%,transparent_70%)]" />
          <div className="absolute -right-24 top-0 bottom-0 w-1/2 bg-[radial-gradient(ellipse_at_right,rgba(255,0,68,0.16)_0%,transparent_70%)]" />
        </div>

        <div className="relative z-10 grid grid-cols-1 md:grid-cols-[1fr_140px_1fr] gap-8 items-center">
          {/* LEFT CONTENDER (CYAN) */}
          <div className="flex items-center gap-5">
            {mode === 'player' && playerA ? (
              <>
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 overflow-hidden bg-[#071525] border-l-2 border-[#00e5ff] flex items-center justify-center">
                  <span className="text-3xl font-black text-[#00e5ff]/60 select-none">
                    {playerA.username[0]?.toUpperCase()}
                  </span>
                  {playerA.avatarUrl && (
                    <img
                      src={avatarSrc(playerA.avatarUrl, 256)}
                      alt={playerA.username}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <span className="text-[11px] font-black tracking-[0.2em] text-[#00e5ff] uppercase">
                      {playerA.primaryPosition} · {playerA.leagueName}
                    </span>
                    <InlineSwitcher
                      items={players}
                      excludeId={playerB?.id}
                      accent="cyan"
                      align="left"
                      placeholder="1. Oyuncuyu ara..."
                      onSelect={(p) => setPlayerAId(p.id)}
                      getLabel={(p) => p.username}
                      getSub={(p) => `${p.primaryPosition} · ${p.teamName} · ${p.avgRating.toFixed(2)} Rtg`}
                      renderThumb={(p) => (
                        <TeamLogo src={p.teamLogoUrl} name={p.teamName} size="sm" className="w-6 h-6 shrink-0" />
                      )}
                    />
                  </div>
                  <Link
                    href={`/oyuncular/${encodeURIComponent(playerA.username)}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 text-2xl sm:text-3xl font-[900] text-white uppercase tracking-tight hover:text-[#00e5ff] transition-colors max-w-full"
                  >
                    <span className="truncate">{playerA.username}</span>
                    <ArrowUpRight className="w-4 h-4 shrink-0 text-gray-500" />
                  </Link>
                  <div className="flex items-center gap-2 mt-1.5 text-xs text-gray-400">
                    <TeamLogo src={playerA.teamLogoUrl} name={playerA.teamName} size="sm" className="w-4 h-4" />
                    <span className="font-bold truncate">{playerA.teamName}</span>
                    <span className="text-white/20">·</span>
                    <span className="font-mono text-gray-300">{formatEuro(playerA.marketValue)}</span>
                  </div>
                </div>
              </>
            ) : mode === 'team' && teamA ? (
              <>
                <TeamLogo src={teamA.logoUrl} name={teamA.name} size="lg" className="w-20 h-20 sm:w-24 sm:h-24 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <span className="text-[11px] font-black tracking-[0.2em] text-[#00e5ff] uppercase">
                      {teamA.leagueName} · #{teamA.rank}
                    </span>
                    <InlineSwitcher
                      items={teams}
                      excludeId={teamB?.id}
                      accent="cyan"
                      align="left"
                      placeholder="1. Takımı seç..."
                      onSelect={(t) => setTeamAId(t.id)}
                      getLabel={(t) => t.name}
                      getSub={(t) => `${t.leagueName} · #${t.rank} · ${t.points} P`}
                      renderThumb={(t) => <TeamLogo src={t.logoUrl} name={t.name} size="sm" className="w-6 h-6 shrink-0" />}
                    />
                  </div>
                  <Link
                    href={`/takim/${teamA.slug}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 text-2xl sm:text-3xl font-[900] text-white uppercase tracking-tight hover:text-[#00e5ff] transition-colors max-w-full"
                  >
                    <span className="truncate">{teamA.name}</span>
                    <ArrowUpRight className="w-4 h-4 shrink-0 text-gray-500" />
                  </Link>
                  <div className="flex items-center gap-1.5 mt-2">
                    {teamA.form.map((f, i) => (
                      <span
                        key={i}
                        className={`w-5 h-5 text-[10px] font-mono font-black flex items-center justify-center ${
                          f === 'W' ? 'bg-emerald-500/20 text-emerald-400' : f === 'D' ? 'bg-amber-500/20 text-amber-300' : 'bg-red-500/20 text-red-400'
                        }`}
                      >
                        {f === 'W' ? 'G' : f === 'D' ? 'B' : 'M'}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </div>

          {/* CENTER DIAGONAL VS + SCORE TALLY */}
          <div className="flex flex-col items-center justify-center text-center py-2">
            <span className="text-[10px] font-black tracking-[0.3em] text-gray-500 uppercase mb-1">
              KATEGORİ
            </span>
            <div className="flex items-baseline gap-2.5 font-mono">
              <span className="text-4xl font-[900] text-[#00e5ff] tabular-nums">{scoreTally.aWins}</span>
              <span className="text-xs font-black text-gray-600">VS</span>
              <span className="text-4xl font-[900] text-[#ff0044] tabular-nums">{scoreTally.bWins}</span>
            </div>
          </div>

          {/* RIGHT CONTENDER (CRIMSON) */}
          <div className="flex items-center md:flex-row-reverse gap-5 md:text-right">
            {mode === 'player' && playerB ? (
              <>
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 overflow-hidden bg-[#190710] border-l-2 md:border-l-0 md:border-r-2 border-[#ff0044] flex items-center justify-center">
                  <span className="text-3xl font-black text-[#ff0044]/60 select-none">
                    {playerB.username[0]?.toUpperCase()}
                  </span>
                  {playerB.avatarUrl && (
                    <img
                      src={avatarSrc(playerB.avatarUrl, 256)}
                      alt={playerB.username}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center md:justify-end gap-3 mb-1">
                    <InlineSwitcher
                      items={players}
                      excludeId={playerA?.id}
                      accent="red"
                      align="right"
                      placeholder="2. Oyuncuyu ara..."
                      onSelect={(p) => setPlayerBId(p.id)}
                      getLabel={(p) => p.username}
                      getSub={(p) => `${p.primaryPosition} · ${p.teamName} · ${p.avgRating.toFixed(2)} Rtg`}
                      renderThumb={(p) => (
                        <TeamLogo src={p.teamLogoUrl} name={p.teamName} size="sm" className="w-6 h-6 shrink-0" />
                      )}
                    />
                    <span className="text-[11px] font-black tracking-[0.2em] text-[#ff0044] uppercase">
                      {playerB.primaryPosition} · {playerB.leagueName}
                    </span>
                  </div>
                  <Link
                    href={`/oyuncular/${encodeURIComponent(playerB.username)}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 text-2xl sm:text-3xl font-[900] text-white uppercase tracking-tight hover:text-[#ff0044] transition-colors max-w-full"
                  >
                    <span className="truncate">{playerB.username}</span>
                    <ArrowUpRight className="w-4 h-4 shrink-0 text-gray-500" />
                  </Link>
                  <div className="flex items-center md:justify-end gap-2 mt-1.5 text-xs text-gray-400">
                    <span className="font-mono text-gray-300">{formatEuro(playerB.marketValue)}</span>
                    <span className="text-white/20">·</span>
                    <span className="font-bold truncate">{playerB.teamName}</span>
                    <TeamLogo src={playerB.teamLogoUrl} name={playerB.teamName} size="sm" className="w-4 h-4" />
                  </div>
                </div>
              </>
            ) : mode === 'team' && teamB ? (
              <>
                <TeamLogo src={teamB.logoUrl} name={teamB.name} size="lg" className="w-20 h-20 sm:w-24 sm:h-24 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center md:justify-end gap-3 mb-1">
                    <InlineSwitcher
                      items={teams}
                      excludeId={teamA?.id}
                      accent="red"
                      align="right"
                      placeholder="2. Takımı seç..."
                      onSelect={(t) => setTeamBId(t.id)}
                      getLabel={(t) => t.name}
                      getSub={(t) => `${t.leagueName} · #${t.rank} · ${t.points} P`}
                      renderThumb={(t) => <TeamLogo src={t.logoUrl} name={t.name} size="sm" className="w-6 h-6 shrink-0" />}
                    />
                    <span className="text-[11px] font-black tracking-[0.2em] text-[#ff0044] uppercase">
                      {teamB.leagueName} · #{teamB.rank}
                    </span>
                  </div>
                  <Link
                    href={`/takim/${teamB.slug}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 text-2xl sm:text-3xl font-[900] text-white uppercase tracking-tight hover:text-[#ff0044] transition-colors max-w-full"
                  >
                    <span className="truncate">{teamB.name}</span>
                    <ArrowUpRight className="w-4 h-4 shrink-0 text-gray-500" />
                  </Link>
                  <div className="flex items-center md:justify-end gap-1.5 mt-2">
                    {teamB.form.map((f, i) => (
                      <span
                        key={i}
                        className={`w-5 h-5 text-[10px] font-mono font-black flex items-center justify-center ${
                          f === 'W' ? 'bg-emerald-500/20 text-emerald-400' : f === 'D' ? 'bg-amber-500/20 text-amber-300' : 'bg-red-500/20 text-red-400'
                        }`}
                      >
                        {f === 'W' ? 'G' : f === 'D' ? 'B' : 'M'}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </section>

      {/* BODY: 6-Axis Radar Chart (Left) + Frameless Editorial Tale-of-the-Tape Bars (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-10 lg:gap-14 items-start">
        {/* Radar Panel (No box!) */}
        <div className="flex flex-col items-center lg:sticky lg:top-28 pt-2">
          <div className="text-[11px] font-black tracking-[0.25em] text-gray-500 uppercase mb-4">
            PERFORMANS RADARI
          </div>
          <RadarChart
            axes={radarAxes}
            nameA={mode === 'player' ? playerA?.username || 'A' : teamA?.name || 'A'}
            nameB={mode === 'player' ? playerB?.username || 'B' : teamB?.name || 'B'}
          />
        </div>

        {/* Frameless Editorial Stat Table */}
        <div className="divide-y divide-white/[0.07]">
          {statRows.map((row) => {
            const isTie = row.aVal === row.bVal;
            const aWins = !isTie && (row.lowerIsBetter ? row.aVal < row.bVal : row.aVal > row.bVal);
            const bWins = !isTie && !aWins;

            const absA = Math.max(0, row.aVal);
            const absB = Math.max(0, row.bVal);
            const maxAbs = Math.max(absA, absB, 1);

            const aPct = row.lowerIsBetter
              ? isTie
                ? 50
                : Math.round(((maxAbs - absA + maxAbs * 0.25) / (maxAbs * 1.25)) * 100)
              : Math.round((absA / maxAbs) * 100);
            const bPct = row.lowerIsBetter
              ? isTie
                ? 50
                : Math.round(((maxAbs - absB + maxAbs * 0.25) / (maxAbs * 1.25)) * 100)
              : Math.round((absB / maxAbs) * 100);

            return (
              <div key={row.label} className="py-4">
                <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-4 mb-2">
                  <div
                    className={`text-left font-mono tabular-nums text-lg sm:text-2xl font-[900] ${
                      aWins ? 'text-[#00e5ff]' : 'text-gray-500'
                    }`}
                  >
                    {row.aDisplay}
                  </div>
                  <div className="text-center text-[10px] sm:text-[11px] font-extrabold tracking-[0.22em] text-gray-400 uppercase">
                    {row.label}
                  </div>
                  <div
                    className={`text-right font-mono tabular-nums text-lg sm:text-2xl font-[900] ${
                      bWins ? 'text-[#ff0044]' : 'text-gray-500'
                    }`}
                  >
                    {row.bDisplay}
                  </div>
                </div>

                {/* Razor-thin glowing mirrored comparison bars */}
                <div className="grid grid-cols-2 gap-1">
                  <div className="h-[5px] bg-white/[0.06] overflow-hidden flex justify-end">
                    <div
                      className={`h-full transition-all duration-300 ${
                        aWins
                          ? 'bg-[#00e5ff] shadow-[0_0_12px_rgba(0,229,255,0.6)]'
                          : 'bg-white/20'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, aPct))}%` }}
                    />
                  </div>
                  <div className="h-[5px] bg-white/[0.06] overflow-hidden flex justify-start">
                    <div
                      className={`h-full transition-all duration-300 ${
                        bWins
                          ? 'bg-[#ff0044] shadow-[0_0_12px_rgba(255,0,68,0.6)]'
                          : 'bg-white/20'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, bPct))}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
