import { useState, useEffect, useRef, useCallback } from "react";

// ─── CONFIG ────────────────────────────────────────────────────────────────
const STARTING_BANKROLL  = 1000;
const MAX_POSITION_USDC  = 20;
const SCAN_INTERVAL_MS   = 25000;   // scan for new markets every 25s
const PRICE_REFRESH_MS   = 15000;   // refresh prices every 15s
const TAKE_PROFIT_PCT    = 0.60;    // sell when price up +60% from entry
const STOP_LOSS_PCT      = 0.40;    // sell when price down -40% from entry
const MAX_OPEN_POSITIONS = 10;
const MIN_VALID_PRICE    = 0.001;   // never treat anything below 0.1¢ as a real price
const GAMMA_API          = "/gamma-api";

// Strategy thresholds
const NEAR_ZERO_MAX_PRICE = 0.15;
const NEAR_ZERO_MIN_PRICE = 0.003;
const MM_SPREAD_MIN       = 0.01;
const THIN_LIQ_MAX_VOLUME = 50000;
const THIN_LIQ_KEYWORDS   = [
  "esport","valorant","league of legends","dota","rocket league",
  "weather","rain","temperature","sol price","eth price",
  "btc price","xrp price","fifa","cricket","formula 1","nascar"
];

// ─── STYLES ───────────────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#04080f;--surface:#070d1a;--border:#0f2040;--border2:#162d52;
  --text:#c8dff5;--dim:#4a6a8a;--green:#00e5a0;--green2:#00b87a;
  --red:#ff4d6a;--yellow:#ffd166;--blue:#38b6ff;--purple:#a78bfa;
  --font:'IBM Plex Mono',monospace;
}
body{background:var(--bg);color:var(--text);font-family:var(--font);font-size:13px;min-height:100vh;overflow-x:hidden}
body::before{content:'';position:fixed;inset:0;background:repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,0,0,.06) 2px,rgba(0,0,0,.06) 4px);pointer-events:none;z-index:9999}
.root{display:grid;grid-template-rows:54px 1fr;height:100vh}

