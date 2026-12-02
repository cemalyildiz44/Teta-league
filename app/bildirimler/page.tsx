import { createClient } from '@/utils/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import NotificationsClient, { type NotificationItem } from './NotificationsClient';
import { getCachedUser } from '@/lib/fetchers';

export const metadata = {
  title: "Bildirimler | TETA League"
};

export default async function NotificationsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const user = await getCachedUser();

  if (!user) {
    redirect('/giris');
  }

  // Offers nobody answered for 7 days are cancelled here, so an expired offer shows as expired right away
  await supabase.rpc('expire_stale_team_offers');

  // Fetch all notifications for the user
  const { data: notifications } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);

  const list = notifications || [];

  // Offers (player side) and answers/expiries (captain side) point at a transfer; kicks and leaves point at the player.
  const transferIds = list
    .filter((n) => n.reference_type === 'TRANSFER' || n.reference_type === 'TRANSFER_EXPIRED')
    .map((n) => n.reference_id)
    .filter(Boolean);

  let transfersData: { id: string; status: string; player_id: string; to_team_id: string; teams: { name?: string } | { name?: string }[] | null }[] = [];
  if (transferIds.length > 0) {
    const { data: tr } = await supabase
      .from('transfers')
      .select('id, status, player_id, to_team_id, teams!transfers_to_team_id_fkey(name)')
      .in('id', transferIds);
    transfersData = (tr || []) as typeof transfersData;
  }

  const playerIds = new Set<string>();
  for (const t of transfersData) playerIds.add(t.player_id);
  for (const n of list) {
    if (n.reference_type === 'PLAYER' || n.reference_type === 'PLAYER_LEFT') playerIds.add(n.reference_id);
  }

  const people = new Map<string, { username: string; avatar_url: string | null }>();
  if (playerIds.size > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, username, avatar_url')
      .in('id', Array.from(playerIds));
    for (const p of profiles || []) people.set(p.id, { username: p.username, avatar_url: p.avatar_url });
  }

  const enrichedNotifications: NotificationItem[] = list.map((n) => {
    const transfer = transfersData.find((t) => t.id === n.reference_id);
    const teamRel = transfer?.teams;
    const teamName = (Array.isArray(teamRel) ? teamRel[0] : teamRel)?.name;
    const personId = transfer ? transfer.player_id : n.reference_id;
    // The player's own offer shows the team; everyone else sees the player involved
    const person = n.type === 'TRANSFER_OFFER' ? null : people.get(personId) || null;
    return {
      ...n,
      transfer: transfer ? { id: transfer.id, status: transfer.status, team_name: teamName } : null,
      person,
    };
  });

  return (
    <main className="min-h-screen bg-[#01060b] pt-8 pb-20">
      <div className="max-w-[800px] mx-auto px-4 lg:px-6">
        <h1 className="text-[28px] md:text-[32px] font-[900] text-white tracking-widest uppercase mb-8">BİLDİRİMLER</h1>
        <NotificationsClient notifications={enrichedNotifications} />
      </div>
    </main>
  );
}
