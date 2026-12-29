"use client";

import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  RotateCcw,
  Search,
  X,
  Plus,
  Loader2,
} from 'lucide-react';
import type { CommunityPlayer, CommunityTeam } from '@/lib/community-data';
import { formatEuro } from '@/app/utils/marketValueCalculator';
import { avatarSrc } from '@/lib/avatar';
import TeamLogo from '@/components/TeamLogo';
import {
  loadCanvasImage,
  drawCoverImage,
  drawContainImage,
  downloadCanvasPng,
  fitCanvasText,
} from '@/lib/canvas-export';

interface FormationSlot {
  id: string;
  label: string;
  accepts: string[];
  x: number;
  y: number;
}

type FormationKey = '4-3-3' | '4-2-3-1' | '3-5-2' | '4-4-2' | '4-1-2-1-2';

const FORMATIONS: Record<FormationKey, FormationSlot[]> = {
  '4-3-3': [
    { id: 'gk', label: 'KL', accepts: ['KL'], x: 50, y: 88 },
    { id: 'lb', label: 'SLB', accepts: ['SLB', 'STP'], x: 16, y: 70 },
    { id: 'lcb', label: 'STP', accepts: ['STP', 'MDO'], x: 38, y: 73 },
    { id: 'rcb', label: 'STP', accepts: ['STP', 'MDO'], x: 62, y: 73 },
    { id: 'rb', label: 'SĞB', accepts: ['SĞB', 'STP'], x: 84, y: 70 },
    { id: 'cdm', label: 'MDO', accepts: ['MDO', 'MO'], x: 50, y: 52 },
    { id: 'lcm', label: 'MO', accepts: ['MO', 'OOS', 'MDO', 'SLO'], x: 27, y: 43 },
    { id: 'rcm', label: 'MO', accepts: ['MO', 'OOS', 'MDO', 'SĞO'], x: 73, y: 43 },
    { id: 'lw', label: 'SLK', accepts: ['SLK', 'SLO', 'ST', 'OOS'], x: 18, y: 20 },
    { id: 'st', label: 'ST', accepts: ['ST', 'OOS', 'SLK', 'SĞK'], x: 50, y: 14 },
    { id: 'rw', label: 'SĞK', accepts: ['SĞK', 'SĞO', 'ST', 'OOS'], x: 82, y: 20 },
  ],
  '4-2-3-1': [
    { id: 'gk', label: 'KL', accepts: ['KL'], x: 50, y: 88 },
    { id: 'lb', label: 'SLB', accepts: ['SLB', 'STP'], x: 16, y: 71 },
    { id: 'lcb', label: 'STP', accepts: ['STP', 'MDO'], x: 38, y: 74 },
    { id: 'rcb', label: 'STP', accepts: ['STP', 'MDO'], x: 62, y: 74 },
    { id: 'rb', label: 'SĞB', accepts: ['SĞB', 'STP'], x: 84, y: 71 },
    { id: 'lcdm', label: 'MDO', accepts: ['MDO', 'MO'], x: 36, y: 54 },
    { id: 'rcdm', label: 'MDO', accepts: ['MDO', 'MO'], x: 64, y: 54 },
    { id: 'lam', label: 'SLK', accepts: ['SLK', 'SLO', 'OOS'], x: 20, y: 34 },
    { id: 'cam', label: 'OOS', accepts: ['OOS', 'MO', 'ST'], x: 50, y: 34 },
    { id: 'ram', label: 'SĞK', accepts: ['SĞK', 'SĞO', 'OOS'], x: 80, y: 34 },
    { id: 'st', label: 'ST', accepts: ['ST', 'OOS'], x: 50, y: 14 },
  ],
  '3-5-2': [
    { id: 'gk', label: 'KL', accepts: ['KL'], x: 50, y: 88 },
    { id: 'lcb', label: 'STP', accepts: ['STP', 'SLB'], x: 25, y: 72 },
    { id: 'ccb', label: 'STP', accepts: ['STP', 'MDO'], x: 50, y: 74 },
    { id: 'rcb', label: 'STP', accepts: ['STP', 'SĞB'], x: 75, y: 72 },
    { id: 'lm', label: 'SLO', accepts: ['SLO', 'SLK', 'SLB'], x: 14, y: 46 },
    { id: 'lcdm', label: 'MDO', accepts: ['MDO', 'MO'], x: 35, y: 52 },
    { id: 'cam', label: 'OOS', accepts: ['OOS', 'MO'], x: 50, y: 35 },
    { id: 'rcdm', label: 'MDO', accepts: ['MDO', 'MO'], x: 65, y: 52 },
    { id: 'rm', label: 'SĞO', accepts: ['SĞO', 'SĞK', 'SĞB'], x: 86, y: 46 },
    { id: 'lst', label: 'ST', accepts: ['ST', 'SLK', 'OOS'], x: 36, y: 16 },
    { id: 'rst', label: 'ST', accepts: ['ST', 'SĞK', 'OOS'], x: 64, y: 16 },
  ],
  '4-4-2': [
    { id: 'gk', label: 'KL', accepts: ['KL'], x: 50, y: 88 },
    { id: 'lb', label: 'SLB', accepts: ['SLB', 'STP'], x: 16, y: 71 },
    { id: 'lcb', label: 'STP', accepts: ['STP'], x: 38, y: 73 },
    { id: 'rcb', label: 'STP', accepts: ['STP'], x: 62, y: 73 },
    { id: 'rb', label: 'SĞB', accepts: ['SĞB', 'STP'], x: 84, y: 71 },
    { id: 'lm', label: 'SLO', accepts: ['SLO', 'SLK'], x: 16, y: 45 },
    { id: 'lcm', label: 'MO', accepts: ['MO', 'MDO', 'OOS'], x: 38, y: 48 },
    { id: 'rcm', label: 'MO', accepts: ['MO', 'MDO', 'OOS'], x: 62, y: 48 },
    { id: 'rm', label: 'SĞO', accepts: ['SĞO', 'SĞK'], x: 84, y: 45 },
    { id: 'lst', label: 'ST', accepts: ['ST', 'OOS'], x: 36, y: 17 },
    { id: 'rst', label: 'ST', accepts: ['ST', 'OOS'], x: 64, y: 17 },
  ],
  '4-1-2-1-2': [
    { id: 'gk', label: 'KL', accepts: ['KL'], x: 50, y: 88 },
    { id: 'lb', label: 'SLB', accepts: ['SLB', 'STP'], x: 16, y: 72 },
    { id: 'lcb', label: 'STP', accepts: ['STP'], x: 38, y: 74 },
    { id: 'rcb', label: 'STP', accepts: ['STP'], x: 62, y: 74 },
    { id: 'rb', label: 'SĞB', accepts: ['SĞB', 'STP'], x: 84, y: 72 },
    { id: 'cdm', label: 'MDO', accepts: ['MDO', 'MO'], x: 50, y: 57 },
    { id: 'lcm', label: 'MO', accepts: ['MO', 'SLO', 'MDO'], x: 26, y: 44 },
    { id: 'rcm', label: 'MO', accepts: ['MO', 'SĞO', 'MDO'], x: 74, y: 44 },
    { id: 'cam', label: 'OOS', accepts: ['OOS', 'MO'], x: 50, y: 32 },
    { id: 'lst', label: 'ST', accepts: ['ST', 'SLK'], x: 36, y: 15 },
    { id: 'rst', label: 'ST', accepts: ['ST', 'SĞK'], x: 64, y: 15 },
  ],
};

