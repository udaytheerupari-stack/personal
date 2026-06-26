import React, { useState, useEffect, useCallback, useMemo, useRef, createContext, useContext } from "react";
import {
  LayoutDashboard, PlusCircle, History, ClipboardList, BarChart3, Library,
  BookText, NotebookPen, Sparkles, ShieldAlert, UserCircle2, Settings as SettingsIcon,
  TrendingUp, TrendingDown, X, ChevronDown, ChevronRight, Camera, Trash2, Edit3,
  Calculator, Globe2, Clock, AlertTriangle, CheckCircle2, Circle, Plus, Search,
  Filter, ArrowUpRight, ArrowDownRight, ArrowRight, Brain, Target, Flame, Award, Save,
  Upload, Image as ImageIcon, Calendar, ChevronLeft, Minus, Info, Zap,
  DollarSign, Percent, Activity, Layers, RefreshCw, Star, AlertCircle, LogOut
} from "lucide-react";
import { storageGet, storageSet, storageDelete, uploadScreenshot, getScreenshotUrl } from "./storage";
import { supabase } from "./supabaseClient";
import AuthScreen from "./AuthScreen";

/* =========================================================================
   PERSISTENT STORAGE LAYER
   Backed by Supabase (see storage.js) — same get/set/delete shape as before,
   so every call site below is unchanged. Data is now scoped per logged-in
   user via Row Level Security, and synced across every device they log into.
   ========================================================================= */

/* =========================================================================
   ID + FORMAT HELPERS
   ========================================================================= */

const uid = (prefix = "id") => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const CURRENCY_SYMBOLS = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", INR: "₹", AUD: "A$", CAD: "C$", CHF: "Fr" };

// Approximate static conversion rates relative to USD (illustrative; not live FX)
const FX_TO_USD = { USD: 1, EUR: 1.08, GBP: 1.27, JPY: 0.0064, INR: 0.012, AUD: 0.66, CAD: 0.73, CHF: 1.11 };

function convert(amount, fromCcy, toCcy) {
  if (fromCcy === toCcy) return amount;
  const usd = amount * (FX_TO_USD[fromCcy] ?? 1);
  return usd / (FX_TO_USD[toCcy] ?? 1);
}

function fmtMoney(amount, ccy = "USD", opts = {}) {
  const sym = CURRENCY_SYMBOLS[ccy] || ccy + " ";
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const decimals = opts.decimals ?? (ccy === "JPY" ? 0 : 2);
  return `${sign}${sym}${abs.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

function fmtPct(v, decimals = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${v >= 0 ? "" : ""}${v.toFixed(decimals)}%`;
}

function fmtNum(v, decimals = 2) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function dateKey(d) {
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toISOString().slice(0, 10);
}

function fmtDate(d) {
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function fmtTime(d) {
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}



function sessionFromTimestamp(ts) {
  const h = new Date(ts).getUTCHours() + new Date(ts).getUTCMinutes() / 60;
  const inWindow = (openUTC, closeUTC) => openUTC < closeUTC ? (h >= openUTC && h < closeUTC) : (h >= openUTC || h < closeUTC);
  const london = inWindow(8, 17);
  const ny = inWindow(13, 22);
  const tokyo = inWindow(0, 9);
  const sydney = inWindow(21, 6);
  if (london && ny) return "London/NY Overlap";
  if (ny) return "New York";
  if (london) return "London";
  if (tokyo) return "Tokyo";
  if (sydney) return "Sydney";
  return "Tokyo";
}

/* =========================================================================
   DEFAULT / SEED DATA
   ========================================================================= */

const DEFAULT_INSTRUMENTS = [
  { id: "inst_xauusd", name: "Gold", symbol: "XAUUSD", assetType: "Commodities", pipValue: 1, pipDecimal: 2, contractSize: 100 },
  { id: "inst_eurusd", name: "Euro / US Dollar", symbol: "EURUSD", assetType: "Forex", pipValue: 10, pipDecimal: 4, contractSize: 100000 },
  { id: "inst_gbpusd", name: "Pound / US Dollar", symbol: "GBPUSD", assetType: "Forex", pipValue: 10, pipDecimal: 4, contractSize: 100000 },
  { id: "inst_nas100", name: "Nasdaq 100", symbol: "NAS100", assetType: "Indices", pipValue: 1, pipDecimal: 1, contractSize: 1 },
  { id: "inst_btcusd", name: "Bitcoin / US Dollar", symbol: "BTCUSD", assetType: "Crypto", pipValue: 1, pipDecimal: 1, contractSize: 1 },
];

const DEFAULT_SETUPS = [
  "Breakout", "Pullback", "Liquidity Sweep", "Trend Continuation", "Reversal",
  "Support / Resistance", "Order Block", "PDH/PDL Sweep",
];

const DEFAULT_STRATEGIES = [
  { id: "strat_breakout", name: "Breakout Strategy", entryConditions: "Price closes beyond key range with volume expansion.", exitConditions: "Take profit at 2R or structure break.", indicators: "Volume, ATR, key levels", marketConditions: "Trending, expanding volatility", whenToUse: "Strong momentum, news catalysts", whenNotToUse: "Choppy, low-volume sessions", notes: "" },
  { id: "strat_pullback", name: "Pullback Strategy", entryConditions: "Retracement to moving average / OB in trend.", exitConditions: "Prior high/low or fixed R target.", indicators: "EMA 20/50, Fibonacci", marketConditions: "Established trend", whenToUse: "Clear directional bias", whenNotToUse: "Range-bound markets", notes: "" },
  { id: "strat_liquidity_sweep", name: "Liquidity Sweep Strategy", entryConditions: "Sweep of prior high/low then reclaim.", exitConditions: "Opposing liquidity pool.", indicators: "Volume profile, session highs/lows", marketConditions: "Range edges, session opens", whenToUse: "London/NY open", whenNotToUse: "Mid-session low volatility", notes: "" },
];

const EMOTIONS = ["Confident", "Fearful", "Greedy", "FOMO", "Revenge Trading", "Patient", "Disciplined"];
const MISTAKES = ["Entered Early", "Entered Late", "No Confirmation", "Ignored Stop Loss", "Over-Risked", "Emotional Trading", "Overtrading", "Wrong Bias"];
const BIASES = ["Bullish", "Bearish", "Neutral"];
const ASSET_TYPES = ["Forex", "Crypto", "Stocks", "Indices", "Commodities", "Futures", "Other"];
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "INR", "AUD", "CAD", "CHF"];

/* =========================================================================
   TRADE CALCULATION ENGINE
   ========================================================================= */

function computeTradeMetrics(trade, instrument, accountCcy) {
  const dir = trade.direction === "Sell" ? -1 : 1;
  const entry = parseFloat(trade.entryPrice) || 0;
  const exit = parseFloat(trade.exitPrice);
  const size = parseFloat(trade.positionSize) || 0;
  const contractSize = instrument?.contractSize || 1;
  const fees = (parseFloat(trade.commission) || 0) + (parseFloat(trade.swap) || 0);
  const tradeCcy = trade.currency || "USD";

  let pnl = null;
  if (!Number.isNaN(exit) && exit !== undefined && trade.exitPrice !== "" && trade.exitPrice !== undefined) {
    const priceDiff = (exit - entry) * dir;
    pnl = priceDiff * size * contractSize - fees;
  }

  const riskAmount = parseFloat(trade.riskAmount) || 0;
  const rewardAmount = parseFloat(trade.rewardAmount) || 0;
  const riskReward = riskAmount > 0 ? rewardAmount / riskAmount : null;
  const rMultiple = riskAmount > 0 && pnl !== null ? pnl / riskAmount : null;

  const accountBalance = parseFloat(trade.accountBalance) || 0;
  const riskPercent = accountBalance > 0 ? (riskAmount / accountBalance) * 100 : null;

  const pnlInAccountCcy = pnl !== null ? convert(pnl, tradeCcy, accountCcy) : null;
  const pctReturn = accountBalance > 0 && pnlInAccountCcy !== null ? (pnlInAccountCcy / accountBalance) * 100 : null;

  let result = "Open";
  if (pnl !== null) result = pnl > 0 ? "Win" : pnl < 0 ? "Loss" : "Breakeven";

  return { pnl, pnlInAccountCcy, pctReturn, rMultiple, riskReward, riskPercent, result };
}

function pipSize(instrument) {
  return Math.pow(10, -(instrument?.pipDecimal ?? 4));
}

function calcPipValue(instrument, lotSize) {
  // simplified standard pip value scaling by lot size relative to a 1.0 lot contract
  const base = instrument?.pipValue ?? 10;
  return base * (lotSize / 1);
}

function calcProfitFromPips(instrument, lotSize, pips) {
  return calcPipValue(instrument, lotSize) * pips;
}

/* =========================================================================
   PERFORMANCE STATISTICS ENGINE
   ========================================================================= */

function computeStats(trades, accountCcy) {
  const closed = trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
  const total = closed.length;
  const wins = closed.filter(t => t.metrics.result === "Win");
  const losses = closed.filter(t => t.metrics.result === "Loss");
  const totalPnl = closed.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
  const grossWin = wins.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0));
  const winRate = total > 0 ? (wins.length / total) * 100 : 0;
  const lossRate = total > 0 ? (losses.length / total) * 100 : 0;
  const avgWin = wins.length > 0 ? grossWin / wins.length : 0;
  const avgLoss = losses.length > 0 ? -grossLoss / losses.length : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
  const expectancy = total > 0 ? (totalPnl / total) : 0;

  // equity curve + drawdown
  const sorted = [...closed].sort((a, b) => new Date(a.date + "T" + (a.time || "00:00")) - new Date(b.date + "T" + (b.time || "00:00")));
  let equity = 0, peak = 0, maxDD = 0;
  const equityCurve = [];
  sorted.forEach(t => {
    equity += t.metrics.pnlInAccountCcy || 0;
    peak = Math.max(peak, equity);
    const dd = peak - equity;
    if (dd > maxDD) maxDD = dd;
    equityCurve.push({ date: t.date, equity });
  });
  const recoveryFactor = maxDD > 0 ? totalPnl / maxDD : totalPnl > 0 ? Infinity : 0;

  // consecutive losses for risk discipline
  let curStreak = 0, maxLossStreak = 0;
  sorted.forEach(t => {
    if (t.metrics.result === "Loss") { curStreak++; maxLossStreak = Math.max(maxLossStreak, curStreak); }
    else curStreak = 0;
  });

  const overRiskTrades = closed.filter(t => (t.metrics.riskPercent || 0) > (t.maxRiskPercentTarget || 2));
  const riskConsistency = total > 0 ? 100 - (overRiskTrades.length / total) * 100 : 100;

  return {
    total, wins: wins.length, losses: losses.length, winRate, lossRate,
    totalPnl, avgWin, avgLoss, profitFactor, expectancy, maxDD, recoveryFactor,
    equityCurve, maxLossStreak, riskConsistency, grossWin, grossLoss,
  };
}

function groupBy(arr, fn) {
  const out = {};
  arr.forEach(item => {
    const key = fn(item);
    if (!out[key]) out[key] = [];
    out[key].push(item);
  });
  return out;
}

/* =========================================================================
   APP DATA CONTEXT
   ========================================================================= */

const AppCtx = createContext(null);
const useApp = () => useContext(AppCtx);

function useAppData() {
  const [loaded, setLoaded] = useState(false);
  const [trades, setTrades] = useState([]);
  const [instruments, setInstruments] = useState(DEFAULT_INSTRUMENTS);
  const [strategies, setStrategies] = useState(DEFAULT_STRATEGIES);
  const [setups, setSetups] = useState(DEFAULT_SETUPS);
  const [accounts, setAccounts] = useState([{ id: "acc_default", name: "Main Account", broker: "Demo Broker", balance: 10000, startingBalance: 10000, currency: "USD" }]);
  const [activeAccountId, setActiveAccountId] = useState("acc_default");
  const [notes, setNotes] = useState([]);
  const [tradingPlan, setTradingPlan] = useState({ goals: "", rules: "", riskLimits: "", preferredSetups: "" });
  const [weeklyReviews, setWeeklyReviews] = useState([]);
  const [monthlyReviews, setMonthlyReviews] = useState([]);
  const [profile, setProfile] = useState({ name: "Trader", style: "Price Action / Intraday", favoriteSetups: [], bio: "" });
  const [settings, setSettings] = useState({ theme: "dark", defaultRiskPercent: 1, maxDailyLossPercent: 3, maxWeeklyLossPercent: 6, mapTheme: "terminal" });
  const [saveStatus, setSaveStatus] = useState("idle"); // idle | saving | saved

  useEffect(() => {
    (async () => {
      const [t, i, s, su, acc, activeAcc, n, plan, wr, mr, prof, sett] = await Promise.all([
        storageGet("trades", []),
        storageGet("instruments", DEFAULT_INSTRUMENTS),
        storageGet("strategies", DEFAULT_STRATEGIES),
        storageGet("setups", DEFAULT_SETUPS),
        storageGet("accounts", [{ id: "acc_default", name: "Main Account", broker: "Demo Broker", balance: 10000, startingBalance: 10000, currency: "USD" }]),
        storageGet("activeAccountId", "acc_default"),
        storageGet("notes", []),
        storageGet("tradingPlan", { goals: "", rules: "", riskLimits: "", preferredSetups: "" }),
        storageGet("weeklyReviews", []),
        storageGet("monthlyReviews", []),
        storageGet("profile", { name: "Trader", style: "Price Action / Intraday", favoriteSetups: [], bio: "" }),
        storageGet("settings", { theme: "dark", defaultRiskPercent: 1, maxDailyLossPercent: 3, maxWeeklyLossPercent: 6, mapTheme: "terminal" }),
      ]);
      setTrades(t); setInstruments(i); setStrategies(s); setSetups(su);
      const migratedAcc = acc.map(a => a.startingBalance === undefined ? { ...a, startingBalance: a.balance } : a);
      setAccounts(migratedAcc); setActiveAccountId(activeAcc); setNotes(n);
      setTradingPlan(plan); setWeeklyReviews(wr); setMonthlyReviews(mr);
      setProfile(prof); setSettings(sett);
      setLoaded(true);
    })();
  }, []);

  const persist = useCallback(async (key, value) => {
    setSaveStatus("saving");
    await storageSet(key, value);
    setSaveStatus("saved");
    setTimeout(() => setSaveStatus("idle"), 1200);
  }, []);

  const activeAccount = useMemo(() => accounts.find(a => a.id === activeAccountId) || accounts[0], [accounts, activeAccountId]);

  // CRUD wrappers
  const addTrade = useCallback(async (trade) => {
    setTrades(prev => {
      const next = [...prev, trade];
      persist("trades", next);
      return next;
    });
  }, [persist]);

  const updateTrade = useCallback(async (id, patch) => {
    setTrades(prev => {
      const next = prev.map(t => t.id === id ? { ...t, ...patch } : t);
      persist("trades", next);
      return next;
    });
  }, [persist]);

  const deleteTrade = useCallback(async (id) => {
    setTrades(prev => {
      const next = prev.filter(t => t.id !== id);
      persist("trades", next);
      return next;
    });
  }, [persist]);

  const saveInstruments = useCallback((next) => { setInstruments(next); persist("instruments", next); }, [persist]);
  const saveStrategies = useCallback((next) => { setStrategies(next); persist("strategies", next); }, [persist]);
  const saveSetups = useCallback((next) => { setSetups(next); persist("setups", next); }, [persist]);
  const saveAccounts = useCallback((next) => { setAccounts(next); persist("accounts", next); }, [persist]);
  const saveActiveAccountId = useCallback((next) => { setActiveAccountId(next); persist("activeAccountId", next); }, [persist]);
  const saveNotes = useCallback((next) => { setNotes(next); persist("notes", next); }, [persist]);
  const saveTradingPlan = useCallback((next) => { setTradingPlan(next); persist("tradingPlan", next); }, [persist]);
  const saveWeeklyReviews = useCallback((next) => { setWeeklyReviews(next); persist("weeklyReviews", next); }, [persist]);
  const saveMonthlyReviews = useCallback((next) => { setMonthlyReviews(next); persist("monthlyReviews", next); }, [persist]);
  const saveProfile = useCallback((next) => { setProfile(next); persist("profile", next); }, [persist]);
  const saveSettings = useCallback((next) => { setSettings(next); persist("settings", next); }, [persist]);

  return {
    loaded, saveStatus,
    trades, addTrade, updateTrade, deleteTrade,
    instruments, saveInstruments,
    strategies, saveStrategies,
    setups, saveSetups,
    accounts, saveAccounts, activeAccountId, saveActiveAccountId, activeAccount,
    notes, saveNotes,
    tradingPlan, saveTradingPlan,
    weeklyReviews, saveWeeklyReviews,
    monthlyReviews, saveMonthlyReviews,
    profile, saveProfile,
    settings, saveSettings,
  };
}

function AppShell() {
  const app = useAppData();
  const [page, setPage] = useState("dashboard");
  const [reviewTradeId, setReviewTradeId] = useState(null);

  if (!app.loaded) {
    return (
      <div className="tpi-root tpi-loading">
        <style>{GLOBAL_CSS}</style>
        <div className="loader-ring" />
        <div className="loader-text">INITIALIZING TERMINAL</div>
      </div>
    );
  }

  return (
    <AppCtx.Provider value={app}>
      <style>{GLOBAL_CSS}</style>
      <div className="tpi-root">
        <Sidebar page={page} setPage={setPage} />
        <div className="tpi-main">
          <Topbar app={app} />
          <div className="tpi-content">
            {page === "dashboard" && <DashboardPage setPage={setPage} setReviewTradeId={setReviewTradeId} />}
            {page === "addtrade" && <AddTradePage setPage={setPage} />}
            {page === "history" && <TradeHistoryPage setPage={setPage} setReviewTradeId={setReviewTradeId} />}
            {page === "review" && <TradeReviewPage tradeId={reviewTradeId} setPage={setPage} />}
            {page === "analytics" && <AnalyticsPage />}
            {page === "strategy" && <StrategyManagementPage />}
            {page === "playbooks" && <PlaybooksPage />}
            {page === "notebook" && <NotebookPage />}
            {page === "plan" && <TradingPlanPage />}
            {page === "ai" && <AIInsightsPage />}
            {page === "risk" && <RiskManagementPage />}
            {page === "profile" && <TraderProfilePage />}
            {page === "settings" && <SettingsPage />}
          </div>
        </div>
      </div>
    </AppCtx.Provider>
  );
}

/* =========================================================================
   AUTH GATE — checks the Supabase session before showing the dashboard.
   Logging in on any device with the same email restores the same data.
   ========================================================================= */

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = checking, null = logged out

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  if (session === undefined) {
    return (
      <div className="tpi-root tpi-loading">
        <style>{GLOBAL_CSS}</style>
        <div className="loader-ring" />
        <div className="loader-text">CHECKING SESSION</div>
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  return <AppShell key={session.user.id} />;
}

/* =========================================================================
   NAV CONFIG
   ========================================================================= */

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "addtrade", label: "Add Trade", icon: PlusCircle },
  { id: "history", label: "Trade History", icon: History },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "strategy", label: "Strategy", icon: Library },
  { id: "playbooks", label: "Playbooks", icon: BookText },
  { id: "notebook", label: "Notebook", icon: NotebookPen },
  { id: "plan", label: "Trading Plan", icon: ClipboardList },
  { id: "ai", label: "AI Insights", icon: Sparkles },
  { id: "risk", label: "Risk Mgmt", icon: ShieldAlert },
  { id: "profile", label: "Profile", icon: UserCircle2 },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

