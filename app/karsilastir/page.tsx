import type { Metadata } from 'next';
import { getSeasonCommunitySnapshot } from '@/lib/community-data';
import CompareClient from './CompareClient';

export const revalidate = 900;

export const metadata: Metadata = {
  title: 'Oyuncu & Takım Karşılaştır (VS) | TETA League',
  description:
    'TETA League oyuncularını ve takımlarını Sezon 6 reytingi, gol, asist, pas isabeti, galibiyet oranı ve piyasa değeriyle yan yana karşılaştır.',
};

export default async function ComparePage() {
  const snapshot = await getSeasonCommunitySnapshot();

  return (
    <div className="min-h-screen bg-[#02060d] pt-8 pb-20">
      <div className="max-w-[1280px] mx-auto px-4 lg:px-6 page-enter">
        <CompareClient
          seasonLabel={snapshot?.seasonLabel || 'SEZON 6'}
          players={snapshot?.players || []}
          teams={snapshot?.teams || []}
        />
      </div>
    </div>
  );
}
