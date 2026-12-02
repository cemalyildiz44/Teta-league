// The transfer functions in the database raise some errors in English. Captains and players see them as they are,
// so this turns the known ones into a clear Turkish sentence. Unknown messages are kept after a short prefix.

const RULES: { test: (m: string) => boolean; text: (m: string) => string }[] = [
  { test: (m) => m.includes('Transfer window is closed'), text: () => 'Transfer dönemi kapalı; bu işlem yalnızca transfer dönemi açıkken yapılabilir.' },
  {
    test: (m) => m.includes('Cannot kick. Team roster would fall below minimum'),
    text: (m) => `Oyuncu çıkarılamadı: kadro, minimum oyuncu sayısının (${m.match(/\((\d+)\)/)?.[1] ?? '?'}) altına düşer.`,
  },
  {
    test: (m) => m.includes('Cannot leave. Team roster would fall below minimum'),
    text: (m) => `Takımdan ayrılamazsın: kadro, minimum oyuncu sayısının (${m.match(/\((\d+)\)/)?.[1] ?? '?'}) altına düşer.`,
  },
  { test: (m) => m.includes('Captains cannot be kicked'), text: () => 'Kaptanlar takımdan çıkarılamaz. Bir yönetici ile iletişime geç.' },
  { test: (m) => m.includes('Captains cannot leave the team directly'), text: () => 'Kaptanlar takımdan doğrudan ayrılamaz. Bir yönetici ile iletişime geç.' },
  { test: (m) => m.includes('Only the team captain or an admin can kick'), text: () => 'Oyuncuyu yalnızca takım kaptanı ya da bir yönetici çıkarabilir.' },
  { test: (m) => m.includes('You cannot kick yourself'), text: () => 'Kendini çıkaramazsın; ayrılmak için "Takımdan ayrıl" seçeneğini kullan.' },
  { test: (m) => m.includes('Target player does not have an active membership'), text: () => 'Bu oyuncu artık bu takımda değil.' },
  { test: (m) => m.includes('Active membership not found'), text: () => 'Bu sezon için aktif bir takım üyeliğin bulunamadı.' },
  { test: (m) => m.includes('Transfer is no longer valid'), text: () => 'Bu teklif artık geçerli değil: yanıtlanmış, iptal edilmiş ya da süresi dolmuş olabilir.' },
  { test: (m) => m.includes('Target roster max reached'), text: () => 'Hedef takımın kadrosu dolu.' },
  { test: (m) => m.includes('You are already in this team'), text: () => 'Zaten bu takımdasın.' },
  { test: (m) => m.includes('Target team is not active in this season'), text: () => 'Hedef takım bu sezon ligde aktif değil.' },
  { test: (m) => m.includes('Only the sender (Captain) or ADMIN can cancel'), text: () => 'Bu teklifi iptal etme yetkin yok.' },
  { test: (m) => m.includes('Not your transfer') || m.includes('Unauthorized'), text: () => 'Bu işlem için yetkin yok.' },
];

/** Turkish text for a known transfer error, otherwise `fallbackPrefix: original message`. */
export function transferErrorMessage(message: string | undefined | null, fallbackPrefix: string): string {
  const raw = message || '';
  const rule = RULES.find((r) => r.test(raw));
  if (rule) return rule.text(raw);
  return raw ? `${fallbackPrefix}: ${raw}` : fallbackPrefix;
}