function positionScore(playerPos: string, accepts: string[]): number {
  const idx = accepts.indexOf(playerPos);
  if (idx === 0) return 3;
  if (idx > 0) return 2;
  return 0;
}

function traceMiniShield(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number) {
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.lineTo(x + w * 0.88, y + h * 0.06);
  ctx.lineTo(x + w, y + h * 0.14);
  ctx.lineTo(x + w * 0.96, y + h * 0.78);
  ctx.quadraticCurveTo(x + w * 0.92, y + h * 0.9, cx, y + h);
  ctx.quadraticCurveTo(x + w * 0.08, y + h * 0.9, x + w * 0.04, y + h * 0.78);
  ctx.lineTo(x, y + h * 0.14);
  ctx.lineTo(x + w * 0.12, y + h * 0.06);
  ctx.closePath();
}

export default function DreamXIClient({
  seasonLabel,
  players,
  teams,
}: {
  seasonLabel: string;
  players: CommunityPlayer[];
  teams: CommunityTeam[];
}) {
  const [formation, setFormation] = useState<FormationKey>('4-3-3');
  const [squadTitle, setSquadTitle] = useState(`${seasonLabel} RÜYA 11`);
  const [lineup, setLineup] = useState<Record<string, string>>({});
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [leagueFilter, setLeagueFilter] = useState<'ALL' | '1' | '2'>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [onlyPosition, setOnlyPosition] = useState<boolean>(true);
  const [exporting, setExporting] = useState(false);

  const slots = FORMATIONS[formation];
  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const selectedPlayerIds = useMemo(() => new Set(Object.values(lineup)), [lineup]);

  const activeSlot = useMemo(
    () => slots.find((s) => s.id === activeSlotId) || null,
    [slots, activeSlotId]
  );

  const handleFormationChange = (next: FormationKey) => {
    const oldSlots = FORMATIONS[formation];
    const nextSlots = FORMATIONS[next];
    const keptPlayers: CommunityPlayer[] = oldSlots
      .map((s) => (lineup[s.id] ? playerMap.get(lineup[s.id]) : null))
      .filter(Boolean) as CommunityPlayer[];

    const newLineup: Record<string, string> = {};
    const used = new Set<string>();

    for (const ns of nextSlots) {
      const exactIdMatch = lineup[ns.id];
      if (exactIdMatch && !used.has(exactIdMatch)) {
        newLineup[ns.id] = exactIdMatch;
        used.add(exactIdMatch);
        continue;
      }
      const posMatch = keptPlayers.find(
        (p) => !used.has(p.id) && positionScore(p.primaryPosition, ns.accepts) > 0
      );
      if (posMatch) {
        newLineup[ns.id] = posMatch.id;
        used.add(posMatch.id);
      }
    }
    for (const ns of nextSlots) {
      if (newLineup[ns.id]) continue;
      const leftover = keptPlayers.find((p) => !used.has(p.id));
      if (leftover) {
        newLineup[ns.id] = leftover.id;
        used.add(leftover.id);
      }
    }

    setFormation(next);
    setLineup(newLineup);
    setActiveSlotId(null);
  };

  const pickerCandidates = useMemo(() => {
    if (!activeSlot) return [];
    const q = search.trim().toLowerCase();
    const matchExactOnly = onlyPosition && !q;

    const baseList = players.filter((p) => {
      if (leagueFilter === '1' && p.leagueLevel !== 1) return false;
      if (leagueFilter === '2' && p.leagueLevel !== 2) return false;
      if (teamFilter !== 'ALL' && p.teamId !== teamFilter) return false;
      if (matchExactOnly && p.primaryPosition !== activeSlot.label) return false;
      if (q) {
        return (
          p.username.toLowerCase().includes(q) ||
          p.teamName.toLowerCase().includes(q) ||
          p.primaryPosition.toLowerCase().includes(q)
        );
      }
      return true;
    });

    // If strict exact-position filter returned very few players, widen to slot.accepts automatically
    const list =
      matchExactOnly && baseList.length === 0
        ? players.filter((p) => {
            if (leagueFilter === '1' && p.leagueLevel !== 1) return false;
            if (leagueFilter === '2' && p.leagueLevel !== 2) return false;
            if (teamFilter !== 'ALL' && p.teamId !== teamFilter) return false;
            return positionScore(p.primaryPosition, activeSlot.accepts) > 0;
          })
        : baseList;

    return [...list]
      .sort((a, b) => {
        // When browsing all positions without search, group exact position first, then strictly by rating DESC
        if (!matchExactOnly && !q) {
          const aExact = a.primaryPosition === activeSlot.label ? 1 : 0;
          const bExact = b.primaryPosition === activeSlot.label ? 1 : 0;
          if (aExact !== bExact) return bExact - aExact;
        }
        return b.avgRating - a.avgRating || b.matches - a.matches || b.goals - a.goals;
      })
      .slice(0, 60);
  }, [players, activeSlot, search, leagueFilter, teamFilter, onlyPosition]);

  const selectedPlayers = useMemo(
    () =>
      slots
        .map((s) => (lineup[s.id] ? playerMap.get(lineup[s.id]) : null))
        .filter(Boolean) as CommunityPlayer[],
    [slots, lineup, playerMap]
  );

  const avgSquadRating = useMemo(() => {
    const rated = selectedPlayers.filter((p) => p.avgRating > 0);
    if (rated.length === 0) return '0.00';
    return (rated.reduce((s, p) => s + p.avgRating, 0) / rated.length).toFixed(2);
  }, [selectedPlayers]);

  const totalSquadValue = useMemo(
    () => selectedPlayers.reduce((sum, p) => sum + p.marketValue, 0),
    [selectedPlayers]
  );

  // High-Res 1200x1500 Stadium Broadcast PNG with Sculpted Mini-Shield Tokens
  const handleExportPng = async () => {
    setExporting(true);
    try {
      const W = 1200;
      const H = 1500;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const fontStack = '"Exo 2", system-ui, -apple-system, sans-serif';
      const tetaImg = await loadCanvasImage('/logo-t.png');

      const assetMap = new Map<string, { avatar: HTMLImageElement | null; team: HTMLImageElement | null }>();
      await Promise.all(
        selectedPlayers.map(async (p) => {
          const [av, tm] = await Promise.all([
            loadCanvasImage(p.avatarUrl ? avatarSrc(p.avatarUrl, 256) : null),
            loadCanvasImage(p.teamLogoUrl),
          ]);
          assetMap.set(p.id, { avatar: av, team: tm });
        })
      );

      // 1. Deep night stadium canvas
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, '#040a14');
      bgGrad.addColorStop(1, '#02050a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Top accent edge
      ctx.fillStyle = '#00e5ff';
      ctx.fillRect(0, 0, W, 6);

      // 2. Editorial Masthead
      if (tetaImg) drawContainImage(ctx, tetaImg, 54, 42, 60, 60);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#00e5ff';
      ctx.font = `900 17px ${fontStack}`;
      ctx.fillText(`TETA LEAGUE  //  ${seasonLabel}  //  ${formation}`, 130, 64);

      const cleanTitle = (squadTitle.trim() || `${seasonLabel} RÜYA 11`).toUpperCase();
      const tSize = fitCanvasText(ctx, cleanTitle, 640, 44, 24, '900', fontStack);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${tSize}px ${fontStack}`;
      ctx.fillText(cleanTitle, 130, 108);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748b';
      ctx.font = `900 15px ${fontStack}`;
      ctx.fillText('ORT. REYTİNG  /  KADRO DEĞERİ', W - 54, 64);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 30px ${fontStack}`;
      ctx.fillText(`${avgSquadRating}  ·  ${formatEuro(totalSquadValue)}`, W - 54, 104);

      // 3. Floodlit Tactical Pitch
      const px = 48;
      const py = 148;
      const pw = W - 96;
      const ph = 1264;

      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();

      const turf = ctx.createLinearGradient(0, py, 0, py + ph);
      turf.addColorStop(0, '#092a20');
      turf.addColorStop(0.5, '#072019');
      turf.addColorStop(1, '#041410');
      ctx.fillStyle = turf;
      ctx.fillRect(px, py, pw, ph);

      // Mowed stripes
      const stripeH = ph / 14;
      for (let i = 0; i < 14; i += 2) {
        ctx.fillStyle = 'rgba(255,255,255,0.028)';
        ctx.fillRect(px, py + i * stripeH, pw, stripeH);
      }

      // Dramatic top-left & top-right floodlight beams
      const fl1 = ctx.createRadialGradient(px, py, 10, px + 180, py + 240, 680);
      fl1.addColorStop(0, 'rgba(0,229,255,0.16)');
      fl1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fl1;
      ctx.fillRect(px, py, pw, ph);

      const fl2 = ctx.createRadialGradient(px + pw, py, 10, px + pw - 180, py + 240, 680);
      fl2.addColorStop(0, 'rgba(251,191,36,0.1)');
      fl2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fl2;
      ctx.fillRect(px, py, pw, ph);

      // Crisp chalk markings
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 2.5;
      const m = 26;
      ctx.strokeRect(px + m, py + m, pw - m * 2, ph - m * 2);
      ctx.beginPath();
      ctx.moveTo(px + m, py + ph / 2);
      ctx.lineTo(px + pw - m, py + ph / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, py + ph / 2, 122, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(W / 2 - 235, py + m, 470, 170);
      ctx.strokeRect(W / 2 - 105, py + m, 210, 60);
      ctx.strokeRect(W / 2 - 235, py + ph - m - 170, 470, 170);
      ctx.strokeRect(W / 2 - 105, py + ph - m - 60, 210, 60);
      ctx.restore();

      // Hairline pitch frame
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px, py, pw, ph);

      // 4. Sculpted Mini-Shield Player Cards on Pitch
      for (const slot of slots) {
        const cx = px + (slot.x / 100) * pw;
        const cy = py + (slot.y / 100) * ph;
        const p = lineup[slot.id] ? playerMap.get(lineup[slot.id]) : null;
        const cw = 152;
        const ch = 186;

        if (!p) {
          ctx.save();
          traceMiniShield(ctx, cx, cy, cw * 0.8, ch * 0.78);
          ctx.fillStyle = 'rgba(4,10,18,0.68)';
          ctx.fill();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#94a3b8';
          ctx.font = `900 22px ${fontStack}`;
          ctx.textAlign = 'center';
          ctx.fillText(slot.label, cx, cy + 8);
          ctx.restore();
          continue;
        }

        const isGold = p.avgRating >= 7.5;
        const accent = isGold ? '#fbbf24' : p.leagueLevel === 2 ? '#ff0044' : '#00e5ff';
        const topTint = isGold ? '#3a2a09' : p.leagueLevel === 2 ? '#3d081a' : '#082a3d';
        const assets = assetMap.get(p.id);

        // Drop shadow
        ctx.save();
        traceMiniShield(ctx, cx, cy, cw, ch);
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#040810';
        ctx.fill();
        ctx.restore();

        // Shield body clip
        ctx.save();
        traceMiniShield(ctx, cx, cy, cw, ch);
        ctx.clip();

        const cGrad = ctx.createLinearGradient(cx, cy - ch / 2, cx, cy + ch / 2);
        cGrad.addColorStop(0, topTint);
        cGrad.addColorStop(0.55, '#07111e');
        cGrad.addColorStop(1, '#03070e');
        ctx.fillStyle = cGrad;
        ctx.fillRect(cx - cw / 2, cy - ch / 2, cw, ch);

        // Portrait / Crest upper-right
        if (assets?.avatar) {
          const avSize = 90;
          const off = document.createElement('canvas');
          off.width = avSize;
          off.height = avSize;
          const octx = off.getContext('2d');
          if (octx) {
            drawCoverImage(octx, assets.avatar, 0, 0, avSize, avSize);
            octx.globalCompositeOperation = 'destination-in';
            const f = octx.createLinearGradient(0, 0, 0, avSize);
            f.addColorStop(0, 'rgba(0,0,0,1)');
            f.addColorStop(0.75, 'rgba(0,0,0,1)');
            f.addColorStop(1, 'rgba(0,0,0,0)');
            octx.fillStyle = f;
            octx.fillRect(0, 0, avSize, avSize);
            ctx.drawImage(off, cx - 14, cy - ch / 2 + 16);
          }
        } else if (assets?.team) {
          drawContainImage(ctx, assets.team, cx - 2, cy - ch / 2 + 26, 68, 68);
        } else {
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.25;
          ctx.font = `900 54px ${fontStack}`;
          ctx.textAlign = 'center';
          ctx.fillText(p.username.slice(0, 2).toUpperCase(), cx + 28, cy - 16);
          ctx.globalAlpha = 1;
        }

        // Left rating + pos + club crest
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 28px ${fontStack}`;
        ctx.fillText(p.avgRating > 0 ? p.avgRating.toFixed(1) : '-', cx - 40, cy - ch / 2 + 46);
        ctx.fillStyle = accent;
        ctx.font = `900 13px ${fontStack}`;
        ctx.fillText(slot.label, cx - 40, cy - ch / 2 + 64);

        if (assets?.team && assets?.avatar) {
          drawContainImage(ctx, assets.team, cx - 54, cy - ch / 2 + 72, 28, 28);
        }

        // Horizontal nameplate divider
        ctx.fillStyle = accent;
        ctx.fillRect(cx - cw / 2 + 12, cy + 16, cw - 24, 1.5);

        // Nameplate
        const uname = p.username.toUpperCase();
        const uSize = fitCanvasText(ctx, uname, cw - 24, 17, 11, '900', fontStack);
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${uSize}px ${fontStack}`;
        ctx.fillText(uname, cx, cy + 40);

        ctx.fillStyle = '#94a3b8';
        ctx.font = `800 11px ${fontStack}`;
        ctx.fillText(p.teamName.slice(0, 14).toUpperCase(), cx, cy + 58);

        ctx.restore();

        // Metallic rim
        traceMiniShield(ctx, cx, cy, cw, ch);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // 5. Footer
      ctx.fillStyle = '#64748b';
      ctx.font = `900 17px ${fontStack}`;
      ctx.textAlign = 'left';
      ctx.fillText('TETALEAGUE.COM / RUYA-11', 48, H - 34);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${selectedPlayers.length}/11 SEÇİLDİ`, W - 48, H - 34);

      downloadCanvasPng(canvas, `teta-sezon6-ruya-11-${formation}.png`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Frameless Top Broadcast Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex flex-wrap items-center gap-6">
          {(Object.keys(FORMATIONS) as FormationKey[]).map((fKey) => (
            <button
              key={fKey}
              type="button"
              onClick={() => handleFormationChange(fKey)}
              className={`pb-3 -mb-[17px] text-sm font-mono font-[900] tracking-wider border-b-2 transition-colors cursor-pointer ${
                formation === fKey
                  ? 'text-[#00e5ff] border-[#00e5ff]'
                  : 'text-gray-500 border-transparent hover:text-white'
              }`}
            >
              {fKey}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-black tracking-[0.14em] uppercase">
          <button
            type="button"
            onClick={() => setLineup({})}
            className="inline-flex items-center gap-1.5 text-gray-400 hover:text-red-400 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            SIFIRLA
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPng}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#00e5ff] hover:bg-white text-black text-xs font-[900] uppercase tracking-[0.16em] rounded-lg transition-all cursor-pointer disabled:opacity-50"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            PNG İNDİR
          </button>
        </div>
      </div>

      {/* Inline Editable Squad Header + Metrics (Zero box wrapper!) */}
      <div className="mx-auto w-full max-w-[940px] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="text-[10px] font-black tracking-[0.24em] text-[#00e5ff] uppercase mb-1">
            TETA ARENA · {seasonLabel} · {formation}
          </div>
          <input
            type="text"
            value={squadTitle}
            onChange={(e) => setSquadTitle(e.target.value.slice(0, 32))}
            aria-label="Kadro başlığı"
            className="w-full bg-transparent text-2xl sm:text-4xl font-[900] text-white uppercase tracking-tight focus:outline-none border-b border-transparent focus:border-[#00e5ff]/50 pb-0.5"
          />
        </div>

        <div className="flex items-baseline gap-6 font-mono shrink-0">
          <div>
            <span className="text-[10px] font-sans font-extrabold tracking-[0.18em] text-gray-500 uppercase block">
              KADRO
            </span>
            <span className="text-xl font-black text-white tabular-nums">{selectedPlayers.length}/11</span>
          </div>
          <div>
            <span className="text-[10px] font-sans font-extrabold tracking-[0.18em] text-gray-500 uppercase block">
              ORT. RTG
            </span>
            <span className="text-xl font-black text-[#00e5ff] tabular-nums">{avgSquadRating}</span>
          </div>
          <div>
            <span className="text-[10px] font-sans font-extrabold tracking-[0.18em] text-gray-500 uppercase block">
              DEĞER
            </span>
            <span className="text-xl font-black text-amber-300 tabular-nums">{formatEuro(totalSquadValue)}</span>
          </div>
        </div>
      </div>

      {/* FLOODLIT STADIUM BROADCAST PITCH with Sculpted Mini-Shield Cards */}
      <div className="relative mx-auto w-full max-w-[940px] aspect-[4/5] sm:aspect-[10/11] overflow-hidden border border-white/15 bg-gradient-to-b from-[#092920] via-[#072019] to-[#041410] shadow-[0_32px_90px_rgba(0,0,0,0.85)] select-none">
        {/* Top Floodlight Beams */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-20 w-[420px] h-[420px] bg-[radial-gradient(circle,rgba(0,229,255,0.16)_0%,transparent_70%)] blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-[420px] h-[420px] bg-[radial-gradient(circle,rgba(251,191,36,0.10)_0%,transparent_70%)] blur-2xl"
        />

        {/* Mowed Stripes */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, rgba(255,255,255,0.026) 0px, rgba(255,255,255,0.026) 7.14%, transparent 7.14%, transparent 14.28%)',
          }}
        />

        {/* Chalk Markings SVG */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 1100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-20 text-white"
          fill="none"
        >
          <rect x="26" y="26" width="948" height="1048" stroke="currentColor" strokeWidth="2.5" />
          <line x1="26" y1="550" x2="974" y2="550" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="500" cy="550" r="108" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="500" cy="550" r="4" fill="currentColor" />
          <rect x="285" y="26" width="430" height="150" stroke="currentColor" strokeWidth="2.5" />
          <rect x="400" y="26" width="200" height="54" stroke="currentColor" strokeWidth="2" />
          <rect x="285" y="924" width="430" height="150" stroke="currentColor" strokeWidth="2.5" />
          <rect x="400" y="1020" width="200" height="54" stroke="currentColor" strokeWidth="2" />
        </svg>

        {/* 11 Interactive Sculpted Mini-Shield Nodes */}
        {slots.map((slot) => {
          const p = lineup[slot.id] ? playerMap.get(lineup[slot.id]) : null;
          const isGold = p && p.avgRating >= 7.5;
          const isEcl = p?.leagueLevel === 2;
          const accentColor = isGold ? '#fbbf24' : isEcl ? '#ff0044' : '#00e5ff';

          return (
            <div
              key={slot.id}
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
            >
              {!p ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setActiveSlotId(slot.id);
                  }}
                  className="group w-[64px] h-[78px] sm:w-[88px] sm:h-[106px] flex flex-col items-center justify-center bg-[#040c16]/75 border border-dashed border-white/30 hover:border-[#00e5ff] hover:bg-[#00e5ff]/10 transition-all cursor-pointer shadow-xl"
                  style={{
                    clipPath: 'polygon(50% 0%, 92% 7%, 100% 16%, 96% 80%, 50% 100%, 4% 80%, 0% 16%, 8% 7%)',
                  }}
                >
                  <Plus className="w-4 h-4 text-gray-400 group-hover:text-[#00e5ff]" />
                  <span className="text-[10px] sm:text-xs font-black text-gray-300 group-hover:text-white tracking-wider mt-0.5">
                    {slot.label}
                  </span>
                </button>
              ) : (
                <div className="relative group">
                  {/* Remove X */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLineup((prev) => {
                        const copy = { ...prev };
                        delete copy[slot.id];
                        return copy;
                      });
                    }}
                    aria-label="Oyuncuyu kaldır"
                    className="absolute -top-2 -right-2 z-30 w-5 h-5 rounded-full bg-[#040a14] border border-white/25 text-gray-400 hover:text-red-400 hover:border-red-400 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>

                  {/* Sculpted Mini-Shield Card */}
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setActiveSlotId(slot.id);
                    }}
                    className="relative w-[76px] h-[94px] sm:w-[112px] sm:h-[136px] transition-transform duration-200 group-hover:scale-105 cursor-pointer drop-shadow-[0_12px_22px_rgba(0,0,0,0.85)]"
                  >
                    {/* Outer metallic rim via clipPath */}
                    <div
                      className="absolute inset-0"
                      style={{
                        background: accentColor,
                        clipPath: 'polygon(50% 0%, 92% 6%, 100% 15%, 96% 80%, 50% 100%, 4% 80%, 0% 15%, 8% 6%)',
                      }}
                    />
                    {/* Inner foil body */}
                    <div
                      className="absolute inset-[1.5px] flex flex-col justify-between overflow-hidden px-1.5 sm:px-2 pt-2 sm:pt-3 pb-2.5 sm:pb-3.5"
                      style={{
                        background: isGold
                          ? 'linear-gradient(180deg, #3a2a09 0%, #0b111c 58%, #04070d 100%)'
                          : isEcl
                          ? 'linear-gradient(180deg, #3c081a 0%, #0d0b16 58%, #04070d 100%)'
                          : 'linear-gradient(180deg, #082a3d 0%, #07111e 58%, #04070d 100%)',
                        clipPath: 'polygon(50% 0%, 92% 6%, 100% 15%, 96% 80%, 50% 100%, 4% 80%, 0% 15%, 8% 6%)',
                      }}
                    >
                      {/* Upper Row: Rating+Pos left, Portrait/Logo right */}
                      <div className="flex items-start justify-between gap-1">
                        <div className="flex flex-col items-center leading-none">
                          <span className="text-[13px] sm:text-[18px] font-[900] text-white font-mono">
                            {p.avgRating > 0 ? p.avgRating.toFixed(1) : '-'}
                          </span>
                          <span
                            className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider mt-0.5"
                            style={{ color: accentColor }}
                          >
                            {slot.label}
                          </span>
                        </div>

                        <div className="relative w-8 h-8 sm:w-12 sm:h-12 shrink-0 flex items-center justify-center overflow-hidden">
                          {p.avatarUrl ? (
                            <img
                              src={avatarSrc(p.avatarUrl, 128)}
                              alt={p.username}
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                              className="w-full h-full object-cover rounded-sm"
                            />
                          ) : p.teamLogoUrl ? (
                            <TeamLogo src={p.teamLogoUrl} name={p.teamName} size="sm" className="w-7 h-7 sm:w-10 sm:h-10" />
                          ) : (
                            <span
                              className="text-sm sm:text-xl font-black opacity-50"
                              style={{ color: accentColor }}
                            >
                              {p.username.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Nameplate */}
                      <div className="w-full border-t border-white/15 pt-1 text-center">
                        <div className="text-[8.5px] sm:text-[11px] font-[900] text-white uppercase truncate leading-tight">
                          {p.username}
                        </div>
                        <div className="hidden sm:block text-[8.5px] font-bold text-gray-400 uppercase truncate leading-tight">
                          {p.teamName}
                        </div>
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Player Picker Modal (Portaled to document.body above Header) */}
      {activeSlot &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-[#010409]/88 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setActiveSlotId(null)}
          >
            <div
              className="w-full max-w-lg bg-[#050c17] border border-white/15 shadow-[0_30px_90px_rgba(0,0,0,0.92)] flex flex-col max-h-[82vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 border-b border-white/10 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-black tracking-[0.22em] text-[#00e5ff] uppercase">
                    {activeSlot.label} · REYTİNGE GÖRE SIRALI
                  </div>
                  <h3 className="text-base font-black text-white uppercase">OYUNCU SEÇ</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSlotId(null)}
                  className="w-8 h-8 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 border-b border-white/10 bg-[#02060d]">
                <div className="flex items-center gap-2 border-b border-white/15 focus-within:border-[#00e5ff] pb-2 transition-colors">
                  <Search className="w-4 h-4 text-gray-500 shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Oyuncu adı, takım veya mevki ara..."
                    className="w-full bg-transparent text-xs font-bold text-white placeholder:text-gray-500 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3.5 text-[11px] font-black uppercase tracking-wider">
                  <button
                    type="button"
                    onClick={() => setOnlyPosition((v) => !v)}
                    className={`pb-0.5 border-b cursor-pointer ${
                      onlyPosition
                        ? 'text-amber-300 border-amber-300'
                        : 'text-gray-500 border-transparent hover:text-white'
                    }`}
                  >
                    SADECE {activeSlot.label}
                  </button>
                  <span className="text-white/15">|</span>
                  {(
                    [
                      { key: 'ALL', label: 'TÜMÜ' },
                      { key: '1', label: 'SÜPERLİG' },
                      { key: '2', label: '1. LİG' },
                    ] as const
                  ).map((lf) => (
                    <button
                      key={lf.key}
                      type="button"
                      onClick={() => setLeagueFilter(lf.key)}
                      className={`pb-0.5 border-b cursor-pointer ${
                        leagueFilter === lf.key
                          ? 'text-[#00e5ff] border-[#00e5ff]'
                          : 'text-gray-500 border-transparent hover:text-white'
                      }`}
                    >
                      {lf.label}
                    </button>
                  ))}

                  <select
                    value={teamFilter}
                    onChange={(e) => setTeamFilter(e.target.value)}
                    className="ml-auto bg-[#071120] border border-white/10 px-2.5 py-1 text-[11px] font-bold text-gray-300 focus:outline-none"
                  >
                    <option value="ALL">Tüm Takımlar</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
                {pickerCandidates.length === 0 ? (
                  <div className="py-10 text-center text-xs text-gray-500">Uygun oyuncu bulunamadı.</div>
                ) : (
                  pickerCandidates.map((p) => {
                    const alreadyInLineup =
                      selectedPlayerIds.has(p.id) && lineup[activeSlot.id] !== p.id;
                    const isPosMatch = positionScore(p.primaryPosition, activeSlot.accepts) > 0;

                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={alreadyInLineup}
                        onClick={() => {
                          setLineup((prev) => ({ ...prev, [activeSlot.id]: p.id }));
                          setActiveSlotId(null);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                          alreadyInLineup
                            ? 'opacity-35 cursor-not-allowed'
                            : 'hover:bg-white/[0.05] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <TeamLogo src={p.teamLogoUrl} name={p.teamName} size="sm" className="w-8 h-8 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-white uppercase truncate">
                                {p.username}
                              </span>
                              <span
                                className={`text-[10px] font-mono font-black ${
                                  isPosMatch ? 'text-[#00e5ff]' : 'text-gray-500'
                                }`}
                              >
                                {p.primaryPosition}
                              </span>
                            </div>
                            <div className="text-[11px] text-gray-400 truncate mt-0.5">
                              {p.teamName} · <span className="font-mono">{p.matches}M {p.goals}G {p.assists}A</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-mono">
                          <div className="text-sm font-black text-[#00e5ff]">
                            {p.avgRating > 0 ? p.avgRating.toFixed(2) : '-'}
                          </div>
                          <div className="text-[9px] text-gray-500 font-sans font-bold uppercase">
                            {alreadyInLineup ? 'SAHADA' : 'RTG'}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
