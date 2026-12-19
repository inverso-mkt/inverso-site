/* Medição própria e gerenciador de cookies do site da Inverso.
   Sem cookies e sem IP guardado. Cada aba recebe um código aleatório que some quando ela fecha.
   Sempre contados (anônimos): visitas (com origem), cliques em [data-wa] (WhatsApp, por botão) e em [data-ev].
   Só com o aceite: cliques, movimento do cursor (mapa de calor) e até onde a página foi lida.
   Com ?preview=1 (miniatura do painel) nada é medido e o <html> ganha a classe "preview".
   Reabrir as escolhas: qualquer elemento com data-gerenciar-cookies. */
(() => {
  'use strict';
  const PREVIEW = new URLSearchParams(location.search).has('preview');
  if (PREVIEW) document.documentElement.classList.add('preview');
  const CHAVE = 'inv-privacidade';
  const lerLS = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const gravaLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  /* ---------- medição ---------- */
  let sid;
  try { sid = sessionStorage.getItem('inv-sid') || Math.random().toString(36).slice(2, 12); sessionStorage.setItem('inv-sid', sid); }
  catch (e) { sid = Math.random().toString(36).slice(2, 12); }
  const dev = () => innerWidth < 700 ? 'm' : 'd';
  const consentiu = () => lerLS(CHAVE) === '1';
  let fila = [];
  const envia = () => {
    if (!fila.length || PREVIEW) return;
    const b = JSON.stringify(fila.splice(0, 80));
    try { if (!navigator.sendBeacon || !navigator.sendBeacon('/api/t', new Blob([b], { type: 'text/plain' }))) fetch('/api/t', { method: 'POST', body: b, keepalive: true }); } catch (e) {}
  };
  const ev = (t, o) => { if (PREVIEW) return; fila.push(Object.assign({ t, s: sid, d: dev() }, o || {})); if (t !== 'click' && t !== 'scroll' && t !== 'move') envia(); };

  if (!PREVIEW) {
    setInterval(envia, 8000);
    let origem = '';
    try { if (document.referrer) { const h = new URL(document.referrer).hostname.replace(/^www\./, ''); if (h !== location.hostname) origem = h; } } catch (e) {}
    const utm = new URLSearchParams(location.search).get('utm_source'); if (utm) origem = utm.slice(0, 40);
    ev('view', { l: location.pathname, r: origem });

    const CONHECIDOS = new Set(['mapa', 'ig', 'email', 'tel']);
    document.addEventListener('click', e => {
      const a = e.target.closest('[data-wa],[data-ev]');
      if (a) {
        if (a.dataset.wa != null) ev('wa', { l: a.dataset.wa || 'whatsapp' });
        else {
          const v = a.dataset.ev, href = a.getAttribute('href') || '';
          const t = CONHECIDOS.has(v) ? v : /^mailto:/i.test(href) ? 'email' : /^tel:/i.test(href) ? 'tel' : 'link';
          ev(t, { l: v });
        }
      }
      if (consentiu()) { const H = document.documentElement.scrollHeight, W = document.documentElement.clientWidth; ev('click', { x: +(e.pageX / W).toFixed(4), y: +(e.pageY / H).toFixed(4) }); }
    }, true);

    document.addEventListener('submit', e => { const f = e.target.closest && e.target.closest('form[name="contato"]'); if (f && f.checkValidity()) { ev('form', { l: f.dataset.origem || 'contato' }); envia(); } }, true);

    let movN = 0, movT = 0;
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || movN >= 400) return;
      const n = performance.now(); if (n - movT < 300) return; movT = n;
      if (!consentiu()) return; movN++;
      const H = document.documentElement.scrollHeight, W = document.documentElement.clientWidth;
      fila.push({ t: 'move', s: sid, d: dev(), x: +(e.pageX / W).toFixed(4), y: +(e.pageY / H).toFixed(4) });
      if (fila.length >= 60) envia();
    }, { passive: true });

    let maxRol = 0;
    addEventListener('scroll', () => { const H = document.documentElement.scrollHeight - innerHeight; if (H > 0) maxRol = Math.max(maxRol, +(scrollY / H).toFixed(3)); }, { passive: true });
    addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') return;
      if (consentiu() && maxRol > 0) fila.push({ t: 'scroll', s: sid, d: dev(), y: maxRol });
      envia();
    });
  }

  /* ---------- aviso e gerenciador de cookies ---------- */
  const css = document.createElement('style');
  css.textContent = `
.ck-aviso,.ck-modal{font-family:"Montserrat","Helvetica Neue",Arial,sans-serif;color:#fff;line-height:1.55}
.ck-aviso{position:fixed;left:1rem;bottom:1rem;z-index:90;width:min(26rem,calc(100vw - 2rem));background:#000;border:1px solid #fff;padding:1.1rem 1.2rem 1.2rem;font-size:.82rem}
.ck-aviso p{margin:0 0 .9rem;font-weight:300}.ck-aviso b{font-weight:700}
.ck-aviso a,.ck-modal a{color:#fff;text-underline-offset:.2em}
.ck-bts{display:flex;flex-wrap:wrap;gap:.5rem}
.ck-bt{font:600 .78rem/1 inherit;font-family:inherit;min-height:2.6rem;padding:0 1.05rem;border-radius:999px;border:1.5px solid #fff;background:transparent;color:#fff;cursor:pointer;transition:background-color .25s,color .25s}
.ck-bt:hover,.ck-bt.pri{background:#fff;color:#000}.ck-bt.pri:hover{background:transparent;color:#fff}
.ck-bt:focus-visible{outline:2px solid #fff;outline-offset:3px}
.ck-modal{position:fixed;inset:0;z-index:95;display:grid;place-items:center;padding:1rem}
.ck-aviso[hidden],.ck-modal[hidden],html.preview .ck-aviso,html.preview .ck-modal{display:none!important}
.ck-fundo{position:absolute;inset:0;background:rgba(0,0,0,.7)}
.ck-cartao{position:relative;width:min(34rem,100%);max-height:calc(100svh - 2rem);overflow:auto;background:#000;border:1px solid #fff;padding:1.6rem}
.ck-cartao h2{margin:0 0 .4rem;font-size:1.25rem;font-weight:800;letter-spacing:-.02em;padding-right:2rem}
.ck-cartao>p{margin:0 0 1.1rem;font-size:.85rem;font-weight:300;opacity:.85}
.ck-x{position:absolute;right:.8rem;top:.8rem;width:2.4rem;height:2.4rem;border:0;background:transparent;color:#fff;font-size:1.5rem;line-height:1;cursor:pointer}
.ck-item{display:grid;grid-template-columns:1fr auto;gap:1rem;align-items:center;padding:.95rem 0;border-top:1px solid rgba(255,255,255,.25)}
.ck-item b{display:block;font-size:.9rem;margin-bottom:.15rem}.ck-item p{margin:0;font-size:.78rem;font-weight:300;opacity:.8}
.ck-sw{position:relative;width:2.9rem;height:1.6rem}
.ck-sw input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;z-index:1}
.ck-sw i{position:absolute;inset:0;border:1.5px solid #fff;border-radius:999px;transition:background-color .25s}
.ck-sw i::after{content:"";position:absolute;left:.2rem;top:.2rem;width:1rem;height:1rem;border-radius:50%;background:#fff;transition:transform .25s,background-color .25s}
.ck-sw input:checked+i{background:#fff}.ck-sw input:checked+i::after{transform:translateX(1.3rem);background:#000}
.ck-sw input:focus-visible+i{outline:2px solid #fff;outline-offset:3px}.ck-sw.fixo{opacity:.5}.ck-sw.fixo input{cursor:not-allowed}
.ck-cartao .ck-bts{margin-top:1.1rem}
@media(max-width:520px){.ck-aviso{left:.6rem;right:.6rem;bottom:.6rem;width:auto}.ck-bt{flex:1 1 auto}}`;
  document.head.appendChild(css);

  const aviso = document.createElement('div');
  aviso.className = 'ck-aviso'; aviso.setAttribute('role', 'dialog'); aviso.setAttribute('aria-label', 'Aviso de privacidade'); aviso.hidden = true;
  aviso.innerHTML = '<p><b>Sua privacidade.</b> Este site não usa cookies de publicidade nem de rastreamento entre sites. Contamos visitas e cliques nos botões de forma anônima. Se você permitir, também registramos, sem identificar você, cliques, movimento do cursor e até onde a página foi lida, para melhorar o site. <a href="/privacidade/">Saiba mais</a>.</p>' +
    '<div class="ck-bts"><button type="button" class="ck-bt pri" data-ck="tudo">Permitir</button><button type="button" class="ck-bt" data-ck="nada">Só o essencial</button><button type="button" class="ck-bt" data-ck="abrir">Gerenciar</button></div>';

  const modal = document.createElement('div');
  modal.className = 'ck-modal'; modal.hidden = true; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'ck-t');
  modal.innerHTML = '<div class="ck-fundo" data-ck="fechar"></div><div class="ck-cartao"><button type="button" class="ck-x" data-ck="fechar" aria-label="Fechar">×</button>' +
    '<h2 id="ck-t">Gerenciar cookies e privacidade</h2><p>Este site não usa cookies de publicidade nem de rastreamento entre sites. Escolha o que pode ser usado além do essencial.</p>' +
    '<div class="ck-item"><div><b>Essencial</b><p>Guarda esta escolha no seu navegador e um código anônimo da visita, que some ao fechar a aba. Conta visitas e cliques nos botões, sem identificar você.</p></div><label class="ck-sw fixo"><input type="checkbox" checked disabled aria-label="Essencial, sempre ativo"><i></i></label></div>' +
    '<div class="ck-item"><div><b>Análise de uso</b><p>Registra, de forma anônima, cliques, movimento do cursor e até onde a página foi lida, para melhorar o site.</p></div><label class="ck-sw"><input type="checkbox" id="ck-uso" aria-label="Análise de uso"><i></i></label></div>' +
    '<div class="ck-bts"><button type="button" class="ck-bt pri" data-ck="salvar">Salvar escolhas</button><button type="button" class="ck-bt" data-ck="tudo">Permitir tudo</button><button type="button" class="ck-bt" data-ck="nada">Só o essencial</button></div></div>';

  let voltar = null;
  const abre = () => { modal.querySelector('#ck-uso').checked = consentiu(); aviso.hidden = true; voltar = document.activeElement; modal.hidden = false; modal.querySelector('.ck-x').focus(); };
  const fecha = () => { modal.hidden = true; if (voltar && voltar.focus) voltar.focus(); };
  const grava = v => { gravaLS(CHAVE, v ? '1' : '0'); aviso.hidden = true; fecha(); };
  const clique = e => {
    const b = e.target.closest('[data-ck]'); if (!b) return;
    const a = b.dataset.ck;
    if (a === 'abrir') abre(); else if (a === 'fechar') fecha();
    else if (a === 'salvar') grava(modal.querySelector('#ck-uso').checked);
    else grava(a === 'tudo');
  };
  const iniciar = () => {
    document.body.append(aviso, modal);
    aviso.addEventListener('click', clique); modal.addEventListener('click', clique);
    if (lerLS(CHAVE) === null && !PREVIEW) aviso.hidden = false;
    document.addEventListener('click', e => { if (e.target.closest('[data-gerenciar-cookies]')) { e.preventDefault(); abre(); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) fecha(); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
