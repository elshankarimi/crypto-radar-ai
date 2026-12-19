const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type,x-device-token" }
});

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
const enc = (value) => new TextEncoder().encode(value);

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(enc(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(enc(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  })));
  const unsigned = header + "." + claims;
  const pem = serviceAccount.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", binary, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc(unsigned));
  const assertion = unsigned + "." + b64url(signature);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  if (!response.ok) throw new Error("Google OAuth token request failed: " + response.status);
  return (await response.json()).access_token;
}

async function sendPush(env, token, title, body) {
  const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON);
  const accessToken = await getAccessToken(sa);
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { authorization: "Bearer " + accessToken, "content-type": "application/json" },
    body: JSON.stringify({ message: { token, notification: { title, body }, android: { priority: "HIGH" } } })
  });
  if (!response.ok) throw new Error("FCM send failed: " + response.status + " " + (await response.text()).slice(0, 300));
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type,x-device-token" } });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "crypto-radar-alerts" });
    if (url.pathname === "/api/register" && request.method === "POST") {
      const { token } = await request.json();
      if (typeof token !== "string" || token.length < 100 || token.length > 4096) return json({ error: "invalid FCM token" }, 400);
      await env.RADAR_KV.put("device_token", token);
      return json({ ok: true });
    }
    if (url.pathname === "/api/sync" && request.method === "POST") {
      const storedToken = await env.RADAR_KV.get("device_token");
      if (!storedToken || request.headers.get("x-device-token") !== storedToken) return json({ error: "unauthorized device" }, 401);
      const payload = await request.json();
      if (!Array.isArray(payload.rules) || !Array.isArray(payload.watchlist)) return json({ error: "rules and watchlist arrays required" }, 400);
      const rules = payload.rules.filter(r => r && r.enabled && r.kind === "price" && typeof r.assetId === "string" && typeof r.value === "number" && (r.direction === "above" || r.direction === "below")).slice(0, 200);
      const symbols = payload.watchlist.filter(x => x && x.kind === "cex" && typeof x.id === "string" && /^[A-Z0-9]{5,20}$/.test(x.id)).map(x => x.id).slice(0, 200);
      await env.RADAR_KV.put("config", JSON.stringify({ rules, symbols, updatedAt: Date.now() }));
      return json({ ok: true, rules: rules.length, symbols: symbols.length });
    }
    if (url.pathname === "/api/market/quote" && request.method === "GET") {
      const symbol = (url.searchParams.get("symbol") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!/^[A-Z0-9]{2,15}$/.test(symbol)) return json({ error: "invalid symbol" }, 400);
      const cacheKey = "quote:" + symbol;
      const cached = await env.RADAR_KV.get(cacheKey);
      if (cached) return json(JSON.parse(cached));
      const requests = [];
      requests.push((async () => {
        const r = await fetch("https://api.binance.com/api/v3/ticker/24hr?symbol=" + symbol + "USDT");
        if (!r.ok) throw new Error("Binance " + r.status);
        const x = await r.json(); return { source: "Binance", price: Number(x.lastPrice), sourceTime: null, market: "CEX" };
      })());
      requests.push((async () => {
        const r = await fetch("https://api.kucoin.com/api/v1/market/allTickers");
        if (!r.ok) throw new Error("KuCoin " + r.status);
        const x = await r.json(); const row = (x.data?.ticker || []).find(v => v.symbol === symbol + "-USDT");
        if (!row) throw new Error("KuCoin pair missing");
        return { source: "KuCoin", price: Number(row.last), sourceTime: Number(x.data?.time) || null, market: "CEX" };
      })());
      requests.push((async () => {
        const r = await fetch("https://api.bybit.com/v5/market/tickers?category=spot&symbol=" + symbol + "USDT");
        if (!r.ok) throw new Error("Bybit " + r.status);
        const x = await r.json(); const row = x.result?.list?.[0]; if (!row) throw new Error("Bybit pair missing");
        return { source: "Bybit", price: Number(row.lastPrice), sourceTime: Number(x.time) || null, market: "CEX" };
      })());
      if (env.CG_API_KEY) requests.push((async () => {
        const r = await fetch("https://api.coingecko.com/api/v3/search?query=" + symbol, { headers: { "x-cg-pro-api-key": env.CG_API_KEY } });
        if (!r.ok) throw new Error("CoinGecko search " + r.status);
        const x = await r.json(); const coin = (x.coins || []).find(v => String(v.symbol).toUpperCase() === symbol);
        if (!coin) throw new Error("CoinGecko asset missing");
        const q = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=" + encodeURIComponent(coin.id) + "&vs_currencies=usd&include_last_updated_at=true", { headers: { "x-cg-pro-api-key": env.CG_API_KEY } });
        if (!q.ok) throw new Error("CoinGecko price " + q.status);
        const d = await q.json(); return { source: "CoinGecko", price: Number(d[coin.id]?.usd), sourceTime: Number(d[coin.id]?.last_updated_at) * 1000 || null, market: "aggregated" };
      })());
      if (env.CMC_API_KEY) requests.push((async () => {
        const r = await fetch("https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?symbol=" + symbol + "&convert=USD", { headers: { "X-CMC_PRO_API_KEY": env.CMC_API_KEY } });
        if (!r.ok) throw new Error("CoinMarketCap " + r.status);
        const x = await r.json(); const row = x.data?.[symbol]?.[0]; return { source: "CoinMarketCap", price: Number(row?.quote?.USD?.price), sourceTime: row?.quote?.USD?.last_updated ? Date.parse(row.quote.USD.last_updated) : null, market: "aggregated" };
      })());
      if (env.COINGLASS_API_KEY) requests.push((async () => {
        const r = await fetch("https://open-api-v4.coinglass.com/api/spot/pairs-markets?symbol=" + symbol, { headers: { "CG-API-KEY": env.COINGLASS_API_KEY } });
        if (!r.ok) throw new Error("CoinGlass " + r.status);
        const x = await r.json(); const row = (x.data || []).filter(v => String(v.symbol || "").endsWith("/USDT")).sort((a,b) => Number(b.volume_usd_24h || 0) - Number(a.volume_usd_24h || 0))[0];
        if (!row) throw new Error("CoinGlass spot pair missing");
        return { source: "CoinGlass", price: Number(row.current_price), sourceTime: row.updated_at ? Date.parse(row.updated_at) : null, market: "aggregated" };
      })());
      const settled = await Promise.allSettled(requests);
      const candidates = settled.filter(x => x.status === "fulfilled").map(x => ({ ...x.value, receivedAt: Date.now() })).filter(x => Number.isFinite(x.price) && x.price > 0);
      const rank = { Binance: 0, KuCoin: 1, Bybit: 2, CoinGecko: 3, CoinMarketCap: 4, CoinGlass: 5 };
      candidates.sort((a,b) => a.sourceTime && b.sourceTime ? b.sourceTime-a.sourceTime : a.sourceTime ? -1 : b.sourceTime ? 1 : rank[a.source]-rank[b.source]);
      const payload = { symbol, candidates, selected: candidates[0] || null, checkedAt: Date.now(), configured: { coinGecko: !!env.CG_API_KEY, coinMarketCap: !!env.CMC_API_KEY, coinGlass: !!env.COINGLASS_API_KEY } };
      if (candidates.length) await env.RADAR_KV.put(cacheKey, JSON.stringify(payload), { expirationTtl: 5 });
      return json(payload);
    }
    return json({ error: "not found" }, 404);
  },

  async scheduled(_event, env) {
    const [configRaw, deviceToken] = await Promise.all([env.RADAR_KV.get("config"), env.RADAR_KV.get("device_token")]);
    if (!configRaw || !deviceToken) return;
    const config = JSON.parse(configRaw);
    if (!config.rules?.length) return;
    const response = await fetch("https://api.binance.com/api/v3/ticker/price");
    if (!response.ok) throw new Error("Binance ticker request failed: " + response.status);
    const rows = await response.json();
    const prices = new Map(rows.map(row => [row.symbol, Number(row.price)]));
    const firedKey = "fired_state";
    const fired = JSON.parse((await env.RADAR_KV.get(firedKey)) || "{}");
    const now = Date.now();
    for (const rule of config.rules) {
      const price = prices.get(rule.assetId);
      if (!Number.isFinite(price)) continue;
      const hit = rule.direction === "above" ? price >= rule.value : price <= rule.value;
      if (!hit) { delete fired[rule.id]; continue; }
      if (now - (fired[rule.id] || 0) < 6 * 60 * 60 * 1000) continue;
      await sendPush(env, deviceToken, "Crypto Radar AI · هشدار قیمت", `${rule.symbol}: قیمت به ${price} دلار رسید (شرط: ${rule.direction === "above" ? "بالاتر از" : "پایین‌تر از"} ${rule.value})`);
      fired[rule.id] = now;
    }
    await env.RADAR_KV.put(firedKey, JSON.stringify(fired));
  }
};
