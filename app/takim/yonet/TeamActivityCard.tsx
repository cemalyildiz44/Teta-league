import { TEAM_EVENT_LABELS, TEAM_EVENT_TONES, describeTeamEvent, type TeamEventRow } from '@/lib/team-events';

/** The team's latest transfer and roster events: who was invited, who joined, left or was removed. */
export function TeamActivityCard({ events, names }: { events: TeamEventRow[]; names: Map<string, string> }) {
  return (
    <div className="card-surface p-5 rounded-xl border border-white/5 space-y-4">
      <h3 className="text-sm font-black text-white tracking-widest">SON HAREKETLER</h3>
      {events.length === 0 ? (
        <p className="text-xs text-gray-600">Henüz kayıtlı bir hareket yok.</p>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => (
            <li key={e.id} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black tracking-widest uppercase ${TEAM_EVENT_TONES[e.event_type]}`}>
                  {TEAM_EVENT_LABELS[e.event_type]}
                </span>
                <span className="text-[10px] text-gray-600 shrink-0">
                  {new Date(e.created_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}{' '}
                  {new Date(e.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-xs text-gray-300 leading-snug">{describeTeamEvent(e, names)}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] text-gray-600 leading-relaxed">Bu kayıtlar sadece takım kaptanları ve yöneticiler tarafından görülebilir.</p>
    </div>
  );
}
