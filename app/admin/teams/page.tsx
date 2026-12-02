
import { createClient } from '@/utils/supabase/server';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { TeamsManager } from './TeamsManager';

export default async function AdminTeamsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  // Fetch teams, captains, memberships, league teams, and profiles concurrently
  const [
    { data: teams },
    { data: captains },
    { data: memberships },
    { data: leagueTeams },
    { data: profiles }
  ] = await Promise.all([
    supabase.from('teams').select('*').order('name'),
    supabase
      .from('user_roles')
      .select('team_id, user_id, profiles!user_roles_user_id_fkey(username, full_name, avatar_url)')
      .eq('role', 'CAPTAIN')
      .eq('is_active', true),
    supabase
      .from('team_memberships')
      .select('id, team_id, player_id, league_id, season_id, joined_at, left_at, profiles!team_memberships_player_id_fkey(username, full_name, avatar_url), league_teams(leagues(name, seasons(name)))')
      .order('joined_at', { ascending: false }),
    supabase
      .from('league_teams')
      .select('team_id, league_id, season_id, is_active, leagues(name, seasons(name))')
      .eq('is_active', true),
    supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url')
      .order('username')
  ]);

  return (
    <div className='max-w-6xl mx-auto'>
      <div className='flex items-center justify-between mb-8'>
        <div>
          <h1 className='text-2xl font-black text-white tracking-widest'>TAKIM YÖNETİM MERKEZİ</h1>
          <p className='text-sm text-zinc-400 mt-1'>Resmî TETA League takımlarını, kaptanları ve kadroları profesyonel şekilde yönetin</p>
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Link
            href='/admin/teams/hareketler'
            className='px-4 py-2.5 rounded-xl border border-[#00e5ff]/30 bg-[#00e5ff]/10 text-[#00e5ff] text-xs font-black tracking-widest hover:bg-[#00e5ff]/20 transition-colors'
          >
            TAKIM HAREKETLERİ
          </Link>
          <Link
            href='/admin/teams/degisim'
            className='px-4 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-black tracking-widest hover:bg-amber-500/20 transition-colors'
          >
            TAKIM DEĞİŞİMİ
          </Link>
        </div>
      </div>

      <TeamsManager
        initialTeams={teams || []}
        initialCaptains={captains || []}
        initialMemberships={memberships || []}
        initialLeagueTeams={leagueTeams || []}
        allProfiles={profiles || []}
      />
    </div>
  );
}

