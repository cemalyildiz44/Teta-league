// Maintenance mode: while MAINTENANCE_MODE is "1" every request gets a 503 maintenance page (or JSON for /api), served
// from proxy.ts before anything touches the database. Turn it off by removing the variable (or setting it to "0")
// and redeploying. 503 with Retry-After tells search engines the outage is temporary, so rankings are kept.

export function isMaintenanceMode(): boolean {
  const value = (process.env.MAINTENANCE_MODE || '').trim().toLowerCase();
  return value === '1' || value === 'true';
}

const PAGE = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Bakımdayız | TETA League</title>
<style>
  *{box-sizing:border-box;margin:0}
  body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:radial-gradient(ellipse at 50% 20%,#08172e 0%,#040a18 55%,#02050e 100%);color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center}
  main{max-width:520px}
  img{display:block;width:84px;height:84px;object-fit:contain;margin:0 auto 28px}
  .tag{display:inline-block;padding:6px 16px;border-radius:999px;border:1px solid rgba(0,229,255,.35);background:rgba(0,229,255,.08);color:#00e5ff;font-size:11px;font-weight:800;letter-spacing:.28em;text-transform:uppercase;margin-bottom:22px}
  h1{font-size:clamp(30px,7vw,44px);font-weight:900;letter-spacing:.04em;text-transform:uppercase;line-height:1.1;margin-bottom:16px}
  p{color:#a0b0c0;font-size:16px;line-height:1.6;margin-bottom:12px}
  a{display:inline-block;margin-top:18px;padding:13px 26px;border-radius:10px;background:#00e5ff;color:#000;font-weight:900;font-size:13px;letter-spacing:.15em;text-transform:uppercase;text-decoration:none}
  a:hover{background:#fff}
</style>
</head>
<body>
<main>
  <img src="/logo-t.png" alt="TETA League">
  <div class="tag">Bakım</div>
  <h1>Kısa bir moladayız</h1>
  <p>TETA League&apos;de teknik bir bakım yapılıyor. Site kısa süre içinde yeniden açılacak.</p>
  <p>Güncel duyurular için Discord&apos;umuzu takip edebilirsin.</p>
  <a href="https://discord.gg/Cd9b4jpcAZ" rel="noopener noreferrer">Discord&apos;a katıl</a>
</main>
</body>
</html>`;

const COMMON_HEADERS = {
  'Retry-After': '3600',
  'Cache-Control': 'no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow',
};

export function maintenanceResponse(pathname: string): Response {
  if (pathname.startsWith('/api/')) {
    return Response.json({ maintenance: true, message: 'Site bakımda.' }, { status: 503, headers: COMMON_HEADERS });
  }
  return new Response(PAGE, {
    status: 503,
    headers: { ...COMMON_HEADERS, 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/**
 * Options for the cookie-free Supabase clients. In maintenance mode every query gets an empty successful answer, so
 * building or regenerating pages never depends on the database (the pages are hidden behind the maintenance page
 * anyway). Outside maintenance mode it returns nothing and the clients behave as usual.
 */
export function maintenanceClientOptions(): { global?: { fetch: typeof fetch } } {
  if (!isMaintenanceMode()) return {};
  const emptyFetch: typeof fetch = async () =>
    new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '*/0' } });
  return { global: { fetch: emptyFetch } };
}
