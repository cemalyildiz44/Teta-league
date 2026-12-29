import type { Metadata } from 'next';
import { getSeasonCommunitySnapshot } from '@/lib/community-data';
import DreamXIClient from './DreamXIClient';

export const revalidate = 900;

export const metadata: Metadata = {
  title: "Kendi Sezon 6 11'ini Kur (Rüya 11) | TETA League",
  description:
    "Gerçek TETA League oyuncularıyla kendi Sezon 6 en iyi 11'ini kur, dizilişini seç ve tek tıkla PNG olarak indirip paylaş.",
};

export default async function DreamXIPage() {
  const snapshot = await getSeasonCommunitySnapshot();

  return (
    <div className="min-h-screen bg-[#02060d] pt-8 pb-20">
      <div className="max-w-[1280px] mx-auto px-4 lg:px-6 page-enter">
        <DreamXIClient
          seasonLabel={snapshot?.seasonLabel || 'SEZON 6'}
          players={snapshot?.players || []}
          teams={snapshot?.teams || []}
        />
      </div>
    </div>
  );
}
