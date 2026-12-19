// Medição própria (sem cookies) e API do painel /admin/ da Inverso.
// Banco: D1 (binding DB). A senha do painel fica no segredo ADMIN_PASSWORD, criado no painel da Cloudflare.
// Nenhum IP é guardado. Cada visita recebe um código aleatório que some quando a aba fecha.

const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
});
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
const sha = async t => b64u(await crypto.subtle.digest('SHA-256', enc.encode(t)));
const FUSO = 4 * 3600e3; // Campo Grande (UTC-4)
const hoje = (ts = Date.now()) => new Date(ts - FUSO).toISOString().slice(0, 10);

function safeEq(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
function sameSite(request, url) {
  const o = request.headers.get('Origin') || request.headers.get('Referer') || '';
  try { return new URL(o).host === url.host; } catch { return false; }
}

let pronto = false;
async function ensure(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, ts INTEGER, day TEXT, type TEXT, label TEXT, sid TEXT, dev TEXT, x REAL, y REAL, ref TEXT)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS ev_day ON events(day, type)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS fails (ip TEXT, ts INTEGER)`)
  ]);
  pronto = true;
}

// ---------- token do painel (HMAC derivado do segredo; trocar a senha invalida todos) ----------
const chave = env => crypto.subtle.importKey('raw', enc.encode('painel-inverso|' + env.ADMIN_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
async function emitir(env) {
  const p = b64u(enc.encode(JSON.stringify({ exp: Date.now() + 12 * 3600e3 })));
  return p + '.' + b64u(await crypto.subtle.sign('HMAC', await chave(env), enc.encode(p)));
}
async function autorizado(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const [p, s] = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/, '').split('.');
  if (!p || !s) return false;
  const esperado = b64u(await crypto.subtle.sign('HMAC', await chave(env), enc.encode(p)));
  if (!safeEq(s, esperado)) return false;
  try { return JSON.parse(fromB64u(p)).exp > Date.now(); } catch { return false; }
}

const TIPOS = new Set(['view', 'wa', 'mapa', 'ig', 'email', 'tel', 'link', 'form', 'click', 'scroll', 'move']);
async function rastrear(request, env, url) {
  if (!sameSite(request, url)) return json({ ok: false }, 403);
  if (/bot|crawl|spider|preview|lighthouse/i.test(request.headers.get('User-Agent') || '')) return json({ ok: true });
  let lista;
  try { lista = JSON.parse(await request.text()); } catch { return json({ ok: false }, 400); }
  if (!Array.isArray(lista)) return json({ ok: false }, 400);
  const agora = Date.now(), dia = hoje(agora);
  const st = env.DB.prepare('INSERT INTO events (ts, day, type, label, sid, dev, x, y, ref) VALUES (?,?,?,?,?,?,?,?,?)');
  const lotes = lista.slice(0, 80).filter(e => e && TIPOS.has(e.t)).map(e => st.bind(
    agora, dia, e.t, clean(e.l, 40), clean(e.s, 24), e.d === 'm' ? 'm' : 'd',
    e.x != null && Number.isFinite(+e.x) ? Math.min(1, Math.max(0, +e.x)) : null,
    e.y != null && Number.isFinite(+e.y) ? Math.min(1, Math.max(0, +e.y)) : null,
    clean(e.r, 60)
  ));
  if (lotes.length) { await ensure(env); await env.DB.batch(lotes); }
  return json({ ok: true });
}

async function login(request, env) {
  if (!env.ADMIN_PASSWORD) return json({ ok: false, erro: 'A senha do painel ainda não foi configurada na Cloudflare.' }, 503);
  await ensure(env);
  const ip = await sha((request.headers.get('CF-Connecting-IP') || '') + hoje());
  const { n } = await env.DB.prepare('SELECT COUNT(*) n FROM fails WHERE ip=? AND ts>?').bind(ip, Date.now() - 15 * 60e3).first();
  if (n >= 8) return json({ ok: false, erro: 'Muitas tentativas. Espere 15 minutos.' }, 429);
  const f = Object.fromEntries(await request.formData().catch(() => new FormData()));
  if (!safeEq(f.senha || '', env.ADMIN_PASSWORD)) {
    await env.DB.prepare('INSERT INTO fails (ip, ts) VALUES (?,?)').bind(ip, Date.now()).run();
    return json({ ok: false, erro: 'Senha incorreta.' }, 401);
  }
  return json({ ok: true, token: await emitir(env) });
}

async function stats(env, url) {
  await ensure(env);
  const dias = Math.min(365, Math.max(1, parseInt(url.searchParams.get('dias')) || 30));
  const desde = hoje(Date.now() - (dias - 1) * 86400e3);
  const desdePrev = hoje(Date.now() - (2 * dias - 1) * 86400e3);
  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b);
  const [tot, serie, porSecao, disp, origens, rolagem, horas, prev, funil, outros] = await env.DB.batch([
    q(`SELECT COUNT(DISTINCT CASE WHEN type='view' THEN sid END) visitas, SUM(type='view') paginas,
        SUM(type='wa') wa, SUM(type='form') leads, SUM(type='mapa') mapa, SUM(type='ig') ig, SUM(type='email') email,
        COUNT(DISTINCT CASE WHEN type='wa' THEN sid END) visitasWa
       FROM events WHERE day>=?`, desde),
    q(`SELECT day, COUNT(DISTINCT CASE WHEN type='view' THEN sid END) visitas, SUM(type='wa') wa, SUM(type='form') leads
       FROM events WHERE day>=? GROUP BY day ORDER BY day`, desde),
    q(`SELECT label, COUNT(*) n FROM events WHERE day>=? AND type='wa' GROUP BY label ORDER BY n DESC`, desde),
    q(`SELECT dev, COUNT(DISTINCT sid) n FROM events WHERE day>=? AND type='view' GROUP BY dev`, desde),
    q(`SELECT CASE WHEN ref='' THEN 'Direto' ELSE ref END origem, COUNT(*) n FROM events WHERE day>=? AND type='view' GROUP BY origem ORDER BY n DESC LIMIT 8`, desde),
    q(`SELECT SUM(m<.25) a, SUM(m>=.25 AND m<.5) b, SUM(m>=.5 AND m<.75) c, SUM(m>=.75) d
       FROM (SELECT sid, MAX(y) m FROM events WHERE day>=? AND type='scroll' GROUP BY sid)`, desde),
    q(`SELECT CAST(strftime('%w', ts/1000 - 14400, 'unixepoch') AS INTEGER) wd, CAST(strftime('%H', ts/1000 - 14400, 'unixepoch') AS INTEGER) h, COUNT(DISTINCT sid) n
       FROM events WHERE day>=? AND type='view' GROUP BY wd, h`, desde),
    q(`SELECT COUNT(DISTINCT CASE WHEN type='view' THEN sid END) visitas, SUM(type='wa') wa, SUM(type='form') leads,
        COUNT(DISTINCT CASE WHEN type='wa' THEN sid END) visitasWa
       FROM events WHERE day>=? AND day<?`, desdePrev, desde),
    q(`SELECT COUNT(DISTINCT CASE WHEN type='view' THEN sid END) visitas,
        COUNT(DISTINCT CASE WHEN type NOT IN ('view','move','scroll') THEN sid END) interagiram,
        COUNT(DISTINCT CASE WHEN type IN ('wa','form') THEN sid END) contato
       FROM events WHERE day>=?`, desde),
    q(`SELECT label, COUNT(*) n FROM events WHERE day>=? AND type IN ('link','email','tel','ig','mapa','form') GROUP BY label ORDER BY n DESC LIMIT 10`, desde)
  ]);
  return json({
    dias, desde, total: tot.results[0], serie: serie.results, porSecao: porSecao.results, dispositivos: disp.results,
    origens: origens.results, rolagem: rolagem.results[0], horas: horas.results, anterior: prev.results[0], funil: funil.results[0], outros: outros.results
  });
}

async function calor(env, url) {
  await ensure(env);
  const dias = Math.min(365, Math.max(1, parseInt(url.searchParams.get('dias')) || 30));
  const dev = url.searchParams.get('dev') === 'm' ? 'm' : 'd';
  const tipo = url.searchParams.get('tipo') === 'move' ? 'move' : 'click';
  const { results } = await env.DB.prepare(`SELECT x, y, ts FROM events WHERE type=? AND dev=? AND day>=? AND x IS NOT NULL ORDER BY id DESC LIMIT 30000`)
    .bind(tipo, dev, hoje(Date.now() - (dias - 1) * 86400e3)).all();
  return json(results.reverse().map(r => [r.x, r.y, r.ts]));
}

// Devolve uma Response quando a rota é da medição ou do painel; senão, null.
export async function medicao(request, env, url) {
  const p = url.pathname;
  if (!p.startsWith('/api/t') && !p.startsWith('/api/admin/')) return null;
  if (!env.DB) return json({ ok: false, erro: 'Banco D1 ainda não ligado ao Worker.' }, 503);
  try {
    if (p === '/api/t' && request.method === 'POST') return await rastrear(request, env, url);
    if (p === '/api/admin/login' && request.method === 'POST') return await login(request, env);
    if (p.startsWith('/api/admin/')) {
      if (!(await autorizado(request, env))) return json({ ok: false, erro: 'Acesso negado.' }, 401);
      if (p === '/api/admin/stats') return await stats(env, url);
      if (p === '/api/admin/calor') return await calor(env, url);
    }
    return json({ ok: false }, 404);
  } catch (e) {
    console.error('medicao', String(e));
    return json({ ok: false, erro: 'Erro interno.' }, 500);
  }
}
