"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, CreditCard, Loader2 } from 'lucide-react';
import {
  loadCanvasImage,
  drawCoverImage,
  drawContainImage,
  downloadCanvasPng,
  fitCanvasText,
} from '@/lib/canvas-export';

export interface Season6PlayerShareData {
  username: string;
  fullName: string | null;
  avatarUrl: string | null;
  positionCode: string;
  platform: string;
  teamName: string;
  teamLogoUrl: string | null;
  leagueName: string;
  leagueLevel: number; // 1 = Süper Lig, 2 = 1. Lig, 0 = Serbest
  seasonLabel: string;
  isGoalkeeper: boolean;
  ovr: number;
  marketValueFormatted: string;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  goals: number;
  assists: number;
  avgRating: number;
  passAcc: number;
  saves: number;
  goalsConceded: number;
  cleanSheets: number;
  momCount: number;
  hasTrophy: boolean;
}

type CardVariant = 'league' | 'gold';

interface CardThemePalette {
  accent: string;
  accentLight: string;
  accentGlow: string;
  foilTop: string;
  foilMid: string;
  foilDeep: string;
  rimDark: string;
  editionTag: string;
}

const PALETTES: Record<'superlig' | 'ecl' | 'free' | 'gold', CardThemePalette> = {
  superlig: {
    accent: '#00e5ff',
    accentLight: '#b8f7ff',
    accentGlow: 'rgba(0, 229, 255, 0.36)',
    foilTop: '#0a3a52',
    foilMid: '#071b2d',
    foilDeep: '#030a14',
    rimDark: '#064e63',
    editionTag: 'SÜPER LİG',
  },
  ecl: {
    accent: '#ff0044',
    accentLight: '#ffb3c7',
    accentGlow: 'rgba(255, 0, 68, 0.36)',
    foilTop: '#4a0920',
    foilMid: '#1e0814',
    foilDeep: '#07040a',
    rimDark: '#6e0d2a',
    editionTag: 'ECL 1. LİG',
  },
  free: {
    accent: '#94a3b8',
    accentLight: '#e2e8f0',
    accentGlow: 'rgba(148, 163, 184, 0.3)',
    foilTop: '#243040',
    foilMid: '#101824',
    foilDeep: '#05080f',
    rimDark: '#475569',
    editionTag: 'TETA PRO',
  },
  gold: {
    accent: '#fbbf24',
    accentLight: '#fef08a',
    accentGlow: 'rgba(251, 191, 36, 0.4)',
    foilTop: '#4c360b',
    foilMid: '#1e170a',
    foilDeep: '#090705',
    rimDark: '#785513',
    editionTag: 'ALTIN ICON',
  },
};

function getLeaguePaletteKey(leagueLevel: number): 'superlig' | 'ecl' | 'free' {
  if (leagueLevel === 1) return 'superlig';
  if (leagueLevel === 2) return 'ecl';
  return 'free';
}

function getNormalTabLabel(leagueLevel: number): string {
  if (leagueLevel === 1) return 'SÜPER LİG KARTI';
  if (leagueLevel === 2) return '1. LİG KARTI';
  return 'NORMAL KART';
}

function traceEaShieldPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const cx = x + w / 2;
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.bezierCurveTo(cx + w * 0.14, y + h * 0.03, cx + w * 0.3, y + h * 0.032, x + w * 0.88, y + h * 0.048);
  ctx.lineTo(x + w, y + h * 0.105);
  ctx.lineTo(x + w * 0.965, y + h * 0.72);
  ctx.bezierCurveTo(x + w * 0.95, y + h * 0.86, cx + w * 0.22, y + h * 0.945, cx, y + h);
  ctx.bezierCurveTo(cx - w * 0.22, y + h * 0.945, x + w * 0.05, y + h * 0.86, x + w * 0.035, y + h * 0.72);
  ctx.lineTo(x, y + h * 0.105);
  ctx.lineTo(x + w * 0.12, y + h * 0.048);
  ctx.bezierCurveTo(cx - w * 0.3, y + h * 0.032, cx - w * 0.14, y + h * 0.03, cx, y);
  ctx.closePath();
}