/* TOPBAR */
.topbar{display:flex;align-items:center;gap:12px;padding:0 20px;border-bottom:1px solid var(--border2);background:var(--surface);z-index:10}
.logo{font-size:14px;font-weight:700;color:#fff;letter-spacing:.05em}
.logo span{color:var(--green)}
.badge{font-size:9px;padding:2px 8px;border-radius:2px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
.badge.paper{background:#0f2a1a;color:var(--green);border:1px solid var(--green2)}
.badge.live{background:#0a1f0a;color:var(--green);animation:blink 1.2s step-end infinite}
.badge.idle{background:#1a1a0a;color:var(--yellow)}
@keyframes blink{50%{opacity:.3}}
.spacer{flex:1}
.ctrl-btn{padding:5px 13px;border-radius:3px;font-family:var(--font);font-size:11px;font-weight:600;letter-spacing:.08em;cursor:pointer;border:1px solid;transition:all .15s}
.ctrl-btn.start{border-color:var(--green2);color:var(--green);background:transparent}
.ctrl-btn.start:hover{background:#0f2a1a}
.ctrl-btn.pause{border-color:var(--yellow);color:var(--yellow);background:transparent}
.ctrl-btn.pause:hover{background:#1a1a0a}
.ctrl-btn.reset{border-color:var(--border2);color:var(--dim);background:transparent}
.ctrl-btn.reset:hover{color:var(--red);border-color:var(--red)}
.top-stat{display:flex;flex-direction:column;align-items:flex-end}
.top-stat-label{font-size:9px;color:var(--dim);letter-spacing:.06em;text-transform:uppercase}
.top-stat-val{font-size:13px;font-weight:700}
.divider{width:1px;height:28px;background:var(--border2)}

/* LAYOUT */
.main{display:grid;grid-template-columns:230px 1fr 340px;height:calc(100vh - 54px);overflow:hidden}

/* SIDEBAR */
.sidebar{border-right:1px solid var(--border2);padding:14px;overflow-y:auto;background:var(--surface)}
.sidebar-section{margin-bottom:18px}
.s-title{font-size:9px;letter-spacing:.18em;text-transform:uppercase;color:var(--dim);margin-bottom:8px;padding-bottom:5px;border-bottom:1px solid var(--border)}
.stat-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:7px}
.stat-label{font-size:11px;color:var(--dim)}
.stat-val{font-size:12px;font-weight:600;color:var(--text)}
.stat-val.green{color:var(--green)}.stat-val.red{color:var(--red)}.stat-val.yellow{color:var(--yellow)}.stat-val.blue{color:var(--blue)}
.hint-box{background:var(--bg);border:1px solid var(--border);border-left:3px solid var(--green);border-radius:0 4px 4px 0;padding:10px 12px;font-size:10px;color:var(--dim);line-height:1.75}
.hint-box .hl{color:var(--text);font-weight:600}

/* CENTER */
.center{display:flex;flex-direction:column;overflow:hidden}
.chart-area{height:140px;padding:12px 16px 6px;border-bottom:1px solid var(--border2);flex-shrink:0}
.chart-title{font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);margin-bottom:4px;display:flex;justify-content:space-between}
svg.chart{width:100%;height:95px}

/* TABS */
.tabs{display:flex;border-bottom:1px solid var(--border2);background:var(--surface);flex-shrink:0}
.tab{padding:9px 16px;font-size:11px;font-weight:600;letter-spacing:.05em;cursor:pointer;color:var(--dim);border-bottom:2px solid transparent;transition:all .15s;white-space:nowrap}
.tab.active{color:var(--green);border-bottom-color:var(--green)}
.tab-badge{background:var(--border2);color:var(--text);border-radius:10px;padding:1px 6px;font-size:9px;margin-left:5px}
.tab-badge.red{background:#3a0a0a;color:var(--red)}.tab-badge.green{background:#0a2a1a;color:var(--green)}

/* TABLE */
.scroll-area{flex:1;overflow-y:auto}
.tbl-header{display:grid;gap:6px;padding:8px 14px;border-bottom:1px solid var(--border2);font-size:9px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);position:sticky;top:0;background:var(--bg);z-index:2}
.cols-open  {grid-template-columns:2.2fr 52px 58px 58px 52px 58px 68px}
.cols-closed{grid-template-columns:2.2fr 52px 58px 58px 68px 90px}
.cols-scan  {grid-template-columns:2fr 60px 55px 60px 90px 65px}
.pos-row{display:grid;gap:6px;padding:10px 14px;border-bottom:1px solid var(--border);align-items:start}
.pos-row:hover{background:rgba(255,255,255,.015)}
.flash-green{animation:flashg .9s ease}
.flash-red{animation:flashr .9s ease}
@keyframes flashg{0%{background:rgba(0,229,160,.15)}100%{background:transparent}}
@keyframes flashr{0%{background:rgba(255,77,106,.15)}100%{background:transparent}}
.mkt-title{font-size:11px;color:var(--text);line-height:1.4;word-break:break-word}
.mkt-sub{font-size:9px;color:var(--dim);margin-top:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.cell{font-size:11px;font-weight:600;text-align:right;padding-top:2px}
.cell.ctr{text-align:center}.cell.dim{color:var(--dim);font-weight:400}
.side-tag{display:inline-block;font-size:9px;padding:2px 6px;border-radius:2px;font-weight:700}
.side-tag.yes{background:#0a2a1a;color:var(--green);border:1px solid #1a4a2a}
.side-tag.no{background:#2a0a0a;color:var(--red);border:1px solid #4a1a1a}
.strat-tag{display:inline-block;font-size:9px;padding:1px 5px;border-radius:2px;font-weight:600}
.strat-tag.mm{background:#0a1a2e;color:var(--blue);border:1px solid #1a3a5e}
.strat-tag.nz{background:#1a0a1a;color:var(--purple);border:1px solid #3a1a5e}
.strat-tag.tl{background:#0a1a0a;color:var(--green);border:1px solid #1a3a1a}
.pnl-cell{font-size:12px;font-weight:700;text-align:right;padding-top:2px}
.pnl-cell.pos{color:var(--green)}.pnl-cell.neg{color:var(--red)}.pnl-cell.zero{color:var(--dim)}
.result-tag{display:inline-block;font-size:9px;padding:2px 7px;border-radius:2px;font-weight:700}
.result-tag.tp{background:#0a2a10;color:var(--green);border:1px solid #1a4a20}
.result-tag.sl{background:#2a0a0a;color:var(--red);border:1px solid #4a1a1a}
.result-tag.manual{background:#1a1a0a;color:var(--yellow);border:1px solid #3a3a1a}
.result-tag.win{background:#0a2a1a;color:var(--green)}
.result-tag.loss{background:#2a0a0a;color:var(--red)}
.close-btn{font-size:9px;padding:2px 7px;border-radius:2px;border:1px solid var(--border2);color:var(--dim);background:transparent;cursor:pointer;font-family:var(--font);margin-top:4px;display:block}
.close-btn:hover{border-color:var(--yellow);color:var(--yellow)}
.progress-track{height:3px;background:var(--border);border-radius:2px;overflow:hidden;margin-top:5px}
.progress-fill{height:100%;border-radius:2px;transition:width .5s}
.price-status{font-size:9px;margin-top:2px}

/* LOG */
.log-panel{border-left:1px solid var(--border2);background:var(--surface);display:flex;flex-direction:column;overflow:hidden}
.log-header{padding:10px 14px;border-bottom:1px solid var(--border2);font-size:9px;letter-spacing:.15em;text-transform:uppercase;color:var(--dim);display:flex;justify-content:space-between;align-items:center}
.log-cnt{background:var(--border2);color:var(--text);border-radius:10px;padding:1px 7px;font-size:9px}
.log-body{flex:1;overflow-y:auto;padding:6px}
.log-entry{padding:8px 10px;margin-bottom:4px;border-radius:3px;border-left:3px solid;font-size:11px;line-height:1.6}
.log-entry.buy {border-color:#00b87a;background:rgba(0,229,160,.04)}
.log-entry.sell{border-color:#ffd166;background:rgba(255,209,102,.05)}
.log-entry.tp  {border-color:#00e5a0;background:rgba(0,229,160,.09)}
.log-entry.sl  {border-color:#ff4d6a;background:rgba(255,77,106,.07)}
.log-entry.win {border-color:#00e5a0;background:rgba(0,229,160,.09)}
.log-entry.loss{border-color:#ff4d6a;background:rgba(255,77,106,.07)}
.log-entry.scan{border-color:var(--border2);color:var(--dim)}
.log-entry.info{border-color:var(--blue);background:rgba(56,182,255,.04)}
.log-entry.warn{border-color:var(--yellow);background:rgba(255,209,102,.04)}
.log-time{color:var(--dim);font-size:9px;margin-bottom:3px}
.log-question{font-size:11px;font-weight:600;color:var(--text);margin-bottom:4px;line-height:1.45;word-break:break-word}
.log-detail{font-size:10px;line-height:1.7}
.log-detail .g{color:var(--green)}.log-detail .r{color:var(--red)}.log-detail .y{color:var(--yellow)}
.log-detail .b{color:var(--blue)}.log-detail .p{color:var(--purple)}.log-detail .w{color:#fff;font-weight:700}
.log-detail .dim{color:var(--dim)}

::-webkit-scrollbar{width:4px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:var(--border2);border-radius:2px}
.loading-overlay{position:fixed;inset:0;background:var(--bg);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;z-index:1000}
.loading-bar{width:180px;height:2px;background:var(--border2);border-radius:2px;overflow:hidden}
.loading-fill{height:100%;background:var(--green);animation:lp 1.8s ease-in-out infinite}
@keyframes lp{0%{width:0%;margin-left:0}50%{width:55%;margin-left:22%}100%{width:0%;margin-left:100%}}
.empty{padding:40px;text-align:center;color:var(--dim);font-size:11px}
`;

// ─── HELPERS ──────────────────────────────────────────────────────────────
const fmt    = (n,p="$") => { if(n==null)return"—"; const a=Math.abs(n),s=n<0?"-":""; return a>=1000?s+p+(a/1000).toFixed(2)+"K":s+p+a.toFixed(2); };
const fmtPct = n => (n>=0?"+":"")+(n*100).toFixed(2)+"%";
const ts     = () => new Date().toLocaleTimeString("en-US",{hour12:false});
const uid    = () => Math.random().toString(36).slice(2,9).toUpperCase();
const ago    = t => { const s=Math.floor((Date.now()-t)/1000); if(s<60)return s+"s ago"; if(s<3600)return Math.floor(s/60)+"m ago"; return Math.floor(s/3600)+"h ago"; };

// ── Parse outcomePrices JSON string safely ──
function parsePrices(m) {
  try {
    const arr = JSON.parse(m.outcomePrices||"[]");
    const yes = parseFloat(arr[0]);
    const no  = parseFloat(arr[1]);
    // Only return if both are valid real prices
    if (isNaN(yes)||isNaN(no)||yes<=0||no<=0) return null;
    return { yes, no };
  } catch { return null; }
}

function detectStrategies(m) {
  const prices = parsePrices(m);
  if (!prices) return [];
  const {yes,no} = prices;
  const strats=[], title=(m.question||m.title||"").toLowerCase();
  const vol=parseFloat(m.volume24hr||m.volume24Hr||m.volumeNum||0);
  const liq=parseFloat(m.liquidityNum||0);
  const spread=parseFloat(m.spread||0);
  if((yes>NEAR_ZERO_MIN_PRICE&&yes<=NEAR_ZERO_MAX_PRICE)||(no>NEAR_ZERO_MIN_PRICE&&no<=NEAR_ZERO_MAX_PRICE)) strats.push("nz");
  if(spread>=MM_SPREAD_MIN&&liq>200) strats.push("mm");
  if((vol>0&&vol<THIN_LIQ_MAX_VOLUME)||THIN_LIQ_KEYWORDS.some(k=>title.includes(k))) strats.push("tl");
  return strats;
}

const sLabel = s => s==="mm"?"Market-Make":s==="nz"?"Near-Zero":"Thin-Liq";
const sColor = s => s==="mm"?"b":s==="nz"?"p":"g";

// ─── CHART ────────────────────────────────────────────────────────────────
function PnlChart({ history }) {
  if (history.length < 2) return (
    <svg className="chart" viewBox="0 0 600 95">
      <text x="300" y="52" textAnchor="middle" fill="#4a6a8a" fontSize="11" fontFamily="IBM Plex Mono">awaiting first closed trade...</text>
    </svg>
  );
  const vals=history.map(h=>h.v),minV=Math.min(...vals),maxV=Math.max(...vals),range=maxV-minV||1;
  const W=600,H=95,pad=8;
  const pts=vals.map((v,i)=>({x:pad+(i/(vals.length-1))*(W-pad*2),y:H-pad-((v-minV)/range)*(H-pad*2)}));
  const pathD=pts.map((p,i)=>`${i===0?"M":"L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaD=pathD+` L${pts[pts.length-1].x},${H} L${pts[0].x},${H} Z`;
  const isPos=vals[vals.length-1]>=vals[0],col=isPos?"#00e5a0":"#ff4d6a";
  const baseY=Math.min(Math.max(H-pad-((STARTING_BANKROLL-minV)/range)*(H-pad*2),pad),H-pad);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={col} stopOpacity="0.28"/>
        <stop offset="100%" stopColor={col} stopOpacity="0"/>
      </linearGradient></defs>
      <path d={areaD} fill="url(#cg)"/>
      <path d={pathD} fill="none" stroke={col} strokeWidth="1.5"/>
      <line x1={pad} y1={baseY} x2={W-pad} y2={baseY} stroke="#0f2040" strokeWidth="1" strokeDasharray="3,3"/>
      <circle cx={pts[pts.length-1].x} cy={pts[pts.length-1].y} r="3" fill={col}/>
    </svg>
  );
}

// ─── APP ──────────────────────────────────────────────────────────────────
export default function App() {
  const [loading,setLoading]         = useState(true);
  const [running,setRunning]         = useState(false);
  const [tab,setTab]                 = useState("open");
  const [scanned,setScanned]         = useState([]);
  const [openPos,setOpen]            = useState([]);
  const [closedPos,setClosed]        = useState([]);
  const [log,setLog]                 = useState([]);
  const [bankroll,setBankroll]       = useState(STARTING_BANKROLL);
  const [pnlHistory,setPnlHistory]   = useState([{t:Date.now(),v:STARTING_BANKROLL}]);
  const [scanCount,setScanCount]     = useState(0);
  const [flashMap,setFlashMap]       = useState({});

  const bankrollRef = useRef(STARTING_BANKROLL);
  const openRef     = useRef([]);
  const runningRef  = useRef(false);
  const scanTimer   = useRef(null);
  const priceTimer  = useRef(null);
  const closingRef  = useRef(new Set()); // prevent double-close race condition

  bankrollRef.current = bankroll;
  openRef.current     = openPos;
  runningRef.current  = running;

  const addLog = useCallback((type, question, detail) => {
    setLog(prev => [{id:uid(),type,question,detail,time:ts()},...prev].slice(0,300));
  },[]);

  const flash = (id, type) => {
    setFlashMap(p=>({...p,[id]:type}));
    setTimeout(()=>setFlashMap(p=>{const n={...p};delete n[id];return n;}),900);
  };

  // ── Fetch all active markets ──
  const fetchMarkets = useCallback(async () => {
    try {
      const r    = await fetch(`${GAMMA_API}/markets?active=true&closed=false&limit=200`);
      const data = await r.json();
      const raw  = Array.isArray(data) ? data : (data.markets||[]);
      return raw.filter(m => parsePrices(m) !== null);
    } catch(e) {
      addLog("warn","Fetch error",e.message);
      return [];
    }
  }, [addLog]);

  // ── Fetch LIVE price for a specific market using its slug ──
  // We re-fetch the market by its slug (more reliable than conditionId query)
  // and parse outcomePrices freshly — same field format as the bulk fetch.
  const fetchLivePrice = useCallback(async (pos) => {
    try {
      // Primary: fetch by slug
      let market = null;

      if (pos.slug) {
        const r    = await fetch(`${GAMMA_API}/markets?slug=${encodeURIComponent(pos.slug)}`);
        const data = await r.json();
        const raw  = Array.isArray(data) ? data : (data.markets||[]);
        if (raw.length > 0) market = raw[0];
      }

      // Fallback: fetch by conditionId
      if (!market && pos.conditionId) {
        const r    = await fetch(`${GAMMA_API}/markets?conditionId=${encodeURIComponent(pos.conditionId)}`);
        const data = await r.json();
        const raw  = Array.isArray(data) ? data : (data.markets||[]);
        if (raw.length > 0) market = raw[0];
      }

      if (!market) return null;

      const prices = parsePrices(market);
      if (!prices) return null;

      // !! CRITICAL: both prices must be above minimum threshold !!
      // If yes or no comes back as 0, it's a bad/stale API response — skip it
      if (prices.yes < MIN_VALID_PRICE || prices.no < MIN_VALID_PRICE) {
        return null; // don't act on bad data
      }

      return {
        yes:      prices.yes,
        no:       prices.no,
        closed:   market.closed   || false,
        resolved: market.resolved || false,
      };
    } catch { return null; }
  }, []);

  // ── Close a position ──
  const closePos = useCallback((pos, exitPrice, reason) => {
    // Guard: never close on invalid price
    if (!exitPrice || exitPrice < MIN_VALID_PRICE) return;
    // Guard: prevent double-close
    if (closingRef.current.has(pos.id)) return;
    closingRef.current.add(pos.id);

    const finalPnl = (exitPrice - pos.entryPrice) * pos.shares;
    const won      = finalPnl >= 0;
    const pnlPct   = (exitPrice - pos.entryPrice) / pos.entryPrice;

    setOpen(prev => prev.filter(p => p.id !== pos.id));
    openRef.current = openRef.current.filter(p => p.id !== pos.id);
    setClosed(prev => [{...pos, exitPrice, finalPnl, won, closedAt:Date.now(), reason}, ...prev]);

    // Return invested capital + PnL
    setBankroll(br => {
      const next = br + pos.usdcSize + finalPnl;
      bankrollRef.current = next;
      setPnlHistory(ph => [...ph,{t:Date.now(),v:next}].slice(-400));
      return next;
    });

    const reasonLabel = {
      tp:            `🎯 TAKE PROFIT hit (+${(TAKE_PROFIT_PCT*100).toFixed(0)}%)`,
      sl:            `🛑 STOP LOSS hit (-${(STOP_LOSS_PCT*100).toFixed(0)}%)`,
      manual:        `📤 MANUALLY CLOSED`,
      resolved_win:  `✅ MARKET RESOLVED — WIN`,
      resolved_loss: `❌ MARKET RESOLVED — LOSS`,
    }[reason] || "CLOSED";

    const logType = reason==="tp"?"tp":reason==="sl"?"sl":reason==="resolved_win"?"win":reason==="resolved_loss"?"loss":"sell";

    addLog(logType, pos.title,
      `<span class="w">${reasonLabel}</span>\n` +
      `Strategy: <span class="${sColor(pos.strategy)}">${sLabel(pos.strategy)}</span> | Side: <span class="w">${pos.side}</span>\n` +
      `Entry: <span class="y">${(pos.entryPrice*100).toFixed(3)}¢</span>  →  Exit: <span class="${won?"g":"r"}">${(exitPrice*100).toFixed(3)}¢</span>\n` +
      `Shares: ${pos.shares.toFixed(1)} | Cost: ${fmt(pos.usdcSize)}\n` +
      `Price Change: <span class="${won?"g":"r"}">${fmtPct(pnlPct)}</span>  |  PnL: <span class="${won?"g":"r"}">${won?"+":""}${fmt(finalPnl)}</span>`
    );
    flash(pos.id, won?"green":"red");

    // Clean up after a moment
    setTimeout(() => closingRef.current.delete(pos.id), 3000);
  }, [addLog]);

  // ── Refresh live prices for all open positions ──
  const refreshPrices = useCallback(async () => {
    const positions = [...openRef.current];
    if (!positions.length) return;

    for (const pos of positions) {
      // Skip if already being closed
      if (closingRef.current.has(pos.id)) continue;

      const latest = await fetchLivePrice(pos);

      // !! If price fetch failed or returned invalid data, SKIP — do not close !!
      if (!latest) {
        addLog("warn", pos.title, `<span class="dim">⚠ Price fetch returned invalid data — skipping this refresh cycle</span>`);
        continue;
      }

      const currentPrice = pos.side === "YES" ? latest.yes : latest.no;

      // Double-check: skip if current price is suspiciously zero or invalid
      if (currentPrice < MIN_VALID_PRICE) {
        addLog("warn", pos.title, `<span class="dim">⚠ API returned price ${(currentPrice*100).toFixed(3)}¢ — too low to be real, skipping</span>`);
        continue;
      }

      const pnlPct        = (currentPrice - pos.entryPrice) / pos.entryPrice;
      const unrealizedPnl = (currentPrice - pos.entryPrice) * pos.shares;

      // ── TAKE PROFIT: price rose >= +60% ──
      if (pnlPct >= TAKE_PROFIT_PCT) {
        closePos(pos, currentPrice, "tp");
        continue;
      }

      // ── STOP LOSS: price fell >= -40% ──
      if (pnlPct <= -STOP_LOSS_PCT) {
        closePos(pos, currentPrice, "sl");
        continue;
      }

      // ── Market resolved ──
      if (latest.closed || latest.resolved) {
        closePos(pos, currentPrice, currentPrice >= 0.9 ? "resolved_win" : "resolved_loss");
        continue;
      }

      // ── Update live price in state ──
      setOpen(prev => prev.map(p =>
        p.id === pos.id
          ? {...p, currentPrice, unrealizedPnl, pnlPct, lastUpdated: Date.now()}
          : p
      ));
    }
  }, [fetchLivePrice, closePos, addLog]);

  // ── Enter a new position ──
  const enterPosition = useCallback((market, strategy) => {
    const prices = parsePrices(market);
    if (!prices) return;
    const {yes,no} = prices;

    let side, entryPrice;
    if (strategy === "nz") {
      if (yes <= NEAR_ZERO_MAX_PRICE && yes > NEAR_ZERO_MIN_PRICE) { side="YES"; entryPrice=yes; }
      else { side="NO"; entryPrice=no; }
    } else if (strategy === "mm") {
      side="YES"; entryPrice=yes;
    } else {
      if (yes < no) { side="YES"; entryPrice=yes; }
      else           { side="NO";  entryPrice=no;  }
    }

    // Final safety: don't enter if entry price is invalid
    if (!entryPrice || entryPrice < MIN_VALID_PRICE) return;

    const usdcSize = Math.min(MAX_POSITION_USDC, bankrollRef.current * 0.02);
    if (usdcSize < 0.5) { addLog("warn","Insufficient balance","Bankroll too low to open new position"); return; }

    const shares = usdcSize / entryPrice;

    const pos = {
      id:           uid(),
      conditionId:  market.conditionId,
      slug:         market.slug || null,
      title:        market.question || market.title || "Unknown Market",
      strategy,
      side,
      entryPrice,
      currentPrice: entryPrice,
      shares,
      usdcSize,
      unrealizedPnl: 0,
      pnlPct:        0,
      enteredAt:    Date.now(),
      lastUpdated:  Date.now(),
    };

    setOpen(prev => [pos,...prev]);
    openRef.current = [pos,...openRef.current];
    setBankroll(br => { const n=br-usdcSize; bankrollRef.current=n; return n; });

    addLog("buy", pos.title,
      `Strategy: <span class="${sColor(strategy)}">${sLabel(strategy)}</span> | Side: <span class="w">${side}</span>\n` +
      `Entry Price: <span class="y">${(entryPrice*100).toFixed(3)}¢</span>  |  Shares: ${shares.toFixed(1)}  |  Cost: <span class="g">${fmt(usdcSize)}</span>\n` +
      `Take Profit target: <span class="g">+${(TAKE_PROFIT_PCT*100).toFixed(0)}%</span>  →  <span class="g">${(entryPrice*(1+TAKE_PROFIT_PCT)*100).toFixed(3)}¢</span>\n` +
      `Stop Loss target:   <span class="r">-${(STOP_LOSS_PCT*100).toFixed(0)}%</span>  →  <span class="r">${(entryPrice*(1-STOP_LOSS_PCT)*100).toFixed(3)}¢</span>`
    );
    flash(pos.id, "green");
  }, [addLog]);

  // ── Scan for new markets ──
  const runScan = useCallback(async () => {
    const all = await fetchMarkets();
    setScanCount(c => c+1);

    const candidates = all
      .map(m => ({...m, strategies: detectStrategies(m)}))
      .filter(m => m.strategies.length > 0);

    setScanned(candidates.slice(0,80));
    if (!runningRef.current || !candidates.length) return;

    if (openRef.current.length >= MAX_OPEN_POSITIONS) {
            const alreadyLogged = log.some(e => e.question === "Max positions reached");
            if (!alreadyLogged) {
                  addLog("scan", "Max positions reached", `${MAX_OPEN_POSITIONS} open — waiting for TP/SL to trigger before opening more`);
            }
  return;
}

    const openConditions = new Set(openRef.current.map(p => p.conditionId));
    const fresh = candidates.filter(m => !openConditions.has(m.conditionId));
    const slots = MAX_OPEN_POSITIONS - openRef.current.length;
    const picks = fresh.sort(()=>Math.random()-0.5).slice(0, Math.min(2, slots));

    picks.forEach(m => enterPosition(m, m.strategies[0]));

    addLog("scan","Scan complete",
      `${candidates.length} candidates found | ${picks.length} positions opened | ${openRef.current.length} total open`
    );
  }, [fetchMarkets, addLog, enterPosition]);

  // ── Init ──
  useEffect(() => {
    (async () => {
      addLog("info","planktonXD Paper Bot","Connecting to live Polymarket API...");
      const all = await fetchMarkets();
      const candidates = all.map(m=>({...m,strategies:detectStrategies(m)})).filter(m=>m.strategies.length>0);
      setScanned(candidates.slice(0,80));
      setLoading(false);
      addLog("info","Ready to trade",
        `${candidates.length} candidate markets loaded\n` +
        `<span class="g">Take Profit: +${(TAKE_PROFIT_PCT*100).toFixed(0)}%</span>  |  <span class="r">Stop Loss: -${(STOP_LOSS_PCT*100).toFixed(0)}%</span>\n` +
        `Prices refresh every ${PRICE_REFRESH_MS/1000}s from live API\n` +
        `Press <span class="g">▶ START</span> to begin`
      );
    })();
  }, []);

  // ── Bot scan loop ──
  useEffect(() => {
    if (running) {
      runScan();
      scanTimer.current = setInterval(runScan, SCAN_INTERVAL_MS);
    } else {
      clearInterval(scanTimer.current);
    }
    return () => clearInterval(scanTimer.current);
  }, [running]);

  // ── Price refresh loop — always active ──
  useEffect(() => {
    priceTimer.current = setInterval(refreshPrices, PRICE_REFRESH_MS);
    return () => clearInterval(priceTimer.current);
  }, [refreshPrices]);

  // ── Reset ──
  const handleReset = () => {
    setRunning(false);
    setOpen([]); openRef.current=[];
    setClosed([]); setLog([]);
    setScanCount(0);
    setBankroll(STARTING_BANKROLL);
    bankrollRef.current=STARTING_BANKROLL;
    setPnlHistory([{t:Date.now(),v:STARTING_BANKROLL}]);
    closingRef.current.clear();
    addLog("info","Bot reset",`Bankroll restored to ${fmt(STARTING_BANKROLL)}`);
  };

  // ── Derived stats ──
  const totalUnrealized = openPos.reduce((s,p)=>s+(p.unrealizedPnl||0),0);
  const totalRealized   = closedPos.reduce((s,p)=>s+(p.finalPnl||0),0);
  const wins  = closedPos.filter(p=>p.won).length;
  const losses= closedPos.filter(p=>!p.won).length;
  const winRate=(wins+losses)?wins/(wins+losses):0;
  const tpHits=closedPos.filter(p=>p.reason==="tp").length;
  const slHits=closedPos.filter(p=>p.reason==="sl").length;

  if (loading) return (
    <>
      <style>{CSS}</style>
      <div className="loading-overlay">
        <div style={{fontFamily:"IBM Plex Mono",fontSize:13,color:"#00e5a0",letterSpacing:".1em"}}>PLANKTONXD BOT</div>
        <div className="loading-bar"><div className="loading-fill"/></div>
        <div style={{fontSize:10,color:"#4a6a8a",letterSpacing:".08em"}}>connecting to live polymarket api...</div>
      </div>
    </>
  );

  return (
    <>
      <style>{CSS}</style>
      <div className="root">

        {/* TOPBAR */}
        <div className="topbar">
          <div className="logo">PLANKTON<span>XD</span></div>
          <div className="badge paper">PAPER</div>
          <div className={`badge ${running?"live":"idle"}`}>{running?"● SCANNING":"⏸ IDLE"}</div>
          <div className="spacer"/>
          <div className="top-stat">
            <div className="top-stat-label">Unrealized</div>
            <div className="top-stat-val" style={{color:totalUnrealized>=0?"var(--blue)":"var(--red)"}}>
              {totalUnrealized>=0?"+":""}{fmt(totalUnrealized)}
            </div>
          </div>
          <div className="divider"/>
          <div className="top-stat">
            <div className="top-stat-label">Realized</div>
            <div className="top-stat-val" style={{color:totalRealized>=0?"var(--green)":"var(--red)"}}>
              {totalRealized>=0?"+":""}{fmt(totalRealized)}
            </div>
          </div>
          <div className="divider"/>
          <div className="top-stat">
            <div className="top-stat-label">Cash</div>
            <div className="top-stat-val" style={{color:"var(--text)"}}>{fmt(bankroll)}</div>
          </div>
          <button className={`ctrl-btn ${running?"pause":"start"}`}
            onClick={()=>{const n=!running;setRunning(n);addLog("info",n?"Bot started":"Bot paused",n?"Scanning markets & tracking live prices...":"Open positions still tracked in real-time");}}>
            {running?"⏸ PAUSE":"▶ START"}
          </button>
          <button className="ctrl-btn reset" onClick={handleReset}>↺ RESET</button>
        </div>

        <div className="main">

          {/* SIDEBAR */}
          <div className="sidebar">
            <div className="sidebar-section">
              <div className="s-title">Portfolio</div>
              {[
                ["Cash Available",  fmt(bankroll),                                         bankroll>=STARTING_BANKROLL?"green":"red"],
                ["Unrealized PnL", (totalUnrealized>=0?"+":"")+fmt(totalUnrealized),       totalUnrealized>=0?"blue":"red"],
                ["Realized PnL",   (totalRealized>=0?"+":"")+fmt(totalRealized),           totalRealized>=0?"green":"red"],
                ["Open Positions",  openPos.length,                                        "blue"],
                ["Closed",          closedPos.length,                                      ""],
                ["Wins / Losses",  `${wins} / ${losses}`,                                  ""],
                ["Win Rate",       (winRate*100).toFixed(1)+"%",                           "yellow"],
                ["Take Profits 🎯", tpHits,                                                "green"],
                ["Stop Losses 🛑",  slHits,                                                "red"],
                ["Scans Done",      scanCount,                                             ""],
              ].map(([l,v,c])=>(
                <div className="stat-row" key={l}>
                  <span className="stat-label">{l}</span>
                  <span className={`stat-val ${c}`}>{v}</span>
                </div>
              ))}
            </div>

            <div className="sidebar-section">
              <div className="s-title">Exit Rules (Live Prices)</div>
              <div className="hint-box">
                <div>🎯 <span className="hl">Take Profit</span><br/>
                  Auto-sell when real price rises <span style={{color:"var(--green)"}}>+{(TAKE_PROFIT_PCT*100).toFixed(0)}%</span> from entry
                </div>
                <div style={{marginTop:8}}>🛑 <span className="hl">Stop Loss</span><br/>
                  Auto-sell when real price falls <span style={{color:"var(--red)"}}>-{(STOP_LOSS_PCT*100).toFixed(0)}%</span> from entry
                </div>
                <div style={{marginTop:8}}>⚠️ <span className="hl">Bad data guard</span><br/>
                  If API returns 0¢ or invalid price, trade is <span style={{color:"var(--yellow)"}}>skipped</span> — never force-closed
                </div>
                <div style={{marginTop:8}}>📤 <span className="hl">Manual</span><br/>Hit CLOSE button anytime</div>
              </div>
            </div>

            <div className="sidebar-section">
              <div className="s-title">Config</div>
              {[
                ["Starting $",    fmt(STARTING_BANKROLL)],
                ["Max / trade",   fmt(MAX_POSITION_USDC)],
                ["Max positions", MAX_OPEN_POSITIONS],
                ["Scan every",    SCAN_INTERVAL_MS/1000+"s"],
                ["Price refresh", PRICE_REFRESH_MS/1000+"s"],
                ["Min valid ¢",   (MIN_VALID_PRICE*100).toFixed(1)+"¢"],
                ["NZ max",        "≤"+(NEAR_ZERO_MAX_PRICE*100)+"¢"],
              ].map(([l,v])=>(
                <div className="stat-row" key={l}>
                  <span className="stat-label">{l}</span>
                  <span className="stat-val">{v}</span>
                </div>
              ))}
            </div>
          </div>

          {/* CENTER */}
          <div className="center">
            <div className="chart-area">
              <div className="chart-title">
                <span>REALIZED BANKROLL</span>
                <span style={{color:"var(--dim)",fontSize:9}}>updates on each TP / SL / close</span>
              </div>
              <PnlChart history={pnlHistory}/>
            </div>

            <div className="tabs">
              <div className={`tab ${tab==="open"?"active":""}`} onClick={()=>setTab("open")}>
                Open <span className={`tab-badge ${openPos.length>0?"red":""}`}>{openPos.length}</span>
              </div>
              <div className={`tab ${tab==="closed"?"active":""}`} onClick={()=>setTab("closed")}>
                Closed <span className={`tab-badge ${closedPos.length>0?"green":""}`}>{closedPos.length}</span>
              </div>
              <div className={`tab ${tab==="scan"?"active":""}`} onClick={()=>setTab("scan")}>
                Live Scan <span className="tab-badge">{scanned.length}</span>
              </div>
            </div>

            {/* OPEN POSITIONS */}
            {tab==="open" && (
              <div className="scroll-area">
                <div className="tbl-header cols-open">
                  <span>Market</span>
                  <span style={{textAlign:"center"}}>Side</span>
                  <span style={{textAlign:"right"}}>Entry</span>
                  <span style={{textAlign:"right"}}>Live</span>
                  <span style={{textAlign:"right"}}>Shares</span>
                  <span style={{textAlign:"right"}}>Cost</span>
                  <span style={{textAlign:"right"}}>Unreal. PnL</span>
                </div>
                {openPos.length===0 && <div className="empty">No open positions — press ▶ START</div>}
                {openPos.map(pos => {
                  const pp = pos.pnlPct||0;
                  const isUp = pp>=0;
                  const barPct = isUp
                    ? Math.min((pp/TAKE_PROFIT_PCT)*100,100)
                    : Math.min((Math.abs(pp)/STOP_LOSS_PCT)*100,100);
                  return (
                    <div key={pos.id} className={`pos-row cols-open ${flashMap[pos.id]?"flash-"+flashMap[pos.id]:""}`}>
                      <div>
                        <div className="mkt-title">{pos.title}</div>
                        <div className="mkt-sub">
                          <span className={`strat-tag ${pos.strategy}`}>{sLabel(pos.strategy)}</span>
                          <span>{ago(pos.enteredAt)}</span>
                        </div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{width:`${barPct.toFixed(0)}%`,background:isUp?"var(--green)":"var(--red)"}}/>
                        </div>
                        <div className="price-status" style={{color:"var(--dim)"}}>
                          {isUp
                            ? <span style={{color:"var(--green)"}}>{fmtPct(pp)} → TP at +{(TAKE_PROFIT_PCT*100).toFixed(0)}%</span>
                            : <span style={{color:"var(--red)"}}>{fmtPct(pp)} → SL at -{(STOP_LOSS_PCT*100).toFixed(0)}%</span>
                          }
                        </div>
                      </div>
                      <div className="cell ctr">
                        <span className={`side-tag ${pos.side.toLowerCase()}`}>{pos.side}</span>
                      </div>
                      <div className="cell" style={{color:"var(--yellow)"}}>{(pos.entryPrice*100).toFixed(3)}¢</div>
                      <div className="cell" style={{color:pos.currentPrice>pos.entryPrice?"var(--green)":pos.currentPrice<pos.entryPrice?"var(--red)":"var(--text)"}}>
                        {(pos.currentPrice*100).toFixed(3)}¢
                      </div>
                      <div className="cell dim">{pos.shares.toFixed(0)}</div>
                      <div className="cell dim">{fmt(pos.usdcSize)}</div>
                      <div>
                        <div className={`pnl-cell ${pos.unrealizedPnl>0?"pos":pos.unrealizedPnl<0?"neg":"zero"}`}>
                          {pos.unrealizedPnl>=0?"+":""}{fmt(pos.unrealizedPnl)}
                        </div>
                        <button className="close-btn" onClick={()=>closePos(pos,pos.currentPrice,"manual")}>
                          CLOSE
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* CLOSED POSITIONS */}
            {tab==="closed" && (
              <div className="scroll-area">
                <div className="tbl-header cols-closed">
                  <span>Market</span>
                  <span style={{textAlign:"center"}}>Side</span>
                  <span style={{textAlign:"right"}}>Entry</span>
                  <span style={{textAlign:"right"}}>Exit</span>
                  <span style={{textAlign:"right"}}>PnL</span>
                  <span style={{textAlign:"center"}}>Result</span>
                </div>
                {closedPos.length===0 && <div className="empty">No closed positions yet.</div>}
                {closedPos.map(pos => {
                  const pnlPct=(pos.exitPrice-pos.entryPrice)/pos.entryPrice;
                  const tag={tp:"🎯 TP",sl:"🛑 SL",manual:"📤 MANUAL",resolved_win:"✅ RESOLVED",resolved_loss:"❌ RESOLVED"}[pos.reason]||pos.reason;
                  return (
                    <div key={pos.id} className="pos-row cols-closed">
                      <div>
                        <div className="mkt-title">{pos.title}</div>
                        <div className="mkt-sub">
                          <span className={`strat-tag ${pos.strategy}`}>{sLabel(pos.strategy)}</span>
                          <span>{ago(pos.closedAt)}</span>
                        </div>
                      </div>
                      <div className="cell ctr">
                        <span className={`side-tag ${pos.side.toLowerCase()}`}>{pos.side}</span>
                      </div>
                      <div className="cell" style={{color:"var(--yellow)"}}>{(pos.entryPrice*100).toFixed(3)}¢</div>
                      <div className="cell" style={{color:pos.exitPrice>pos.entryPrice?"var(--green)":"var(--red)"}}>
                        {(pos.exitPrice*100).toFixed(3)}¢
                      </div>
                      <div>
                        <div className={`pnl-cell ${pos.finalPnl>=0?"pos":"neg"}`}>
                          {pos.finalPnl>=0?"+":""}{fmt(pos.finalPnl)}
                        </div>
                        <div style={{fontSize:9,color:"var(--dim)"}}>{fmtPct(pnlPct)}</div>
                      </div>
                      <div className="cell ctr">
                        <span className={`result-tag ${pos.reason==="tp"?"tp":pos.reason==="sl"?"sl":pos.reason==="manual"?"manual":pos.won?"win":"loss"}`}>
                          {tag}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* LIVE SCAN */}
            {tab==="scan" && (
              <div className="scroll-area">
                <div className="tbl-header cols-scan">
                  <span>Market</span>
                  <span style={{textAlign:"right"}}>YES</span>
                  <span style={{textAlign:"right"}}>NO</span>
                  <span style={{textAlign:"right"}}>Spread</span>
                  <span style={{textAlign:"center"}}>Strategy</span>
                  <span style={{textAlign:"right"}}>Vol 24h</span>
                </div>
                {scanned.length===0 && <div className="empty">No candidates yet.</div>}
                {scanned.map(m => {
                  const prices=parsePrices(m);
                  if(!prices) return null;
                  const {yes,no}=prices;
                  const vol=parseFloat(m.volume24hr||m.volumeNum||0);
                  const spread=parseFloat(m.spread||0);
                  return (
                    <div key={m.conditionId||m.id} className="pos-row cols-scan">
                      <div>
                        <div className="mkt-title">{m.question||m.title}</div>
                        <div className="mkt-sub">{m.events?.[0]?.title||"—"}</div>
                      </div>
                      <div className="cell" style={{color:yes<=0.15?"var(--purple)":"var(--green)"}}>{(yes*100).toFixed(2)}¢</div>
                      <div className="cell" style={{color:no<=0.15?"var(--purple)":"var(--red)"}}>{(no*100).toFixed(2)}¢</div>
                      <div className="cell dim">{(spread*100).toFixed(2)}¢</div>
                      <div className="cell ctr">
                        {m.strategies.map(s=>(
                          <span key={s} className={`strat-tag ${s}`}>{s==="mm"?"MM":s==="nz"?"NEAR-0":"THIN-L"}</span>
                        ))}
                      </div>
                      <div className="cell dim">{vol>=1000?(vol/1000).toFixed(1)+"K":vol.toFixed(0)}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* LOG */}
          <div className="log-panel">
            <div className="log-header">
              <span>TRADE LOG</span>
              <span className="log-cnt">{log.length}</span>
            </div>
            <div className="log-body">
              {log.length===0&&<div style={{padding:"20px",color:"var(--dim)",fontSize:11,textAlign:"center"}}>Press ▶ START...</div>}
              {log.map(e=>(
                <div key={e.id} className={`log-entry ${e.type}`}>
                  <div className="log-time">{e.time}</div>
                  {e.question&&<div className="log-question">{e.question}</div>}
                  {e.detail&&<div className="log-detail" dangerouslySetInnerHTML={{__html:e.detail.replace(/\n/g,"<br/>")}}/>}
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    </>
  );
}