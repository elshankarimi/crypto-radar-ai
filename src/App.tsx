import { useEffect, useMemo, useState } from "react";
import { Activity, Bell, BookmarkPlus, ChevronDown, CircleDot, RefreshCw, Search, ShieldCheck, TrendingDown, TrendingUp, Wifi } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";

type Ticker = { symbol: string; price: number; change: number; high: number; low: number; volume: number };
const WATCH = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "SUIUSDT", "BNBUSDT", "XRPUSDT"];
const fmt = (n: number) => n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n.toLocaleString("en-US", { maximumFractionDigits: 6 });

export default function App() {
  const [tickers, setTickers] = useState<Record<string, Ticker>>({});
  const [selected, setSelected] = useState("BTCUSDT");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const [history, setHistory] = useState<number[]>([]);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout>;
    let closed = false;
    const connect = () => {
      if (closed) return;
      setStatus("connecting");
      socket = new WebSocket("wss://stream.binance.com:9443/ws/!ticker@arr");
      socket.onopen = () => setStatus("live");
      socket.onmessage = (event) => {
        try {
          const rows = JSON.parse(event.data) as Array<{ s: string; c: string; P: string; h: string; l: string; q: string }>;
          const next: Record<string, Ticker> = {};
          for (const symbol of WATCH) {
            const row = rows.find((r) => r.s === symbol);
            if (row) next[symbol] = { symbol, price: Number(row.c), change: Number(row.P), high: Number(row.h), low: Number(row.l), volume: Number(row.q) };
          }
          setTickers((prev) => ({ ...prev, ...next }));
          if (next[selected]) setHistory((prev) => [...prev.slice(-35), next[selected].price]);
          setLastUpdate(new Date());
        } catch { /* Ignore malformed market frames. */ }
      };
      socket.onerror = () => setStatus("offline");
      socket.onclose = () => { setStatus("offline"); if (!closed) retry = setTimeout(connect, 3000); };
    };
    connect();
    return () => { closed = true; clearTimeout(retry); socket?.close(); };
  }, [selected]);

  const current = tickers[selected];
  const chartData = useMemo(() => history.map((price, i) => ({ i, price })), [history]);
  const filtered = WATCH.filter((s) => s.toLowerCase().includes(query.toLowerCase()));
  const signals = current ? [
    { name: "روند کوتاه‌مدت", value: current.change >= 0 ? "مثبت" : "منفی", detail: "بر اساس تغییر ۲۴ ساعته", positive: current.change >= 0 },
    { name: "محدوده نوسان", value: fmt(current.low) + " – " + fmt(current.high), detail: "کمینه و بیشینه ۲۴ ساعته", positive: true },
    { name: "قدرت سیگنال", value: "در انتظار تحلیل", detail: "تا زمان محاسبه اندیکاتورها", positive: false }
  ] : [];

  return <main className="shell">
    <header className="topbar">
      <div className="brand"><div className="brandIcon"><Activity size={21}/></div><div><b>Crypto Radar <em>AI</em></b><small>پایش هوشمند بازار رمزارزها</small></div></div>
      <div className="topActions"><span className={`connection ${status}`}><i/> {status === "live" ? "داده زنده" : status === "connecting" ? "در حال اتصال" : "قطع اتصال"}</span><button className="iconBtn" aria-label="اعلان‌ها"><Bell size={18}/></button></div>
    </header>
    <section className="intro"><div><span className="eyebrow">MARKET OVERVIEW</span><h1>رادار بازار</h1><p>قیمت‌ها را زنده دنبال کن؛ تصمیم نهایی با توست.</p></div><div className="updated"><Wifi size={15}/> {lastUpdate ? "آخرین بروزرسانی " + lastUpdate.toLocaleTimeString("fa-IR") : "در انتظار دریافت داده"}</div></section>
    <section className="marketGrid">
      {WATCH.slice(0,4).map((s) => { const t = tickers[s]; return <button key={s} onClick={() => setSelected(s)} className={`marketCard ${selected === s ? "active" : ""}`}><span>{s.replace("USDT","")} <small>/ USDT</small></span><strong>{t ? "$" + fmt(t.price) : "—"}</strong><b className={t?.change != null && t.change >= 0 ? "up" : "down"}>{t ? (t.change >= 0 ? "+" : "") + t.change.toFixed(2) + "%" : "در انتظار داده"}</b></button>; })}
    </section>
    <section className="contentGrid">
      <div className="panel chartPanel"><div className="panelHead"><div><span className="eyebrow">LIVE PRICE</span><h2>{selected.replace("USDT","")} <small>/ USDT</small></h2></div><span className="liveTag"><CircleDot size={12}/> LIVE</span></div>
        <div className="bigPrice">{current ? "$" + fmt(current.price) : "—"}</div><div className={current?.change != null && current.change >= 0 ? "change up" : "change down"}>{current ? (current.change >= 0 ? "+" : "") + current.change.toFixed(2) + "% در ۲۴ ساعت" : "اتصال به بازار بایننس..."}</div>
        <div className="chart">{chartData.length > 1 ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#38d6a5" stopOpacity={.3}/><stop offset="100%" stopColor="#38d6a5" stopOpacity={0}/></linearGradient></defs><XAxis dataKey="i" hide/><Tooltip formatter={(v) => ["$"+fmt(Number(v)), "قیمت"]}/><Area type="monotone" dataKey="price" stroke="#38d6a5" strokeWidth={2} fill="url(#fill)"/></AreaChart></ResponsiveContainer> : <div className="chartEmpty">نمودار با دریافت داده‌های زنده تکمیل می‌شود</div>}</div>
        <div className="stats"><div><small>بیشترین ۲۴ساعت</small><b>{current ? "$"+fmt(current.high) : "—"}</b></div><div><small>کمترین ۲۴ساعت</small><b>{current ? "$"+fmt(current.low) : "—"}</b></div><div><small>حجم ۲۴ساعت</small><b>{current ? "$"+fmt(current.volume) : "—"}</b></div></div>
      </div>
      <aside className="panel watchPanel"><div className="panelHead"><h2>لیست پایش</h2><BookmarkPlus size={18}/></div><label className="search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="جستجوی نماد..."/></label>{filtered.map(s=>{const t=tickers[s];return <button className={`watchRow ${selected===s?"chosen":""}`} key={s} onClick={()=>setSelected(s)}><span className="coin">{s.slice(0,1)}</span><span className="coinName"><b>{s.replace("USDT","")}</b><small>USDT</small></span><span className="coinPrice">{t?"$"+fmt(t.price):"—"}<small className={t?.change!=null&&t.change>=0?"up":"down"}>{t?(t.change>=0?"+":"")+t.change.toFixed(2)+"%":"—"}</small></span><ChevronDown size={14}/></button>})}</aside>
    </section>
    <section className="panel analysis"><div className="panelHead"><div><span className="eyebrow">AI MARKET INSIGHTS</span><h2>نمای کلی تحلیل</h2></div><span className="soon">نسخه اولیه</span></div><div className="insightGrid">{signals.map((s,i)=><div className="insight" key={i}><span>{s.name}</span><b className={s.positive?"up":""}>{s.value}</b><small>{s.detail}</small></div>)}</div><p className="disclaimer"><ShieldCheck size={15}/> این نسخه صرفاً داده بازار را نمایش می‌دهد؛ هنوز سیگنال معاملاتی یا پیش‌بینی هوش مصنوعی تولید نمی‌کند.</p></section>
    <footer><span>Crypto Radar AI · نسخه 0.1.0</span><span><RefreshCw size={13}/> منبع قیمت: Binance Public WebSocket</span></footer>
  </main>;
}