function Sidebar({ page, setPage }) {
  return (
    <div className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark"><Activity size={18} strokeWidth={2.5} /></div>
        <div className="brand-text">
          <div className="brand-title">APEX TERMINAL</div>
          <div className="brand-sub">Performance Intelligence</div>
        </div>
      </div>
      <nav className="sidebar-nav">
        {NAV.map(item => (
          <button
            key={item.id}
            className={`nav-item ${page === item.id ? "active" : ""}`}
            onClick={() => setPage(item.id)}
          >
            <item.icon size={17} strokeWidth={2} />
            <span>{item.label}</span>
            {page === item.id && <span className="nav-indicator" />}
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="footer-pulse" />
        <span>SYSTEM LIVE</span>
      </div>
    </div>
  );
}

function Topbar({ app }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const session = sessionFromTimestamp(now);
  return (
    <div className="topbar">
      <div className="topbar-left">
        <div className="session-chip">
          <span className="dot-live" />
          {session} SESSION
        </div>
        <div className="clock-chip">
          <Clock size={13} />
          {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })} LOCAL
        </div>
      </div>
      <div className="topbar-right">
        <AccountSwitcher app={app} />
        <div className={`save-indicator ${app.saveStatus}`}>
          {app.saveStatus === "saving" ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          {app.saveStatus === "saving" ? "Saving" : "Synced"}
        </div>
        <button className="logout-btn" onClick={() => supabase.auth.signOut()} title="Sign out">
          <LogOut size={14} />
        </button>
      </div>
    </div>
  );
}

function AccountSwitcher({ app }) {
  const [open, setOpen] = useState(false);
  const activeCcy = app.activeAccount?.currency || "USD";
  return (
    <div className="account-switcher">
      <button className="account-chip" onClick={() => setOpen(o => !o)}>
        <span className="account-ccy-sym">{CURRENCY_SYMBOLS[activeCcy] || activeCcy}</span>
        {app.activeAccount?.name || "Account"}
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="account-dropdown">
          {app.accounts.map(a => (
            <button key={a.id} className="account-option" onClick={() => { app.saveActiveAccountId(a.id); setOpen(false); }}>
              <span>{a.name}</span>
              <span className="account-bal">{fmtMoney(a.balance, a.currency)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   SHARED UI PRIMITIVES
   ========================================================================= */

function GlassCard({ children, className = "", title, icon: Icon, action, accent }) {
  return (
    <div className={`glass-card ${className} ${accent ? `accent-${accent}` : ""}`}>
      {(title || action) && (
        <div className="glass-card-head">
          <div className="glass-card-title">
            {Icon && <Icon size={15} strokeWidth={2.2} />}
            <span>{title}</span>
          </div>
          {action}
        </div>
      )}
      <div className="glass-card-body">{children}</div>
    </div>
  );
}

function StatTile({ label, value, sub, trend, icon: Icon }) {
  return (
    <div className="stat-tile">
      <div className="stat-tile-top">
        <span className="stat-label">{label}</span>
        {Icon && <Icon size={14} className="stat-icon" />}
      </div>
      <div className={`stat-value ${trend === "up" ? "pos" : trend === "down" ? "neg" : ""}`}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function Pill({ children, tone = "neutral" }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function Input(props) {
  return <input className="ipt" {...props} />;
}
function Select({ children, ...props }) {
  return <select className="ipt sel" {...props}>{children}</select>;
}
function TextArea(props) {
  return <textarea className="ipt ta" {...props} />;
}

function ChipToggle({ options, value, onChange, multi }) {
  const isActive = (opt) => multi ? (value || []).includes(opt) : value === opt;
  const toggle = (opt) => {
    if (multi) {
      const arr = value || [];
      onChange(arr.includes(opt) ? arr.filter(x => x !== opt) : [...arr, opt]);
    } else {
      onChange(value === opt ? null : opt);
    }
  };
  return (
    <div className="chip-row">
      {options.map(opt => (
        <button type="button" key={opt} className={`chip ${isActive(opt) ? "chip-active" : ""}`} onClick={() => toggle(opt)}>
          {opt}
        </button>
      ))}
    </div>
  );
}

function EmptyState({ icon: Icon, title, body, action }) {
  return (
    <div className="empty-state">
      <Icon size={28} strokeWidth={1.5} />
      <div className="empty-title">{title}</div>
      <div className="empty-body">{body}</div>
      {action}
    </div>
  );
}

function MiniSpark({ data, positive }) {
  if (!data || data.length < 2) return <div className="spark-empty" />;
  const w = 120, h = 36;
  const min = Math.min(...data, 0);
  const max = Math.max(...data, 0);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / range) * h;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg width={w} height={h} className="spark">
      <polyline points={pts} fill="none" stroke={positive ? "#00D9C0" : "#FF5C5C"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* =========================================================================
   WORLD MAP — Signature Dashboard Element
   ========================================================================= */

// Stylized but denser continent landmass silhouettes (equirectangular projection, 1000x500 box)
// Converts a closed polygon (array of [x,y] points) into a smooth SVG path using
// cubic Bezier curves that approximate a Catmull-Rom spline through those points.
// tension is dialed down from a full spline (1.0) to 0.35 — full smoothing rounds
// continents into unrecognizable blobs; partial smoothing removes the boxy straight-line
// look while keeping capes, bays, and peninsulas recognizable.
function smoothClosedPath(points, tension = 0.35) {
  const n = points.length;
  if (n < 3) return "";
  let d = `M${points[0][0]},${points[0][1]} `;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i % n];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const c1x = p1[0] + ((p2[0] - p0[0]) / 6) * tension;
    const c1y = p1[1] + ((p2[1] - p0[1]) / 6) * tension;
    const c2x = p2[0] - ((p3[0] - p1[0]) / 6) * tension;
    const c2y = p2[1] - ((p3[1] - p1[1]) / 6) * tension;
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0]},${p2[1]} `;
  }
  return d.trim() + " Z";
}

// Continent landmasses stored as anchor-point arrays (not pre-baked path strings) so they
// render as smooth coastline-like curves via smoothClosedPath() rather than angular polygons.
const CONTINENT_PATHS = [
  { id: "namerica", label: "North America", labelPos: [130, 60],
    points: [[50,90],[90,50],[130,35],[175,40],[210,55],[240,45],[270,60],[290,80],[275,105],[290,125],[270,145],[275,170],[250,190],[235,220],[210,245],[195,270],[165,275],[150,250],[160,225],[140,210],[115,225],[90,210],[75,180],[55,155],[45,125]] },
  { id: "samerica", label: "South America", labelPos: [230, 320],
    points: [[205,255],[235,245],[265,255],[285,275],[295,310],[290,350],[280,395],[265,430],[245,455],[225,445],[215,405],[200,365],[195,320],[195,280]] },
  { id: "europe", label: "Europe", labelPos: [495, 60],
    points: [[450,55],[480,40],[515,35],[545,45],[565,40],[580,55],[575,75],[590,90],[570,105],[575,125],[545,135],[515,128],[495,140],[470,125],[455,100],[445,80]] },
  { id: "africa", label: "Africa", labelPos: [510, 230],
    points: [[465,140],[500,130],[535,135],[560,150],[575,180],[580,215],[572,255],[560,295],[548,330],[530,355],[505,345],[495,310],[478,275],[465,235],[458,190],[460,160]] },
  { id: "russia", label: "Russia", labelPos: [700, 50],
    points: [[580,40],[640,28],[710,25],[780,30],[850,35],[890,50],[900,70],[870,90],[835,95],[800,100],[790,118],[760,128],[730,118],[700,110],[670,108],[640,100],[610,90],[595,75],[575,55]] },
  { id: "middleeast", label: "Middle East", labelPos: [600, 140],
    points: [[572,100],[605,93],[635,100],[655,118],[662,140],[655,158],[630,162],[610,150],[590,130],[575,115]] },
  { id: "centralasia", label: "Central Asia", labelPos: [670, 95],
    points: [[610,90],[640,100],[670,108],[700,110],[730,118],[700,130],[670,132],[640,128],[615,118],[600,102]] },
  { id: "tibet", label: "", labelPos: [690, 140],
    points: [[640,128],[670,132],[700,130],[730,135],[760,138],[765,118],[745,148],[725,160],[705,154],[680,150],[655,145],[635,138]] },
  // India — traced from real lon/lat anchor points (subcontinent triangle, not a generic blob)
  { id: "india", label: "India", labelPos: [722, 178],
    points: [[705.6,152.8],[716.7,158.3],[725,166.7],[744.4,173.6],[755.6,177.8],[769.4,175],[761.1,183.3],[755.6,188.9],[745.8,190.3],[738.9,194.4],[727.8,202.8],[723.1,212.5],[721.7,222.2],[715.3,227.5],[711.1,222.2],[709.7,216.7],[705.6,208.3],[702.8,200],[702.2,196.9],[694.4,191.7],[691.7,187.5],[697.2,183.3],[695.8,177.8],[700,172.2],[705.6,166.7]] },
  { id: "srilanka", label: "", labelPos: [724, 232],
    points: [[719,226],[725,224],[728,230],[724,236],[719,233]] },
  { id: "eastasia", label: "East Asia", labelPos: [800, 100],
    points: [[760,128],[790,118],[800,100],[835,95],[870,90],[895,92],[885,118],[858,135],[825,140],[795,130],[778,108],[765,118]] },
  { id: "seasia", label: "S.E. Asia", labelPos: [800, 195],
    points: [[755,170],[785,162],[818,170],[838,188],[835,212],[815,228],[800,242],[790,252],[778,244],[785,224],[765,216],[750,196],[748,180]] },
  { id: "australia", label: "Australia", labelPos: [850, 320],
    points: [[795,295],[840,280],[885,290],[915,310],[920,345],[900,375],[860,385],[820,375],[795,350],[788,320]] },
  { id: "japan", label: "Japan", labelPos: [895, 105],
    points: [[875,85],[892,75],[905,90],[902,115],[912,135],[898,155],[882,145],[878,115]] },
  { id: "uk", label: "UK", labelPos: [438, 65],
    points: [[425,50],[442,40],[452,55],[448,75],[432,82],[420,68]] },
  { id: "antarctica", label: "Antarctica", labelPos: [500, 485],
    points: [[150,480],[300,470],[500,465],[700,470],[850,480],[850,500],[150,500]] },
];

const OCEAN_LABELS = [
  { name: "PACIFIC OCEAN", pos: [120, 230] },
  { name: "PACIFIC OCEAN", pos: [955, 230] },
  { name: "ATLANTIC OCEAN", pos: [350, 220] },
  { name: "INDIAN OCEAN", pos: [660, 300] },
  { name: "ARCTIC OCEAN", pos: [500, 12] },
];

// Equirectangular projection mapped over the same 1000x500 box used by CONTINENT_PATHS
const MAP_W = 1000, MAP_H = 500;
function projectLonLat(lon, lat, w = MAP_W, h = MAP_H) {
  const x = ((lon + 180) / 360) * w;
  const y = ((90 - lat) / 180) * h;
  return [x, y];
}

// Non-exchange reference cities shown on the map for geographic orientation
const REFERENCE_CITIES = [
  { name: "Chicago", lon: -87.6, lat: 41.9 },
  { name: "Moscow", lon: 37.6, lat: 55.7 },
  { name: "Dubai", lon: 55.3, lat: 25.2 },
  { name: "Delhi", lon: 77.2, lat: 28.6 },
  { name: "Beijing", lon: 116.4, lat: 39.9 },
  { name: "Melbourne", lon: 144.9, lat: -37.8 },
  { name: "Paris", lon: 2.35, lat: 48.85 },
  { name: "Zurich", lon: 8.54, lat: 47.37 },
];

/* Major world stock exchanges — real city, coordinates, local trading hours, and IANA timezone.
   Using a timezone identifier (not a fixed UTC offset) means daylight-saving transitions are
   handled automatically and correctly for any date, via Intl.DateTimeFormat at render time.
   lunchBreak (if present) is [startLocal, endLocal] in local decimal hours — several Asian
   exchanges pause mid-day; the exchange is treated as briefly "closed" during that window. */
const EXCHANGES = [
  { code: "NYSE", name: "New York Stock Exchange", short: "NYSE", city: "New York", country: "United States", lon: -74.0, lat: 40.7, openLocal: 9.5, closeLocal: 16, tz: "America/New_York", color: "#FFB020", session: "New York", offsetMarker: [-8, 0] },
  { code: "NASDAQ", name: "NASDAQ", short: "NASDAQ", city: "New York", country: "United States", lon: -73.95, lat: 40.75, openLocal: 9.5, closeLocal: 16, tz: "America/New_York", color: "#FFB020", session: "New York", offsetMarker: [10, 0] },
  { code: "TSX", name: "Toronto Stock Exchange", short: "TSX", city: "Toronto", country: "Canada", lon: -79.4, lat: 43.7, openLocal: 9.5, closeLocal: 16, tz: "America/Toronto", color: "#FFB020", session: "New York", offsetMarker: [0, -10] },
  { code: "LSE", name: "London Stock Exchange", short: "LSE", city: "London", country: "United Kingdom", lon: -0.1, lat: 51.5, openLocal: 8, closeLocal: 16.5, tz: "Europe/London", color: "#00D9C0", session: "London", offsetMarker: [-10, -6] },
  { code: "FRA", name: "Frankfurt Stock Exchange (Xetra)", short: "FRA", city: "Frankfurt", country: "Germany", lon: 8.7, lat: 50.1, openLocal: 9, closeLocal: 17.5, tz: "Europe/Berlin", color: "#00D9C0", session: "London", offsetMarker: [12, -4] },
  { code: "PAR", name: "Euronext Paris", short: "PAR", city: "Paris", country: "France", lon: 2.35, lat: 48.85, openLocal: 9, closeLocal: 17.5, tz: "Europe/Paris", color: "#00D9C0", session: "London", offsetMarker: [-4, 12] },
  { code: "SIX", name: "SIX Swiss Exchange", short: "SIX", city: "Zurich", country: "Switzerland", lon: 8.54, lat: 47.37, openLocal: 9, closeLocal: 17.5, tz: "Europe/Zurich", color: "#00D9C0", session: "London", offsetMarker: [10, 12] },
  { code: "NSE", name: "National Stock Exchange of India", short: "NSE", city: "Mumbai", country: "India", lon: 72.8, lat: 19.1, openLocal: 9.25, closeLocal: 15.5, tz: "Asia/Kolkata", color: "#FF7AC6", session: "Asia-Pacific", offsetMarker: [-10, 2] },
  { code: "BSE", name: "Bombay Stock Exchange", short: "BSE", city: "Mumbai", country: "India", lon: 72.83, lat: 19.07, openLocal: 9.25, closeLocal: 15.5, tz: "Asia/Kolkata", color: "#FF7AC6", session: "Asia-Pacific", offsetMarker: [10, 2] },
  { code: "SSE", name: "Shanghai Stock Exchange", short: "SSE", city: "Shanghai", country: "China", lon: 121.5, lat: 31.2, openLocal: 9.5, closeLocal: 15, tz: "Asia/Shanghai", lunchBreak: [11.5, 13], color: "#7C5CFF", session: "Asia-Pacific", offsetMarker: [10, -8] },
  { code: "SZSE", name: "Shenzhen Stock Exchange", short: "SZSE", city: "Shenzhen", country: "China", lon: 114.06, lat: 22.54, openLocal: 9.5, closeLocal: 15, tz: "Asia/Shanghai", lunchBreak: [11.5, 13], color: "#7C5CFF", session: "Asia-Pacific", offsetMarker: [-14, 4] },
  { code: "HKEX", name: "Hong Kong Stock Exchange", short: "HKEX", city: "Hong Kong", country: "Hong Kong", lon: 114.2, lat: 22.3, openLocal: 9.5, closeLocal: 16, tz: "Asia/Hong_Kong", lunchBreak: [12, 13], color: "#7C5CFF", session: "Asia-Pacific", offsetMarker: [12, 12] },
  { code: "TSE", name: "Tokyo Stock Exchange", short: "TSE", city: "Tokyo", country: "Japan", lon: 139.7, lat: 35.7, openLocal: 9, closeLocal: 15, tz: "Asia/Tokyo", lunchBreak: [11.5, 12.5], color: "#7C5CFF", session: "Tokyo" },
  { code: "SGX", name: "Singapore Exchange", short: "SGX", city: "Singapore", country: "Singapore", lon: 103.8, lat: 1.3, openLocal: 9, closeLocal: 17, tz: "Asia/Singapore", lunchBreak: [12, 13], color: "#7C5CFF", session: "Asia-Pacific", offsetMarker: [0, 10] },
  { code: "ASX", name: "Australian Securities Exchange", short: "ASX", city: "Sydney", country: "Australia", lon: 151.2, lat: -33.9, openLocal: 10, closeLocal: 16, tz: "Australia/Sydney", color: "#FF914D", session: "Sydney" },
];

/* Returns the current UTC offset (in decimal hours, DST-aware) for an IANA timezone, computed
   from the real current date via Intl.DateTimeFormat — so it's automatically correct year-round,
   including across daylight-saving transitions, without any hardcoded offset table. */
function getUtcOffsetHours(tz, date = new Date()) {
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    const parts = dtf.formatToParts(date).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
    const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return (asUTC - date.getTime()) / 3600000;
  } catch {
    return 0;
  }
}

function exchangeUtcWindow(ex, now = new Date()) {
  const offset = getUtcOffsetHours(ex.tz, now);
  let open = ex.openLocal - offset;
  let close = ex.closeLocal - offset;
  open = ((open % 24) + 24) % 24;
  close = ((close % 24) + 24) % 24;
  let lunch = null;
  if (ex.lunchBreak) {
    let ls = ex.lunchBreak[0] - offset, le = ex.lunchBreak[1] - offset;
    ls = ((ls % 24) + 24) % 24; le = ((le % 24) + 24) % 24;
    lunch = [ls, le];
  }
  return { open, close, lunch, offset };
}

function isExchangeOpen(ex, hourUTC, now = new Date()) {
  const { open, close, lunch } = exchangeUtcWindow(ex, now);
  const inWindow = open < close ? (hourUTC >= open && hourUTC < close) : (hourUTC >= open || hourUTC < close);
  if (!inWindow) return false;
  if (lunch) {
    const [ls, le] = lunch;
    const inLunch = ls < le ? (hourUTC >= ls && hourUTC < le) : (hourUTC >= ls || hourUTC < le);
    if (inLunch) return false;
  }
  return true;
}

function hoursUntilClose(ex, hourUTC, now = new Date()) {
  const { close } = exchangeUtcWindow(ex, now);
  let diff = close - hourUTC;
  if (diff < 0) diff += 24;
  return diff;
}

function hoursUntilOpen(ex, hourUTC, now = new Date()) {
  const { open } = exchangeUtcWindow(ex, now);
  let diff = open - hourUTC;
  if (diff < 0) diff += 24;
  return diff;
}

function exchangeLocalTime(ex, now) {
  const offset = getUtcOffsetHours(ex.tz, now);
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const localMs = utcMs + offset * 3600000;
  return new Date(localMs);
}

// IST is fixed UTC+5:30 year-round (India does not observe DST)
function toIST(now) {
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utcMs + 5.5 * 3600000);
}

// Converts an exchange's local open/close decimal-hour into the equivalent decimal-hour in IST,
// using that exchange's real current UTC offset (DST-aware) so the conversion is always correct.
function localHourToIST(decimalHour, tz, now = new Date()) {
  const offset = getUtcOffsetHours(tz, now);
  let istHour = decimalHour - offset + 5.5;
  istHour = ((istHour % 24) + 24) % 24;
  return istHour;
}

function fmtHoursAsClock(h) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${hh}h ${mm}m`;
}

function fmtLocalHourLabel(decimalHour) {
  const hh = Math.floor(decimalHour);
  const mm = Math.round((decimalHour - hh) * 60);
  const period = hh >= 12 ? "PM" : "AM";
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${hour12}:${mm.toString().padStart(2, "0")} ${period}`;
}

/* Four classic Forex sessions, real UTC windows (approximate, non-DST-adjusted) */
const FX_SESSIONS = [
  { name: "Sydney", color: "#FF914D", openUTC: 21, closeUTC: 6 },
  { name: "Tokyo", color: "#7C5CFF", openUTC: 0, closeUTC: 9 },
  { name: "London", color: "#00D9C0", openUTC: 8, closeUTC: 17 },
  { name: "New York", color: "#FFB020", openUTC: 13, closeUTC: 22 },
];

function isFxSessionOpen(session, hourUTC) {
  if (session.openUTC < session.closeUTC) return hourUTC >= session.openUTC && hourUTC < session.closeUTC;
  return hourUTC >= session.openUTC || hourUTC < session.closeUTC;
}

function fxHoursUntilClose(session, hourUTC) {
  let diff = session.closeUTC - hourUTC;
  if (diff <= 0) diff += 24;
  return diff;
}

function fxHoursUntilOpen(session, hourUTC) {
  let diff = session.openUTC - hourUTC;
  if (diff <= 0) diff += 24;
  return diff;
}

function getActiveOverlap(hourUTC) {
  const open = FX_SESSIONS.filter(s => isFxSessionOpen(s, hourUTC));
  if (open.length >= 2) {
    const names = open.map(s => s.name);
    if (names.includes("London") && names.includes("New York")) return "London / New York Overlap";
    if (names.includes("Sydney") && names.includes("Tokyo")) return "Sydney / Tokyo Overlap";
    return `${names.join(" / ")} Overlap`;
  }
  return null;
}

// Flight routes for the aircraft animation — connecting major financial hubs over open water
const FLIGHT_ROUTES = [
  { id: "ny-lon", from: [-74.0, 40.7], to: [-0.1, 51.5], bow: -40, dur: 14 },
  { id: "lon-fra", from: [-0.1, 51.5], to: [8.7, 50.1], bow: -14, dur: 8 },
  { id: "dxb-bom", from: [55.3, 25.2], to: [72.8, 19.1], bow: -16, dur: 9 },
  { id: "sgp-tok", from: [103.8, 1.3], to: [139.7, 35.7], bow: -30, dur: 12 },
  { id: "lon-dxb", from: [-0.1, 51.5], to: [55.3, 25.2], bow: -30, dur: 13 },
  { id: "hkg-syd", from: [114.2, 22.3], to: [151.2, -33.9], bow: 50, dur: 15 },
  { id: "tok-la", from: [139.7, 35.7], to: [-118.2, 34.0], bow: -55, dur: 18 },
  { id: "sgp-hkg", from: [103.8, 1.3], to: [114.2, 22.3], bow: -10, dur: 7 },
  { id: "ny-lon2", from: [-74.0, 40.7], to: [-9.1, 38.7], bow: -30, dur: 13 },
  { id: "tok-syd", from: [139.7, 35.7], to: [151.2, -33.9], bow: 20, dur: 16 },
];

// Shipping lanes for the cargo-vessel animation — major maritime trade routes, verified open-water
const SHIPPING_LANES = [
  { id: "atlantic-n", from: [-74.0, 38], to: [-1, 47], bow: 30, dur: 26, ocean: "Atlantic" },
  { id: "pacific-n", from: [139.7, 30], to: [-118, 32], bow: -50, dur: 32, ocean: "Pacific" },
  { id: "indian-w", from: [55.3, 18], to: [103.8, 4], bow: 20, dur: 24, ocean: "Indian" },
  { id: "pacific-s", from: [151.2, -38], to: [-70, -28], bow: 60, dur: 34, ocean: "Pacific" },
  { id: "indian-e", from: [72.8, 12], to: [114.2, 16], bow: 22, dur: 22, ocean: "Indian" },
];

function flightPathD(route, W = MAP_W, H = MAP_H) {
  const [x1, y1] = projectLonLat(route.from[0], route.from[1], W, H);
  const [x2, y2] = projectLonLat(route.to[0], route.to[1], W, H);
  if (route.via) {
    // Route through an explicit waypoint (e.g. to clear a landmass like Africa's southern tip)
    // using two smoothly-joined quadratic segments instead of one direct curve.
    const [vx, vy] = projectLonLat(route.via[0], route.via[1], W, H);
    const m1x = (x1 + vx) / 2, m1y = (y1 + vy) / 2 + (route.bow1 ?? 0);
    const m2x = (vx + x2) / 2, m2y = (vy + y2) / 2 + (route.bow2 ?? 0);
    return `M${x1},${y1} Q${m1x},${m1y} ${vx},${vy} Q${m2x},${m2y} ${x2},${y2}`;
  }
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2 + route.bow;
  return `M${x1},${y1} Q${mx},${my} ${x2},${y2}`;
}

const MAP_THEMES = {
  terminal: {
    oceanTop: "#0a1828", oceanBottom: "#060f1c",
    glowColor: "#1e3050", glowOpacity: 0.9,
    gridColor: "#2c4468", gridOpacity: 0.35,
    landFill: "#23314f", landStroke: "#5d7aab", landStrokeW: 1.1,
    indiaFill: "#2f4566", indiaStroke: "#FF914D",
    labelColor: "#9bb0d4", indiaLabelColor: "#FF914D",
    oceanLabelColor: "#4a6f9e",
    cityColor: "#7d97c4",
    routeColor: "#4a6694", flightRouteColor: "#00D9C0",
    shipHull: "#2a3550", shipDeck: "#3d5378", shipOutline: "#5a7aa0",
    planeColor: "#e7ecf6",
    labelFont: "Inter, sans-serif",
    panelBorder: "rgba(124,144,184,0.18)",
    vignette: false,
  },
  atlas: {
    oceanTop: "#1c3b42", oceanBottom: "#0f2228",
    glowColor: "#2a4a48", glowOpacity: 0.5,
    gridColor: "#c9a35f", gridOpacity: 0.1,
    landFill: "#d8c19a", landStroke: "#8a6432", landStrokeW: 1.3,
    indiaFill: "#e3c98e", indiaStroke: "#b8761c",
    labelColor: "#4a3a22", indiaLabelColor: "#8a4f14",
    oceanLabelColor: "#cdb988",
    cityColor: "#5c4a2e",
    routeColor: "#caa55a", flightRouteColor: "#d4af37",
    shipHull: "#4a3520", shipDeck: "#6b4a26", shipOutline: "#d4af37",
    planeColor: "#f3e6c8",
    labelFont: "Georgia, 'Times New Roman', serif",
    panelBorder: "rgba(212,175,55,0.35)",
    vignette: true,
  },
  clean: {
    oceanTop: "#1a6fa8", oceanBottom: "#0f4d7a",
    glowColor: "#2580b8", glowOpacity: 0.25,
    gridColor: "#5fa3cf", gridOpacity: 0.18,
    landFill: "#f4f1e8", landStroke: "#8c9098", landStrokeW: 1,
    indiaFill: "#ffe9c2", indiaStroke: "#d9842e",
    labelColor: "#2e3338", indiaLabelColor: "#b85c0f",
    oceanLabelColor: "#cfe6f5",
    cityColor: "#3a4148",
    routeColor: "#aee0f5", flightRouteColor: "#ffffff",
    shipHull: "#3a4148", shipDeck: "#5a6168", shipOutline: "#f4f1e8",
    planeColor: "#ffffff",
    labelFont: "Inter, sans-serif",
    panelBorder: "rgba(95,163,207,0.4)",
    vignette: false,
  },
};

function WorldMapPanel({ trades, accountCcy, theme = "terminal" }) {
  const T = MAP_THEMES[theme] || MAP_THEMES.terminal;
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  const hourUTC = now.getUTCHours() + now.getUTCMinutes() / 60;
  const W = MAP_W, H = MAP_H;

  const openExchanges = useMemo(() => EXCHANGES.filter(ex => isExchangeOpen(ex, hourUTC, now)), [hourUTC, now]);
  const overlapLabel = useMemo(() => getActiveOverlap(hourUTC), [hourUTC]);

  const sessionPerf = useMemo(() => {
    const closed = trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
    return FX_SESSIONS.map(s => {
      const list = closed.filter(t => t.session === s.name || (t.session === "London/NY Overlap" && (s.name === "London" || s.name === "New York")));
      const pnl = list.reduce((sum, t) => sum + (t.metrics.pnlInAccountCcy || 0), 0);
      const wins = list.filter(t => t.metrics.result === "Win").length;
      const open = isFxSessionOpen(s, hourUTC);
      return {
        ...s, count: list.length, pnl, winRate: list.length ? (wins / list.length) * 100 : 0, open,
        countdown: open ? fxHoursUntilClose(s, hourUTC) : fxHoursUntilOpen(s, hourUTC),
      };
    });
  }, [trades, hourUTC]);

  return (
    <div className={`worldmap-panel theme-${theme}`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="worldmap-svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          <radialGradient id="mapGlow" cx="50%" cy="38%" r="75%">
            <stop offset="0%" stopColor={T.glowColor} stopOpacity={T.glowOpacity} />
            <stop offset="100%" stopColor={T.oceanBottom} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="oceanGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={T.oceanTop} />
            <stop offset="100%" stopColor={T.oceanBottom} />
          </linearGradient>
          {EXCHANGES.map(ex => (
            <radialGradient id={`exGlow-${ex.code}`} key={ex.code} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={ex.color} stopOpacity="0.55" />
              <stop offset="100%" stopColor={ex.color} stopOpacity="0" />
            </radialGradient>
          ))}
          <filter id="continentGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          {T.vignette && (
            <radialGradient id="atlasVignette" cx="50%" cy="50%" r="72%">
              <stop offset="60%" stopColor="#000" stopOpacity="0" />
              <stop offset="100%" stopColor="#000" stopOpacity="0.35" />
            </radialGradient>
          )}
        </defs>

        <rect x="0" y="0" width={W} height={H} fill="url(#oceanGrad)" />
        <rect x="0" y="0" width={W} height={H} fill="url(#mapGlow)" />

        {/* Lat/lon grid */}
        {Array.from({ length: 9 }).map((_, i) => (
          <line key={`h${i}`} x1="0" y1={(H / 8) * i} x2={W} y2={(H / 8) * i} stroke={T.gridColor} strokeWidth="0.6" opacity={T.gridOpacity} />
        ))}
        {Array.from({ length: 17 }).map((_, i) => (
          <line key={`v${i}`} x1={(W / 16) * i} y1="0" x2={(W / 16) * i} y2={H} stroke={T.gridColor} strokeWidth="0.6" opacity={T.gridOpacity} />
        ))}

        {/* Ocean labels */}
        {OCEAN_LABELS.map((o, i) => (
          <text key={i} x={o.pos[0]} y={o.pos[1]} fontSize="9" letterSpacing="1.5" fill={T.oceanLabelColor} textAnchor="middle" fontFamily={theme === "atlas" ? T.labelFont : "JetBrains Mono, monospace"} opacity="0.75">{o.name}</text>
        ))}

        {/* Continent silhouettes + labels */}
        <g filter="url(#continentGlow)">
          {CONTINENT_PATHS.map(c => (
            <path
              key={c.id}
              d={smoothClosedPath(c.points)}
              fill={c.id === "india" ? T.indiaFill : T.landFill}
              stroke={c.id === "india" ? T.indiaStroke : T.landStroke}
              strokeWidth={c.id === "india" ? T.landStrokeW + 0.4 : T.landStrokeW}
              strokeLinejoin="round"
              opacity={theme === "atlas" ? 1 : 0.94}
            />
          ))}
        </g>
        {CONTINENT_PATHS.filter(c => !["uk", "japan", "srilanka"].includes(c.id)).map(c => (
          <text
            key={c.id}
            x={c.labelPos[0]}
            y={c.labelPos[1]}
            fontSize={c.id === "india" ? "11" : "9.5"}
            fontWeight={c.id === "india" ? "800" : "600"}
            fill={c.id === "india" ? T.indiaLabelColor : T.labelColor}
            textAnchor="middle"
            fontFamily={T.labelFont}
            letterSpacing="0.5"
            opacity={c.id === "india" ? "1" : "0.9"}
          >{c.label.toUpperCase()}</text>
        ))}

        {/* Day/night terminator sweep */}
        {(() => {
          const sunLon = ((hourUTC / 24) * 360 - 180) * -1;
          const [sx] = projectLonLat(sunLon, 0, W, H);
          return (
            <g>
              <line x1={sx} y1="0" x2={sx} y2={H} stroke="#FFB020" strokeWidth="1.2" opacity={theme === "atlas" ? 0.25 : 0.4} strokeDasharray="3,5" />
              <rect x={sx - 60} y="0" width="60" height={H} fill="#FFB020" opacity="0.02" />
            </g>
          );
        })()}

        {/* Shipping lanes — cargo vessel silhouette with wake trail */}
        {SHIPPING_LANES.map(lane => {
          const d = flightPathD(lane, W, H);
          return (
            <g key={lane.id}>
              <path d={d} fill="none" stroke={T.routeColor} strokeWidth={theme === "atlas" ? 1 : 0.8} opacity={theme === "atlas" ? 0.55 : 0.3} strokeDasharray={theme === "atlas" ? "0" : "1,3"} />
              <g>
                <g opacity="0.35">
                  <circle r="1.4" fill={T.shipOutline}>
                    <animateMotion dur={`${lane.dur}s`} repeatCount="indefinite" path={d} rotate="auto" begin="-0.4s" />
                  </circle>
                </g>
                <g>
                  <animateMotion dur={`${lane.dur}s`} repeatCount="indefinite" path={d} rotate="auto" />
                  <path d="M-7,1.6 L7,1.6 L9,3 L6,4.4 L-6,4.4 L-8,3 Z" fill={T.shipHull} stroke={T.shipOutline} strokeWidth="0.3" />
                  {theme === "atlas" ? (
                    <>
                      <line x1="-1" y1="-7" x2="-1" y2="1.6" stroke={T.shipOutline} strokeWidth="0.5" />
                      <path d="M-1,-7 L5,-3.5 L-1,-1.5 Z" fill="#f3e6c8" opacity="0.92" />
                      <path d="M-1,-6 L-5,-2 L-1,-0.5 Z" fill="#f3e6c8" opacity="0.8" />
                    </>
                  ) : (
                    <>
                      <rect x="-5.5" y="-1.2" width="3" height="2.8" fill="#7C5CFF" opacity="0.85" />
                      <rect x="-2" y="-1.6" width="3" height="3.2" fill="#00D9C0" opacity="0.85" />
                      <rect x="1.5" y="-1.2" width="3" height="2.8" fill="#FFB020" opacity="0.85" />
                      <rect x="4.5" y="-2.2" width="2" height="3.8" fill={T.shipDeck} />
                    </>
                  )}
                </g>
              </g>
            </g>
          );
        })}

        {/* Flight routes + animated aircraft with shadow */}
        {FLIGHT_ROUTES.map(route => {
          const d = flightPathD(route, W, H);
          return (
            <g key={route.id}>
              <path d={d} fill="none" stroke={T.flightRouteColor} strokeWidth={theme === "atlas" ? 0.9 : 0.5} opacity={theme === "atlas" ? 0.5 : 0.2} strokeDasharray={theme === "atlas" ? "0" : "2,3"} />
              <g>
                <animateMotion dur={`${route.dur}s`} repeatCount="indefinite" path={d} rotate="auto" />
                <ellipse cx="0" cy="1.8" rx="4.5" ry="1" fill="#000" opacity="0.18" />
                <g fill={T.planeColor} opacity="0.95">
                  <path d="M-6,0 L5.5,0 L7.5,0.5 L5.5,1 L-6,1 L-7.5,0.5 Z" />
                  <path d="M-1,0.2 L1.5,0.2 L4,-3.2 L2,-3.2 Z" />
                  <path d="M-1,0.8 L1.5,0.8 L4,4.2 L2,4.2 Z" />
                  <path d="M-6,0.1 L-5,0.1 L-6.6,-1.8 L-7.2,-1.6 Z" />
                </g>
              </g>
            </g>
          );
        })}

        {/* Reference cities (non-exchange, for geographic orientation) */}
        {REFERENCE_CITIES.map(c => {
          const [x, y] = projectLonLat(c.lon, c.lat, W, H);
          return (
            <g key={c.name}>
              <circle cx={x} cy={y} r="1.6" fill={T.cityColor} />
              <text x={x} y={y - 7} fontSize="7.5" fill={T.cityColor} textAnchor="middle" fontFamily={T.labelFont}>{c.name}</text>
            </g>
          );
        })}

        {/* Exchange glow + markers */}
        {EXCHANGES.map(ex => {
          const open = isExchangeOpen(ex, hourUTC, now);
          const [bx, by] = projectLonLat(ex.lon, ex.lat, W, H);
          const [ox, oy] = ex.offsetMarker || [0, 0];
          const x = bx + ox, y = by + oy;
          return (
            <g key={ex.code}>
              {open && (
                <>
                  <circle cx={x} cy={y} r="30" fill={`url(#exGlow-${ex.code})`}>
                    <animate attributeName="r" values="24;34;24" dur="3s" repeatCount="indefinite" />
                  </circle>
                  <circle cx={x} cy={y} r="8" fill="none" stroke={ex.color} strokeWidth="1">
                    <animate attributeName="r" values="5;14;5" dur="2.2s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.9;0;0.9" dur="2.2s" repeatCount="indefinite" />
                  </circle>
                </>
              )}
              <circle cx={x} cy={y} r={open ? 3.5 : 2.2} fill={open ? ex.color : "#4a5a78"} stroke={open ? "#0a0e17" : "none"} strokeWidth="1" />
              <text x={x} y={y - 9} fontSize="8" fontWeight={open ? "700" : "400"} fill={open ? ex.color : "#7484a3"} textAnchor="middle" fontFamily="JetBrains Mono, monospace">{ex.short}</text>
            </g>
          );
        })}

        {T.vignette && <rect x="0" y="0" width={W} height={H} fill="url(#atlasVignette)" />}
      </svg>

      <div className="worldmap-top-stack">
        <div className="worldmap-status-strip">
          <span className="wms-label">LIVE EXCHANGES</span>
          {openExchanges.length === 0 ? (
            <span className="wms-empty">All major exchanges closed</span>
          ) : openExchanges.slice(0, 5).map(ex => (
            <span key={ex.code} className="wms-chip" style={{ "--xc": ex.color }}><span className="wms-dot" />{ex.short}</span>
          ))}
          {openExchanges.length > 5 && <span className="wms-more">+{openExchanges.length - 5} more</span>}
        </div>
        {overlapLabel && (
          <div className="overlap-banner"><Zap size={12} /> {overlapLabel} — High Liquidity Period</div>
        )}
      </div>

      <div className="worldmap-overlay-cards">
        {sessionPerf.map(s => (
          <div className={`session-float-card ${s.open ? "is-open" : ""}`} key={s.name} style={{ "--zc": s.color }}>
            <div className="sfc-top">
              <span className="sfc-dot" />
              <span className="sfc-name">{s.name}</span>
              <span className="sfc-status">{s.open ? "OPEN" : "CLOSED"}</span>
            </div>
            <div className="sfc-countdown">{s.open ? "closes in" : "opens in"} <strong>{fmtHoursAsClock(s.countdown)}</strong></div>
            <div className="sfc-stats">
              <div><span className="sfc-num">{s.count}</span><span className="sfc-lbl">trades</span></div>
              <div><span className={`sfc-num ${s.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(s.pnl, accountCcy)}</span><span className="sfc-lbl">P&L</span></div>
              <div><span className="sfc-num">{s.winRate.toFixed(0)}%</span><span className="sfc-lbl">win rate</span></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* =========================================================================
   MARKET STATUS PANEL — per-exchange local time, status, open/close, session
   ========================================================================= */

function MarketStatusPanel() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const hourUTC = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  const ist = toIST(now);

  return (
    <div className="market-status-table">
      <div className="mst-head">
        <span>Exchange</span><span>Local Time</span><span className="mst-ist-head">IST Now</span><span>Status</span><span>Local Hours</span><span className="mst-ist-head">IST Hours</span><span>Session</span>
      </div>
      {EXCHANGES.map(ex => {
        const open = isExchangeOpen(ex, hourUTC, now);
        const localTime = exchangeLocalTime(ex, now);
        const opensIST = localHourToIST(ex.openLocal, ex.tz, now);
        const closesIST = localHourToIST(ex.closeLocal, ex.tz, now);
        return (
          <div className={`mst-row ${open ? "is-open" : ""}`} key={ex.code}>
            <span className="mst-name"><span className="mst-dot" style={{ background: open ? ex.color : "#4a5a78" }} />{ex.name}</span>
            <span className="mst-time">{localTime.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
            <span className="mst-ist">{ist.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
            <span className={`mst-badge ${open ? "open" : "closed"}`}>{open ? "OPEN" : "CLOSED"}</span>
            <span className="mst-clock">{fmtLocalHourLabel(ex.openLocal)} – {fmtLocalHourLabel(ex.closeLocal)}</span>
            <span className="mst-clock mst-ist-clock">{fmtLocalHourLabel(opensIST)} – {fmtLocalHourLabel(closesIST)}</span>
            <span className="mst-session">{ex.session}</span>
          </div>
        );
      })}
    </div>
  );
}

/* =========================================================================
   GITHUB-STYLE PERFORMANCE CALENDAR (compact)
   ========================================================================= */

function PerformanceCalendar({ trades, accountCcy, weeks = 18 }) {
  const dayMap = useMemo(() => {
    const m = {};
    trades.forEach(t => {
      if (t.metrics?.pnl === null || t.metrics?.pnl === undefined) return;
      const dk = t.date;
      m[dk] = (m[dk] || 0) + (t.metrics.pnlInAccountCcy || 0);
    });
    return m;
  }, [trades]);

  const today = new Date();
  const cells = [];
  const totalDays = weeks * 7;
  const start = new Date(today);
  start.setDate(start.getDate() - totalDays + 1);
  start.setDate(start.getDate() - start.getDay());

  for (let i = 0; i < totalDays + 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    if (d > today) break;
    const dk = dateKey(d);
    const pnl = dayMap[dk];
    cells.push({ date: d, dk, pnl });
  }
  const colCount = Math.ceil(cells.length / 7);

  // Month label for each column: show the month name on the first column where that month's 1st-of-month
  // (or the very first visible day of that month) falls, so labels don't repeat every single week.
  const monthLabels = [];
  let lastMonth = null;
  for (let col = 0; col < colCount; col++) {
    const cell = cells[col * 7];
    if (!cell) { monthLabels.push(null); continue; }
    const m = cell.date.getMonth();
    if (m !== lastMonth) {
      monthLabels.push(cell.date.toLocaleDateString(undefined, { month: "short" }));
      lastMonth = m;
    } else {
      monthLabels.push(null);
    }
  }

  const dayLabels = ["", "Mon", "", "Wed", "", "Fri", ""];

  return (
    <div className="cal-wrap">
      <div className="cal-scroll">
        <div className="cal-month-row" style={{ gridTemplateColumns: `28px repeat(${colCount}, 10px)` }}>
          <span />
          {monthLabels.map((label, i) => (
            <span key={i} className="cal-month-label" style={{ gridColumn: i + 2 }}>{label || ""}</span>
          ))}
        </div>
        <div className="cal-body-row">
          <div className="cal-day-labels">
            {dayLabels.map((d, i) => <span key={i} className="cal-day-label">{d}</span>)}
          </div>
          <div className="cal-grid" style={{ gridTemplateColumns: `repeat(${colCount}, 10px)` }}>
            {Array.from({ length: colCount * 7 }).map((_, idx) => {
              const col = Math.floor(idx / 7);
              const row = idx % 7;
              const cellIdx = col * 7 + row;
              const cell = cells[cellIdx];
              if (!cell) return <div key={idx} className="cal-cell cal-empty" style={{ gridColumn: col + 1, gridRow: row + 1 }} />;
              let cls = "cal-empty";
              if (cell.pnl !== undefined) cls = cell.pnl > 0 ? "cal-win" : cell.pnl < 0 ? "cal-loss" : "cal-flat";
              return (
                <div
                  key={idx}
                  className={`cal-cell ${cls}`}
                  style={{ gridColumn: col + 1, gridRow: row + 1 }}
                  title={`${fmtDate(cell.date)}${cell.pnl !== undefined ? `: ${fmtMoney(cell.pnl, accountCcy)}` : ": no trades"}`}
                />
              );
            })}
          </div>
        </div>
      </div>
      <div className="cal-legend">
        <span className="cal-cell cal-loss" /> Loss
        <span className="cal-cell cal-flat" /> Flat
        <span className="cal-cell cal-win" /> Profit
        <span className="cal-cell cal-empty" /> No trades
      </div>
    </div>
  );
}

/* =========================================================================
   EQUITY CURVE CHART
   ========================================================================= */

function EquityCurveChart({ data, accountCcy, height = 200 }) {
  if (!data || data.length === 0) {
    return <EmptyState icon={Activity} title="No equity data yet" body="Log your first closed trade to see your equity curve." />;
  }
  const W = 100;
  const H = height;
  const values = data.map(d => d.equity);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 0);
  const range = max - min || 1;
  const pts = data.map((d, i) => {
    const x = (i / Math.max(data.length - 1, 1)) * W;
    const y = H - ((d.equity - min) / range) * (H - 20) - 10;
    return [x, y];
  });
  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]},${p[1]}`).join(" ");
  const zeroY = H - ((0 - min) / range) * (H - 20) - 10;
  const areaD = `${pathD} L${pts[pts.length - 1][0]},${zeroY} L${pts[0][0]},${zeroY} Z`;
  const last = values[values.length - 1];
  const positive = last >= 0;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="equity-svg" preserveAspectRatio="none">
      <defs>
        <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={positive ? "#00D9C0" : "#FF5C5C"} stopOpacity="0.35" />
          <stop offset="100%" stopColor={positive ? "#00D9C0" : "#FF5C5C"} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1={zeroY} x2={W} y2={zeroY} stroke="#3a4a68" strokeWidth="0.3" strokeDasharray="1,1" />
      <path d={areaD} fill="url(#eqFill)" stroke="none" />
      <path d={pathD} fill="none" stroke={positive ? "#00D9C0" : "#FF5C5C"} strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* =========================================================================
   IMAGE UPLOAD
   ========================================================================= */

function ImageUploadSlot({ label, value, onChange }) {
  const inputRef = useRef(null);
  const handleFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onChange(reader.result);
    reader.readAsDataURL(file);
  };
  return (
    <div className="img-slot">
      <div className="img-slot-label">{label}</div>
      {value ? (
        <div className="img-slot-preview">
          <img src={value} alt={label} />
          <button className="img-slot-remove" onClick={() => onChange(null)}><X size={13} /></button>
        </div>
      ) : (
        <button className="img-slot-empty" onClick={() => inputRef.current?.click()}>
          <Camera size={18} />
          <span>Upload</span>
        </button>
      )}
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => handleFile(e.target.files?.[0])} />
    </div>
  );
}

/* =========================================================================
   ADDITIONAL DASHBOARD CHARTS — Win/Loss donut, P&L by symbol, rolling win rate
   ========================================================================= */

function WinLossDonut({ wins, losses, breakeven = 0 }) {
  const total = wins + losses + breakeven;
  if (total === 0) return <EmptyState icon={Target} title="No closed trades" body="Win/loss split will appear once trades close." />;
  const r = 42, cx = 60, cy = 60, circumference = 2 * Math.PI * r;
  const winFrac = wins / total, lossFrac = losses / total, beFrac = breakeven / total;
  const winLen = winFrac * circumference;
  const lossLen = lossFrac * circumference;
  const beLen = beFrac * circumference;
  const winRate = (wins / total) * 100;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 120 120" className="donut-svg">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(124,144,184,0.12)" strokeWidth="14" />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#00D9C0" strokeWidth="14"
          strokeDasharray={`${winLen} ${circumference - winLen}`} strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`} />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#FF5C5C" strokeWidth="14"
          strokeDasharray={`${lossLen} ${circumference - lossLen}`} strokeDashoffset={-winLen} strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`} />
        {beLen > 0 && (
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#FFB020" strokeWidth="14"
            strokeDasharray={`${beLen} ${circumference - beLen}`} strokeDashoffset={-(winLen + lossLen)} strokeLinecap="round"
            transform={`rotate(-90 ${cx} ${cy})`} />
        )}
        <text x={cx} y={cy - 3} textAnchor="middle" fontSize="20" fontWeight="700" fill="#e7ecf6" fontFamily="Space Grotesk, sans-serif">{winRate.toFixed(0)}%</text>
        <text x={cx} y={cy + 14} textAnchor="middle" fontSize="8" fill="#5a6580" fontFamily="JetBrains Mono, monospace">WIN RATE</text>
      </svg>
      <div className="donut-legend">
        <div className="donut-legend-row"><span className="dl-dot" style={{ background: "#00D9C0" }} /> Wins <span className="dl-count">{wins}</span></div>
        <div className="donut-legend-row"><span className="dl-dot" style={{ background: "#FF5C5C" }} /> Losses <span className="dl-count">{losses}</span></div>
        {breakeven > 0 && <div className="donut-legend-row"><span className="dl-dot" style={{ background: "#FFB020" }} /> Breakeven <span className="dl-count">{breakeven}</span></div>}
      </div>
    </div>
  );
}

function PnlBySymbolChart({ trades, ccy }) {
  const data = useMemo(() => {
    const grouped = groupBy(trades, t => t.symbol);
    return Object.entries(grouped)
      .map(([symbol, list]) => ({ symbol, pnl: list.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0) }))
      .sort((a, b) => b.pnl - a.pnl)
      .slice(0, 8);
  }, [trades]);

  if (data.length === 0) return <EmptyState icon={BarChart3} title="No symbol data yet" body="P&L by instrument will appear once you log trades." />;

  const maxAbs = Math.max(...data.map(d => Math.abs(d.pnl)), 1);

  return (
    <div className="bar-chart">
      {data.map(d => (
        <div className="bar-row" key={d.symbol}>
          <span className="bar-label">{d.symbol}</span>
          <div className="bar-track">
            <div
              className={`bar-fill ${d.pnl >= 0 ? "pos" : "neg"}`}
              style={{ width: `${(Math.abs(d.pnl) / maxAbs) * 100}%` }}
            />
          </div>
          <span className={`bar-value ${d.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(d.pnl, ccy)}</span>
        </div>
      ))}
    </div>
  );
}

function RollingWinRateChart({ trades }) {
  const sorted = useMemo(
    () => [...trades].sort((a, b) => new Date(a.date + "T" + (a.time || "00:00")) - new Date(b.date + "T" + (b.time || "00:00"))),
    [trades]
  );
  const WINDOW = 10;
  const rolling = useMemo(() => {
    const out = [];
    for (let i = 0; i < sorted.length; i++) {
      const slice = sorted.slice(Math.max(0, i - WINDOW + 1), i + 1);
      const wins = slice.filter(t => t.metrics.result === "Win").length;
      out.push((wins / slice.length) * 100);
    }
    return out;
  }, [sorted]);

  if (rolling.length < 2) return <EmptyState icon={Activity} title="Need more trades" body="Rolling win rate needs at least a couple of closed trades." />;

  const W = 100, H = 140;
  const pts = rolling.map((v, i) => {
    const x = (i / Math.max(rolling.length - 1, 1)) * W;
    const y = H - (v / 100) * (H - 16) - 8;
    return [x, y];
  });
  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]},${p[1]}`).join(" ");
  const last = rolling[rolling.length - 1];
  const midY = H - (50 / 100) * (H - 16) - 8;

  return (
    <div className="rolling-wr">
      <svg viewBox={`0 0 ${W} ${H}`} className="rolling-svg" preserveAspectRatio="none">
        <line x1="0" y1={midY} x2={W} y2={midY} stroke="#3a4a68" strokeWidth="0.4" strokeDasharray="1,1.5" />
        <path d={pathD} fill="none" stroke={last >= 50 ? "#00D9C0" : "#FF5C5C"} strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
        <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="1.6" fill={last >= 50 ? "#00D9C0" : "#FF5C5C"} />
      </svg>
      <div className="rolling-wr-caption">
        <span>Last {Math.min(WINDOW, rolling.length)}-trade rolling win rate</span>
        <span className={`rolling-wr-now ${last >= 50 ? "pos" : "neg"}`}>{last.toFixed(0)}%</span>
      </div>
    </div>
  );
}

/* =========================================================================
   PAGE: DASHBOARD
   ========================================================================= */

function getWeekKey(dateStr) {
  const d = new Date(dateStr);
  const weekStart = new Date(d);
  weekStart.setDate(d.getDate() - d.getDay());
  return dateKey(weekStart);
}

function fmtWeekRange(weekStartKey) {
  const start = new Date(weekStartKey);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const startLabel = start.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const endLabel = end.toLocaleDateString(undefined, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" });
  return `${startLabel} – ${endLabel}`;
}

function DashboardPage({ setPage, setReviewTradeId }) {
  const app = useApp();
  const ccy = app.activeAccount?.currency || "USD";
  const stats = useMemo(() => computeStats(app.trades, ccy), [app.trades, ccy]);
  const [tradeView, setTradeView] = useState("recent"); // recent | date | week | custom
  const todayStr = dateKey(new Date());
  const [rangeStart, setRangeStart] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 6); return dateKey(d); });
  const [rangeEnd, setRangeEnd] = useState(todayStr);
  const recentTrades = useMemo(() => [...app.trades].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6), [app.trades]);
  const allTradesByDate = useMemo(() => [...app.trades].sort((a, b) => new Date(b.date + "T" + (b.time || "00:00")) - new Date(a.date + "T" + (a.time || "00:00"))), [app.trades]);
  const tradesByWeek = useMemo(() => {
    const grouped = groupBy(app.trades, t => getWeekKey(t.date));
    return Object.entries(grouped)
      .sort((a, b) => new Date(b[0]) - new Date(a[0]))
      .map(([weekKey, list]) => {
        const closed = list.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
        const pnl = closed.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
        const wins = closed.filter(t => t.metrics.result === "Win").length;
        return { weekKey, trades: list.sort((a, b) => new Date(b.date) - new Date(a.date)), pnl, count: list.length, winRate: closed.length ? (wins / closed.length) * 100 : 0 };
      });
  }, [app.trades]);
  const tradesInRange = useMemo(() => {
    return app.trades
      .filter(t => t.date >= rangeStart && t.date <= rangeEnd)
      .sort((a, b) => new Date(b.date + "T" + (b.time || "00:00")) - new Date(a.date + "T" + (a.time || "00:00")));
  }, [app.trades, rangeStart, rangeEnd]);
  const rangeStats = useMemo(() => {
    const closed = tradesInRange.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
    const pnl = closed.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
    const wins = closed.filter(t => t.metrics.result === "Win").length;
    const losses = closed.filter(t => t.metrics.result === "Loss").length;
    return { count: tradesInRange.length, closedCount: closed.length, pnl, wins, losses, winRate: closed.length ? (wins / closed.length) * 100 : 0 };
  }, [tradesInRange]);
  const closedTrades = useMemo(() => app.trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined), [app.trades]);
  const breakevenCount = useMemo(() => closedTrades.filter(t => t.metrics.result === "Breakeven").length, [closedTrades]);

  // startingBalance is the fixed deposit baseline. Overall P&L is always computed fresh as
  // startingBalance + sum of trade P&L — never read from a separately-mutated balance field,
  // which can drift out of sync with the actual trade history.
  const startingBalance = app.activeAccount?.startingBalance ?? app.activeAccount?.balance ?? 0;
  const initialBalance = startingBalance;

  // P&L period scoping: "all" shows lifetime totals, "custom" shows only the picked date range
  const [pnlPeriodMode, setPnlPeriodMode] = useState("all"); // all | custom
  const [pnlRangeStart, setPnlRangeStart] = useState(rangeStart);
  const [pnlRangeEnd, setPnlRangeEnd] = useState(rangeEnd);
  const [showPnlPicker, setShowPnlPicker] = useState(false);

  const pnlScopedTrades = useMemo(() => {
    if (pnlPeriodMode === "all") return closedTrades;
    return closedTrades.filter(t => t.date >= pnlRangeStart && t.date <= pnlRangeEnd);
  }, [closedTrades, pnlPeriodMode, pnlRangeStart, pnlRangeEnd]);

  const scopedProfit = useMemo(() => pnlScopedTrades.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0), [pnlScopedTrades]);
  const currentProfit = scopedProfit;
  const overallPnl = startingBalance + scopedProfit;
  const profitPct = initialBalance > 0 ? (currentProfit / initialBalance) * 100 : 0;
  const pnlScopedWinRate = useMemo(() => {
    if (pnlScopedTrades.length === 0) return 0;
    const wins = pnlScopedTrades.filter(t => t.metrics.result === "Win").length;
    return (wins / pnlScopedTrades.length) * 100;
  }, [pnlScopedTrades]);

  const periodPnl = useMemo(() => {
    const now = new Date();
    const todayKey = dateKey(now);
    const weekStart = new Date(now); weekStart.setDate(now.getDate() - now.getDay());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const daily = closedTrades.filter(t => t.date === todayKey).reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
    const weekly = closedTrades.filter(t => new Date(t.date) >= weekStart).reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
    const monthly = closedTrades.filter(t => new Date(t.date) >= monthStart).reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
    return { daily, weekly, monthly };
  }, [closedTrades]);

  const avgRiskReward = useMemo(() => {
    const withRR = closedTrades.filter(t => t.metrics.riskReward !== null && t.metrics.riskReward !== undefined && isFinite(t.metrics.riskReward));
    if (withRR.length === 0) return null;
    return withRR.reduce((s, t) => s + t.metrics.riskReward, 0) / withRR.length;
  }, [closedTrades]);

  return (
    <div className="page page-dashboard">
      <div className="page-head">
        <div>
          <h1 className="page-title">Command Center</h1>
          <p className="page-sub">Live global session map &amp; performance overview</p>
        </div>
        <button className="btn btn-primary" onClick={() => setPage("addtrade")}>
          <PlusCircle size={15} /> Log Trade
        </button>
      </div>

      <div className="overall-pnl-banner">
        <div className="opb-left">
          <div className="opb-label-row">
            <span className="opb-label">Overall P&amp;L <span className="opb-formula">(Balance + Profit)</span></span>
            <div className="opb-period-toggle">
              <button className={pnlPeriodMode === "all" ? "active" : ""} onClick={() => setPnlPeriodMode("all")}>All Time</button>
              <button className={pnlPeriodMode === "custom" ? "active" : ""} onClick={() => setShowPnlPicker(true)}>Custom</button>
            </div>
          </div>
          <button className="opb-value-btn" onClick={() => setShowPnlPicker(true)}>
            <span className={`opb-value ${overallPnl >= initialBalance ? "pos" : "neg"}`}>{fmtMoney(overallPnl, ccy)}</span>
            <Calendar size={16} className="opb-cal-icon" />
          </button>
          <span className="opb-meta">
            {fmtMoney(initialBalance, ccy)} balance <span className="opb-plus">+</span> <span className={currentProfit >= 0 ? "pos" : "neg"}>{currentProfit >= 0 ? "+" : ""}{fmtMoney(currentProfit, ccy)}</span> profit
            {pnlPeriodMode === "custom" ? ` · ${fmtDate(pnlRangeStart)} – ${fmtDate(pnlRangeEnd)}` : ` · ${app.activeAccount?.name}`}
          </span>
        </div>
        <div className="opb-right">
          <div className="opb-stat"><span className={`opb-stat-num ${profitPct >= 0 ? "pos" : "neg"}`}>{profitPct >= 0 ? "+" : ""}{fmtPct(profitPct)}</span><span className="opb-stat-lbl">Profit %</span></div>
          <div className="opb-stat"><span className="opb-stat-num">{fmtPct(pnlPeriodMode === "custom" ? pnlScopedWinRate : stats.winRate, 0)}</span><span className="opb-stat-lbl">Win Rate</span></div>
          <div className="opb-stat"><span className="opb-stat-num">{avgRiskReward !== null ? `1:${fmtNum(avgRiskReward)}` : "—"}</span><span className="opb-stat-lbl">Avg R:R</span></div>
        </div>

        {showPnlPicker && (
          <div className="pnl-picker-overlay" onClick={() => setShowPnlPicker(false)}>
            <div className="pnl-picker-panel" onClick={e => e.stopPropagation()}>
              <div className="pnl-picker-head">
                <span>Select P&amp;L Period</span>
                <button className="modal-close" onClick={() => setShowPnlPicker(false)}><X size={16} /></button>
              </div>
              <div className="pnl-picker-quick">
                <button onClick={() => { const d = new Date(); d.setDate(d.getDate() - 6); setPnlRangeStart(dateKey(d)); setPnlRangeEnd(todayStr); }}>Last 7 days</button>
                <button onClick={() => { const d = new Date(); d.setDate(d.getDate() - 29); setPnlRangeStart(dateKey(d)); setPnlRangeEnd(todayStr); }}>Last 30 days</button>
                <button onClick={() => { const d = new Date(); d.setDate(d.getDate() - d.getDay() - 7); const e = new Date(d); e.setDate(d.getDate() + 6); setPnlRangeStart(dateKey(d)); setPnlRangeEnd(dateKey(e)); }}>Last week</button>
                <button onClick={() => { const now = new Date(); const s = new Date(now.getFullYear(), now.getMonth() - 1, 1); const e = new Date(now.getFullYear(), now.getMonth(), 0); setPnlRangeStart(dateKey(s)); setPnlRangeEnd(dateKey(e)); }}>Last month</button>
              </div>

              <Field label="Or pick a specific month" hint="Only months with trades are listed">
                <Select
                  value=""
                  onChange={e => {
                    if (!e.target.value) return;
                    const [y, m] = e.target.value.split("-").map(Number);
                    const s = new Date(y, m - 1, 1);
                    const en = new Date(y, m, 0);
                    setPnlRangeStart(dateKey(s));
                    setPnlRangeEnd(dateKey(en));
                  }}
                >
                  <option value="">Select month…</option>
                  {[...new Set(closedTrades.map(t => t.date.slice(0, 7)))].sort().reverse().map(ym => (
                    <option key={ym} value={ym}>{new Date(ym + "-02").toLocaleDateString(undefined, { month: "long", year: "numeric" })}</option>
                  ))}
                </Select>
              </Field>

              <div className="pnl-picker-divider">or choose exact dates</div>

              <div className="form-row form-row-2">
                <Field label="From"><Input type="date" value={pnlRangeStart} max={pnlRangeEnd} onChange={e => setPnlRangeStart(e.target.value)} /></Field>
                <Field label="To"><Input type="date" value={pnlRangeEnd} min={pnlRangeStart} max={todayStr} onChange={e => setPnlRangeEnd(e.target.value)} /></Field>
              </div>
              <div className="pnl-picker-preview">
                <span>Preview:</span>
                <span className={pnlScopedTrades.length && pnlScopedTrades.reduce((s,t)=>s+(t.metrics.pnlInAccountCcy||0),0) >= 0 ? "pos" : "neg"}>
                  {fmtMoney(closedTrades.filter(t => t.date >= pnlRangeStart && t.date <= pnlRangeEnd).reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0), ccy)}
                </span>
                <span className="pnl-picker-preview-count">({closedTrades.filter(t => t.date >= pnlRangeStart && t.date <= pnlRangeEnd).length} trades)</span>
              </div>
              <button className="btn btn-primary btn-block" onClick={() => { setPnlPeriodMode("custom"); setShowPnlPicker(false); }}>Apply Range</button>
            </div>
          </div>
        )}
      </div>

      <div className="period-pnl-row">
        <div className="ppr-card">
          <span className="ppr-label">Daily P&amp;L</span>
          <span className={`ppr-value ${periodPnl.daily >= 0 ? "pos" : "neg"}`}>{periodPnl.daily >= 0 ? "+" : ""}{fmtMoney(periodPnl.daily, ccy)}</span>
        </div>
        <div className="ppr-card">
          <span className="ppr-label">Weekly P&amp;L</span>
          <span className={`ppr-value ${periodPnl.weekly >= 0 ? "pos" : "neg"}`}>{periodPnl.weekly >= 0 ? "+" : ""}{fmtMoney(periodPnl.weekly, ccy)}</span>
        </div>
        <div className="ppr-card">
          <span className="ppr-label">Monthly P&amp;L</span>
          <span className={`ppr-value ${periodPnl.monthly >= 0 ? "pos" : "neg"}`}>{periodPnl.monthly >= 0 ? "+" : ""}{fmtMoney(periodPnl.monthly, ccy)}</span>
        </div>
      </div>

      <div className="map-theme-row">
        <span className="map-theme-label">Map Style</span>
        <div className="map-theme-toggle">
          <button className={(!app.settings.mapTheme || app.settings.mapTheme === "terminal") ? "active" : ""} onClick={() => app.saveSettings({ ...app.settings, mapTheme: "terminal" })}>Terminal</button>
          <button className={app.settings.mapTheme === "clean" ? "active" : ""} onClick={() => app.saveSettings({ ...app.settings, mapTheme: "clean" })}>Classic Atlas</button>
          <button className={app.settings.mapTheme === "atlas" ? "active" : ""} onClick={() => app.saveSettings({ ...app.settings, mapTheme: "atlas" })}>Antique Atlas</button>
        </div>
      </div>

      <WorldMapPanel trades={app.trades} accountCcy={ccy} theme={app.settings.mapTheme || "terminal"} />

      <GlassCard title="Global Market Status" icon={Globe2}>
        <MarketStatusPanel />
      </GlassCard>

      <div className="stat-grid">
        <StatTile label="Total P&L" value={fmtMoney(stats.totalPnl, ccy)} trend={stats.totalPnl >= 0 ? "up" : "down"} icon={DollarSign} sub={`${stats.total} closed trades`} />
        <StatTile label="Win Rate" value={fmtPct(stats.winRate)} trend={stats.winRate >= 50 ? "up" : "down"} icon={Target} sub={`${stats.wins}W / ${stats.losses}L`} />
        <StatTile label="Profit Factor" value={stats.profitFactor === Infinity ? "∞" : fmtNum(stats.profitFactor)} icon={Zap} sub="Gross win ÷ gross loss" />
        <StatTile label="Expectancy" value={fmtMoney(stats.expectancy, ccy)} trend={stats.expectancy >= 0 ? "up" : "down"} icon={Activity} sub="Avg P&L per trade" />
        <StatTile label="Max Drawdown" value={fmtMoney(stats.maxDD, ccy)} trend="down" icon={TrendingDown} sub="Peak to trough" />
        <StatTile label="Risk Consistency" value={fmtPct(stats.riskConsistency, 0)} icon={ShieldAlert} sub="Trades within risk limit" />
      </div>

      <div className="dashboard-cols">
        <GlassCard title="Equity Curve" icon={TrendingUp} className="col-span-2">
          <EquityCurveChart data={stats.equityCurve} accountCcy={ccy} height={220} />
        </GlassCard>

        <GlassCard title="Performance Calendar" icon={Calendar}>
          <PerformanceCalendar trades={app.trades} accountCcy={ccy} weeks={16} />
        </GlassCard>
      </div>

      <div className="dashboard-cols-3">
        <GlassCard title="Win / Loss Split" icon={Target}>
          <WinLossDonut wins={stats.wins} losses={stats.losses} breakeven={breakevenCount} />
        </GlassCard>

        <GlassCard title="P&L by Instrument" icon={BarChart3}>
          <PnlBySymbolChart trades={closedTrades} ccy={ccy} />
        </GlassCard>

        <GlassCard title="Rolling Win Rate" icon={Activity}>
          <RollingWinRateChart trades={closedTrades} />
        </GlassCard>
      </div>

      <div className="dashboard-cols">
        <GlassCard title="Your Trades" icon={History} className="col-span-2"
          action={<button className="btn-link" onClick={() => setPage("history")}>View all <ChevronRight size={13} /></button>}
        >
          <div className="trade-view-toggle">
            <button className={tradeView === "recent" ? "active" : ""} onClick={() => setTradeView("recent")}>Recent</button>
            <button className={tradeView === "date" ? "active" : ""} onClick={() => setTradeView("date")}>By Date</button>
            <button className={tradeView === "week" ? "active" : ""} onClick={() => setTradeView("week")}>By Week</button>
            <button className={tradeView === "custom" ? "active" : ""} onClick={() => setTradeView("custom")}>Custom Range</button>
          </div>

          {tradeView === "custom" && (
            <div className="custom-range-bar">
              <Field label="From"><Input type="date" value={rangeStart} max={rangeEnd} onChange={e => setRangeStart(e.target.value)} /></Field>
              <Field label="To"><Input type="date" value={rangeEnd} min={rangeStart} max={todayStr} onChange={e => setRangeEnd(e.target.value)} /></Field>
              <div className="custom-range-stats">
                <span className="crs-item"><span className="crs-num">{rangeStats.count}</span><span className="crs-lbl">trades</span></span>
                <span className="crs-item"><span className={`crs-num ${rangeStats.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(rangeStats.pnl, ccy)}</span><span className="crs-lbl">P&amp;L</span></span>
                <span className="crs-item"><span className="crs-num">{fmtPct(rangeStats.winRate, 0)}</span><span className="crs-lbl">win rate</span></span>
                <span className="crs-item"><span className="crs-num pos">{rangeStats.wins}</span><span className="crs-lbl">wins</span></span>
                <span className="crs-item"><span className="crs-num neg">{rangeStats.losses}</span><span className="crs-lbl">losses</span></span>
              </div>
            </div>
          )}

          {app.trades.length === 0 ? (
            <EmptyState icon={History} title="No trades yet" body="Your logged trades will appear here." />
          ) : tradeView === "custom" ? (
            tradesInRange.length === 0 ? (
              <EmptyState icon={Calendar} title="No trades in this range" body="Try widening the date range above." />
            ) : (
              <div className="trade-mini-list">
                {tradesInRange.map(t => (
                  <button key={t.id} className="trade-mini-row" onClick={() => { setReviewTradeId(t.id); setPage("review"); }}>
                    <span className={`mini-dir ${t.direction === "Buy" ? "buy" : "sell"}`}>{t.direction === "Buy" ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}</span>
                    <span className="mini-symbol">{t.symbol}</span>
                    <span className="mini-date">{fmtDate(t.date)}</span>
                    <span className="mini-setup">{t.setup || "—"}</span>
                    <span className={`mini-pnl ${(t.metrics?.pnlInAccountCcy || 0) >= 0 ? "pos" : "neg"}`}>
                      {t.metrics?.pnl !== null && t.metrics?.pnl !== undefined ? fmtMoney(t.metrics.pnlInAccountCcy, ccy) : "Open"}
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : tradeView === "week" ? (
            <div className="trade-week-list">
              {tradesByWeek.map(w => (
                <div className="trade-week-group" key={w.weekKey}>
                  <div className="twg-head">
                    <span className="twg-range">Week of {fmtWeekRange(w.weekKey)}</span>
                    <span className="twg-meta">{w.count} trade{w.count === 1 ? "" : "s"} · {fmtPct(w.winRate, 0)} win rate</span>
                    <span className={`twg-pnl ${w.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(w.pnl, ccy)}</span>
                  </div>
                  <div className="trade-mini-list">
                    {w.trades.map(t => (
                      <button key={t.id} className="trade-mini-row" onClick={() => { setReviewTradeId(t.id); setPage("review"); }}>
                        <span className={`mini-dir ${t.direction === "Buy" ? "buy" : "sell"}`}>{t.direction === "Buy" ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}</span>
                        <span className="mini-symbol">{t.symbol}</span>
                        <span className="mini-date">{fmtDate(t.date)}</span>
                        <span className="mini-setup">{t.setup || "—"}</span>
                        <span className={`mini-pnl ${(t.metrics?.pnlInAccountCcy || 0) >= 0 ? "pos" : "neg"}`}>
                          {t.metrics?.pnl !== null && t.metrics?.pnl !== undefined ? fmtMoney(t.metrics.pnlInAccountCcy, ccy) : "Open"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="trade-mini-list">
              {(tradeView === "date" ? allTradesByDate : recentTrades).map(t => (
                <button key={t.id} className="trade-mini-row" onClick={() => { setReviewTradeId(t.id); setPage("review"); }}>
                  <span className={`mini-dir ${t.direction === "Buy" ? "buy" : "sell"}`}>{t.direction === "Buy" ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}</span>
                  <span className="mini-symbol">{t.symbol}</span>
                  <span className="mini-date">{fmtDate(t.date)}</span>
                  <span className="mini-setup">{t.setup || "—"}</span>
                  <span className={`mini-pnl ${(t.metrics?.pnlInAccountCcy || 0) >= 0 ? "pos" : "neg"}`}>
                    {t.metrics?.pnl !== null && t.metrics?.pnl !== undefined ? fmtMoney(t.metrics.pnlInAccountCcy, ccy) : "Open"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard title="Quick Insight" icon={Sparkles} accent="violet">
          <QuickInsightWidget trades={app.trades} ccy={ccy} setPage={setPage} />
        </GlassCard>
      </div>
    </div>
  );
}

function QuickInsightWidget({ trades, ccy, setPage }) {
  const insight = useMemo(() => generateTopInsight(trades), [trades]);
  return (
    <div className="quick-insight">
      {insight ? (
        <>
          <div className="qi-icon"><Brain size={18} /></div>
          <p className="qi-text">{insight}</p>
        </>
      ) : (
        <EmptyState icon={Brain} title="Not enough data" body="Log at least 5 trades to unlock AI insights." />
      )}
      <button className="btn-link" onClick={() => setPage("ai")}>Open AI Insights <ChevronRight size={13} /></button>
    </div>
  );
}

function generateTopInsight(trades) {
  const closed = trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
  if (closed.length < 5) return null;
  const sorted = [...closed].sort((a, b) => new Date(a.date) - new Date(b.date));
  let streak = 0, overtradeFlag = false;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].metrics.result === "Loss") {
      streak++;
      if (streak >= 2) {
        const sameDay = sorted.filter(t => t.date === sorted[i].date);
        if (sameDay.length >= 3) { overtradeFlag = true; break; }
      }
    } else streak = 0;
  }
  if (overtradeFlag) return "You tend to overtrade after two consecutive losses — consider a cooldown rule after back-to-back losers.";

  const bySetup = groupBy(closed, t => t.setup || "Unspecified");
  let best = null;
  Object.entries(bySetup).forEach(([setup, list]) => {
    if (list.length < 3) return;
    const wins = list.filter(t => t.metrics.result === "Win").length;
    const wr = (wins / list.length) * 100;
    if (!best || wr > best.wr) best = { setup, wr, count: list.length };
  });
  if (best) return `Your "${best.setup}" setup has a ${best.wr.toFixed(0)}% win rate across ${best.count} trades — your strongest edge so far.`;
  return "Keep logging trades — patterns will surface as your sample size grows.";
}

/* =========================================================================
   PAGE: ADD TRADE
   ========================================================================= */

function emptyTradeDraft(app) {
  const now = new Date();
  return {
    id: uid("trade"),
    date: dateKey(now),
    time: now.toTimeString().slice(0, 5),
    accountId: app.activeAccountId,
    accountBalance: app.activeAccount?.balance || 0,
    currency: app.activeAccount?.currency || "USD",
    instrumentId: app.instruments[0]?.id || "",
    symbol: app.instruments[0]?.symbol || "",
    session: sessionFromTimestamp(now),
    direction: "Buy",
    entryPrice: "",
    exitPrice: "",
    positionSize: "1",
    lotSize: "0.10",
    stopLoss: "",
    takeProfit: "",
    riskAmount: "",
    rewardAmount: "",
    commission: "0",
    swap: "0",
    slippage: "0",
    setup: "",
    customSetup: "",
    bias: "Neutral",
    strategyId: "",
    emotionBefore: "", emotionDuring: "", emotionAfter: "",
    mistakes: [],
    reasonForEntry: "",
    whatWentRight: "",
    whatWentWrong: "",
    lessonLearned: "",
    improvementAction: "",
    screenshots: { before: null, entry: null, exit: null, after: null },
    maxRiskPercentTarget: 2,
  };
}

function AddTradePage({ setPage }) {
  const app = useApp();
  const [draft, setDraft] = useState(() => emptyTradeDraft(app));
  const [showCalc, setShowCalc] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const instrument = app.instruments.find(i => i.id === draft.instrumentId);

  const set = (patch) => setDraft(d => ({ ...d, ...patch }));

  const liveMetrics = useMemo(() => computeTradeMetrics(draft, instrument, app.activeAccount?.currency || "USD"), [draft, instrument, app.activeAccount]);

  const handleInstrumentChange = (instId) => {
    const inst = app.instruments.find(i => i.id === instId);
    set({ instrumentId: instId, symbol: inst?.symbol || "" });
  };

  const handleSubmit = async () => {
    const finalSetup = draft.setup === "__custom__" ? draft.customSetup : draft.setup;
    const trade = {
      ...draft,
      setup: finalSetup,
      metrics: computeTradeMetrics(draft, instrument, app.activeAccount?.currency || "USD"),
    };
    await app.addTrade(trade);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1800);
    setDraft(emptyTradeDraft(app));
  };

  const draftCcy = app.activeAccount?.currency || "USD";
  const startingBalanceForDraft = app.activeAccount?.startingBalance ?? app.activeAccount?.balance ?? 0;
  const closedProfitSoFar = useMemo(() => {
    return app.trades
      .filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined)
      .reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
  }, [app.trades]);
  const overallPnlNow = startingBalanceForDraft + closedProfitSoFar;
  const overallPnlWithDraft = overallPnlNow + (liveMetrics.pnl !== null && liveMetrics.pnl !== undefined ? (liveMetrics.pnlInAccountCcy || 0) : 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Log a Trade</h1>
          <p className="page-sub">Full trade capture with live P&amp;L, R-multiple &amp; risk calculation</p>
        </div>
        <button className="btn btn-secondary" onClick={() => setShowCalc(true)}>
          <Calculator size={15} /> Lot &amp; Pip Calculator
        </button>
      </div>

      <div className="addtrade-grid">
        <div className="addtrade-form">
          <GlassCard title="Basic Information" icon={ClipboardList}>
            <div className="overall-pnl-strip">
              <div className="ops-main">
                <span className="ops-label">Overall P&amp;L <span className="ops-formula">(Balance + Profit)</span></span>
                <span className={`ops-value ${overallPnlNow >= startingBalanceForDraft ? "pos" : "neg"}`}>{fmtMoney(overallPnlNow, draftCcy)}</span>
                <span className="ops-breakdown">
                  {fmtMoney(startingBalanceForDraft, draftCcy)} balance <span className="ops-plus">+</span>{" "}
                  <span className={closedProfitSoFar >= 0 ? "pos" : "neg"}>{closedProfitSoFar >= 0 ? "+" : ""}{fmtMoney(closedProfitSoFar, draftCcy)}</span> profit
                </span>
              </div>
              {liveMetrics.pnl !== null && liveMetrics.pnl !== undefined && (
                <span className="ops-projected">
                  <ArrowRight size={11} />
                  projected after this trade:
                  <span className={overallPnlWithDraft >= overallPnlNow ? "pos" : "neg"}>{fmtMoney(overallPnlWithDraft, draftCcy)}</span>
                </span>
              )}
            </div>
            <div className="form-row form-row-4">
              <Field label="Date"><Input type="date" value={draft.date} onChange={e => set({ date: e.target.value })} /></Field>
              <Field label="Time">
                <Input type="time" value={draft.time} onChange={e => {
                  const newTime = e.target.value;
                  const autoSession = sessionFromTimestamp(`${draft.date}T${newTime}:00`);
                  set({ time: newTime, session: autoSession });
                }} />
              </Field>
              <Field label="Account">
                <Select value={draft.accountId} onChange={e => {
                  const acc = app.accounts.find(a => a.id === e.target.value);
                  set({ accountId: e.target.value, accountBalance: acc?.balance || 0, currency: acc?.currency || "USD" });
                }}>
                  {app.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </Select>
              </Field>
              <Field label="Account Balance"><Input type="number" value={draft.accountBalance} onChange={e => set({ accountBalance: e.target.value })} /></Field>
            </div>
            <div className="form-row form-row-3">
              <Field label="Instrument">
                <Select value={draft.instrumentId} onChange={e => handleInstrumentChange(e.target.value)}>
                  {app.instruments.map(i => <option key={i.id} value={i.id}>{i.symbol} — {i.name}</option>)}
                </Select>
              </Field>
              <Field label="Trading Session">
                <Select value={draft.session} onChange={e => set({ session: e.target.value })}>
                  <option>Sydney</option><option>Tokyo</option><option>London</option><option>New York</option><option>London/NY Overlap</option>
                </Select>
              </Field>
              <Field label="Direction">
                <div className="dir-toggle">
                  <button type="button" className={`dir-btn buy ${draft.direction === "Buy" ? "active" : ""}`} onClick={() => set({ direction: "Buy" })}><TrendingUp size={14} /> Buy</button>
                  <button type="button" className={`dir-btn sell ${draft.direction === "Sell" ? "active" : ""}`} onClick={() => set({ direction: "Sell" })}><TrendingDown size={14} /> Sell</button>
                </div>
              </Field>
            </div>
          </GlassCard>

          <GlassCard title="Trade Details" icon={Layers}>
            <div className="form-row form-row-4">
              <Field label="Entry Price"><Input type="number" step="any" value={draft.entryPrice} onChange={e => set({ entryPrice: e.target.value })} /></Field>
              <Field label="Exit Price" hint="Leave blank if open"><Input type="number" step="any" value={draft.exitPrice} onChange={e => set({ exitPrice: e.target.value })} /></Field>
              <Field label="Position Size" hint="Units / contracts"><Input type="number" step="any" value={draft.positionSize} onChange={e => set({ positionSize: e.target.value })} /></Field>
              <Field label="Lot Size">
                <Select value={draft.lotSize} onChange={e => set({ lotSize: e.target.value })}>
                  {["0.01", "0.02", "0.05", "0.10", "0.25", "0.50", "1.00", "2.00", "5.00"].map(l => <option key={l} value={l}>{l}</option>)}
                </Select>
              </Field>
            </div>
            <div className="form-row form-row-4">
              <Field label="Stop Loss"><Input type="number" step="any" value={draft.stopLoss} onChange={e => set({ stopLoss: e.target.value })} /></Field>
              <Field label="Take Profit"><Input type="number" step="any" value={draft.takeProfit} onChange={e => set({ takeProfit: e.target.value })} /></Field>
              <Field label="Risk Amount" hint={draft.currency}><Input type="number" step="any" value={draft.riskAmount} onChange={e => set({ riskAmount: e.target.value })} /></Field>
              <Field label="Reward Amount" hint={draft.currency}><Input type="number" step="any" value={draft.rewardAmount} onChange={e => set({ rewardAmount: e.target.value })} /></Field>
            </div>
            <div className="form-row form-row-4">
              <Field label="Commission"><Input type="number" step="any" value={draft.commission} onChange={e => set({ commission: e.target.value })} /></Field>
              <Field label="Swap Fees"><Input type="number" step="any" value={draft.swap} onChange={e => set({ swap: e.target.value })} /></Field>
              <Field label="Slippage (pips)"><Input type="number" step="any" value={draft.slippage} onChange={e => set({ slippage: e.target.value })} /></Field>
              <Field label="Trade Currency">
                <Select value={draft.currency} onChange={e => set({ currency: e.target.value })}>
                  {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
            </div>
          </GlassCard>

          <GlassCard title="Setup &amp; Strategy" icon={Library}>
            <div className="form-row form-row-2">
              <Field label="Setup">
                <Select value={draft.setup} onChange={e => set({ setup: e.target.value })}>
                  <option value="">Select setup</option>
                  {app.setups.map(s => <option key={s} value={s}>{s}</option>)}
                  <option value="__custom__">+ Custom setup</option>
                </Select>
              </Field>
              {draft.setup === "__custom__" && (
                <Field label="Custom Setup Name"><Input value={draft.customSetup} onChange={e => set({ customSetup: e.target.value })} placeholder="e.g. ICT Silver Bullet" /></Field>
              )}
              {draft.setup !== "__custom__" && (
                <Field label="Strategy">
                  <Select value={draft.strategyId} onChange={e => set({ strategyId: e.target.value })}>
                    <option value="">None</option>
                    {app.strategies.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
              )}
            </div>
            <Field label="Market Bias">
              <ChipToggle options={BIASES} value={draft.bias} onChange={v => set({ bias: v })} />
            </Field>
            <Field label="Reason for Entry">
              <TextArea rows={2} value={draft.reasonForEntry} onChange={e => set({ reasonForEntry: e.target.value })} placeholder="What confirmed this trade?" />
            </Field>
          </GlassCard>

          <GlassCard title="Psychology &amp; Mistakes" icon={Brain}>
            <div className="form-row form-row-3">
              <Field label="Emotion Before"><Select value={draft.emotionBefore} onChange={e => set({ emotionBefore: e.target.value })}><option value="">—</option>{EMOTIONS.map(e => <option key={e} value={e}>{e}</option>)}</Select></Field>
              <Field label="Emotion During"><Select value={draft.emotionDuring} onChange={e => set({ emotionDuring: e.target.value })}><option value="">—</option>{EMOTIONS.map(e => <option key={e} value={e}>{e}</option>)}</Select></Field>
              <Field label="Emotion After"><Select value={draft.emotionAfter} onChange={e => set({ emotionAfter: e.target.value })}><option value="">—</option>{EMOTIONS.map(e => <option key={e} value={e}>{e}</option>)}</Select></Field>
            </div>
            <Field label="Mistakes Made">
              <ChipToggle options={MISTAKES} value={draft.mistakes} onChange={v => set({ mistakes: v })} multi />
            </Field>
          </GlassCard>

          <GlassCard title="Screenshots" icon={Camera}>
            <div className="img-slot-grid">
              <ImageUploadSlot label="Before Trade" value={draft.screenshots.before} onChange={v => set({ screenshots: { ...draft.screenshots, before: v } })} />
              <ImageUploadSlot label="Entry" value={draft.screenshots.entry} onChange={v => set({ screenshots: { ...draft.screenshots, entry: v } })} />
              <ImageUploadSlot label="Exit" value={draft.screenshots.exit} onChange={v => set({ screenshots: { ...draft.screenshots, exit: v } })} />
              <ImageUploadSlot label="After Analysis" value={draft.screenshots.after} onChange={v => set({ screenshots: { ...draft.screenshots, after: v } })} />
            </div>
          </GlassCard>

          <GlassCard title="Learning" icon={Star}>
            <div className="form-row form-row-2">
              <Field label="What went right?"><TextArea rows={2} value={draft.whatWentRight} onChange={e => set({ whatWentRight: e.target.value })} /></Field>
              <Field label="What went wrong?"><TextArea rows={2} value={draft.whatWentWrong} onChange={e => set({ whatWentWrong: e.target.value })} /></Field>
              <Field label="Lesson learned"><TextArea rows={2} value={draft.lessonLearned} onChange={e => set({ lessonLearned: e.target.value })} /></Field>
              <Field label="Improvement action"><TextArea rows={2} value={draft.improvementAction} onChange={e => set({ improvementAction: e.target.value })} /></Field>
            </div>
          </GlassCard>
        </div>

        <div className="addtrade-sidebar">
          <GlassCard title="Live Calculation" icon={Calculator} accent="cyan" className="sticky-card">
            <div className="live-calc-grid">
              <LiveMetric label="P&L" value={liveMetrics.pnl !== null ? fmtMoney(liveMetrics.pnlInAccountCcy, draft.currency) : "—"} tone={liveMetrics.pnl > 0 ? "pos" : liveMetrics.pnl < 0 ? "neg" : "neutral"} />
              <LiveMetric label="Return %" value={liveMetrics.pctReturn !== null ? fmtPct(liveMetrics.pctReturn) : "—"} tone={liveMetrics.pctReturn > 0 ? "pos" : liveMetrics.pctReturn < 0 ? "neg" : "neutral"} />
              <LiveMetric label="R Multiple" value={liveMetrics.rMultiple !== null ? `${fmtNum(liveMetrics.rMultiple)}R` : "—"} tone={liveMetrics.rMultiple > 0 ? "pos" : liveMetrics.rMultiple < 0 ? "neg" : "neutral"} />
              <LiveMetric label="Risk:Reward" value={liveMetrics.riskReward !== null ? `1:${fmtNum(liveMetrics.riskReward)}` : "—"} />
              <LiveMetric label="Risk %" value={liveMetrics.riskPercent !== null ? fmtPct(liveMetrics.riskPercent) : "—"} tone={liveMetrics.riskPercent > 2 ? "neg" : "neutral"} />
              <LiveMetric label="Result" value={liveMetrics.result} tone={liveMetrics.result === "Win" ? "pos" : liveMetrics.result === "Loss" ? "neg" : "neutral"} />
            </div>
            {liveMetrics.riskPercent > (draft.maxRiskPercentTarget || 2) && (
              <div className="risk-warn"><AlertTriangle size={13} /> Risk exceeds your {draft.maxRiskPercentTarget || 2}% target</div>
            )}
          </GlassCard>

          <button className="btn btn-primary btn-block" onClick={handleSubmit} disabled={!draft.entryPrice || !draft.instrumentId}>
            <Save size={15} /> Save Trade
          </button>
          {savedFlash && <div className="saved-flash"><CheckCircle2 size={14} /> Trade saved</div>}
        </div>
      </div>

      {showCalc && <LotPipCalculatorModal instruments={app.instruments} onClose={() => setShowCalc(false)} accountCcy={app.activeAccount?.currency || "USD"} />}
    </div>
  );
}

function LiveMetric({ label, value, tone = "neutral" }) {
  return (
    <div className="live-metric">
      <span className="lm-label">{label}</span>
      <span className={`lm-value ${tone}`}>{value}</span>
    </div>
  );
}

function LotPipCalculatorModal({ instruments, onClose, accountCcy }) {
  const [instId, setInstId] = useState(instruments[0]?.id || "");
  const [lot, setLot] = useState("0.10");
  const [pips, setPips] = useState("100");
  const instrument = instruments.find(i => i.id === instId);
  const lotNum = parseFloat(lot) || 0;
  const pipsNum = parseFloat(pips) || 0;
  const pipVal = calcPipValue(instrument, lotNum);
  const profit = calcProfitFromPips(instrument, lotNum, pipsNum);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-title"><Calculator size={16} /> Lot &amp; Pip Calculator</div>
          <button className="modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="form-row form-row-3">
            <Field label="Instrument">
              <Select value={instId} onChange={e => setInstId(e.target.value)}>
                {instruments.map(i => <option key={i.id} value={i.id}>{i.symbol}</option>)}
              </Select>
            </Field>
            <Field label="Lot Size"><Input type="number" step="any" value={lot} onChange={e => setLot(e.target.value)} /></Field>
            <Field label="Price Move (pips)"><Input type="number" step="any" value={pips} onChange={e => setPips(e.target.value)} /></Field>
          </div>
          <div className="calc-result-grid">
            <LiveMetric label="Pip Value" value={fmtMoney(pipVal, accountCcy)} />
            <LiveMetric label="Projected P&L" value={fmtMoney(profit, accountCcy)} tone={profit >= 0 ? "pos" : "neg"} />
            <LiveMetric label="Contract Size" value={fmtNum(instrument?.contractSize || 0, 0)} />
          </div>
          <p className="modal-note"><Info size={12} /> Estimates use simplified standard pip values per lot; confirm against your broker's contract specs for live trading.</p>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   PAGE: TRADE HISTORY
   ========================================================================= */

function TradeHistoryPage({ setPage, setReviewTradeId }) {
  const app = useApp();
  const ccy = app.activeAccount?.currency || "USD";
  const [filters, setFilters] = useState({
    search: "", strategy: "", setup: "", instrument: "", session: "", emotion: "", mistake: "", result: "",
  });
  const [showFilters, setShowFilters] = useState(false);

  const filtered = useMemo(() => {
    return app.trades.filter(t => {
      if (filters.search && !`${t.symbol} ${t.setup}`.toLowerCase().includes(filters.search.toLowerCase())) return false;
      if (filters.setup && t.setup !== filters.setup) return false;
      if (filters.instrument && t.instrumentId !== filters.instrument) return false;
      if (filters.session && t.session !== filters.session) return false;
      if (filters.emotion && ![t.emotionBefore, t.emotionDuring, t.emotionAfter].includes(filters.emotion)) return false;
      if (filters.mistake && !(t.mistakes || []).includes(filters.mistake)) return false;
      if (filters.result && t.metrics?.result !== filters.result) return false;
      return true;
    }).sort((a, b) => new Date(b.date + "T" + (b.time || "00:00")) - new Date(a.date + "T" + (a.time || "00:00")));
  }, [app.trades, filters]);

  const insight = useMemo(() => generateFilterInsight(filtered, filters), [filtered, filters]);

  const clearFilters = () => setFilters({ search: "", strategy: "", setup: "", instrument: "", session: "", emotion: "", mistake: "", result: "" });
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Trade History</h1>
          <p className="page-sub">{filtered.length} of {app.trades.length} trades</p>
        </div>
        <button className="btn btn-secondary" onClick={() => setShowFilters(s => !s)}>
          <Filter size={15} /> Filters {activeFilterCount > 0 && <span className="filter-badge">{activeFilterCount}</span>}
        </button>
      </div>

      {showFilters && (
        <GlassCard className="filter-panel">
          <div className="form-row form-row-4">
            <Field label="Search"><Input value={filters.search} onChange={e => setFilters(f => ({ ...f, search: e.target.value }))} placeholder="Symbol or setup..." /></Field>
            <Field label="Setup">
              <Select value={filters.setup} onChange={e => setFilters(f => ({ ...f, setup: e.target.value }))}>
                <option value="">All setups</option>
                {[...new Set(app.trades.map(t => t.setup).filter(Boolean))].map(s => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="Instrument">
              <Select value={filters.instrument} onChange={e => setFilters(f => ({ ...f, instrument: e.target.value }))}>
                <option value="">All instruments</option>
                {app.instruments.map(i => <option key={i.id} value={i.id}>{i.symbol}</option>)}
              </Select>
            </Field>
            <Field label="Session">
              <Select value={filters.session} onChange={e => setFilters(f => ({ ...f, session: e.target.value }))}>
                <option value="">All sessions</option>
                <option>Sydney</option><option>Tokyo</option><option>London</option><option>New York</option><option>London/NY Overlap</option>
              </Select>
            </Field>
          </div>
          <div className="form-row form-row-4">
            <Field label="Emotion">
              <Select value={filters.emotion} onChange={e => setFilters(f => ({ ...f, emotion: e.target.value }))}>
                <option value="">Any emotion</option>
                {EMOTIONS.map(e => <option key={e} value={e}>{e}</option>)}
              </Select>
            </Field>
            <Field label="Mistake">
              <Select value={filters.mistake} onChange={e => setFilters(f => ({ ...f, mistake: e.target.value }))}>
                <option value="">Any mistake</option>
                {MISTAKES.map(m => <option key={m} value={m}>{m}</option>)}
              </Select>
            </Field>
            <Field label="Result">
              <Select value={filters.result} onChange={e => setFilters(f => ({ ...f, result: e.target.value }))}>
                <option value="">Win or loss</option>
                <option value="Win">Wins only</option>
                <option value="Loss">Losses only</option>
              </Select>
            </Field>
            <div className="filter-clear-wrap"><button className="btn-link" onClick={clearFilters}>Clear all filters</button></div>
          </div>
        </GlassCard>
      )}

      {insight && (
        <div className="insight-banner"><Sparkles size={14} /> {insight}</div>
      )}

      <GlassCard>
        {filtered.length === 0 ? (
          <EmptyState icon={History} title="No trades match" body="Try adjusting your filters, or log a new trade." />
        ) : (
          <div className="trade-table">
            <div className="trade-table-head">
              <span>Date</span><span>Symbol</span><span>Dir</span><span>Session</span><span>Setup</span><span>R</span><span>P&L</span>
            </div>
            {filtered.map(t => (
              <button key={t.id} className="trade-table-row" onClick={() => { setReviewTradeId(t.id); setPage("review"); }}>
                <span>{fmtDate(t.date)}</span>
                <span className="ttr-symbol">{t.symbol}</span>
                <span className={`ttr-dir ${t.direction === "Buy" ? "buy" : "sell"}`}>{t.direction}</span>
                <span>{t.session}</span>
                <span className="ttr-setup">{t.setup || "—"}</span>
                <span>{t.metrics?.rMultiple !== null && t.metrics?.rMultiple !== undefined ? `${fmtNum(t.metrics.rMultiple)}R` : "—"}</span>
                <span className={`ttr-pnl ${(t.metrics?.pnlInAccountCcy || 0) >= 0 ? "pos" : "neg"}`}>
                  {t.metrics?.pnl !== null && t.metrics?.pnl !== undefined ? fmtMoney(t.metrics.pnlInAccountCcy, ccy) : "Open"}
                </span>
              </button>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}

function generateFilterInsight(filtered, filters) {
  const activeCount = Object.values(filters).filter(Boolean).length;
  if (activeCount === 0 || filtered.length < 3) return null;
  const closed = filtered.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
  if (closed.length < 3) return null;
  const wins = closed.filter(t => t.metrics.result === "Win").length;
  const wr = (wins / closed.length) * 100;
  const label = [filters.setup, filters.session, filters.emotion, filters.mistake].filter(Boolean).join(" + ") || "This filter";
  return `${label} trades have a ${wr.toFixed(0)}% win rate across ${closed.length} trades.`;
}

/* =========================================================================
   PAGE: TRADE REVIEW
   ========================================================================= */

function TradeReviewPage({ tradeId, setPage }) {
  const app = useApp();
  const trade = app.trades.find(t => t.id === tradeId);
  const ccy = app.activeAccount?.currency || "USD";
  const [replayStep, setReplayStep] = useState(0);
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState(trade?.replayComments || []);

  if (!trade) {
    return (
      <div className="page">
        <EmptyState icon={ClipboardList} title="No trade selected" body="Pick a trade from history or the dashboard to review it." action={<button className="btn btn-secondary" onClick={() => setPage("history")}>Go to Trade History</button>} />
      </div>
    );
  }

  const m = trade.metrics || {};
  const replaySteps = [
    { label: "Before Trade", img: trade.screenshots?.before, note: trade.reasonForEntry || "No entry reasoning logged." },
    { label: "Entry", img: trade.screenshots?.entry, note: `Entered ${trade.direction} at ${trade.entryPrice}` },
    { label: "Exit", img: trade.screenshots?.exit, note: trade.exitPrice ? `Exited at ${trade.exitPrice}` : "Trade still open" },
    { label: "After Analysis", img: trade.screenshots?.after, note: trade.whatWentWrong || trade.whatWentRight || "No post-trade analysis logged." },
  ];

  const addComment = () => {
    if (!comment.trim()) return;
    const next = [...comments, { id: uid("cmt"), text: comment, step: replayStep, ts: new Date().toISOString() }];
    setComments(next);
    app.updateTrade(trade.id, { replayComments: next });
    setComment("");
  };

  const handleDelete = () => {
    app.deleteTrade(trade.id);
    setPage("history");
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <button className="btn-link" onClick={() => setPage("history")}><ChevronLeft size={13} /> Back to history</button>
          <h1 className="page-title">{trade.symbol} · {fmtDate(trade.date)}</h1>
          <p className="page-sub">{trade.direction} · {trade.session} session · {trade.setup || "No setup tagged"}</p>
        </div>
        <div className="row-gap">
          <Pill tone={m.result === "Win" ? "pos" : m.result === "Loss" ? "neg" : "neutral"}>{m.result}</Pill>
          <button className="btn btn-danger-ghost" onClick={handleDelete}><Trash2 size={14} /> Delete</button>
        </div>
      </div>

      <div className="stat-grid">
        <StatTile label="P&L" value={m.pnl !== null && m.pnl !== undefined ? fmtMoney(m.pnlInAccountCcy, ccy) : "Open"} trend={m.pnl > 0 ? "up" : m.pnl < 0 ? "down" : undefined} icon={DollarSign} />
        <StatTile label="R Multiple" value={m.rMultiple !== null && m.rMultiple !== undefined ? `${fmtNum(m.rMultiple)}R` : "—"} icon={Target} />
        <StatTile label="Risk:Reward" value={m.riskReward !== null && m.riskReward !== undefined ? `1:${fmtNum(m.riskReward)}` : "—"} icon={Percent} />
        <StatTile label="Risk %" value={m.riskPercent !== null && m.riskPercent !== undefined ? fmtPct(m.riskPercent) : "—"} icon={ShieldAlert} />
      </div>

      <div className="dashboard-cols">
        <GlassCard title="Trade Replay" icon={Activity} className="col-span-2">
          <div className="replay-steps">
            {replaySteps.map((s, i) => (
              <button key={i} className={`replay-step-btn ${replayStep === i ? "active" : ""}`} onClick={() => setReplayStep(i)}>{s.label}</button>
            ))}
          </div>
          <div className="replay-view">
            {replaySteps[replayStep].img ? (
              <img src={replaySteps[replayStep].img} alt={replaySteps[replayStep].label} className="replay-img" />
            ) : (
              <div className="replay-img-empty"><ImageIcon size={28} /><span>No screenshot for this step</span></div>
            )}
            <p className="replay-note">{replaySteps[replayStep].note}</p>
          </div>
          <div className="replay-comments">
            {comments.filter(c => c.step === replayStep).map(c => (
              <div key={c.id} className="replay-comment"><span>{c.text}</span></div>
            ))}
            <div className="replay-comment-input">
              <Input placeholder="Add a comment on this step..." value={comment} onChange={e => setComment(e.target.value)} onKeyDown={e => e.key === "Enter" && addComment()} />
              <button className="btn btn-secondary" onClick={addComment}>Add</button>
            </div>
          </div>
        </GlassCard>

        <GlassCard title="Trade Reasoning" icon={Brain}>
          <ReviewRow label="Market Bias" value={trade.bias} />
          <ReviewRow label="Reason for Entry" value={trade.reasonForEntry || "—"} block />
          <ReviewRow label="Emotion Before" value={trade.emotionBefore || "—"} />
          <ReviewRow label="Emotion During" value={trade.emotionDuring || "—"} />
          <ReviewRow label="Emotion After" value={trade.emotionAfter || "—"} />
          <ReviewRow label="Mistakes" value={trade.mistakes?.length ? trade.mistakes.join(", ") : "None logged"} block />
        </GlassCard>
      </div>

      <GlassCard title="Learning" icon={Star}>
        <div className="form-row form-row-2">
          <ReviewRow label="What went right?" value={trade.whatWentRight || "—"} block />
          <ReviewRow label="What went wrong?" value={trade.whatWentWrong || "—"} block />
          <ReviewRow label="Lesson learned" value={trade.lessonLearned || "—"} block />
          <ReviewRow label="Improvement action" value={trade.improvementAction || "—"} block />
        </div>
      </GlassCard>
    </div>
  );
}

function ReviewRow({ label, value, block }) {
  return (
    <div className={`review-row ${block ? "block" : ""}`}>
      <span className="review-row-label">{label}</span>
      <span className="review-row-value">{value}</span>
    </div>
  );
}

/* =========================================================================
   PAGE: ANALYTICS
   ========================================================================= */

function AnalyticsPage() {
  const app = useApp();
  const ccy = app.activeAccount?.currency || "USD";
  const [tab, setTab] = useState("time");
  const closed = useMemo(() => app.trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined), [app.trades]);

  const tabs = [
    { id: "time", label: "Time Performance" },
    { id: "strategy", label: "Strategy" },
    { id: "market", label: "Market" },
    { id: "execution", label: "Execution" },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="page-sub">Deep performance breakdowns across time, strategy, market and execution</p>
        </div>
      </div>

      <div className="tab-row">
        {tabs.map(t => (
          <button key={t.id} className={`tab-btn ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === "time" && <TimePerformanceTab trades={closed} ccy={ccy} />}
      {tab === "strategy" && <StrategyAnalyticsTab trades={closed} strategies={app.strategies} ccy={ccy} />}
      {tab === "market" && <MarketAnalysisTab trades={closed} instruments={app.instruments} ccy={ccy} />}
      {tab === "execution" && <ExecutionAnalysisTab trades={closed} ccy={ccy} />}
    </div>
  );
}

function TimePerformanceTab({ trades, ccy }) {
  const byDay = useMemo(() => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const grouped = groupBy(trades, t => days[new Date(t.date).getDay()]);
    return days.map(d => {
      const list = grouped[d] || [];
      const pnl = list.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
      const wins = list.filter(t => t.metrics.result === "Win").length;
      return { day: d, count: list.length, pnl, winRate: list.length ? (wins / list.length) * 100 : 0 };
    });
  }, [trades]);

  const bySession = useMemo(() => {
    const grouped = groupBy(trades, t => t.session || "Tokyo");
    return Object.entries(grouped).map(([session, list]) => {
      const pnl = list.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
      const wins = list.filter(t => t.metrics.result === "Win").length;
      return { session, count: list.length, pnl, winRate: list.length ? (wins / list.length) * 100 : 0 };
    }).sort((a, b) => b.pnl - a.pnl);
  }, [trades]);

  const byHour = useMemo(() => {
    const grouped = groupBy(trades, t => {
      const h = parseInt((t.time || "00:00").split(":")[0], 10);
      return h;
    });
    return Array.from({ length: 24 }).map((_, h) => {
      const list = grouped[h] || [];
      const pnl = list.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
      return { hour: h, count: list.length, pnl };
    });
  }, [trades]);

  const best = [...byDay].filter(d => d.count > 0).sort((a, b) => b.pnl - a.pnl)[0];
  const worst = [...byDay].filter(d => d.count > 0).sort((a, b) => a.pnl - b.pnl)[0];
  const maxAbsHourPnl = Math.max(...byHour.map(h => Math.abs(h.pnl)), 1);

  if (trades.length === 0) return <EmptyState icon={Clock} title="No time data yet" body="Log trades to see your best and worst trading windows." />;

  return (
    <div className="analytics-tab">
      <div className="stat-grid">
        <StatTile label="Best Day" value={best?.day || "—"} sub={best ? fmtMoney(best.pnl, ccy) : ""} trend="up" icon={Star} />
        <StatTile label="Worst Day" value={worst?.day || "—"} sub={worst ? fmtMoney(worst.pnl, ccy) : ""} trend="down" icon={AlertTriangle} />
        <StatTile label="Best Session" value={bySession[0]?.session || "—"} sub={bySession[0] ? fmtMoney(bySession[0].pnl, ccy) : ""} icon={Globe2} />
      </div>

      <GlassCard title="Session Performance" icon={Globe2}>
        <div className="session-perf-grid">
          {bySession.map(s => (
            <div className="session-perf-card" key={s.session}>
              <div className="spc-name">{s.session}</div>
              <div className={`spc-pnl ${s.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(s.pnl, ccy)}</div>
              <div className="spc-meta">{s.count} trades · {s.winRate.toFixed(0)}% win rate</div>
            </div>
          ))}
        </div>
      </GlassCard>

      <GlassCard title="Trading Heatmap — Performance by Hour" icon={Flame}>
        <div className="heatmap-row">
          {byHour.map(h => {
            const intensity = h.count === 0 ? 0 : Math.abs(h.pnl) / maxAbsHourPnl;
            const positive = h.pnl >= 0;
            return (
              <div
                key={h.hour}
                className="heatmap-cell"
                style={{ background: h.count === 0 ? "rgba(255,255,255,0.04)" : positive ? `rgba(0,217,192,${0.15 + intensity * 0.65})` : `rgba(255,92,92,${0.15 + intensity * 0.65})` }}
                title={`${h.hour}:00 — ${h.count} trades, ${fmtMoney(h.pnl, ccy)}`}
              >
                <span className="heatmap-hour">{h.hour}</span>
              </div>
            );
          })}
        </div>
        <p className="heatmap-caption">Hour of day (local trade-logged time) · darker = larger magnitude</p>
      </GlassCard>

      <GlassCard title="Day-of-Week Breakdown" icon={Calendar}>
        <div className="dow-grid">
          {byDay.map(d => (
            <div key={d.day} className="dow-card">
              <div className="dow-day">{d.day}</div>
              <div className={`dow-pnl ${d.pnl >= 0 ? "pos" : "neg"}`}>{d.count > 0 ? fmtMoney(d.pnl, ccy) : "—"}</div>
              <div className="dow-meta">{d.count} trades</div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}

function StrategyAnalyticsTab({ trades, strategies, ccy }) {
  const bySetup = useMemo(() => {
    const grouped = groupBy(trades, t => t.setup || "Unspecified");
    return Object.entries(grouped).map(([setup, list]) => {
      const wins = list.filter(t => t.metrics.result === "Win").length;
      const pnl = list.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
      const avgR = list.length ? list.reduce((s, t) => s + (t.metrics.rMultiple || 0), 0) / list.length : 0;
      return { setup, count: list.length, winRate: list.length ? (wins / list.length) * 100 : 0, pnl, avgR };
    }).sort((a, b) => b.pnl - a.pnl);
  }, [trades]);

  if (trades.length === 0) return <EmptyState icon={Library} title="No strategy data yet" body="Tag your trades with setups to see strategy performance." />;

  return (
    <div className="analytics-tab">
      <GlassCard title="Performance by Setup" icon={Library}>
        <div className="trade-table strategy-table">
          <div className="trade-table-head strat-head">
            <span>Setup</span><span>Trades</span><span>Win Rate</span><span>Avg R</span><span>Net P&L</span>
          </div>
          {bySetup.map(s => (
            <div className="trade-table-row strat-row" key={s.setup}>
              <span className="ttr-setup">{s.setup}</span>
              <span>{s.count}</span>
              <span>{fmtPct(s.winRate)}</span>
              <span>{fmtNum(s.avgR)}R</span>
              <span className={`ttr-pnl ${s.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(s.pnl, ccy)}</span>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}

function MarketAnalysisTab({ trades, instruments, ccy }) {
  const bySymbol = useMemo(() => {
    const grouped = groupBy(trades, t => t.symbol);
    return Object.entries(grouped).map(([symbol, list]) => {
      const wins = list.filter(t => t.metrics.result === "Win").length;
      const pnl = list.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
      return { symbol, count: list.length, winRate: list.length ? (wins / list.length) * 100 : 0, pnl };
    }).sort((a, b) => b.pnl - a.pnl);
  }, [trades]);

  const longShort = useMemo(() => {
    const grouped = groupBy(trades, t => t.direction);
    return Object.entries(grouped).map(([dir, list]) => {
      const wins = list.filter(t => t.metrics.result === "Win").length;
      const pnl = list.reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
      return { dir, count: list.length, winRate: list.length ? (wins / list.length) * 100 : 0, pnl };
    });
  }, [trades]);

  if (trades.length === 0) return <EmptyState icon={Globe2} title="No market data yet" body="Log trades across instruments to compare performance." />;

  return (
    <div className="analytics-tab">
      <div className="dashboard-cols">
        <GlassCard title="Performance by Instrument" icon={Globe2} className="col-span-2">
          <div className="trade-table strategy-table">
            <div className="trade-table-head strat-head">
              <span>Symbol</span><span>Trades</span><span>Win Rate</span><span>Net P&L</span>
            </div>
            {bySymbol.map(s => (
              <div className="trade-table-row strat-row-4" key={s.symbol}>
                <span className="ttr-symbol">{s.symbol}</span>
                <span>{s.count}</span>
                <span>{fmtPct(s.winRate)}</span>
                <span className={`ttr-pnl ${s.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(s.pnl, ccy)}</span>
              </div>
            ))}
          </div>
        </GlassCard>

        <GlassCard title="Long vs Short" icon={TrendingUp}>
          {longShort.map(d => (
            <div className="long-short-row" key={d.dir}>
              <span className={`mini-dir ${d.dir === "Buy" ? "buy" : "sell"}`}>{d.dir === "Buy" ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}</span>
              <span className="ls-label">{d.dir === "Buy" ? "Long" : "Short"}</span>
              <span className={`ls-pnl ${d.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(d.pnl, ccy)}</span>
              <span className="ls-meta">{d.count} trades · {fmtPct(d.winRate)}</span>
            </div>
          ))}
        </GlassCard>
      </div>
    </div>
  );
}

function ExecutionAnalysisTab({ trades, ccy }) {
  const overRisk = trades.filter(t => (t.metrics.riskPercent || 0) > (t.maxRiskPercentTarget || 2));
  const mistakeFreq = useMemo(() => {
    const counts = {};
    trades.forEach(t => (t.mistakes || []).forEach(m => { counts[m] = (counts[m] || 0) + 1; }));
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [trades]);

  const slBreached = trades.filter(t => (t.mistakes || []).includes("Ignored Stop Loss"));

  if (trades.length === 0) return <EmptyState icon={Target} title="No execution data yet" body="Log mistakes and risk data on trades to surface execution patterns." />;

  return (
    <div className="analytics-tab">
      <div className="stat-grid">
        <StatTile label="Over-Risked Trades" value={overRisk.length} sub={`of ${trades.length} total`} icon={AlertTriangle} trend={overRisk.length > 0 ? "down" : "up"} />
        <StatTile label="Stop Loss Violations" value={slBreached.length} icon={ShieldAlert} trend={slBreached.length > 0 ? "down" : "up"} />
        <StatTile label="Most Common Mistake" value={mistakeFreq[0]?.[0] || "None logged"} sub={mistakeFreq[0] ? `${mistakeFreq[0][1]} occurrences` : ""} icon={AlertCircle} />
      </div>
      <GlassCard title="Mistake Frequency" icon={AlertCircle}>
        {mistakeFreq.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Clean execution" body="No mistakes logged across your trade history yet." />
        ) : (
          <div className="mistake-bars">
            {mistakeFreq.map(([mistake, count]) => (
              <div className="mistake-bar-row" key={mistake}>
                <span className="mb-label">{mistake}</span>
                <div className="mb-track"><div className="mb-fill" style={{ width: `${(count / mistakeFreq[0][1]) * 100}%` }} /></div>
                <span className="mb-count">{count}</span>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}

/* =========================================================================
   PAGE: STRATEGY MANAGEMENT
   ========================================================================= */

function emptyStrategy() {
  return { id: uid("strat"), name: "", entryConditions: "", exitConditions: "", indicators: "", marketConditions: "", whenToUse: "", whenNotToUse: "", notes: "" };
}

function StrategyManagementPage() {
  const app = useApp();
  const ccy = app.activeAccount?.currency || "USD";
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);

  const statsByStrategy = useMemo(() => {
    const closed = app.trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
    const map = {};
    app.strategies.forEach(s => {
      const list = closed.filter(t => t.strategyId === s.id);
      const wins = list.filter(t => t.metrics.result === "Win").length;
      const pnl = list.reduce((sum, t) => sum + (t.metrics.pnlInAccountCcy || 0), 0);
      const avgR = list.length ? list.reduce((sum, t) => sum + (t.metrics.rMultiple || 0), 0) / list.length : 0;
      map[s.id] = { count: list.length, winRate: list.length ? (wins / list.length) * 100 : 0, pnl, avgR };
    });
    return map;
  }, [app.trades, app.strategies]);

  const openNew = () => { setEditing(emptyStrategy()); setShowForm(true); };
  const openEdit = (s) => { setEditing({ ...s }); setShowForm(true); };
  const save = () => {
    const exists = app.strategies.some(s => s.id === editing.id);
    const next = exists ? app.strategies.map(s => s.id === editing.id ? editing : s) : [...app.strategies, editing];
    app.saveStrategies(next);
    setShowForm(false); setEditing(null);
  };
  const remove = (id) => app.saveStrategies(app.strategies.filter(s => s.id !== id));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Strategy Management</h1>
          <p className="page-sub">Build and track unlimited strategies with full notebook detail</p>
        </div>
        <button className="btn btn-primary" onClick={openNew}><Plus size={15} /> New Strategy</button>
      </div>

      <div className="strategy-grid">
        {app.strategies.map(s => {
          const stat = statsByStrategy[s.id] || { count: 0, winRate: 0, pnl: 0, avgR: 0 };
          return (
            <GlassCard key={s.id} className="strategy-card">
              <div className="strategy-card-head">
                <span className="strategy-card-title">{s.name}</span>
                <div className="row-gap">
                  <button className="icon-btn" onClick={() => openEdit(s)}><Edit3 size={14} /></button>
                  <button className="icon-btn danger" onClick={() => remove(s.id)}><Trash2 size={14} /></button>
                </div>
              </div>
              <div className="strategy-card-stats">
                <div><span className="scs-num">{stat.count}</span><span className="scs-lbl">trades</span></div>
                <div><span className="scs-num">{fmtPct(stat.winRate)}</span><span className="scs-lbl">win rate</span></div>
                <div><span className={`scs-num ${stat.pnl >= 0 ? "pos" : "neg"}`}>{fmtMoney(stat.pnl, ccy)}</span><span className="scs-lbl">P&L</span></div>
                <div><span className="scs-num">{fmtNum(stat.avgR)}R</span><span className="scs-lbl">avg R</span></div>
              </div>
              <div className="strategy-card-body">
                <ReviewRow label="Entry" value={s.entryConditions || "—"} block />
                <ReviewRow label="Exit" value={s.exitConditions || "—"} block />
                <ReviewRow label="Best Conditions" value={s.marketConditions || "—"} block />
              </div>
            </GlassCard>
          );
        })}
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="modal-panel modal-wide" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title"><Library size={16} /> {app.strategies.some(s => s.id === editing.id) ? "Edit Strategy" : "New Strategy"}</div>
              <button className="modal-close" onClick={() => setShowForm(false)}><X size={16} /></button>
            </div>
            <div className="modal-body">
              <Field label="Strategy Name"><Input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. London Breakout" /></Field>
              <div className="form-row form-row-2">
                <Field label="Entry Conditions"><TextArea rows={2} value={editing.entryConditions} onChange={e => setEditing({ ...editing, entryConditions: e.target.value })} /></Field>
                <Field label="Exit Conditions"><TextArea rows={2} value={editing.exitConditions} onChange={e => setEditing({ ...editing, exitConditions: e.target.value })} /></Field>
                <Field label="Indicators Used"><Input value={editing.indicators} onChange={e => setEditing({ ...editing, indicators: e.target.value })} /></Field>
                <Field label="Market Conditions Required"><Input value={editing.marketConditions} onChange={e => setEditing({ ...editing, marketConditions: e.target.value })} /></Field>
                <Field label="When to Use"><TextArea rows={2} value={editing.whenToUse} onChange={e => setEditing({ ...editing, whenToUse: e.target.value })} /></Field>
                <Field label="When Not to Use"><TextArea rows={2} value={editing.whenNotToUse} onChange={e => setEditing({ ...editing, whenNotToUse: e.target.value })} /></Field>
              </div>
              <Field label="Personal Notes"><TextArea rows={3} value={editing.notes} onChange={e => setEditing({ ...editing, notes: e.target.value })} /></Field>
              <button className="btn btn-primary btn-block" onClick={save} disabled={!editing.name}><Save size={15} /> Save Strategy</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   PAGE: PLAYBOOKS (setup library + instrument management)
   ========================================================================= */

function PlaybooksPage() {
  const app = useApp();
  const [newSetup, setNewSetup] = useState("");
  const [showInstForm, setShowInstForm] = useState(false);
  const [newInst, setNewInst] = useState({ id: "", name: "", symbol: "", assetType: "Forex", pipValue: 10, pipDecimal: 4, contractSize: 100000 });

  const addSetup = () => {
    if (!newSetup.trim() || app.setups.includes(newSetup.trim())) return;
    app.saveSetups([...app.setups, newSetup.trim()]);
    setNewSetup("");
  };
  const removeSetup = (s) => app.saveSetups(app.setups.filter(x => x !== s));

  const addInstrument = () => {
    if (!newInst.symbol || !newInst.name) return;
    app.saveInstruments([...app.instruments, { ...newInst, id: uid("inst") }]);
    setShowInstForm(false);
    setNewInst({ id: "", name: "", symbol: "", assetType: "Forex", pipValue: 10, pipDecimal: 4, contractSize: 100000 });
  };
  const removeInstrument = (id) => app.saveInstruments(app.instruments.filter(i => i.id !== id));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Playbooks</h1>
          <p className="page-sub">Setup library &amp; custom instrument database</p>
        </div>
      </div>

      <div className="dashboard-cols">
        <GlassCard title="Setup Library" icon={BookText}>
          <div className="setup-add-row">
            <Input placeholder="Add a new setup (e.g. ICT Silver Bullet)" value={newSetup} onChange={e => setNewSetup(e.target.value)} onKeyDown={e => e.key === "Enter" && addSetup()} />
            <button className="btn btn-secondary" onClick={addSetup}><Plus size={14} /> Add</button>
          </div>
          <div className="chip-row wrap">
            {app.setups.map(s => (
              <span key={s} className="chip removable">{s}<button onClick={() => removeSetup(s)}><X size={11} /></button></span>
            ))}
          </div>
        </GlassCard>

        <GlassCard title="Instrument Database" icon={Globe2} action={<button className="btn-link" onClick={() => setShowInstForm(true)}><Plus size={13} /> Add instrument</button>}>
          <div className="instrument-list">
            {app.instruments.map(i => (
              <div key={i.id} className="instrument-row">
                <span className="ir-symbol">{i.symbol}</span>
                <span className="ir-name">{i.name}</span>
                <Pill tone="neutral">{i.assetType}</Pill>
                <button className="icon-btn danger" onClick={() => removeInstrument(i.id)}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>

      {showInstForm && (
        <div className="modal-overlay" onClick={() => setShowInstForm(false)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title"><Globe2 size={16} /> New Instrument</div>
              <button className="modal-close" onClick={() => setShowInstForm(false)}><X size={16} /></button>
            </div>
            <div className="modal-body">
              <div className="form-row form-row-2">
                <Field label="Instrument Name"><Input value={newInst.name} onChange={e => setNewInst({ ...newInst, name: e.target.value })} placeholder="e.g. Silver" /></Field>
                <Field label="Symbol"><Input value={newInst.symbol} onChange={e => setNewInst({ ...newInst, symbol: e.target.value.toUpperCase() })} placeholder="e.g. XAGUSD" /></Field>
                <Field label="Asset Type">
                  <Select value={newInst.assetType} onChange={e => setNewInst({ ...newInst, assetType: e.target.value })}>
                    {ASSET_TYPES.map(a => <option key={a} value={a}>{a}</option>)}
                  </Select>
                </Field>
                <Field label="Contract Size"><Input type="number" value={newInst.contractSize} onChange={e => setNewInst({ ...newInst, contractSize: parseFloat(e.target.value) || 0 })} /></Field>
                <Field label="Pip Value (per 1.0 lot)"><Input type="number" value={newInst.pipValue} onChange={e => setNewInst({ ...newInst, pipValue: parseFloat(e.target.value) || 0 })} /></Field>
                <Field label="Pip Decimal Places"><Input type="number" value={newInst.pipDecimal} onChange={e => setNewInst({ ...newInst, pipDecimal: parseInt(e.target.value) || 0 })} /></Field>
              </div>
              <button className="btn btn-primary btn-block" onClick={addInstrument} disabled={!newInst.symbol || !newInst.name}><Save size={15} /> Add Instrument</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   PAGE: TRADING NOTEBOOK
   ========================================================================= */

function NotebookPage() {
  const app = useApp();
  const [tab, setTab] = useState("weekly");
  const [editing, setEditing] = useState(null);

  const addWeekly = () => setEditing({ type: "weekly", data: { id: uid("wr"), weekOf: dateKey(new Date()), whatWorked: "", whatFailed: "", biggestMistake: "", bestTrade: "", worstTrade: "" } });
  const addMonthly = () => setEditing({ type: "monthly", data: { id: uid("mr"), monthOf: dateKey(new Date()).slice(0, 7), summary: "", improvementGoals: "" } });

  const save = () => {
    if (editing.type === "weekly") app.saveWeeklyReviews([...app.weeklyReviews, editing.data]);
    else app.saveMonthlyReviews([...app.monthlyReviews, editing.data]);
    setEditing(null);
  };

  const removeWeekly = (id) => app.saveWeeklyReviews(app.weeklyReviews.filter(w => w.id !== id));
  const removeMonthly = (id) => app.saveMonthlyReviews(app.monthlyReviews.filter(m => m.id !== id));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Trading Notebook</h1>
          <p className="page-sub">Weekly &amp; monthly self-review</p>
        </div>
      </div>

      <div className="tab-row">
        <button className={`tab-btn ${tab === "weekly" ? "active" : ""}`} onClick={() => setTab("weekly")}>Weekly Review</button>
        <button className={`tab-btn ${tab === "monthly" ? "active" : ""}`} onClick={() => setTab("monthly")}>Monthly Review</button>
      </div>

      {tab === "weekly" && (
        <>
          <button className="btn btn-primary" onClick={addWeekly}><Plus size={15} /> New Weekly Review</button>
          <div className="notebook-list">
            {app.weeklyReviews.length === 0 ? <EmptyState icon={NotebookPen} title="No weekly reviews yet" body="Reflect on your week to build self-awareness." /> :
              [...app.weeklyReviews].reverse().map(w => (
                <GlassCard key={w.id} title={`Week of ${fmtDate(w.weekOf)}`} action={<button className="icon-btn danger" onClick={() => removeWeekly(w.id)}><Trash2 size={13} /></button>}>
                  <ReviewRow label="What worked" value={w.whatWorked || "—"} block />
                  <ReviewRow label="What failed" value={w.whatFailed || "—"} block />
                  <ReviewRow label="Biggest mistake" value={w.biggestMistake || "—"} block />
                  <ReviewRow label="Best trade" value={w.bestTrade || "—"} block />
                  <ReviewRow label="Worst trade" value={w.worstTrade || "—"} block />
                </GlassCard>
              ))}
          </div>
        </>
      )}

      {tab === "monthly" && (
        <>
          <button className="btn btn-primary" onClick={addMonthly}><Plus size={15} /> New Monthly Review</button>
          <div className="notebook-list">
            {app.monthlyReviews.length === 0 ? <EmptyState icon={Calendar} title="No monthly reviews yet" body="Summarize the month to track long-term progress." /> :
              [...app.monthlyReviews].reverse().map(m => (
                <GlassCard key={m.id} title={m.monthOf} action={<button className="icon-btn danger" onClick={() => removeMonthly(m.id)}><Trash2 size={13} /></button>}>
                  <ReviewRow label="Performance summary" value={m.summary || "—"} block />
                  <ReviewRow label="Improvement goals" value={m.improvementGoals || "—"} block />
                </GlassCard>
              ))}
          </div>
        </>
      )}

      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title"><NotebookPen size={16} /> {editing.type === "weekly" ? "New Weekly Review" : "New Monthly Review"}</div>
              <button className="modal-close" onClick={() => setEditing(null)}><X size={16} /></button>
            </div>
            <div className="modal-body">
              {editing.type === "weekly" ? (
                <>
                  <Field label="Week Of"><Input type="date" value={editing.data.weekOf} onChange={e => setEditing({ ...editing, data: { ...editing.data, weekOf: e.target.value } })} /></Field>
                  <Field label="What worked?"><TextArea rows={2} value={editing.data.whatWorked} onChange={e => setEditing({ ...editing, data: { ...editing.data, whatWorked: e.target.value } })} /></Field>
                  <Field label="What failed?"><TextArea rows={2} value={editing.data.whatFailed} onChange={e => setEditing({ ...editing, data: { ...editing.data, whatFailed: e.target.value } })} /></Field>
                  <Field label="Biggest mistake?"><TextArea rows={2} value={editing.data.biggestMistake} onChange={e => setEditing({ ...editing, data: { ...editing.data, biggestMistake: e.target.value } })} /></Field>
                  <Field label="Best trade?"><Input value={editing.data.bestTrade} onChange={e => setEditing({ ...editing, data: { ...editing.data, bestTrade: e.target.value } })} /></Field>
                  <Field label="Worst trade?"><Input value={editing.data.worstTrade} onChange={e => setEditing({ ...editing, data: { ...editing.data, worstTrade: e.target.value } })} /></Field>
                </>
              ) : (
                <>
                  <Field label="Month"><Input type="month" value={editing.data.monthOf} onChange={e => setEditing({ ...editing, data: { ...editing.data, monthOf: e.target.value } })} /></Field>
                  <Field label="Performance summary"><TextArea rows={3} value={editing.data.summary} onChange={e => setEditing({ ...editing, data: { ...editing.data, summary: e.target.value } })} /></Field>
                  <Field label="Improvement goals"><TextArea rows={3} value={editing.data.improvementGoals} onChange={e => setEditing({ ...editing, data: { ...editing.data, improvementGoals: e.target.value } })} /></Field>
                </>
              )}
              <button className="btn btn-primary btn-block" onClick={save}><Save size={15} /> Save Review</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   PAGE: TRADING PLAN
   ========================================================================= */

function TradingPlanPage() {
  const app = useApp();
  const [plan, setPlan] = useState(app.tradingPlan);
  const dirty = JSON.stringify(plan) !== JSON.stringify(app.tradingPlan);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Trading Plan</h1>
          <p className="page-sub">Your standing rules, goals and risk limits</p>
        </div>
        <button className="btn btn-primary" disabled={!dirty} onClick={() => app.saveTradingPlan(plan)}><Save size={15} /> Save Plan</button>
      </div>

      <GlassCard title="Trading Goals" icon={Target}>
        <TextArea rows={3} value={plan.goals} onChange={e => setPlan({ ...plan, goals: e.target.value })} placeholder="What are you working toward this quarter?" />
      </GlassCard>
      <GlassCard title="Rules" icon={ClipboardList}>
        <TextArea rows={4} value={plan.rules} onChange={e => setPlan({ ...plan, rules: e.target.value })} placeholder="e.g. No trading the first 5 minutes of NY open. Max 3 trades per day." />
      </GlassCard>
      <GlassCard title="Risk Limits" icon={ShieldAlert}>
        <TextArea rows={2} value={plan.riskLimits} onChange={e => setPlan({ ...plan, riskLimits: e.target.value })} placeholder="e.g. Max 1% risk per trade, 3% daily loss limit." />
      </GlassCard>
      <GlassCard title="Preferred Setups" icon={Library}>
        <TextArea rows={2} value={plan.preferredSetups} onChange={e => setPlan({ ...plan, preferredSetups: e.target.value })} placeholder="Which setups do you trade with conviction?" />
      </GlassCard>
    </div>
  );
}

/* =========================================================================
   PAGE: AI INSIGHTS
   ========================================================================= */

function AIInsightsPage() {
  const app = useApp();
  const ccy = app.activeAccount?.currency || "USD";
  const closed = useMemo(() => app.trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined), [app.trades]);
  const insights = useMemo(() => generateAllInsights(app.trades, ccy), [app.trades, ccy]);
  const patterns = useMemo(() => detectPatterns(closed), [closed]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">AI Trading Assistant</h1>
          <p className="page-sub">Pattern detection &amp; performance insights derived from your trade history</p>
        </div>
      </div>

      {closed.length < 5 ? (
        <EmptyState icon={Sparkles} title="Not enough data yet" body="Log at least 5 closed trades to unlock AI-generated insights and pattern detection." />
      ) : (
        <>
          <div className="insight-cards">
            {insights.map((ins, i) => (
              <div className="insight-card" key={i}>
                <div className="insight-card-icon"><Sparkles size={16} /></div>
                <p>{ins}</p>
              </div>
            ))}
          </div>

          <div className="dashboard-cols">
            <GlassCard title="Repeated Mistakes" icon={AlertCircle}>
              {patterns.mistakes.length === 0 ? <EmptyState icon={CheckCircle2} title="No repeated mistakes" body="Your mistake tagging shows no dominant pattern." /> : (
                <div className="mistake-bars">
                  {patterns.mistakes.map(([m, c]) => (
                    <div className="mistake-bar-row" key={m}>
                      <span className="mb-label">{m}</span>
                      <div className="mb-track"><div className="mb-fill" style={{ width: `${(c / patterns.mistakes[0][1]) * 100}%` }} /></div>
                      <span className="mb-count">{c}</span>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>

            <GlassCard title="Profitable Patterns" icon={Award}>
              {patterns.profitable.length === 0 ? <EmptyState icon={Info} title="Still gathering signal" body="Need more trades per setup to confirm an edge." /> : (
                <div className="pattern-list">
                  {patterns.profitable.map((p, i) => (
                    <div className="pattern-row pos" key={i}><CheckCircle2 size={14} /> {p}</div>
                  ))}
                </div>
              )}
            </GlassCard>
          </div>

          <GlassCard title="Bad Habits Detected" icon={Flame}>
            {patterns.badHabits.length === 0 ? <EmptyState icon={CheckCircle2} title="No bad habits flagged" body="Keep journaling consistently to maintain this." /> : (
              <div className="pattern-list">
                {patterns.badHabits.map((b, i) => <div className="pattern-row neg" key={i}><AlertTriangle size={14} /> {b}</div>)}
              </div>
            )}
          </GlassCard>
        </>
      )}
    </div>
  );
}

function generateAllInsights(trades, ccy) {
  const closed = trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
  const out = [];
  if (closed.length < 5) return out;
  const sorted = [...closed].sort((a, b) => new Date(a.date) - new Date(b.date));

  // overtrading after losses
  let streak = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].metrics.result === "Loss") {
      streak++;
      if (streak === 2) {
        const sameDay = sorted.filter(t => t.date === sorted[i].date);
        if (sameDay.length >= 3) { out.push("You overtrade after two consecutive losses — your trade count spikes on loss-streak days."); break; }
      }
    } else streak = 0;
  }

  // setup x session interaction
  const bySetupSession = groupBy(closed, t => `${t.setup || "Unspecified"}|${t.session}`);
  Object.entries(bySetupSession).forEach(([key, list]) => {
    if (list.length < 4) return;
    const [setup, session] = key.split("|");
    const wins = list.filter(t => t.metrics.result === "Win").length;
    const wr = (wins / list.length) * 100;
    if (wr >= 65) out.push(`Your "${setup}" setup performs notably better during the ${session} session (${wr.toFixed(0)}% win rate, ${list.length} trades).`);
  });

  // risk vs avg loss correlation
  const overRisk = closed.filter(t => (t.metrics.riskPercent || 0) > 2);
  const underRisk = closed.filter(t => (t.metrics.riskPercent || 0) <= 2);
  if (overRisk.length >= 3 && underRisk.length >= 3) {
    const avgLossOver = overRisk.filter(t => t.metrics.result === "Loss").reduce((s, t) => s + Math.abs(t.metrics.pnlInAccountCcy), 0) / Math.max(overRisk.filter(t => t.metrics.result === "Loss").length, 1);
    const avgLossUnder = underRisk.filter(t => t.metrics.result === "Loss").reduce((s, t) => s + Math.abs(t.metrics.pnlInAccountCcy), 0) / Math.max(underRisk.filter(t => t.metrics.result === "Loss").length, 1);
    if (avgLossOver > avgLossUnder * 1.3) out.push(`Your average loss increases significantly when risk exceeds 2% per trade (${fmtMoney(avgLossOver, ccy)} vs ${fmtMoney(avgLossUnder, ccy)}).`);
  }

  // instrument-specific timeframe note (XAUUSD specific per spec example)
  const xau = closed.filter(t => t.symbol === "XAUUSD");
  if (xau.length >= 4) {
    const wins = xau.filter(t => t.metrics.result === "Win").length;
    const wr = (wins / xau.length) * 100;
    out.push(`Your XAUUSD trades show a ${wr.toFixed(0)}% win rate across ${xau.length} trades — review whether higher-timeframe confirmation correlates with your winners.`);
  }

  if (out.length === 0) out.push("No strong statistical patterns detected yet — keep logging consistently to build a reliable sample size.");
  return out.slice(0, 6);
}

function detectPatterns(closed) {
  const mistakeCounts = {};
  closed.forEach(t => (t.mistakes || []).forEach(m => { mistakeCounts[m] = (mistakeCounts[m] || 0) + 1; }));
  const mistakes = Object.entries(mistakeCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const profitable = [];
  const bySetup = groupBy(closed, t => t.setup || "Unspecified");
  Object.entries(bySetup).forEach(([setup, list]) => {
    if (list.length < 4) return;
    const wins = list.filter(t => t.metrics.result === "Win").length;
    const wr = (wins / list.length) * 100;
    if (wr >= 60) profitable.push(`"${setup}" — ${wr.toFixed(0)}% win rate across ${list.length} trades`);
  });

  const badHabits = [];
  if ((mistakeCounts["Overtrading"] || 0) >= 3) badHabits.push("Recurring overtrading — consider a hard daily trade-count limit.");
  if ((mistakeCounts["Ignored Stop Loss"] || 0) >= 2) badHabits.push("Repeated stop-loss violations — this is the highest-priority habit to fix.");
  if ((mistakeCounts["Revenge Trading"] || 0) >= 2) badHabits.push("Revenge trading pattern detected after losses.");
  if ((mistakeCounts["FOMO"] || 0) >= 3) badHabits.push("FOMO entries appear frequently in your mistake log.");

  return { mistakes, profitable, badHabits };
}

/* =========================================================================
   PAGE: RISK MANAGEMENT
   ========================================================================= */

function RiskManagementPage() {
  const app = useApp();
  const ccy = app.activeAccount?.currency || "USD";
  const balance = app.activeAccount?.balance || 0;
  const [riskPct, setRiskPct] = useState(1);
  const [stopPips, setStopPips] = useState(20);
  const [instId, setInstId] = useState(app.instruments[0]?.id || "");
  const instrument = app.instruments.find(i => i.id === instId);

  const riskAmount = balance * (riskPct / 100);
  const pipVal1Lot = calcPipValue(instrument, 1);
  const suggestedLot = pipVal1Lot > 0 && stopPips > 0 ? riskAmount / (pipVal1Lot * stopPips) : 0;

  const closed = app.trades.filter(t => t.metrics?.pnl !== null && t.metrics?.pnl !== undefined);
  const todayKey = dateKey(new Date());
  const todayPnl = closed.filter(t => t.date === todayKey).reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
  const weekStart = new Date(); weekStart.setDate(weekStart.getDate() - weekStart.getDay());
  const weekPnl = closed.filter(t => new Date(t.date) >= weekStart).reduce((s, t) => s + (t.metrics.pnlInAccountCcy || 0), 0);
  const maxDailyLoss = balance * ((app.settings.maxDailyLossPercent || 3) / 100);
  const maxWeeklyLoss = balance * ((app.settings.maxWeeklyLossPercent || 6) / 100);

  const slViolations = closed.filter(t => (t.mistakes || []).includes("Ignored Stop Loss")).length;
  const overRiskCount = closed.filter(t => (t.metrics.riskPercent || 0) > 2).length;
  const riskDisciplineScore = closed.length ? Math.max(0, 100 - (slViolations * 8) - (overRiskCount / closed.length) * 40) : 100;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Risk Management</h1>
          <p className="page-sub">Position sizing, daily/weekly loss limits &amp; discipline tracking</p>
        </div>
      </div>

      <div className="stat-grid">
        <StatTile label="Today's P&L" value={fmtMoney(todayPnl, ccy)} trend={todayPnl >= 0 ? "up" : "down"} icon={DollarSign} sub={`Limit: -${fmtMoney(maxDailyLoss, ccy)}`} />
        <StatTile label="This Week's P&L" value={fmtMoney(weekPnl, ccy)} trend={weekPnl >= 0 ? "up" : "down"} icon={Calendar} sub={`Limit: -${fmtMoney(maxWeeklyLoss, ccy)}`} />
        <StatTile label="Risk Discipline Score" value={`${riskDisciplineScore.toFixed(0)}/100`} icon={ShieldAlert} trend={riskDisciplineScore >= 80 ? "up" : "down"} />
        <StatTile label="Stop Loss Violations" value={slViolations} icon={AlertTriangle} trend={slViolations === 0 ? "up" : "down"} />
      </div>

      {(todayPnl < 0 && Math.abs(todayPnl) >= maxDailyLoss) && (
        <div className="insight-banner danger"><AlertTriangle size={14} /> You've hit your daily loss limit. Consider stopping for the day.</div>
      )}
      {(weekPnl < 0 && Math.abs(weekPnl) >= maxWeeklyLoss) && (
        <div className="insight-banner danger"><AlertTriangle size={14} /> You've hit your weekly loss limit.</div>
      )}

      <GlassCard title="Position Size Calculator" icon={Calculator}>
        <div className="form-row form-row-4">
          <Field label="Account Balance"><Input type="number" value={balance} disabled /></Field>
          <Field label="Risk %"><Input type="number" step="0.1" value={riskPct} onChange={e => setRiskPct(parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Stop Distance (pips)"><Input type="number" value={stopPips} onChange={e => setStopPips(parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Instrument">
            <Select value={instId} onChange={e => setInstId(e.target.value)}>
              {app.instruments.map(i => <option key={i.id} value={i.id}>{i.symbol}</option>)}
            </Select>
          </Field>
        </div>
        <div className="calc-result-grid">
          <LiveMetric label="Risk Amount" value={fmtMoney(riskAmount, ccy)} />
          <LiveMetric label="Suggested Lot Size" value={fmtNum(suggestedLot, 2)} />
          <LiveMetric label="Max Daily Loss Budget" value={fmtMoney(maxDailyLoss, ccy)} />
        </div>
      </GlassCard>

      <GlassCard title="Risk Settings" icon={SettingsIcon}>
        <div className="form-row form-row-3">
          <Field label="Default Risk per Trade (%)"><Input type="number" step="0.1" value={app.settings.defaultRiskPercent} onChange={e => app.saveSettings({ ...app.settings, defaultRiskPercent: parseFloat(e.target.value) || 0 })} /></Field>
          <Field label="Max Daily Loss (%)"><Input type="number" step="0.5" value={app.settings.maxDailyLossPercent} onChange={e => app.saveSettings({ ...app.settings, maxDailyLossPercent: parseFloat(e.target.value) || 0 })} /></Field>
          <Field label="Max Weekly Loss (%)"><Input type="number" step="0.5" value={app.settings.maxWeeklyLossPercent} onChange={e => app.saveSettings({ ...app.settings, maxWeeklyLossPercent: parseFloat(e.target.value) || 0 })} /></Field>
        </div>
      </GlassCard>
    </div>
  );
}

/* =========================================================================
   PAGE: TRADER PROFILE
   ========================================================================= */

const ACHIEVEMENTS = [
  { id: "trades100", label: "100 Trades Completed", check: (trades) => trades.length >= 100, target: 100, progressFn: (trades) => trades.length },
  { id: "trades25", label: "25 Trades Completed", check: (trades) => trades.length >= 25, target: 25, progressFn: (trades) => trades.length },
  { id: "consistency90", label: "90% Journal Consistency", check: (trades) => trades.length > 0 && trades.filter(t => t.reasonForEntry).length / trades.length >= 0.9, target: 90, progressFn: (trades) => trades.length ? Math.round((trades.filter(t => t.reasonForEntry).length / trades.length) * 100) : 0 },
  { id: "noviolation30", label: "30 Days Without Rule Violation", check: (trades) => {
    const last30 = trades.filter(t => new Date(t.date) >= new Date(Date.now() - 30 * 86400000));
    return last30.length > 0 && last30.every(t => !(t.mistakes || []).length);
  }, target: 30, progressFn: () => null },
];

function TraderProfilePage() {
  const app = useApp();
  const ccy = app.activeAccount?.currency || "USD";
  const [profile, setProfile] = useState(app.profile);
  const dirty = JSON.stringify(profile) !== JSON.stringify(app.profile);
  const stats = useMemo(() => computeStats(app.trades, ccy), [app.trades, ccy]);

  const setupCounts = groupBy(app.trades, t => t.setup || "Unspecified");
  const favoriteSetup = Object.entries(setupCounts).sort((a, b) => b[1].length - a[1].length)[0]?.[0];

  const performanceScore = Math.min(100, Math.max(0,
    (stats.winRate * 0.3) + (Math.min(stats.profitFactor === Infinity ? 5 : stats.profitFactor, 5) * 10) + (stats.riskConsistency * 0.3)
  ));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Trader Profile</h1>
          <p className="page-sub">Your identity, style and achievements</p>
        </div>
        <button className="btn btn-primary" disabled={!dirty} onClick={() => app.saveProfile(profile)}><Save size={15} /> Save Profile</button>
      </div>

      <div className="dashboard-cols">
        <GlassCard title="Identity" icon={UserCircle2}>
          <Field label="Name"><Input value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} /></Field>
          <Field label="Trading Style"><Input value={profile.style} onChange={e => setProfile({ ...profile, style: e.target.value })} placeholder="e.g. Price Action Scalper" /></Field>
          <Field label="Bio"><TextArea rows={3} value={profile.bio} onChange={e => setProfile({ ...profile, bio: e.target.value })} /></Field>
        </GlassCard>

        <GlassCard title="Performance Score" icon={Award} accent="violet">
          <div className="perf-score-ring">
            <svg viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="42" fill="none" stroke="#1e2740" strokeWidth="8" />
              <circle cx="50" cy="50" r="42" fill="none" stroke="#7C5CFF" strokeWidth="8" strokeDasharray={`${performanceScore * 2.64} 1000`} strokeLinecap="round" transform="rotate(-90 50 50)" />
            </svg>
            <div className="perf-score-num">{performanceScore.toFixed(0)}</div>
          </div>
          <div className="perf-score-meta">
            <ReviewRow label="Favourite Setup" value={favoriteSetup || "—"} />
            <ReviewRow label="Total Trades" value={app.trades.length} />
            <ReviewRow label="Win Rate" value={fmtPct(stats.winRate)} />
          </div>
        </GlassCard>
      </div>

      <GlassCard title="Achievements" icon={Award}>
        <div className="achievement-grid">
          {ACHIEVEMENTS.map(a => {
            const unlocked = a.check(app.trades);
            const progress = a.progressFn(app.trades);
            return (
              <div key={a.id} className={`achievement-card ${unlocked ? "unlocked" : ""}`}>
                <div className="ach-icon">{unlocked ? <Award size={20} /> : <Circle size={20} />}</div>
                <div className="ach-label">{a.label}</div>
                {progress !== null && <div className="ach-progress">{progress}{typeof a.target === "number" && a.id !== "consistency90" ? `/${a.target}` : a.id === "consistency90" ? "%" : ""}</div>}
              </div>
            );
          })}
        </div>
      </GlassCard>
    </div>
  );
}

/* =========================================================================
   PAGE: SETTINGS
   ========================================================================= */

function SettingsPage() {
  const app = useApp();
  const [newAccName, setNewAccName] = useState("");
  const [newAccBalance, setNewAccBalance] = useState("10000");
  const [newAccCcy, setNewAccCcy] = useState("USD");
  const [newAccBroker, setNewAccBroker] = useState("");

  const addAccount = () => {
    if (!newAccName.trim()) return;
    const acc = { id: uid("acc"), name: newAccName, broker: newAccBroker, balance: parseFloat(newAccBalance) || 0, currency: newAccCcy };
    app.saveAccounts([...app.accounts, acc]);
    setNewAccName(""); setNewAccBalance("10000"); setNewAccBroker("");
  };
  const removeAccount = (id) => {
    if (app.accounts.length <= 1) return;
    const next = app.accounts.filter(a => a.id !== id);
    app.saveAccounts(next);
    if (app.activeAccountId === id) app.saveActiveAccountId(next[0].id);
  };
  const updateAccount = (id, patch) => app.saveAccounts(app.accounts.map(a => a.id === id ? { ...a, ...patch } : a));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-sub">Accounts, currency &amp; system preferences</p>
        </div>
      </div>

      <GlassCard title="Trading Accounts" icon={DollarSign}>
        <div className="account-table">
          {app.accounts.map(a => (
            <div className="account-table-row" key={a.id}>
              <Input value={a.name} onChange={e => updateAccount(a.id, { name: e.target.value })} />
              <Input value={a.broker} onChange={e => updateAccount(a.id, { broker: e.target.value })} placeholder="Broker" />
              <Input type="number" value={a.balance} onChange={e => updateAccount(a.id, { balance: parseFloat(e.target.value) || 0 })} />
              <Select value={a.currency} onChange={e => updateAccount(a.id, { currency: e.target.value })}>
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </Select>
              <button className="icon-btn danger" onClick={() => removeAccount(a.id)} disabled={app.accounts.length <= 1}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="account-add-row">
          <Input placeholder="Account name" value={newAccName} onChange={e => setNewAccName(e.target.value)} />
          <Input placeholder="Broker" value={newAccBroker} onChange={e => setNewAccBroker(e.target.value)} />
          <Input type="number" placeholder="Balance" value={newAccBalance} onChange={e => setNewAccBalance(e.target.value)} />
          <Select value={newAccCcy} onChange={e => setNewAccCcy(e.target.value)}>
            {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
          </Select>
          <button className="btn btn-secondary" onClick={addAccount}><Plus size={14} /> Add Account</button>
        </div>
      </GlassCard>

      <GlassCard title="Data" icon={SettingsIcon}>
        <p className="settings-note">All trades, strategies, instruments, screenshots and notes are stored persistently and will remain after refreshing or closing this browser.</p>
        <div className="row-gap">
          <Pill tone="pos"><CheckCircle2 size={12} /> {app.trades.length} trades stored</Pill>
          <Pill tone="neutral">{app.instruments.length} instruments</Pill>
          <Pill tone="neutral">{app.strategies.length} strategies</Pill>
        </div>
      </GlassCard>
    </div>
  );
}

/* end of components */

const GLOBAL_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');

:root {
  --bg: #0a0e17;
  --bg-deep: #060911;
  --panel: rgba(22, 28, 44, 0.62);
  --panel-border: rgba(124, 144, 184, 0.14);
  --panel-border-strong: rgba(124, 144, 184, 0.28);
  --ink: #e7ecf6;
  --ink-dim: #8b97b3;
  --ink-faint: #5a6580;
  --cyan: #00D9C0;
  --coral: #FF5C5C;
  --amber: #FFB020;
  --violet: #7C5CFF;
  --font-display: 'Space Grotesk', sans-serif;
  --font-body: 'Inter', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;
}

* { box-sizing: border-box; }

.tpi-root {
  display: flex;
  min-height: 100vh;
  background: radial-gradient(ellipse at 20% 0%, #131c30 0%, var(--bg) 45%, var(--bg-deep) 100%);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 13.5px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

.tpi-root.tpi-loading {
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
}
.loader-ring {
  width: 44px; height: 44px;
  border: 2.5px solid rgba(124,144,184,0.2);
  border-top-color: var(--cyan);
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}
.loader-text {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.18em;
  color: var(--ink-dim);
}
@keyframes spin { to { transform: rotate(360deg); } }
.spin { animation: spin 1s linear infinite; }

/* ===== SIDEBAR ===== */
.sidebar {
  width: 226px;
  flex-shrink: 0;
  background: rgba(10, 14, 23, 0.85);
  border-right: 1px solid var(--panel-border);
  display: flex;
  flex-direction: column;
  padding: 20px 14px;
  position: sticky;
  top: 0;
  height: 100vh;
}
.sidebar-brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 22px; }
.brand-mark {
  width: 32px; height: 32px; border-radius: 9px;
  background: linear-gradient(135deg, var(--cyan), var(--violet));
  display: flex; align-items: center; justify-content: center;
  color: #051019;
  flex-shrink: 0;
}
.brand-title { font-family: var(--font-display); font-weight: 700; font-size: 13px; letter-spacing: 0.04em; }
.brand-sub { font-size: 10px; color: var(--ink-faint); letter-spacing: 0.03em; }
.sidebar-nav { display: flex; flex-direction: column; gap: 2px; flex: 1; overflow-y: auto; }
.nav-item {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border-radius: 8px;
  background: transparent; border: none; color: var(--ink-dim);
  font-size: 12.5px; font-weight: 500; text-align: left;
  cursor: pointer; transition: background 0.15s, color 0.15s;
  position: relative;
}
.nav-item:hover { background: rgba(124,144,184,0.08); color: var(--ink); }
.nav-item.active { background: rgba(0,217,192,0.1); color: var(--cyan); }
.nav-indicator { position: absolute; right: 8px; width: 5px; height: 5px; border-radius: 50%; background: var(--cyan); }
.sidebar-footer { display: flex; align-items: center; gap: 7px; padding: 12px 8px 4px; font-size: 10px; color: var(--ink-faint); letter-spacing: 0.05em; font-family: var(--font-mono); }
.footer-pulse { width: 6px; height: 6px; border-radius: 50%; background: var(--cyan); box-shadow: 0 0 8px var(--cyan); animation: pulse 2s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }

/* ===== MAIN / TOPBAR ===== */
.tpi-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.topbar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 28px; border-bottom: 1px solid var(--panel-border);
  background: rgba(10,14,23,0.5); backdrop-filter: blur(12px);
  position: sticky; top: 0; z-index: 20;
}
.topbar-left, .topbar-right { display: flex; align-items: center; gap: 10px; }
.session-chip {
  display: flex; align-items: center; gap: 7px;
  font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.06em;
  padding: 6px 11px; border-radius: 20px;
  background: rgba(0,217,192,0.1); color: var(--cyan); border: 1px solid rgba(0,217,192,0.25);
}
.dot-live { width: 6px; height: 6px; border-radius: 50%; background: var(--cyan); animation: pulse 1.6s ease-in-out infinite; }
.clock-chip { display: flex; align-items: center; gap: 6px; font-family: var(--font-mono); font-size: 11px; color: var(--ink-dim); }
.account-switcher { position: relative; }
.account-chip {
  display: flex; align-items: center; gap: 6px;
  background: var(--panel); border: 1px solid var(--panel-border);
  padding: 7px 12px; border-radius: 8px; color: var(--ink); font-size: 12px; font-weight: 500;
  cursor: pointer;
}
.account-ccy-sym { font-family: var(--font-mono); font-weight: 700; color: var(--cyan); }
.account-dropdown {
  position: absolute; top: calc(100% + 6px); right: 0; min-width: 220px;
  background: #131a2b; border: 1px solid var(--panel-border-strong); border-radius: 10px;
  padding: 6px; z-index: 30; box-shadow: 0 12px 32px rgba(0,0,0,0.5);
}
.account-option {
  display: flex; justify-content: space-between; width: 100%;
  padding: 8px 10px; border-radius: 7px; background: transparent; border: none;
  color: var(--ink); font-size: 12px; cursor: pointer;
}
.account-option:hover { background: rgba(124,144,184,0.1); }
.account-bal { font-family: var(--font-mono); color: var(--ink-dim); }
.save-indicator { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--ink-faint); }
.save-indicator.saving { color: var(--amber); }
.save-indicator.saved { color: var(--cyan); }
.logout-btn {
  display: flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; border-radius: 8px;
  background: rgba(124,144,184,0.08); border: 1px solid var(--panel-border);
  color: var(--ink-faint); cursor: pointer;
}
.logout-btn:hover { color: var(--coral); border-color: rgba(255,92,92,0.3); }

.tpi-content { flex: 1; padding: 24px 28px 60px; overflow-y: auto; }

/* ===== PAGE STRUCTURE ===== */
.page { display: flex; flex-direction: column; gap: 18px; max-width: 1320px; }
.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.page-title { font-family: var(--font-display); font-size: 24px; font-weight: 700; margin: 0; letter-spacing: -0.01em; }
.page-sub { font-size: 12.5px; color: var(--ink-dim); margin: 4px 0 0; }
.row-gap { display: flex; align-items: center; gap: 8px; }

/* ===== BUTTONS ===== */
.btn {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 9px 16px; border-radius: 9px; font-size: 12.5px; font-weight: 600;
  border: 1px solid transparent; cursor: pointer; transition: all 0.15s;
  font-family: var(--font-body);
}
.btn:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-primary { background: linear-gradient(135deg, var(--cyan), #00b8a3); color: #04140f; }
.btn-primary:hover:not(:disabled) { filter: brightness(1.08); }
.btn-secondary { background: var(--panel); border-color: var(--panel-border-strong); color: var(--ink); }
.btn-secondary:hover { border-color: var(--cyan); }
.btn-danger-ghost { background: transparent; border-color: rgba(255,92,92,0.3); color: var(--coral); }
.btn-danger-ghost:hover { background: rgba(255,92,92,0.08); }
.btn-block { width: 100%; justify-content: center; margin-top: 14px; }
.btn-link { display: inline-flex; align-items: center; gap: 4px; background: none; border: none; color: var(--cyan); font-size: 12px; font-weight: 600; cursor: pointer; padding: 0; }
.icon-btn { background: rgba(124,144,184,0.08); border: 1px solid var(--panel-border); border-radius: 7px; padding: 6px; color: var(--ink-dim); cursor: pointer; display: flex; }
.icon-btn:hover { color: var(--ink); border-color: var(--panel-border-strong); }
.icon-btn.danger:hover { color: var(--coral); border-color: rgba(255,92,92,0.3); }

/* ===== GLASS CARD ===== */
.glass-card {
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: 16px;
  backdrop-filter: blur(14px);
  padding: 18px 20px;
  box-shadow: 0 4px 24px rgba(0,0,0,0.18);
}
.glass-card.accent-violet { border-color: rgba(124,92,255,0.25); }
.glass-card.accent-cyan { border-color: rgba(0,217,192,0.25); }
.glass-card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
.glass-card-title { display: flex; align-items: center; gap: 8px; font-family: var(--font-display); font-size: 13px; font-weight: 600; color: var(--ink); }
.glass-card-title svg { color: var(--cyan); }
.sticky-card { position: sticky; top: 88px; }

.dashboard-cols { display: grid; grid-template-columns: 2fr 1fr; gap: 18px; align-items: start; }
.col-span-2 { grid-column: span 1; }
@media (max-width: 980px) { .dashboard-cols { grid-template-columns: 1fr; } }

.dashboard-cols-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 18px; align-items: start; }
@media (max-width: 980px) { .dashboard-cols-3 { grid-template-columns: 1fr; } }

/* ===== OVERALL P&L BANNER ===== */
.overall-pnl-banner {
  position: relative;
  display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap;
  background: linear-gradient(135deg, rgba(0,217,192,0.08), rgba(124,92,255,0.06));
  border: 1px solid var(--panel-border-strong);
  border-radius: 16px;
  padding: 18px 24px;
}
.opb-left { display: flex; flex-direction: column; gap: 3px; }
.opb-label-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.opb-label { font-size: 11px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.07em; font-weight: 600; }
.opb-period-toggle { display: flex; gap: 3px; background: rgba(124,144,184,0.1); border-radius: 6px; padding: 2px; }
.opb-period-toggle button { padding: 3px 9px; border: none; border-radius: 4px; background: transparent; color: var(--ink-faint); font-size: 10px; font-weight: 600; cursor: pointer; }
.opb-period-toggle button.active { background: var(--panel); color: var(--ink); }
.opb-value-btn { display: flex; align-items: center; gap: 8px; background: none; border: none; cursor: pointer; padding: 2px 0; width: fit-content; }
.opb-value-btn:hover .opb-cal-icon { opacity: 1; transform: translateX(2px); }
.opb-cal-icon { color: var(--ink-faint); opacity: 0.5; transition: all 0.15s; }
.opb-value { font-family: var(--font-display); font-size: 34px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.1; }
.opb-value.pos { color: var(--cyan); }
.opb-value.neg { color: var(--coral); }
.opb-meta { font-size: 11px; color: var(--ink-faint); }
.opb-meta .pos { color: var(--cyan); font-weight: 600; }
.opb-meta .neg { color: var(--coral); font-weight: 600; }
.opb-formula { text-transform: none; font-weight: 400; color: var(--ink-faint); letter-spacing: 0; font-size: 10px; }
.opb-plus { color: var(--ink-faint); }
.opb-right { display: flex; gap: 22px; }
.opb-stat { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.opb-stat-num { font-family: var(--font-mono); font-size: 18px; font-weight: 700; color: var(--ink); }
.opb-stat-num.pos { color: var(--cyan); }
.opb-stat-num.neg { color: var(--coral); }
.opb-stat-lbl { font-size: 9.5px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.05em; }
@media (max-width: 640px) {
  .overall-pnl-banner { flex-direction: column; align-items: flex-start; }
  .opb-right { width: 100%; justify-content: space-between; }
}

.pnl-picker-overlay {
  position: fixed; inset: 0; background: rgba(4,7,13,0.72); backdrop-filter: blur(4px);
  display: flex; align-items: center; justify-content: center; z-index: 100; padding: 20px;
}
.pnl-picker-panel {
  background: #131a2b; border: 1px solid var(--panel-border-strong); border-radius: 16px;
  width: 100%; max-width: 380px; padding: 18px 20px;
  box-shadow: 0 24px 64px rgba(0,0,0,0.5);
}
.pnl-picker-head { display: flex; align-items: center; justify-content: space-between; font-weight: 600; font-size: 13px; margin-bottom: 14px; }
.pnl-picker-quick { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-bottom: 14px; }
.pnl-picker-quick button {
  padding: 7px 10px; border-radius: 7px; border: 1px solid var(--panel-border); background: rgba(124,144,184,0.06);
  color: var(--ink-dim); font-size: 11px; font-weight: 600; cursor: pointer;
}
.pnl-picker-quick button:hover { border-color: var(--cyan); color: var(--ink); }
.pnl-picker-preview { display: flex; align-items: center; gap: 8px; margin: 14px 0 6px; font-size: 12px; color: var(--ink-faint); }
.pnl-picker-preview .pos { color: var(--cyan); font-family: var(--font-mono); font-weight: 700; }
.pnl-picker-preview .neg { color: var(--coral); font-family: var(--font-mono); font-weight: 700; }
.pnl-picker-preview-count { color: var(--ink-faint); }
.pnl-picker-divider { text-align: center; font-size: 10px; color: var(--ink-faint); margin: 14px 0 10px; position: relative; }
.pnl-picker-divider::before, .pnl-picker-divider::after { content: ""; position: absolute; top: 50%; width: 38%; height: 1px; background: var(--panel-border); }
.pnl-picker-divider::before { left: 0; } .pnl-picker-divider::after { right: 0; }


.period-pnl-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
@media (max-width: 700px) { .period-pnl-row { grid-template-columns: 1fr; } }
.ppr-card {
  display: flex; align-items: center; justify-content: space-between;
  background: var(--panel); border: 1px solid var(--panel-border); border-radius: 12px;
  padding: 13px 16px;
}
.ppr-label { font-size: 11px; color: var(--ink-faint); font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
.ppr-value { font-family: var(--font-mono); font-size: 16px; font-weight: 700; }
.ppr-value.pos { color: var(--cyan); } .ppr-value.neg { color: var(--coral); }

/* ===== STAT TILES ===== */
.stat-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; }
@media (max-width: 1200px) { .stat-grid { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 640px) { .stat-grid { grid-template-columns: repeat(2, 1fr); } }
.stat-tile {
  background: var(--panel); border: 1px solid var(--panel-border); border-radius: 14px;
  padding: 14px 16px;
}
.stat-tile-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.stat-label { font-size: 10.5px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; }
.stat-icon { color: var(--ink-faint); }
.stat-value { font-family: var(--font-mono); font-size: 19px; font-weight: 600; }
.stat-value.pos { color: var(--cyan); }
.stat-value.neg { color: var(--coral); }
.stat-sub { font-size: 10.5px; color: var(--ink-faint); margin-top: 3px; }

/* ===== WORLD MAP ===== */
.worldmap-panel {
  position: relative;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--panel-border);
  background: linear-gradient(180deg, #0d1422 0%, #080c15 100%);
  min-height: 320px;
  transition: border-color 0.3s;
}
.worldmap-panel.theme-atlas {
  border: 2px solid rgba(212,175,55,0.4);
  background: linear-gradient(180deg, #1c3b42 0%, #0f2228 100%);
  box-shadow: 0 0 0 1px rgba(212,175,55,0.15) inset, 0 8px 28px rgba(0,0,0,0.35);
}
.worldmap-panel.theme-clean {
  border: 1px solid rgba(95,163,207,0.4);
  background: linear-gradient(180deg, #1a6fa8 0%, #0f4d7a 100%);
}
.worldmap-svg { width: 100%; display: block; }

.map-theme-row { display: flex; align-items: center; gap: 10px; }
.map-theme-label { font-size: 10.5px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
.map-theme-toggle { display: flex; gap: 4px; background: rgba(124,144,184,0.08); border-radius: 8px; padding: 3px; }
.map-theme-toggle button {
  padding: 6px 14px; border: none; border-radius: 6px; background: transparent;
  color: var(--ink-faint); font-size: 11.5px; font-weight: 600; cursor: pointer; transition: all 0.15s;
}
.map-theme-toggle button.active { background: var(--panel); color: var(--ink); box-shadow: 0 2px 6px rgba(0,0,0,0.2); }

.worldmap-overlay-cards {
  position: absolute; bottom: 14px; left: 14px; right: 14px;
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;
}
@media (max-width: 760px) { .worldmap-overlay-cards { grid-template-columns: repeat(2, 1fr); } }
.session-float-card {
  background: rgba(10,16,28,0.78); border: 1px solid rgba(124,144,184,0.18);
  border-radius: 12px; padding: 10px 12px; backdrop-filter: blur(10px);
  opacity: 0.7; transition: opacity 0.2s;
}
.session-float-card.is-open { opacity: 1; border-color: var(--zc); box-shadow: 0 0 0 1px var(--zc) inset, 0 6px 18px rgba(0,0,0,0.3); }
.sfc-top { display: flex; align-items: center; gap: 6px; margin-bottom: 5px; }
.sfc-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--zc); }
.sfc-name { font-size: 11.5px; font-weight: 600; }
.sfc-status { margin-left: auto; font-family: var(--font-mono); font-size: 9px; color: var(--ink-faint); letter-spacing: 0.05em; }
.session-float-card.is-open .sfc-status { color: var(--zc); }
.sfc-countdown { font-size: 9.5px; color: var(--ink-faint); margin-bottom: 7px; }
.sfc-countdown strong { color: var(--ink); font-family: var(--font-mono); }
.sfc-stats { display: flex; gap: 14px; }
.sfc-num { display: block; font-family: var(--font-mono); font-size: 13px; font-weight: 600; }
.sfc-num.pos { color: var(--cyan); } .sfc-num.neg { color: var(--coral); }
.sfc-lbl { display: block; font-size: 9px; color: var(--ink-faint); margin-top: 1px; }

.theme-atlas .session-float-card {
  background: rgba(243,230,200,0.92); border: 1px solid rgba(138,100,50,0.4); color: #3a2c18;
}
.theme-atlas .sfc-name { color: #3a2c18; }
.theme-atlas .sfc-status { color: #8a6432; }
.theme-atlas .sfc-countdown { color: #6b5230; }
.theme-atlas .sfc-countdown strong { color: #3a2c18; }
.theme-atlas .sfc-lbl { color: #8a6432; }
.theme-atlas .sfc-num { color: #3a2c18; }

.theme-clean .session-float-card {
  background: rgba(244,241,232,0.95); border: 1px solid rgba(140,144,152,0.5); color: #2e3338;
}
.theme-clean .sfc-name { color: #2e3338; }
.theme-clean .sfc-status { color: #5a6168; }
.theme-clean .sfc-countdown { color: #5a6168; }
.theme-clean .sfc-countdown strong { color: #2e3338; }
.theme-clean .sfc-lbl { color: #5a6168; }
.theme-clean .sfc-num { color: #2e3338; }
.theme-clean .wms-label { background: rgba(26,55,77,0.8); border-color: rgba(95,163,207,0.5); color: #eaf4fb; }
.theme-clean .wms-chip { background: rgba(244,241,232,0.92); color: #1a6fa8; }

.worldmap-top-stack {
  position: absolute; top: 14px; left: 14px; right: 14px; z-index: 5;
  display: flex; flex-direction: column; align-items: flex-start; gap: 8px;
}

.overlap-banner {
  display: flex; align-items: center; gap: 6px; align-self: center;
  background: rgba(255,176,32,0.16); border: 1px solid rgba(255,176,32,0.4); color: var(--amber);
  font-size: 10.5px; font-weight: 700; letter-spacing: 0.04em; padding: 5px 12px; border-radius: 20px;
  animation: pulse 2s ease-in-out infinite;
  white-space: nowrap;
}

.worldmap-status-strip {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; width: 100%;
}
.wms-label {
  font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.1em; color: var(--ink-faint);
  background: rgba(6,10,18,0.6); border: 1px solid var(--panel-border); border-radius: 6px; padding: 4px 8px;
  flex-shrink: 0;
}
.wms-chip {
  display: flex; align-items: center; gap: 6px;
  font-size: 10.5px; font-weight: 600; color: var(--xc);
  background: rgba(10,16,28,0.7); border: 1px solid var(--xc); border-radius: 20px; padding: 4px 10px 4px 8px;
}
.wms-more { font-size: 10px; color: var(--ink-faint); font-family: var(--font-mono); }
.wms-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--xc); box-shadow: 0 0 6px var(--xc); }
.theme-atlas .wms-label { background: rgba(74,53,32,0.75); border-color: rgba(212,175,55,0.4); color: #f3e6c8; }
.theme-atlas .wms-chip { background: rgba(243,230,200,0.85); color: #6b3f0f; }

/* ===== MARKET STATUS PANEL ===== */
.market-status-table { display: flex; flex-direction: column; max-height: 380px; overflow-y: auto; }
.mst-head, .mst-row {
  display: grid; grid-template-columns: 2fr 0.9fr 0.9fr 0.8fr 0.8fr 0.8fr 0.9fr;
  gap: 10px; align-items: center; padding: 9px 8px; font-size: 11.5px;
}
.mst-head { color: var(--ink-faint); font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid var(--panel-border); position: sticky; top: 0; background: var(--panel); }
.mst-ist-head { color: var(--amber); }
.mst-row { border-bottom: 1px solid rgba(124,144,184,0.08); transition: background 0.15s; }
.mst-row.is-open { background: rgba(0,217,192,0.04); }
.mst-name { display: flex; align-items: center; gap: 8px; font-weight: 500; }
.mst-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.mst-time { font-family: var(--font-mono); color: var(--ink-dim); }
.mst-ist { font-family: var(--font-mono); color: var(--amber); display: flex; align-items: center; gap: 4px; }
.mst-ist-tag { font-size: 8px; color: var(--ink-faint); font-family: var(--font-body); letter-spacing: 0.03em; }
.mst-badge { font-family: var(--font-mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em; padding: 3px 8px; border-radius: 5px; text-align: center; width: fit-content; }
.mst-badge.open { background: rgba(0,217,192,0.14); color: var(--cyan); }
.mst-badge.closed { background: rgba(124,144,184,0.1); color: var(--ink-faint); }
.mst-clock { font-family: var(--font-mono); font-size: 10.5px; color: var(--ink-faint); }
.mst-ist-clock { color: var(--amber); }
.mst-session { font-size: 10.5px; color: var(--ink-dim); }
@media (max-width: 900px) {
  .mst-head, .mst-row { grid-template-columns: 1.6fr 0.8fr 0.8fr 0.7fr; }
  .mst-clock, .mst-session { display: none; }
}
.wms-empty { font-size: 10.5px; color: var(--ink-faint); font-style: italic; }

/* ===== DASHBOARD MINI CHARTS ===== */
.donut-wrap { display: flex; align-items: center; gap: 18px; justify-content: center; }
.donut-svg { width: 120px; height: 120px; flex-shrink: 0; }
.donut-legend { display: flex; flex-direction: column; gap: 8px; }
.donut-legend-row { display: flex; align-items: center; gap: 7px; font-size: 11.5px; color: var(--ink-dim); }
.dl-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.dl-count { font-family: var(--font-mono); font-weight: 600; color: var(--ink); margin-left: 2px; }

.bar-chart { display: flex; flex-direction: column; gap: 11px; }
.bar-row { display: grid; grid-template-columns: 60px 1fr 70px; align-items: center; gap: 8px; }
.bar-label { font-family: var(--font-mono); font-size: 11px; font-weight: 600; color: var(--ink-dim); }
.bar-track { height: 9px; background: rgba(124,144,184,0.1); border-radius: 5px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 5px; }
.bar-fill.pos { background: linear-gradient(90deg, #00b8a3, var(--cyan)); }
.bar-fill.neg { background: linear-gradient(90deg, var(--coral), #ff8080); }
.bar-value { font-family: var(--font-mono); font-size: 11px; font-weight: 600; text-align: right; }
.bar-value.pos { color: var(--cyan); } .bar-value.neg { color: var(--coral); }

.rolling-wr { display: flex; flex-direction: column; gap: 8px; }
.rolling-svg { width: 100%; height: 140px; display: block; }
.rolling-wr-caption { display: flex; justify-content: space-between; align-items: center; font-size: 10.5px; color: var(--ink-faint); }
.rolling-wr-now { font-family: var(--font-mono); font-size: 13px; font-weight: 700; }
.rolling-wr-now.pos { color: var(--cyan); } .rolling-wr-now.neg { color: var(--coral); }

/* ===== CALENDAR ===== */
.cal-wrap { display: flex; flex-direction: column; gap: 10px; }
.cal-scroll { overflow-x: auto; padding-bottom: 4px; }
.cal-month-row { display: grid; gap: 3px; margin-bottom: 4px; }
.cal-month-label { font-size: 9px; color: var(--ink-faint); font-family: var(--font-mono); white-space: nowrap; }
.cal-body-row { display: flex; gap: 6px; }
.cal-day-labels { display: flex; flex-direction: column; gap: 3px; width: 24px; flex-shrink: 0; }
.cal-day-label { height: 10px; font-size: 8px; color: var(--ink-faint); line-height: 10px; text-align: right; }
.cal-grid { display: grid; gap: 3px; }
.cal-cell { width: 10px; height: 10px; border-radius: 2.5px; }
.cal-win { background: var(--cyan); }
.cal-loss { background: var(--coral); }
.cal-flat { background: var(--amber); }
.cal-empty { background: rgba(124,144,184,0.08); }
.cal-legend { display: flex; align-items: center; gap: 5px; font-size: 10.5px; color: var(--ink-faint); }
.cal-legend .cal-cell { margin-left: 6px; }
.cal-legend .cal-cell:first-child { margin-left: 0; }

/* ===== EQUITY CURVE ===== */
.equity-svg { width: 100%; height: 220px; display: block; }

/* ===== TRADE MINI LIST ===== */
.trade-view-toggle { display: flex; gap: 4px; margin-bottom: 12px; background: rgba(124,144,184,0.08); border-radius: 8px; padding: 3px; width: fit-content; }
.trade-view-toggle button {
  padding: 6px 14px; border: none; border-radius: 6px; background: transparent;
  color: var(--ink-faint); font-size: 11.5px; font-weight: 600; cursor: pointer; transition: all 0.15s;
}
.trade-view-toggle button.active { background: var(--panel); color: var(--ink); box-shadow: 0 2px 6px rgba(0,0,0,0.2); }

.custom-range-bar { display: flex; align-items: flex-end; gap: 14px; flex-wrap: wrap; padding: 12px 14px; margin-bottom: 14px; background: rgba(124,144,184,0.06); border: 1px solid var(--panel-border); border-radius: 10px; }
.custom-range-bar .field { min-width: 140px; }
.custom-range-stats { display: flex; gap: 18px; margin-left: auto; flex-wrap: wrap; }
.crs-item { display: flex; flex-direction: column; align-items: center; gap: 1px; }
.crs-num { font-family: var(--font-mono); font-size: 14px; font-weight: 700; color: var(--ink); }
.crs-num.pos { color: var(--cyan); } .crs-num.neg { color: var(--coral); }
.crs-lbl { font-size: 9px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.04em; }

.trade-week-list { display: flex; flex-direction: column; gap: 16px; max-height: 480px; overflow-y: auto; }
.trade-week-group { display: flex; flex-direction: column; gap: 4px; }
.twg-head { display: flex; align-items: center; gap: 10px; padding: 6px 6px; border-bottom: 1px solid var(--panel-border); margin-bottom: 2px; }
.twg-range { font-size: 11.5px; font-weight: 700; color: var(--ink); }
.twg-meta { font-size: 10.5px; color: var(--ink-faint); flex: 1; }
.twg-pnl { font-family: var(--font-mono); font-size: 12.5px; font-weight: 700; }
.twg-pnl.pos { color: var(--cyan); } .twg-pnl.neg { color: var(--coral); }

.trade-mini-list { display: flex; flex-direction: column; gap: 2px; max-height: 480px; overflow-y: auto; }
.trade-mini-row {
  display: grid; grid-template-columns: 24px 80px 90px 1fr 100px;
  align-items: center; gap: 10px; padding: 9px 6px; border-radius: 8px;
  background: transparent; border: none; color: var(--ink); cursor: pointer; text-align: left; font-size: 12px;
}
.trade-mini-row:hover { background: rgba(124,144,184,0.06); }
.mini-dir { display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 6px; }
.mini-dir.buy { background: rgba(0,217,192,0.12); color: var(--cyan); }
.mini-dir.sell { background: rgba(255,92,92,0.12); color: var(--coral); }
.mini-symbol { font-family: var(--font-mono); font-weight: 600; }
.mini-date { color: var(--ink-faint); font-size: 11px; }
.mini-setup { color: var(--ink-dim); font-size: 11.5px; }
.mini-pnl { font-family: var(--font-mono); font-weight: 600; text-align: right; }
.mini-pnl.pos { color: var(--cyan); } .mini-pnl.neg { color: var(--coral); }

/* ===== QUICK INSIGHT ===== */
.quick-insight { display: flex; flex-direction: column; gap: 12px; }
.qi-icon { width: 34px; height: 34px; border-radius: 10px; background: rgba(124,92,255,0.14); color: var(--violet); display: flex; align-items: center; justify-content: center; }
.qi-text { font-size: 12.5px; color: var(--ink); line-height: 1.55; margin: 0; }

/* ===== EMPTY STATE ===== */
.empty-state { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 30px 16px; color: var(--ink-faint); }
.empty-state svg { color: var(--ink-faint); margin-bottom: 6px; }
.empty-title { font-weight: 600; color: var(--ink-dim); font-size: 13px; }
.empty-body { font-size: 11.5px; max-width: 260px; }

/* ===== FORMS ===== */
.form-row { display: grid; gap: 12px; margin-bottom: 12px; }
.form-row-2 { grid-template-columns: repeat(2, 1fr); }
.form-row-3 { grid-template-columns: repeat(3, 1fr); }
.form-row-4 { grid-template-columns: repeat(4, 1fr); }
@media (max-width: 860px) { .form-row-2, .form-row-3, .form-row-4 { grid-template-columns: 1fr 1fr; } }
.field { display: flex; flex-direction: column; gap: 5px; }
.field-label { font-size: 10.5px; font-weight: 600; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.04em; }
.field-hint { font-size: 10px; color: var(--ink-faint); }
.ipt {
  background: rgba(6,10,18,0.55); border: 1px solid var(--panel-border);
  border-radius: 8px; padding: 8px 10px; color: var(--ink); font-size: 12.5px;
  font-family: var(--font-body); outline: none; transition: border-color 0.15s;
}
.ipt:focus { border-color: var(--cyan); }
.ipt:disabled { opacity: 0.5; }
.ta { resize: vertical; min-height: 60px; font-family: var(--font-body); }
.sel { cursor: pointer; }

.dir-toggle { display: flex; gap: 6px; }
.dir-btn {
  flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px;
  padding: 8px; border-radius: 8px; border: 1px solid var(--panel-border);
  background: rgba(6,10,18,0.4); color: var(--ink-dim); cursor: pointer; font-size: 12px; font-weight: 600;
}
.dir-btn.buy.active { background: rgba(0,217,192,0.14); border-color: var(--cyan); color: var(--cyan); }
.dir-btn.sell.active { background: rgba(255,92,92,0.14); border-color: var(--coral); color: var(--coral); }

.chip-row { display: flex; gap: 7px; flex-wrap: wrap; }
.chip {
  padding: 6px 13px; border-radius: 20px; border: 1px solid var(--panel-border);
  background: rgba(6,10,18,0.4); color: var(--ink-dim); font-size: 11.5px; font-weight: 500;
  cursor: pointer; transition: all 0.15s;
}
.chip-active { background: rgba(0,217,192,0.14); border-color: var(--cyan); color: var(--cyan); }
.chip.removable { display: flex; align-items: center; gap: 6px; cursor: default; }
.chip.removable button { background: none; border: none; color: var(--ink-faint); cursor: pointer; display: flex; }
.chip.removable button:hover { color: var(--coral); }

.pill { display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border-radius: 20px; font-size: 10.5px; font-weight: 600; }
.pill-neutral { background: rgba(124,144,184,0.12); color: var(--ink-dim); }
.pill-pos { background: rgba(0,217,192,0.12); color: var(--cyan); }
.pill-neg { background: rgba(255,92,92,0.12); color: var(--coral); }

/* ===== ADD TRADE PAGE ===== */
.overall-pnl-strip {
  display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  padding: 10px 14px; margin-bottom: 14px; border-radius: 10px;
  background: rgba(124,144,184,0.06); border: 1px solid var(--panel-border);
}
.ops-main { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.ops-label { font-size: 10.5px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
.ops-formula { text-transform: none; font-weight: 400; letter-spacing: 0; font-size: 9.5px; }
.ops-value { font-family: var(--font-mono); font-size: 16px; font-weight: 700; }
.ops-value.pos { color: var(--cyan); } .ops-value.neg { color: var(--coral); }
.ops-breakdown { font-size: 10.5px; color: var(--ink-faint); }
.ops-breakdown .pos { color: var(--cyan); font-weight: 600; }
.ops-breakdown .neg { color: var(--coral); font-weight: 600; }
.ops-plus { color: var(--ink-faint); }
.ops-projected { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--ink-faint); margin-left: auto; }
.ops-projected svg { color: var(--ink-faint); }
.ops-projected span.pos { color: var(--cyan); font-family: var(--font-mono); font-weight: 700; }
.ops-projected span.neg { color: var(--coral); font-family: var(--font-mono); font-weight: 700; }
@media (max-width: 700px) { .ops-projected { margin-left: 0; width: 100%; } }
.addtrade-grid { display: grid; grid-template-columns: 1fr 300px; gap: 18px; align-items: start; }
@media (max-width: 1100px) { .addtrade-grid { grid-template-columns: 1fr; } }
.addtrade-form { display: flex; flex-direction: column; gap: 16px; }
.addtrade-sidebar { display: flex; flex-direction: column; gap: 12px; }
.live-calc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.live-metric { display: flex; flex-direction: column; gap: 3px; padding: 9px 11px; background: rgba(6,10,18,0.4); border-radius: 9px; border: 1px solid var(--panel-border); }
.lm-label { font-size: 9.5px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.05em; }
.lm-value { font-family: var(--font-mono); font-size: 14px; font-weight: 600; }
.lm-value.pos { color: var(--cyan); } .lm-value.neg { color: var(--coral); }
.risk-warn { display: flex; align-items: center; gap: 6px; margin-top: 12px; padding: 8px 10px; background: rgba(255,176,32,0.1); border: 1px solid rgba(255,176,32,0.3); border-radius: 8px; color: var(--amber); font-size: 11px; }
.saved-flash { display: flex; align-items: center; gap: 6px; justify-content: center; color: var(--cyan); font-size: 12px; }
.img-slot-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
@media (max-width: 700px) { .img-slot-grid { grid-template-columns: repeat(2, 1fr); } }
.img-slot-label { font-size: 10px; color: var(--ink-faint); margin-bottom: 5px; text-transform: uppercase; letter-spacing: 0.04em; }
.img-slot-empty {
  width: 100%; aspect-ratio: 4/3; border: 1.5px dashed var(--panel-border-strong); border-radius: 10px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  background: rgba(6,10,18,0.3); color: var(--ink-faint); cursor: pointer; font-size: 10.5px;
}
.img-slot-empty:hover { border-color: var(--cyan); color: var(--cyan); }
.img-slot-preview { position: relative; width: 100%; aspect-ratio: 4/3; border-radius: 10px; overflow: hidden; }
.img-slot-preview img { width: 100%; height: 100%; object-fit: cover; }
.img-slot-remove { position: absolute; top: 5px; right: 5px; background: rgba(0,0,0,0.6); border: none; border-radius: 6px; color: #fff; padding: 4px; cursor: pointer; display: flex; }

/* ===== MODAL ===== */
.modal-overlay {
  position: fixed; inset: 0; background: rgba(4,7,13,0.72); backdrop-filter: blur(4px);
  display: flex; align-items: center; justify-content: center; z-index: 100; padding: 20px;
}
.modal-panel {
  background: #131a2b; border: 1px solid var(--panel-border-strong); border-radius: 16px;
  width: 100%; max-width: 460px; max-height: 86vh; overflow-y: auto;
  box-shadow: 0 24px 64px rgba(0,0,0,0.5);
}
.modal-wide { max-width: 700px; }
.modal-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--panel-border); position: sticky; top: 0; background: #131a2b; }
.modal-title { display: flex; align-items: center; gap: 8px; font-family: var(--font-display); font-weight: 600; font-size: 14px; }
.modal-close { background: none; border: none; color: var(--ink-faint); cursor: pointer; display: flex; }
.modal-body { padding: 18px 20px; }
.calc-result-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 12px 0; }
.modal-note { display: flex; align-items: flex-start; gap: 6px; font-size: 10.5px; color: var(--ink-faint); margin-top: 8px; }

/* ===== TRADE HISTORY ===== */
.filter-badge { background: var(--cyan); color: #04140f; border-radius: 10px; padding: 1px 6px; font-size: 10px; margin-left: 4px; }
.filter-panel { margin-bottom: 0; }
.filter-clear-wrap { display: flex; align-items: flex-end; padding-bottom: 8px; }
.insight-banner {
  display: flex; align-items: center; gap: 8px; padding: 11px 14px; border-radius: 10px;
  background: rgba(124,92,255,0.1); border: 1px solid rgba(124,92,255,0.25); color: #c4b6ff; font-size: 12px;
}
.insight-banner.danger { background: rgba(255,92,92,0.1); border-color: rgba(255,92,92,0.3); color: #ffb3b3; }
.trade-table { display: flex; flex-direction: column; }
.trade-table-head, .trade-table-row {
  display: grid; grid-template-columns: 90px 1fr 70px 90px 1.3fr 70px 100px;
  gap: 10px; align-items: center; padding: 10px 8px; font-size: 12px;
}
.trade-table-head { color: var(--ink-faint); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid var(--panel-border); }
.trade-table-row { background: transparent; border: none; border-bottom: 1px solid rgba(124,144,184,0.08); color: var(--ink); cursor: pointer; text-align: left; width: 100%; }
.trade-table-row:hover { background: rgba(124,144,184,0.06); }
.ttr-symbol { font-family: var(--font-mono); font-weight: 600; }
.ttr-dir.buy { color: var(--cyan); } .ttr-dir.sell { color: var(--coral); }
.ttr-setup { color: var(--ink-dim); }
.ttr-pnl { font-family: var(--font-mono); font-weight: 600; }
.ttr-pnl.pos { color: var(--cyan); } .ttr-pnl.neg { color: var(--coral); }

/* ===== REVIEW PAGE ===== */
.review-row { display: flex; justify-content: space-between; gap: 10px; padding: 8px 0; border-bottom: 1px solid rgba(124,144,184,0.08); font-size: 12px; }
.review-row.block { flex-direction: column; gap: 4px; }
.review-row-label { color: var(--ink-faint); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.04em; flex-shrink: 0; }
.review-row-value { color: var(--ink); text-align: right; }
.review-row.block .review-row-value { text-align: left; }
.replay-steps { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap; }
.replay-step-btn { padding: 7px 13px; border-radius: 8px; border: 1px solid var(--panel-border); background: rgba(6,10,18,0.4); color: var(--ink-dim); font-size: 11.5px; font-weight: 600; cursor: pointer; }
.replay-step-btn.active { background: rgba(0,217,192,0.14); border-color: var(--cyan); color: var(--cyan); }
.replay-view { display: flex; flex-direction: column; gap: 10px; }
.replay-img { width: 100%; max-height: 360px; object-fit: contain; border-radius: 10px; background: #060911; }
.replay-img-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; height: 200px; background: rgba(6,10,18,0.4); border-radius: 10px; color: var(--ink-faint); border: 1px dashed var(--panel-border-strong); }
.replay-note { font-size: 12.5px; color: var(--ink-dim); margin: 0; }
.replay-comments { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.replay-comment { padding: 8px 10px; background: rgba(124,144,184,0.06); border-radius: 8px; font-size: 12px; }
.replay-comment-input { display: flex; gap: 8px; }

/* ===== ANALYTICS ===== */
.tab-row { display: flex; gap: 6px; border-bottom: 1px solid var(--panel-border); }
.tab-btn { padding: 10px 4px; margin-right: 18px; background: none; border: none; border-bottom: 2px solid transparent; color: var(--ink-faint); font-size: 12.5px; font-weight: 600; cursor: pointer; }
.tab-btn.active { color: var(--cyan); border-bottom-color: var(--cyan); }
.analytics-tab { display: flex; flex-direction: column; gap: 18px; }
.session-perf-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.session-perf-card { background: rgba(6,10,18,0.4); border: 1px solid var(--panel-border); border-radius: 12px; padding: 14px; }
.spc-name { font-size: 11px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
.spc-pnl { font-family: var(--font-mono); font-size: 19px; font-weight: 600; }
.spc-pnl.pos { color: var(--cyan); } .spc-pnl.neg { color: var(--coral); }
.spc-meta { font-size: 11px; color: var(--ink-faint); margin-top: 4px; }
.heatmap-row { display: grid; grid-template-columns: repeat(24, 1fr); gap: 3px; }
.heatmap-cell { aspect-ratio: 1; border-radius: 4px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 2px; }
.heatmap-hour { font-size: 7px; font-family: var(--font-mono); color: var(--ink-faint); }
.heatmap-caption { font-size: 10.5px; color: var(--ink-faint); margin: 10px 0 0; }
.dow-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 10px; }
.dow-card { background: rgba(6,10,18,0.4); border: 1px solid var(--panel-border); border-radius: 10px; padding: 10px; text-align: center; }
.dow-day { font-size: 10.5px; color: var(--ink-faint); margin-bottom: 6px; }
.dow-pnl { font-family: var(--font-mono); font-size: 13px; font-weight: 600; }
.dow-pnl.pos { color: var(--cyan); } .dow-pnl.neg { color: var(--coral); }
.dow-meta { font-size: 9.5px; color: var(--ink-faint); margin-top: 2px; }
.strategy-table .trade-table-head.strat-head, .strat-row { grid-template-columns: 1.5fr 0.7fr 0.8fr 0.7fr 1fr; }
.strat-row-4 { grid-template-columns: 1.5fr 0.7fr 0.8fr 1fr; display: grid; gap: 10px; align-items: center; padding: 10px 8px; font-size: 12px; border-bottom: 1px solid rgba(124,144,184,0.08); }
.long-short-row { display: flex; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid rgba(124,144,184,0.08); }
.ls-label { font-weight: 600; flex: 1; }
.ls-pnl { font-family: var(--font-mono); font-weight: 600; }
.ls-pnl.pos { color: var(--cyan); } .ls-pnl.neg { color: var(--coral); }
.ls-meta { font-size: 11px; color: var(--ink-faint); }
.mistake-bars { display: flex; flex-direction: column; gap: 10px; }
.mistake-bar-row { display: flex; align-items: center; gap: 10px; }
.mb-label { width: 150px; flex-shrink: 0; font-size: 11.5px; color: var(--ink-dim); }
.mb-track { flex: 1; height: 8px; background: rgba(124,144,184,0.1); border-radius: 5px; overflow: hidden; }
.mb-fill { height: 100%; background: linear-gradient(90deg, var(--coral), #ff8080); border-radius: 5px; }
.mb-count { width: 24px; text-align: right; font-family: var(--font-mono); font-size: 11.5px; color: var(--ink-dim); }

/* ===== STRATEGY MANAGEMENT ===== */
.strategy-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
@media (max-width: 900px) { .strategy-grid { grid-template-columns: 1fr; } }
.strategy-card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.strategy-card-title { font-family: var(--font-display); font-weight: 600; font-size: 14px; }
.strategy-card-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; padding-bottom: 14px; border-bottom: 1px solid var(--panel-border); }
.scs-num { display: block; font-family: var(--font-mono); font-size: 14px; font-weight: 600; }
.scs-num.pos { color: var(--cyan); } .scs-num.neg { color: var(--coral); }
.scs-lbl { display: block; font-size: 9px; color: var(--ink-faint); margin-top: 2px; }
.strategy-card-body { display: flex; flex-direction: column; gap: 2px; }

/* ===== PLAYBOOKS ===== */
.setup-add-row { display: flex; gap: 8px; margin-bottom: 12px; }
.chip-row.wrap { margin-top: 4px; }
.instrument-list { display: flex; flex-direction: column; gap: 2px; }
.instrument-row { display: flex; align-items: center; gap: 12px; padding: 9px 4px; border-bottom: 1px solid rgba(124,144,184,0.08); }
.ir-symbol { font-family: var(--font-mono); font-weight: 600; width: 90px; flex-shrink: 0; }
.ir-name { flex: 1; color: var(--ink-dim); font-size: 12px; }

/* ===== NOTEBOOK ===== */
.notebook-list { display: flex; flex-direction: column; gap: 14px; margin-top: 14px; }

/* ===== AI INSIGHTS ===== */
.insight-cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
@media (max-width: 900px) { .insight-cards { grid-template-columns: 1fr; } }
.insight-card { display: flex; gap: 12px; background: var(--panel); border: 1px solid rgba(124,92,255,0.2); border-radius: 14px; padding: 14px 16px; }
.insight-card-icon { width: 30px; height: 30px; border-radius: 9px; background: rgba(124,92,255,0.14); color: var(--violet); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.insight-card p { margin: 0; font-size: 12.5px; line-height: 1.55; color: var(--ink); }
.pattern-list { display: flex; flex-direction: column; gap: 8px; }
.pattern-row { display: flex; align-items: center; gap: 8px; font-size: 12px; padding: 8px 10px; border-radius: 8px; }
.pattern-row.pos { background: rgba(0,217,192,0.08); color: var(--cyan); }
.pattern-row.neg { background: rgba(255,92,92,0.08); color: var(--coral); }

/* ===== TRADER PROFILE ===== */
.perf-score-ring { position: relative; width: 130px; height: 130px; margin: 0 auto 16px; }
.perf-score-ring svg { width: 100%; height: 100%; }
.perf-score-num { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-family: var(--font-display); font-size: 28px; font-weight: 700; }
.perf-score-meta { display: flex; flex-direction: column; gap: 2px; }
.achievement-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
@media (max-width: 800px) { .achievement-grid { grid-template-columns: repeat(2, 1fr); } }
.achievement-card { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 16px 10px; border-radius: 12px; background: rgba(6,10,18,0.4); border: 1px solid var(--panel-border); opacity: 0.45; }
.achievement-card.unlocked { opacity: 1; border-color: rgba(255,176,32,0.3); background: rgba(255,176,32,0.06); }
.ach-icon { color: var(--ink-faint); }
.achievement-card.unlocked .ach-icon { color: var(--amber); }
.ach-label { font-size: 11px; font-weight: 600; line-height: 1.3; }
.ach-progress { font-family: var(--font-mono); font-size: 11px; color: var(--ink-faint); }

/* ===== SETTINGS ===== */
.account-table { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.account-table-row { display: grid; grid-template-columns: 1.2fr 1fr 1fr 0.7fr 36px; gap: 8px; align-items: center; }
.account-add-row { display: grid; grid-template-columns: 1.2fr 1fr 1fr 0.7fr auto; gap: 8px; align-items: center; padding-top: 12px; border-top: 1px solid var(--panel-border); }
.settings-note { font-size: 12px; color: var(--ink-dim); margin: 0 0 12px; }

@media (max-width: 760px) {
  .sidebar { display: none; }
  .tpi-content { padding: 18px 16px 50px; }
  .stat-grid { grid-template-columns: repeat(2,1fr); }
}
`;
