export interface SlotItem {
  id: string;
  username: string;
  status: string;
  quota_exempt: boolean;
  created_at: string;
}

const EXPIRY_DAYS = 7;

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

/** Which offers of the current transfer window use a slot and which do not (new players), so the count is easy to check. */
export function TransferSlotBreakdown({ items, total, used, isUnlimited }: { items: SlotItem[]; total: number; used: number; isUnlimited: boolean }) {
  const usingSlot = items.filter((i) => !i.quota_exempt);
  const exempt = items.filter((i) => i.quota_exempt);

  return (
    <div className="card-surface p-5 rounded-xl border border-white/5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black text-white tracking-widest">SLOT DÖKÜMÜ</h3>
        {!isUnlimited && (
          <span className="text-xs font-black font-mono text-[#00e5ff]">
            {used} / {total} kullanıldı
          </span>
        )}
      </div>

      {isUnlimited ? (
        <p className="text-xs text-gray-400 leading-relaxed">
          Şu an sınırsız transfer dönemi var, slot sayılmıyor. Dönem bitince aşağıdaki &quot;slot kullanan&quot; teklifler yeniden sayılır.
        </p>
      ) : (
        <p className="text-xs text-gray-500 leading-relaxed">
          Kabul edilen ve cevap bekleyen teklifler slot kullanır. Bekleyen teklif {EXPIRY_DAYS} gün içinde cevaplanmazsa otomatik iptal olur ve slot geri döner.
        </p>
      )}

      <div>
        <div className="text-[10px] font-bold text-gray-500 tracking-widest uppercase mb-2">Slot kullanan ({usingSlot.length})</div>
        {usingSlot.length === 0 ? (
          <div className="text-xs text-gray-600">Bu dönemde slot kullanan teklif yok.</div>
        ) : (
          <ul className="space-y-1.5">
            {usingSlot.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 text-xs">
                <span className="font-bold text-white truncate">@{i.username}</span>
                <span className="text-gray-500 shrink-0">
                  {i.status === 'PENDING_PLAYER' ? 'Cevap bekliyor' : 'Katıldı'} · {formatDate(i.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="text-[10px] font-bold text-emerald-400/80 tracking-widest uppercase mb-2">Slot yemeyen · yeni oyuncu ({exempt.length})</div>
        {exempt.length === 0 ? (
          <div className="text-xs text-gray-600">Daha önce hiçbir takımda oynamamış oyuncu aldığında burada görünür.</div>
        ) : (
          <ul className="space-y-1.5">
            {exempt.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 text-xs">
                <span className="font-bold text-white truncate">@{i.username}</span>
                <span className="text-gray-500 shrink-0">
                  {i.status === 'PENDING_PLAYER' ? 'Cevap bekliyor' : 'Katıldı'} · {formatDate(i.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