async function renderFcCardToCanvas(
  canvas: HTMLCanvasElement,
  data: Season6PlayerShareData,
  variant: CardVariant
) {
  const W = 900;
  const H = 1260;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const paletteKey = variant === 'gold' ? 'gold' : getLeaguePaletteKey(data.leagueLevel);
  const theme = PALETTES[paletteKey];
  const fontStack = '"Exo 2", system-ui, -apple-system, sans-serif';

  const [avatarImg, teamImg, tetaImg] = await Promise.all([
    loadCanvasImage(data.avatarUrl),
    loadCanvasImage(data.teamLogoUrl),
    loadCanvasImage('/logo-t.png'),
  ]);

  ctx.clearRect(0, 0, W, H);

  const px = 42;
  const py = 26;
  const sw = W - px * 2;
  const sh = H - py * 2;

  ctx.save();
  traceEaShieldPath(ctx, px, py, sw, sh);
  ctx.shadowColor = theme.accentGlow;
  ctx.shadowBlur = 46;
  ctx.fillStyle = theme.foilDeep;
  ctx.fill();
  ctx.restore();

  ctx.save();
  traceEaShieldPath(ctx, px, py, sw, sh);
  ctx.clip();

  const baseGrad = ctx.createLinearGradient(px, py, px + sw * 0.3, py + sh);
  baseGrad.addColorStop(0, theme.foilTop);
  baseGrad.addColorStop(0.32, theme.foilMid);
  baseGrad.addColorStop(0.75, theme.foilDeep);
  baseGrad.addColorStop(1, '#020408');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(px, py, sw, sh);

  const flare = ctx.createRadialGradient(px + sw * 0.62, py + sh * 0.28, 12, px + sw * 0.62, py + sh * 0.28, 440);
  flare.addColorStop(0, theme.accentGlow);
  flare.addColorStop(0.48, 'rgba(255,255,255,0.05)');
  flare.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = flare;
  ctx.fillRect(px, py, sw, sh);

  ctx.save();
  ctx.translate(W / 2, py + sh * 0.28);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-14, -520);
    ctx.lineTo(14, -520);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.022)';
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.032)';
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 28; row++) {
    const yy = py + 40 + row * 22;
    ctx.beginPath();
    ctx.moveTo(px, yy);
    ctx.lineTo(W / 2, yy - 24);
    ctx.lineTo(px + sw, yy);
    ctx.stroke();
  }

  const sheen = ctx.createLinearGradient(px, py + 120, px + sw, py + 620);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.52, 'rgba(255,255,255,0.11)');
  sheen.addColorStop(0.6, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(px, py, sw, sh);

  if (tetaImg) {
    ctx.save();
    ctx.globalAlpha = avatarImg ? 0.06 : 0.14;
    drawContainImage(ctx, tetaImg, px + sw * 0.28, py + 120, 440, 440);
    ctx.restore();
  }

  const portX = px + 268;
  const portY = py + 128;
  const portW = 470;
  const portH = 490;

  if (avatarImg) {
    const off = document.createElement('canvas');
    off.width = portW;
    off.height = portH;
    const octx = off.getContext('2d');
    if (octx) {
      drawCoverImage(octx, avatarImg, 0, 0, portW, portH);
      octx.globalCompositeOperation = 'destination-in';
      const maskV = octx.createLinearGradient(0, 0, 0, portH);
      maskV.addColorStop(0, 'rgba(0,0,0,0.92)');
      maskV.addColorStop(0.66, 'rgba(0,0,0,1)');
      maskV.addColorStop(0.95, 'rgba(0,0,0,0)');
      octx.fillStyle = maskV;
      octx.fillRect(0, 0, portW, portH);

      const maskR = octx.createRadialGradient(
        portW * 0.5,
        portH * 0.42,
        portW * 0.28,
        portW * 0.5,
        portH * 0.46,
        portW * 0.54
      );
      maskR.addColorStop(0, 'rgba(0,0,0,1)');
      maskR.addColorStop(0.78, 'rgba(0,0,0,0.85)');
      maskR.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = maskR;
      octx.fillRect(0, 0, portW, portH);

      ctx.drawImage(off, portX, portY);
    }
  } else {
    const cX = portX + portW * 0.5;
    const cY = portY + portH * 0.46;

    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cX, cY, 152, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.12;
    ctx.beginPath();
    ctx.arc(cX, cY, 192, -Math.PI * 0.75, Math.PI * 0.25);
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (teamImg) {
      ctx.save();
      ctx.shadowColor = theme.accentGlow;
      ctx.shadowBlur = 32;
      drawContainImage(ctx, teamImg, cX - 118, cY - 118, 236, 236);
      ctx.restore();
    } else {
      const mGrad = ctx.createLinearGradient(cX, cY - 110, cX, cY + 110);
      mGrad.addColorStop(0, '#ffffff');
      mGrad.addColorStop(1, theme.accent);
      ctx.fillStyle = mGrad;
      ctx.font = `900 184px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(data.username.slice(0, 2).toUpperCase(), cX, cY + 62);
    }
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.accentLight;
  ctx.font = `900 18px ${fontStack}`;
  ctx.fillText(`${theme.editionTag}  ·  ${data.seasonLabel}`, W / 2, py + 84);

  const railX = px + 142;

  const ovrGrad = ctx.createLinearGradient(railX, py + 135, railX, py + 265);
  ovrGrad.addColorStop(0, '#ffffff');
  ovrGrad.addColorStop(0.65, theme.accentLight);
  ovrGrad.addColorStop(1, theme.accent);
  ctx.fillStyle = ovrGrad;
  ctx.font = `900 134px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(data.ovr), railX, py + 252);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 44px ${fontStack}`;
  ctx.fillText(data.positionCode, railX, py + 306);

  const d1 = ctx.createLinearGradient(railX - 54, 0, railX + 54, 0);
  d1.addColorStop(0, 'rgba(255,255,255,0)');
  d1.addColorStop(0.5, theme.accent);
  d1.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = d1;
  ctx.fillRect(railX - 54, py + 328, 108, 2.5);

  if (teamImg) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 14;
    drawContainImage(ctx, teamImg, railX - 52, py + 350, 104, 104);
    ctx.restore();
  }

  ctx.fillStyle = d1;
  ctx.fillRect(railX - 44, py + 474, 88, 2);

  if (tetaImg) {
    drawContainImage(ctx, tetaImg, railX - 30, py + 492, 60, 60);
  }

  const bandY = py + 608;
  const bandGrad = ctx.createLinearGradient(px, bandY, px + sw, bandY);
  bandGrad.addColorStop(0, 'rgba(0,0,0,0)');
  bandGrad.addColorStop(0.12, 'rgba(0,0,0,0.52)');
  bandGrad.addColorStop(0.88, 'rgba(0,0,0,0.52)');
  bandGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(px, bandY, sw, 134);

  const trimGrad = ctx.createLinearGradient(px + 28, 0, px + sw - 28, 0);
  trimGrad.addColorStop(0, 'rgba(255,255,255,0)');
  trimGrad.addColorStop(0.2, theme.accent);
  trimGrad.addColorStop(0.5, theme.accentLight);
  trimGrad.addColorStop(0.8, theme.accent);
  trimGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = trimGrad;
  ctx.fillRect(px + 28, bandY, sw - 56, 3);
  ctx.fillRect(px + 28, bandY + 131, sw - 56, 3);

  const upperName = data.username.toUpperCase();
  const nameSize = fitCanvasText(ctx, upperName, sw - 110, 64, 34, '900', fontStack);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${nameSize}px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText(upperName, W / 2, bandY + 72);

  ctx.fillStyle = theme.accentLight;
  ctx.font = `800 22px ${fontStack}`;
  ctx.fillText(
    `${data.teamName.toUpperCase()}   //   ${data.marketValueFormatted}`,
    W / 2,
    bandY + 112
  );

  const statPairs = data.isGoalkeeper
    ? [
        { val: String(data.matches), lbl: 'MAÇ' },
        { val: String(data.saves), lbl: 'KUR' },
        { val: String(data.cleanSheets), lbl: 'CS' },
        { val: data.avgRating > 0 ? data.avgRating.toFixed(2) : '-', lbl: 'RTG' },
        { val: String(data.goalsConceded), lbl: 'YED' },
        { val: `%${data.winRate}`, lbl: 'GAL' },
      ]
    : [
        { val: String(data.matches), lbl: 'MAÇ' },
        { val: String(data.goals), lbl: 'GOL' },
        { val: String(data.assists), lbl: 'AST' },
        { val: data.avgRating > 0 ? data.avgRating.toFixed(2) : '-', lbl: 'RTG' },
        { val: `%${data.passAcc}`, lbl: 'PAS' },
        { val: `%${data.winRate}`, lbl: 'GAL' },
      ];

  const statsTop = bandY + 162;

  const spineGrad = ctx.createLinearGradient(0, statsTop, 0, statsTop + 268);
  spineGrad.addColorStop(0, 'rgba(255,255,255,0)');
  spineGrad.addColorStop(0.2, theme.accent);
  spineGrad.addColorStop(0.8, theme.accent);
  spineGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(W / 2 - 1.5, statsTop, 3, 268);

  statPairs.forEach((st, idx) => {
    const col = idx < 3 ? 0 : 1;
    const row = idx % 3;
    const valX = col === 0 ? W / 2 - 132 : W / 2 + 158;
    const lblX = col === 0 ? W / 2 - 114 : W / 2 + 176;
    const rowY = statsTop + 60 + row * 92;

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 54px ${fontStack}`;
    ctx.fillText(st.val, valX, rowY);

    ctx.textAlign = 'left';
    ctx.fillStyle = theme.accent;
    ctx.font = `800 30px ${fontStack}`;
    ctx.fillText(st.lbl, lblX, rowY - 4);
  });

  ctx.fillStyle = d1;
  ctx.fillRect(W / 2 - 74, py + sh - 102, 148, 2);

  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = `900 18px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText('TETALEAGUE.COM', W / 2, py + sh - 66);

  ctx.restore();

  ctx.save();
  traceEaShieldPath(ctx, px, py, sw, sh);
  const rimGrad = ctx.createLinearGradient(px, py, px + sw, py + sh);
  rimGrad.addColorStop(0, theme.accentLight);
  rimGrad.addColorStop(0.22, theme.accent);
  rimGrad.addColorStop(0.5, '#ffffff');
  rimGrad.addColorStop(0.78, theme.accent);
  rimGrad.addColorStop(1, theme.rimDark);
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 8;
  ctx.stroke();

  traceEaShieldPath(ctx, px + 14, py + 14, sw - 28, sh - 28);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export default function Season6ShareModals({ data }: { data: Season6PlayerShareData }) {
  const [isOpen, setIsOpen] = useState(false);
  const [variant, setVariant] = useState<CardVariant>('league');
  const [rendering, setRendering] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const fcCanvasRef = useRef<HTMLCanvasElement>(null);

  const drawCard = useCallback(async () => {
    if (!isOpen || !fcCanvasRef.current) return;
    setRendering(true);
    try {
      await renderFcCardToCanvas(fcCanvasRef.current, data, variant);
    } finally {
      setRendering(false);
    }
  }, [isOpen, data, variant]);

  useEffect(() => {
    drawCard();
  }, [drawCard]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const handleDownload = () => {
    if (!fcCanvasRef.current) return;
    const safeUser = data.username.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const suffix = variant === 'gold' ? 'altin-icon' : getLeaguePaletteKey(data.leagueLevel);
    downloadCanvasPng(fcCanvasRef.current, `teta-fc-kart-${safeUser}-${suffix}.png`);
  };

  const normalLabel = getNormalTabLabel(data.leagueLevel);
  const leagueAccent =
    data.leagueLevel === 2 ? '#ff0044' : data.leagueLevel === 1 ? '#00e5ff' : '#94a3b8';

  return (
    <>
      <div className="mt-4 pt-3.5 border-t border-white/5 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => {
            setVariant('league');
            setIsOpen(true);
          }}
          className="inline-flex items-center gap-2 text-[11px] font-[900] tracking-[0.16em] uppercase text-[#00e5ff] hover:text-white transition-colors cursor-pointer group"
        >
          <CreditCard className="w-4 h-4 transition-transform group-hover:-translate-y-0.5" />
          <span className="border-b border-[#00e5ff]/40 group-hover:border-white pb-0.5">
            {data.seasonLabel} FC KARTI
          </span>
        </button>
      </div>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-[#010409]/92 backdrop-blur-xl flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto"
            onClick={() => setIsOpen(false)}
          >
            <div
              className="w-full max-w-2xl flex items-center justify-between gap-4 mb-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="text-[10px] font-black tracking-[0.24em] text-[#00e5ff] uppercase">
                  TETA LEAGUE · {data.seasonLabel}
                </div>
                <h2 className="text-lg sm:text-xl font-[900] text-white uppercase tracking-tight">
                  OYUNCU KARTI
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Kapat"
                className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/15 text-gray-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className="flex items-center gap-7 mb-4 border-b border-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setVariant('league')}
                style={
                  variant === 'league'
                    ? { color: leagueAccent, borderColor: leagueAccent }
                    : undefined
                }
                className={`pb-2.5 text-[11px] font-black tracking-[0.18em] uppercase border-b-2 transition-colors cursor-pointer ${
                  variant === 'league'
                    ? ''
                    : 'text-gray-500 border-transparent hover:text-gray-200'
                }`}
              >
                {normalLabel}
              </button>
              <button
                type="button"
                onClick={() => setVariant('gold')}
                className={`pb-2.5 text-[11px] font-black tracking-[0.18em] uppercase border-b-2 transition-colors cursor-pointer ${
                  variant === 'gold'
                    ? 'text-amber-300 border-amber-300'
                    : 'text-gray-500 border-transparent hover:text-gray-200'
                }`}
              >
                ALTIN ICON
              </button>
            </div>

            <div
              className="relative flex items-center justify-center my-1"
              style={{ perspective: '1000px' }}
              onClick={(e) => e.stopPropagation()}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = (e.clientX - rect.left) / rect.width - 0.5;
                const ny = (e.clientY - rect.top) / rect.height - 0.5;
                setTilt({ rx: -ny * 12, ry: nx * 14 });
              }}
              onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
            >
              {rendering && (
                <div className="absolute inset-0 flex items-center justify-center z-10">
                  <Loader2 className="w-7 h-7 text-[#00e5ff] animate-spin" />
                </div>
              )}

              <canvas
                ref={fcCanvasRef}
                style={{
                  transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                  transition: 'transform 160ms ease-out',
                }}
                className="max-h-[64vh] w-auto object-contain drop-shadow-[0_28px_60px_rgba(0,0,0,0.85)]"
              />
            </div>

            <div
              className="mt-5 flex items-center gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={rendering}
                onClick={handleDownload}
                className="inline-flex items-center gap-2.5 px-7 py-3 bg-[#00e5ff] hover:bg-white text-black text-xs font-[900] uppercase tracking-[0.18em] rounded-lg transition-all shadow-[0_0_28px_rgba(0,229,255,0.3)] cursor-pointer disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                PNG İNDİR
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-3 text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                Kapat
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
