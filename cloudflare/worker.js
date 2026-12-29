// Worker do site Casa Ceci: serve os arquivos estáticos e a rota /api/ocupado,
// que junta os calendários (iCal) do Booking e do Airbnb e devolve as datas ocupadas.
// Os links dos calendários ficam no segredo ICAL_URLS (separados por vírgula), nunca no código.

const CACHE_SEGUNDOS = 900; // 15 min

function lerIcal(texto) {
  const linhas = texto.replace(/\r\n[ \t]/g, '').split(/\r?\n/);
  const eventos = [];
  let ev = null;
  for (const l of linhas) {
    if (l === 'BEGIN:VEVENT') ev = {};
    else if (l === 'END:VEVENT') { if (ev && ev.inicio && ev.fim) eventos.push(ev); ev = null; }
    else if (ev) {
      const m = l.match(/^(DTSTART|DTEND)[^:]*:(\d{4})(\d{2})(\d{2})/);
      if (m) ev[m[1] === 'DTSTART' ? 'inicio' : 'fim'] = `${m[2]}-${m[3]}-${m[4]}`;
    }
  }
  return eventos;
}

function juntar(periodos) {
  const ord = periodos.filter(p => p.fim > p.inicio).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const out = [];
  for (const p of ord) {
    const u = out[out.length - 1];
    if (u && p.inicio <= u.fim) { if (p.fim > u.fim) u.fim = p.fim; }
    else out.push({ ...p });
  }
  return out;
}

async function ocupado(env, ctx) {
  const cache = caches.default;
  const urls = (env.ICAL_URLS || '').split(',').map(s => s.trim()).filter(Boolean);
  const chave = new Request(`https://cache.casa-ceci/api/ocupado/v2/${urls.length}`);
  const salvo = await cache.match(chave);
  if (salvo) return salvo;

  const resultados = await Promise.allSettled(urls.map(u =>
    fetch(u, { headers: { 'User-Agent': 'CasaCeci-Calendario/1.0' } })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
  ));
  const hoje = new Date().toISOString().slice(0, 10);
  const todos = resultados.filter(r => r.status === 'fulfilled').flatMap(r => lerIcal(r.value));
  const corpo = {
    atualizado: new Date().toISOString(),
    fontes: urls.length,
    falhas: resultados.filter(r => r.status === 'rejected').length,
    ocupado: juntar(todos).filter(p => p.fim > hoje)
  };
  const resp = new Response(JSON.stringify(corpo), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_SEGUNDOS}`
    }
  });
  if (urls.length && !corpo.falhas) ctx.waitUntil(cache.put(chave, resp.clone()));
  return resp;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/ocupado') {
      try {
        // o cache de 15 min fica só no servidor; o navegador sempre pergunta de novo
        const r = await ocupado(env, ctx);
        return new Response(r.body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      }
      catch (e) { return new Response(JSON.stringify({ ocupado: [], erro: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
    }
    return env.ASSETS.fetch(request);
  }
};
