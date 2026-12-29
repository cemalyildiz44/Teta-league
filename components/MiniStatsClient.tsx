'use client';

import { useState } from 'react';
import Link from 'next/link';
import TeamLogo from '@/components/TeamLogo';

export interface MiniStatPlayer {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamLogo: string | null;
  matchesPlayed: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  ratingCount: number;
  rating: number;
  ratingFormatted: string;
}

export function MiniStatsClient({
  topScorers,
  topAssisters,
  cleanSheetPlayers,
  topRatedPlayers = [],
  minMatches = 10,
}: {
  topScorers: MiniStatPlayer[];
  topAssisters: MiniStatPlayer[];
  cleanSheetPlayers: MiniStatPlayer[];
  topRatedPlayers?: MiniStatPlayer[];
  minMatches?: number;
}) {
  const [activeTab, setActiveTab] = useState<'gol' | 'asist' | 'cleansheet' | 'rating'>('gol');

  const renderList = (
    players: MiniStatPlayer[],
    valueKey: 'goals' | 'assists' | 'cleanSheets' | 'ratingFormatted'
  ) => (
    <div key={activeTab} className="divide-y divide-white/5 tab-pane-enter">
      {players && players.length > 0 ? players.map((player, idx) => (
        <Link
          key={player.playerId}
          href={`/oyuncular/${encodeURIComponent(player.playerName)}`}
          prefetch={false}
          className="flex items-center justify-between p-4 hover:bg-[#00E5FF]/5 hover:shadow-[inset_4px_0_0_#00E5FF] transition-all duration-200 group"
        >
          <div className="flex items-center gap-4 min-w-0">
            <span className={`text-[24px] font-[900] w-8 text-center shrink-0 transition-transform duration-200 group-hover:scale-110 ${idx === 0 ? 'text-[#00e5ff]' : 'text-gray-600'}`}>
              {idx + 1}
            </span>
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo src={player.teamLogo} name={player.teamName} size="sm" className="shrink-0 group-hover:scale-[1.04] transition-transform duration-200" />
              <div className="min-w-0">
                <div className="text-[16px] font-[800] text-white tracking-wide group-hover:text-[#00e5ff] transition-colors truncate">{player.playerName}</div>
                <div className="data-label truncate">{player.teamName} · {player.matchesPlayed} MAÇ</div>
              </div>
            </div>
          </div>
          <div className="data-value text-[24px] text-[#00E5FF] shrink-0">
            {player[valueKey]}
          </div>
        </Link>
      )) : (
        <div className="empty-state !py-12"><span className="empty-state-title text-[18px]">Veri Yok</span></div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[28px] font-[800] tracking-wide text-white">MİNİ İSTATİSTİKLER</h2>
        <span className="text-[11px] font-[800] tracking-[0.18em] uppercase text-slate-500 shrink-0">
          {activeTab === 'cleansheet' ? `SADECE KALECİLER · MİN. ${minMatches} MAÇ` : `MİN. ${minMatches} MAÇ`}
        </span>
      </div>
      
      <div className="client-glass rounded-xl overflow-hidden">
        {/* Tabs */}
        <div className="flex border-b border-white/5">
          <button
            onClick={() => setActiveTab('gol')}
            className={`flex-1 py-3 text-[11px] sm:text-[13px] font-[800] tracking-widest uppercase transition-colors ${activeTab === 'gol' ? 'text-[#00e5ff] border-b-2 border-[#00E5FF] drop-shadow-[0_0_8px_rgba(0,229,255,0.4)]' : 'text-gray-500 hover:text-gray-300'}`}
          >
            GOL
          </button>
          <button
            onClick={() => setActiveTab('asist')}
            className={`flex-1 py-3 text-[11px] sm:text-[13px] font-[800] tracking-widest uppercase transition-colors ${activeTab === 'asist' ? 'text-[#00e5ff] border-b-2 border-[#00E5FF] drop-shadow-[0_0_8px_rgba(0,229,255,0.4)]' : 'text-gray-500 hover:text-gray-300'}`}
          >
            ASİST
          </button>
          <button
            onClick={() => setActiveTab('cleansheet')}
            className={`flex-1 py-3 text-[11px] sm:text-[13px] font-[800] tracking-widest uppercase transition-colors ${activeTab === 'cleansheet' ? 'text-[#00e5ff] border-b-2 border-[#00E5FF] drop-shadow-[0_0_8px_rgba(0,229,255,0.4)]' : 'text-gray-500 hover:text-gray-300'}`}
          >
            CLEAN SHEET
          </button>
          <button
            onClick={() => setActiveTab('rating')}
            className={`flex-1 py-3 text-[11px] sm:text-[13px] font-[800] tracking-widest uppercase transition-colors ${activeTab === 'rating' ? 'text-[#00e5ff] border-b-2 border-[#00E5FF] drop-shadow-[0_0_8px_rgba(0,229,255,0.4)]' : 'text-gray-500 hover:text-gray-300'}`}
          >
            ORT. REYTİNG
          </button>
        </div>

        {/* Content */}
        <div className="p-0">
          {activeTab === 'gol' && renderList(topScorers, 'goals')}
          {activeTab === 'asist' && renderList(topAssisters, 'assists')}
          {activeTab === 'cleansheet' && renderList(cleanSheetPlayers, 'cleanSheets')}
          {activeTab === 'rating' && renderList(topRatedPlayers, 'ratingFormatted')}
        </div>
      </div>
    </div>
  );
}
