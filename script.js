/* =========================================================
   HAPLEV — ядро v18 (Chipmunk по реальной цене, Поймай пик/дно)
   ========================================================= */

const SUPABASE_URL = 'https://pgprtjkcxqdhxcnnspcy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_VkNlTRayMkLm6xwZ9j9orw_0JXbjOiG';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const TG_LINK = 'https://t.me/+2N6gpaAfaPVhYzhi';
const SUPPORT_EMAIL = 'haplev.support@gmail.com';
const ADMIN_KEY = '!\\¡H4P13V¡/!';
const ADMIN_FLAG_KEY = 'haplev_admin_unlocked';

const ASSETS = [
  { id: 'hapls', name: 'Hapls', ticker: 'HAPL', color: '#ef4444', startPrice: 10 },
  { id: 'twads', name: 'Twads', ticker: 'TWAD', color: '#a855f7', startPrice: 0.0061 },
  { id: 'blues', name: 'Blues', ticker: 'BLS',  color: '#2563eb', startPrice: 0.0244 },
  { id: 'nexa',  name: 'Nexa',  ticker: 'NEXA', color: '#a855f7', startPrice: 2.0 },
  { id: 'wego',  name: 'Wego',  ticker: 'WEGO', color: '#111827', startPrice: 0.8 }
];

const PERIOD_MS = { hour: 3600e3, day: 86400e3, week: 7*86400e3, month: 30*86400e3, year: 365*86400e3 };
const CANDLE_MS = {
  hour:  5 * 60e3,
  day:   60 * 60e3,
  week:  6 * 3600e3,
  month: 24 * 3600e3,
  year:  7 * 24 * 3600e3
};
const FEED_MAX = 40;
const REFRESH_MS = 15000;
const FEE = 0.05;
const TRANSFER_FEE = 0.01;

/* ---------- Локальное состояние ---------- */
const LOCAL_KEY = 'haplev_local_v18';
const GAMES_KEY = 'haplev_games_v1';

function defaultLocal() {
  return {
    theme: 'dark',
    currency: 'USD',
    rates: { USD: 1, RUB: 92, EUR: 0.92 },
    prices: { hapls: 10, twads: 0.0061, blues: 0.0244, nexa: 2.0, wego: 0.8 },
    changeHour: { hapls: 0, twads: 0, blues: 0, nexa: 0, wego: 0 },
    feed: [],
    adminUnlocked: false,
    adminLog: []
  };
}
let local = loadLocal();
function loadLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) return Object.assign(defaultLocal(), JSON.parse(raw));
  } catch (e) {}
  return defaultLocal();
}
function saveLocal() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(local)); } catch (e) {}
}

function defaultGames() {
  return { chipScore: 0, chipStreak: 0, rocketScore: 0 };
}
let games = loadGames();
function loadGames() {
  try {
    const raw = localStorage.getItem(GAMES_KEY);
    if (raw) return Object.assign(defaultGames(), JSON.parse(raw));
  } catch (e) {}
  return defaultGames();
}
function saveGames() {
  try { localStorage.setItem(GAMES_KEY, JSON.stringify(games)); } catch (e) {}
}

let wallet = null;
let marketLoadedOnce = false;
let prevPrices = {};

/* ---------- Тосты ---------- */
function showToast(text, type) {
  let wrap = document.querySelector('.toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    document.body.appendChild(wrap);
  }
  const t = document.createElement('div');
  t.className = 'toast' + (type === 'ok' ? ' ok' : type === 'err' ? ' err' : '');
  t.textContent = text;
  wrap.appendChild(t);
  setTimeout(() => { t.remove(); }, 2600);
}

/* ---------- Админ-доступ ---------- */
function isAdminUnlocked() {
  return localStorage.getItem(ADMIN_FLAG_KEY) === '1' || !!local.adminUnlocked;
}
function unlockAdmin() {
  local.adminUnlocked = true;
  saveLocal();
  try { localStorage.setItem(ADMIN_FLAG_KEY, '1'); } catch (e) {}
}

/* ---------- Блокировка ---------- */
function isBlocked() { return !!(wallet && wallet.blocked); }
function blockGuard() {
  if (isBlocked()) {
    showToast('Кошелёк заблокирован. Поддержка: ' + SUPPORT_EMAIL, 'err');
    return true;
  }
  return false;
}

/* ---------- PIN ---------- */
function pinKey(walletId) { return 'haplev_pin_' + walletId; }
function getPin(walletId) {
  try { return localStorage.getItem(pinKey(walletId)); } catch (e) { return null; }
}
function setPinStorage(walletId, pin) {
  try { localStorage.setItem(pinKey(walletId), pin); } catch (e) {}
}
function clearPinStorage(walletId) {
  try { localStorage.removeItem(pinKey(walletId)); } catch (e) {}
}

let pinMode = null;
let pinCallback = null;

function openPinModal(mode, title, callback) {
  pinMode = mode;
  pinCallback = callback;
  document.getElementById('pinTitle').textContent = title;
  const inp1 = document.getElementById('pinInput');
  const inp2 = document.getElementById('pinInput2');
  inp1.value = '';
  inp2.value = '';
  inp1.placeholder = (mode === 'set' || mode === 'change') ? 'Новый PIN (4–8 цифр)' : 'PIN';
  inp2.style.display = (mode === 'set' || mode === 'change') ? '' : 'none';
  inp2.placeholder = 'Повторите PIN';
  openModal('modalPin');
  setTimeout(() => inp1.focus(), 50);
}

function closePinModal() {
  closeModal('modalPin');
  pinMode = null;
  pinCallback = null;
}

function submitPinModal() {
  const p1 = document.getElementById('pinInput').value.trim();
  const p2 = document.getElementById('pinInput2').value.trim();

  if (pinMode === 'set' || pinMode === 'change') {
    if (!/^\d{4,8}$/.test(p1)) return showToast('PIN должен быть 4–8 цифр', 'err');
    if (p1 !== p2) return showToast('PIN не совпадает', 'err');
    if (!wallet) return showToast('Войдите в кошелёк', 'err');
    setPinStorage(wallet.wallet_id, p1);
    closePinModal();
    showToast('PIN установлен', 'ok');
    return;
  }

  if (!/^\d{4,8}$/.test(p1)) return showToast('Введите PIN', 'err');
  const saved = wallet ? getPin(wallet.wallet_id) : null;
  if (!saved) return showToast('PIN не установлен', 'err');
  if (saved !== p1) return showToast('Неверный PIN', 'err');
  const cb = pinCallback;
  closePinModal();
  if (typeof cb === 'function') cb();
}

function requirePin(title, callback) {
  if (!wallet) return callback();
  const saved = getPin(wallet.wallet_id);
  if (!saved) return callback();
  openPinModal('verify', title || 'Введите PIN', callback);
}

/* ---------- Форматирование ---------- */
function toCurrency(usd) { return usd * local.rates[local.currency]; }
function fmtPrice(usd) {
  const v = toCurrency(usd);
  const c = local.currency;
  let d;
  if (v >= 1) d = 2;
  else if (v >= 0.01) d = 4;
  else d = 6;
  return v.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' ' + c;
}

/* ---------- Портфель и общий баланс ---------- */
function portfolioValueUsd(w) {
  if (!w) return 0;
  let total = 0;
  const port = w.portfolio || {};
  ASSETS.forEach(a => {
    const amt = Number(port[a.id] || 0);
    if (amt > 0) total += amt * (local.prices[a.id] || 0);
  });
  return total;
}
function totalBalanceUsd(w) {
  if (!w) return 0;
  return Number(w.balance_usd || 0) + portfolioValueUsd(w);
}

/* ---------- SVG-иконки ---------- */
function iconDataUrl(a) {
  let svg = '';
  if (a.id === 'hapls') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
      <defs>
        <filter id="hglow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="2.5" flood-color="#ef4444" flood-opacity="0.45"/>
        </filter>
      </defs>
      <polygon points="40,4 72,22 72,58 40,76 8,58 8,22" fill="#ef4444" stroke="#ef4444" stroke-width="4" stroke-linejoin="round" filter="url(#hglow)"/>
      <polygon points="40,17 59,28 59,52 40,63 21,52 21,28" fill="#facc15" stroke="#facc15" stroke-width="3" stroke-linejoin="round"/>
    </svg>`;
  } else if (a.id === 'twads') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#d946ef"/>
          <stop offset="100%" stop-color="#22d3ee"/>
        </linearGradient>
      </defs>
      <polygon points="40,8 68,30 54,68 26,68 12,30" fill="url(#g)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
      <path d="M12 30 L40 40 L68 30 M40 8 L40 40 L26 68 M40 40 L54 68" fill="none" stroke="#fff" stroke-width="1.5" opacity="0.9"/>
    </svg>`;
  } else if (a.id === 'blues') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
      <defs>
        <linearGradient id="bl" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2563eb"/>
          <stop offset="100%" stop-color="#1d4ed8"/>
        </linearGradient>
      </defs>
      <circle cx="40" cy="40" r="34" fill="url(#bl)"/>
      <circle cx="40" cy="40" r="30" fill="none" stroke="#93c5fd" stroke-width="2.5" opacity="0.85"/>
      <text x="50%" y="54%" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="middle">BLS</text>
    </svg>`;
  } else if (a.id === 'nexa') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
      <defs>
        <linearGradient id="nx" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#c084fc"/>
          <stop offset="100%" stop-color="#7e22ce"/>
        </linearGradient>
        <filter id="nglow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="2.5" flood-color="#a855f7" flood-opacity="0.5"/>
        </filter>
      </defs>
      <polygon points="40,8 66,30 54,68 26,68 14,30" fill="url(#nx)" stroke="#7e22ce" stroke-width="2" stroke-linejoin="round" filter="url(#nglow)"/>
      <path d="M14 30 L40 40 L66 30 M40 8 L40 40 L26 68 M40 40 L54 68 M24 30 L34 40 M56 30 L46 40" fill="none" stroke="#e9d5ff" stroke-width="1.4" opacity="0.85"/>
    </svg>`;
  } else if (a.id === 'wego') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">
      <ellipse cx="40" cy="40" rx="28" ry="36" fill="#0b0e13"/>
      <path d="M40 20 C30 20 26 28 26 34 L26 48 C26 58 33 64 40 64 C47 64 54 58 54 48 L54 34 C54 28 50 20 40 20 Z" fill="#fff"/>
      <ellipse cx="33" cy="41" rx="4" ry="2.4" fill="#0b0e13"/>
      <ellipse cx="47" cy="41" rx="4" ry="2.4" fill="#0b0e13"/>
      <path d="M35 51 Q40 55 45 51 Q40 53 35 51 Z" fill="#0b0e13"/>
    </svg>`;
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" rx="20" fill="${a.color}"/><text x="50%" y="55%" font-family="Arial" font-size="34" font-weight="bold" fill="#fff" text-anchor="middle" dominant-baseline="middle">${a.ticker[0]}</text></svg>`;
  }
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/* ---------- Рынок ---------- */
async function loadMarket() {
  const hourAgo = new Date(Date.now() - PERIOD_MS.hour).toISOString();

  const [{ data: prices }, { data: feed }, { data: hist }] = await Promise.all([
    sb.from('market_prices').select('asset, price, updated_at'),
    sb.from('market_feed').select('*').order('created_at', { ascending: false }).limit(FEED_MAX),
    sb.from('market_history')
      .select('asset, price, created_at')
      .gte('created_at', hourAgo)
      .order('created_at', { ascending: true })
  ]);

  if (prices && prices.length) {
    prices.forEach(p => {
      const old = local.prices[p.asset];
      const val = Number(p.price);
      if (old !== undefined && Math.abs(val - old) > 1e-12) {
        prevPrices[p.asset] = val > old ? 'up' : 'down';
      }
      local.prices[p.asset] = val;
    });
  }

  if (hist && hist.length) {
    const firstByAsset = {};
    hist.forEach(h => {
      if (!firstByAsset[h.asset]) firstByAsset[h.asset] = Number(h.price);
    });
    ASSETS.forEach(a => {
      const first = firstByAsset[a.id];
      const cur = local.prices[a.id];
      local.changeHour[a.id] = (first && cur) ? ((cur - first) / first) * 100 : 0;
    });
  } else {
    ASSETS.forEach(a => { local.changeHour[a.id] = 0; });
  }

  if (feed) {
    local.feed = feed.map(f => ({
      t: new Date(f.created_at).getTime(),
      asset: f.asset,
      ticker: f.ticker,
      side: f.side,
      amount: Number(f.amount),
      price: Number(f.price),
      isUser: !!f.is_user
    }));
  }

  marketLoadedOnce = true;
  saveLocal();
  renderCatalog();
  if (currentChartAsset) { renderChart(); updateTradeInfo(); }
  if (document.getElementById('screen-admin').classList.contains('active')) {
    updateAdminWalletInfo();
  }
}

/* ---------- Каталог ---------- */
function renderCatalog() {
  const list = document.getElementById('assetList');
  if (!list) return;

  const free = wallet ? Number(wallet.balance_usd || 0) : 0;
  const inAssets = portfolioValueUsd(wallet);
  const total = free + inAssets;

  document.getElementById('balanceValue').textContent = fmtPrice(total);
  document.getElementById('balanceSub').textContent =
    `Свободно: ${fmtPrice(free)} · В активах: ${fmtPrice(inAssets)}`;
  document.getElementById('walletIdInline').textContent = wallet ? wallet.wallet_id : '—';

  if (!marketLoadedOnce) {
    list.innerHTML = Array(5).fill('<div class="skeleton skeleton-row"></div>').join('');
    const feedEl = document.getElementById('tradeFeed');
    if (feedEl) feedEl.innerHTML = Array(5).fill('<div class="skeleton skeleton-feed"></div>').join('');
    return;
  }

  list.innerHTML = '';
  ASSETS.forEach(a => {
    const price = local.prices[a.id] || a.startPrice;
    const changePct = local.changeHour[a.id] || 0;
    const cls = changePct >= 0 ? 'up' : 'down';
    const sign = changePct >= 0 ? '+' : '';
    const pulse = prevPrices[a.id] === 'up' ? 'price-pulse-up' : prevPrices[a.id] === 'down' ? 'price-pulse-down' : '';

    const row = document.createElement('div');
    row.className = 'asset-row';
    row.innerHTML = `
      <img class="asset-icon" src="${iconDataUrl(a)}" alt="">
      <div class="asset-name-block">
        <div class="asset-name">${a.name}</div>
        <div class="asset-ticker">${a.ticker}</div>
      </div>
      <div class="asset-price-block">
        <div class="asset-price ${pulse}">${fmtPrice(price)}</div>
        <div class="asset-change ${cls}">${sign}${changePct.toFixed(2)}%</div>
      </div>`;
    row.addEventListener('click', () => openChart(a.id));
    list.appendChild(row);
  });
  renderFeed();
  prevPrices = {};
}

function renderFeed() {
  const feed = document.getElementById('tradeFeed');
  if (!feed) return;
  feed.innerHTML = '';
  local.feed.slice(0, FEED_MAX).forEach(tr => {
    const sideCls = tr.side === 'buy' ? 'side-buy' : 'side-sell';
    const sideTxt = tr.side === 'buy' ? 'Покупка' : 'Продажа';
    const time = new Date(tr.t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const mark = tr.isUser ? ' <span class="user-mark">·</span>' : '';
    const item = document.createElement('div');
    item.className = 'trade-item';
    item.innerHTML = `<span><span class="${sideCls}">${sideTxt}</span> ${tr.amount} ${tr.ticker}${mark}</span><span class="t-time">${time}</span>`;
    feed.appendChild(item);
  });
}

/* ---------- График ---------- */
let currentChartAsset = null;
let currentPeriod = 'hour';

function openChart(assetId) {
  currentChartAsset = assetId;
  currentPeriod = 'hour';
  document.querySelectorAll('.period-btn').forEach(b => b.classList.toggle('active', b.dataset.period === 'hour'));
  showScreen('chart');
  renderChart();
  updateTradeInfo();
}

async function renderChart() {
  const a = ASSETS.find(x => x.id === currentChartAsset);
  if (!a) return;
  const price = local.prices[a.id] || a.startPrice;
  document.getElementById('chartIcon').src = iconDataUrl(a);
  document.getElementById('chartName').textContent = a.name;
  document.getElementById('chartTicker').textContent = a.ticker;
  document.getElementById('chartPrice').textContent = fmtPrice(price);

  const from = new Date(Date.now() - PERIOD_MS[currentPeriod]).toISOString();
  const { data: hist } = await sb
    .from('market_history')
    .select('price, volume, created_at')
    .eq('asset', a.id)
    .gte('created_at', from)
    .order('created_at', { ascending: true });

  let pts = (hist || []).map(h => ({ t: new Date(h.created_at).getTime(), p: Number(h.price), v: Number(h.volume || 0) }));
  if (pts.length < 2) pts = [{ t: Date.now() - 60000, p: price, v: 0 }, { t: Date.now(), p: price, v: 0 }];

  const candles = buildCandles(pts, CANDLE_MS[currentPeriod]);
  drawCandles(candles, currentPeriod);
}

function buildCandles(pts, intervalMs) {
  const candles = [];
  let cur = null;
  pts.forEach(pt => {
    const bucket = Math.floor(pt.t / intervalMs) * intervalMs;
    if (!cur || cur.t !== bucket) {
      if (cur) candles.push(cur);
      cur = { t: bucket, o: pt.p, h: pt.p, l: pt.p, c: pt.p, v: pt.v || 0 };
    } else {
      cur.h = Math.max(cur.h, pt.p);
      cur.l = Math.min(cur.l, pt.p);
      cur.c = pt.p;
      cur.v += (pt.v || 0);
    }
  });
  if (cur) candles.push(cur);
  return candles;
}

function formatAxisTime(ts, period) {
  const d = new Date(ts);
  if (period === 'hour' || period === 'day') return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (period === 'week' || period === 'month') return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  return d.toLocaleDateString('ru-RU', { month: 'short', year: '2-digit' });
}

function drawCandles(candles, period) {
  const canvas = document.getElementById('chartCanvas');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const W = rect.width, H = rect.height;
  const padL = 46, padR = 10, padT = 10, padB = 30;
  const priceH = Math.round((H - padT - padB) * 0.75);
  const volTop = padT + priceH + 8;
  const volH = H - padB - volTop;

  ctx.clearRect(0, 0, W, H);

  if (!candles.length) {
    document.getElementById('chartInfo').textContent = 'Нет данных за период';
    return;
  }

  const allPrices = candles.flatMap(c => [c.h, c.l]);
  const min = Math.min(...allPrices);
  const max = Math.max(...allPrices);
  const range = (max - min) || 1;
  const maxVol = Math.max(...candles.map(c => c.v), 1);

  const innerW = W - padL - padR;
  const x = i => padL + (i + 0.5) * (innerW / candles.length);
  const y = p => padT + (1 - (p - min) / range) * priceH;

  const borderColor = getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#222b37';
  const textColor = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#7d8899';

  ctx.strokeStyle = borderColor;
  ctx.fillStyle = textColor;
  ctx.font = '10px -apple-system, Arial';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = 0.55;
  const gridLines = 4;
  for (let i = 0; i <= gridLines; i++) {
    const frac = i / gridLines;
    const gy = padT + frac * priceH;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(W - padR, gy);
    ctx.stroke();
    const priceVal = max - frac * range;
    ctx.fillText(fmtPrice(priceVal), padL - 6, gy);
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const ticks = Math.min(5, candles.length);
  for (let i = 0; i < ticks; i++) {
    const idx = ticks === 1 ? 0 : Math.round((candles.length - 1) * (i / (ticks - 1)));
    const c = candles[idx];
    ctx.fillText(formatAxisTime(c.t, period), x(idx), H - padB + 6);
  }

  const candleW = Math.max(3, Math.min(12, (innerW / candles.length) * 0.62));
  candles.forEach((c, i) => {
    const cx = x(i);
    const up = c.c >= c.o;
    const color = up ? '#1fbf6b' : '#e5484d';
    const yO = y(c.o), yC = y(c.c), yH = y(c.h), yL = y(c.l);

    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, yH);
    ctx.lineTo(cx, yL);
    ctx.stroke();

    const top = Math.min(yO, yC);
    const bottom = Math.max(yO, yC);
    const bodyH = Math.max(2, bottom - top);
    ctx.fillStyle = color;
    ctx.fillRect(cx - candleW / 2, top, candleW, bodyH);
  });

  const volBarW = Math.max(2, Math.min(10, (innerW / candles.length) * 0.55));
  candles.forEach((c, i) => {
    const cx = x(i);
    const up = c.c >= c.o;
    ctx.fillStyle = up ? 'rgba(31,191,107,0.55)' : 'rgba(229,72,77,0.55)';
    const h = (c.v / maxVol) * volH;
    ctx.fillRect(cx - volBarW / 2, volTop + (volH - h), volBarW, h);
  });

  const last = candles[candles.length - 1];
  const lastColor = last.c >= last.o ? '#1fbf6b' : '#e5484d';
  const ly = y(last.c);
  ctx.strokeStyle = lastColor;
  ctx.globalAlpha = 0.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(padL, ly);
  ctx.lineTo(W - padR, ly);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  const first = candles[0];
  const pct = ((last.c - first.o) / first.o) * 100;
  document.getElementById('chartInfo').innerHTML =
    `Изменение: <span class="${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%</span> · Мин: ${fmtPrice(min)} · Макс: ${fmtPrice(max)}`;
}

/* ---------- Торговля ---------- */
function updateTradeInfo() {
  const a = ASSETS.find(x => x.id === currentChartAsset);
  if (!a) return;
  const price = local.prices[a.id] || a.startPrice;
  const amtEl = document.getElementById('tradeAmount');
  const amt = parseFloat(amtEl.value) || 0;
  const cost = amt * price;
  const fee = cost * FEE;
  const own = wallet ? Number((wallet.portfolio || {})[a.id] || 0) : 0;
  document.getElementById('tradeInfo').textContent =
    `Цена: ${fmtPrice(price)} · Комиссия 5% · В портфеле: ${own} ${a.ticker}` +
    (amt > 0 ? ` · К сделке: ${fmtPrice(cost + fee)}` : '');
  document.getElementById('buyBtn').disabled = !wallet || isBlocked();
  document.getElementById('sellBtn').disabled = !wallet || isBlocked();
}

async function saveWalletToDb() {
  if (!wallet) return;
  const { error } = await sb
    .from('wallets')
    .update({
      balance_usd: wallet.balance_usd,
      portfolio: wallet.portfolio
    })
    .eq('wallet_id', wallet.wallet_id);
  if (error) console.error('Ошибка сохранения кошелька', error);
}

async function addTransactionToDb(tx) {
  if (!wallet) return;
  const { error } = await sb.from('transactions').insert({
    wallet_id: wallet.wallet_id,
    asset: tx.asset,
    side: tx.side,
    amount: tx.amount,
    price: tx.price,
    total: tx.total
  });
  if (error) console.error('Ошибка записи сделки', error);
}

async function addFeedTrade(a, side, amount, price) {
  const { error } = await sb.from('market_feed').insert({
    asset: a.id,
    ticker: a.ticker,
    side,
    amount,
    price,
    is_user: true
  });
  if (error) console.error('Ошибка записи сделки в ленту', error);
}

async function buyAsset() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const a = ASSETS.find(x => x.id === currentChartAsset); if (!a) return;
  const amt = parseFloat(document.getElementById('tradeAmount').value) || 0;
  if (amt <= 0) return showToast('Введите количество', 'err');
  const price = local.prices[a.id] || a.startPrice;
  const cost = amt * price * (1 + FEE);
  if (Number(wallet.balance_usd) < cost) return showToast('Недостаточно средств', 'err');
  wallet.balance_usd = Number(wallet.balance_usd) - cost;
  wallet.portfolio = wallet.portfolio || {};
  wallet.portfolio[a.id] = Number(wallet.portfolio[a.id] || 0) + amt;
  await saveWalletToDb();
  await addTransactionToDb({ asset: a.id, side: 'buy', amount: amt, price, total: cost });
  await addFeedTrade(a, 'buy', amt, price);
  updateTradeInfo(); renderCatalog(); renderProfile();
  showToast('Куплено ' + amt + ' ' + a.ticker, 'ok');
}

async function sellAsset() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const a = ASSETS.find(x => x.id === currentChartAsset); if (!a) return;
  const amt = parseFloat(document.getElementById('tradeAmount').value) || 0;
  if (amt <= 0) return showToast('Введите количество', 'err');
  wallet.portfolio = wallet.portfolio || {};
  const own = Number(wallet.portfolio[a.id] || 0);
  if (amt > own) return showToast('Недостаточно активов в портфеле', 'err');
  const price = local.prices[a.id] || a.startPrice;
  const revenue = amt * price * (1 - FEE);
  const left = own - amt;
  if (left <= 0) delete wallet.portfolio[a.id]; else wallet.portfolio[a.id] = left;
  wallet.balance_usd = Number(wallet.balance_usd) + revenue;
  await saveWalletToDb();
  await addTransactionToDb({ asset: a.id, side: 'sell', amount: amt, price, total: revenue });
  await addFeedTrade(a, 'sell', amt, price);
  updateTradeInfo(); renderCatalog(); renderProfile();
  showToast('Продано ' + amt + ' ' + a.ticker, 'ok');
}

/* ---------- Переводы ---------- */
async function findWalletByQuery(q) {
  if (!q) return null;
  const query = q.trim();
  const { data, error } = await sb
    .from('wallets')
    .select('*')
    .or(`login.eq.${query},wallet_id.eq.${query}`)
    .maybeSingle();
  if (error) { console.error(error); return null; }
  return data || null;
}

async function doTransfer() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;

  const toQuery = document.getElementById('transferTo').value.trim();
  const amount = parseFloat(document.getElementById('transferAmount').value);
  const info = document.getElementById('transferInfo');

  if (!toQuery) return showToast('Введите ID или логин получателя', 'err');
  if (!(amount > 0)) return showToast('Введите сумму больше 0', 'err');

  requirePin('Подтвердите перевод PIN-кодом', async () => {
    const recipient = await findWalletByQuery(toQuery);
    if (!recipient) return showToast('Получатель не найден', 'err');
    if (recipient.wallet_id === wallet.wallet_id) return showToast('Нельзя перевести самому себе', 'err');
    if (recipient.blocked) return showToast('Кошелёк получателя заблокирован', 'err');

    const fee = amount * TRANSFER_FEE;
    const totalDebit = amount + fee;
    if (Number(wallet.balance_usd) < totalDebit) {
      return showToast(`Недостаточно средств. Нужно ${fmtPrice(totalDebit)} (включая 1%)`, 'err');
    }

    wallet.balance_usd = Number(wallet.balance_usd) - totalDebit;
    await saveWalletToDb();

    const newBalance = Number(recipient.balance_usd || 0) + amount;
    const { error: rErr } = await sb
      .from('wallets')
      .update({ balance_usd: newBalance })
      .eq('wallet_id', recipient.wallet_id);
    if (rErr) {
      wallet.balance_usd = Number(wallet.balance_usd) + totalDebit;
      await saveWalletToDb();
      return showToast('Ошибка перевода: ' + rErr.message, 'err');
    }

    const { error: tErr } = await sb.from('transfers').insert({
      from_wallet: wallet.wallet_id,
      to_wallet: recipient.wallet_id,
      amount,
      fee
    });
    if (tErr) console.error('transfers insert error', tErr);

    document.getElementById('transferTo').value = '';
    document.getElementById('transferAmount').value = '';
    info.textContent = `Переведено ${fmtPrice(amount)} (комиссия ${fmtPrice(fee)}) → ${recipient.login} (${recipient.wallet_id})`;
    renderCatalog(); renderProfile();
    showToast('Перевод выполнен', 'ok');
  });
}

async function renderTransferHistory() {
  const el = document.getElementById('transferHistory');
  if (!el) return;
  el.innerHTML = '';
  if (!wallet) { el.innerHTML = '<p class="muted">Войдите в кошелёк</p>'; return; }

  const { data, error } = await sb
    .from('transfers')
    .select('*')
    .or(`from_wallet.eq.${wallet.wallet_id},to_wallet.eq.${wallet.wallet_id}`)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error || !data || !data.length) {
    el.innerHTML = '<p class="muted">Переводов пока нет</p>';
    return;
  }

  data.forEach(t => {
    const outgoing = t.from_wallet === wallet.wallet_id;
    const item = document.createElement('div');
    item.className = 'history-item';
    const cls = outgoing ? 'side-sell' : 'side-buy';
    const label = outgoing ? 'Исходящий' : 'Входящий';
    const other = outgoing ? t.to_wallet : t.from_wallet;
    item.innerHTML = `<span><span class="${cls}">${label}</span> · ${other}</span><b>${fmtPrice(t.amount)}</b>`;
    el.appendChild(item);
  });
}

/* ---------- Профиль ---------- */
async function renderProfile() {
  document.getElementById('profLogin').textContent = wallet ? wallet.login : '—';
  document.getElementById('profId').textContent = wallet ? wallet.wallet_id : '—';
  document.getElementById('profBalance').textContent = fmtPrice(totalBalanceUsd(wallet));
  document.getElementById('profBlocked').textContent = wallet ? (wallet.blocked ? 'Заблокирован' : 'Активен') : '—';

  const port = document.getElementById('portfolio');
  port.innerHTML = '';
  if (!wallet) { port.innerHTML = '<p class="muted">Войдите в кошелёк</p>'; }
  else {
    let any = false;
    const p = wallet.portfolio || {};
    ASSETS.forEach(a => {
      const amt = Number(p[a.id] || 0);
      if (amt > 0) {
        any = true;
        const item = document.createElement('div');
        item.className = 'portfolio-item';
        item.innerHTML = `<span>${a.name} (${a.ticker})</span><b>${amt} · ${fmtPrice(amt * (local.prices[a.id] || 0))}</b>`;
        port.appendChild(item);
      }
    });
    if (!any) port.innerHTML = '<p class="muted">Портфель пуст</p>';
  }

  const hist = document.getElementById('history');
  hist.innerHTML = '';
  if (wallet) {
    const { data, error } = await sb
      .from('transactions')
      .select('*')
      .eq('wallet_id', wallet.wallet_id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error && data && data.length) {
      data.forEach(h => {
        const item = document.createElement('div');
        item.className = 'history-item';
        const side = h.side === 'buy' ? 'Покупка' : 'Продажа';
        const cls = h.side === 'buy' ? 'side-buy' : 'side-sell';
        const ticker = (ASSETS.find(a => a.id === h.asset) || {}).ticker || h.asset;
        item.innerHTML = `<span><span class="${cls}">${side}</span> ${h.amount} ${ticker}</span><b>${fmtPrice(h.total)}</b>`;
        hist.appendChild(item);
      });
    } else {
      hist.innerHTML = '<p class="muted">Сделок пока нет</p>';
    }
  } else {
    hist.innerHTML = '<p class="muted">Сделок пока нет</p>';
  }

  renderTransferHistory();
}

/* ---------- Настройки ---------- */
function renderSettings() {
  document.querySelectorAll('#currencySeg button').forEach(b => b.classList.toggle('active', b.dataset.cur === local.currency));
  document.querySelectorAll('#themeSeg button').forEach(b => b.classList.toggle('active', b.dataset.theme === local.theme));
  document.getElementById('adminEnterBtn').textContent = isAdminUnlocked() ? 'Открыть панель' : 'Войти в панель';
  const hasPinNow = wallet && getPin(wallet.wallet_id);
  document.getElementById('setPinBtn').textContent = hasPinNow ? 'Изменить PIN' : 'Установить PIN';
}

/* ---------- Модалки ---------- */
function openModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }
function closeAllModals() { document.querySelectorAll('.modal').forEach(m => m.classList.remove('active')); }

/* ---------- Авторизация ---------- */
async function registerWallet() {
  const email = document.getElementById('regLogin').value.trim();
  const pass = document.getElementById('regPass').value;
  const pass2 = document.getElementById('regPass2').value;

  if (!email.includes('@')) return showToast('Введите корректный email', 'err');
  if (pass.length < 6) return showToast('Пароль минимум 6 символов', 'err');
  if (pass !== pass2) return showToast('Пароли не совпадают', 'err');

  const { data, error } = await sb.auth.signUp({ email, password: pass });
  if (error) return showToast('Ошибка регистрации: ' + error.message, 'err');

  if (data && data.user && data.user.identities && data.user.identities.length === 0) {
    return showToast('Этот email уже зарегистрирован', 'err');
  }

  closeModal('modalRegister');
  document.getElementById('regLogin').value = '';
  document.getElementById('regPass').value = '';
  document.getElementById('regPass2').value = '';
  openModal('modalCheckEmail');
}

async function loginWallet() {
  const email = document.getElementById('logLogin').value.trim();
  const pass = document.getElementById('logPass').value;
  const { error } = await sb.auth.signInWithPassword({ email, password: pass });
  if (error) {
    if (error.message.toLowerCase().includes('email not confirmed')) {
      return showToast('Почта не подтверждена. Проверьте письмо.', 'err');
    }
    return showToast('Неверный email или пароль', 'err');
  }
  await ensureWalletForCurrentUser(email);
  closeModal('modalLogin');
  document.getElementById('logLogin').value = '';
  document.getElementById('logPass').value = '';
  renderCatalog(); renderProfile(); renderSettings();
}

async function ensureWalletForCurrentUser(email) {
  const { data: userData } = await sb.auth.getUser();
  const uid = userData && userData.user && userData.user.id;
  if (!uid) { wallet = null; return; }

  let { data, error } = await sb
    .from('wallets')
    .select('*')
    .eq('user_id', uid)
    .maybeSingle();

  if (error) { console.error(error); wallet = null; return; }

  if (!data) {
    const wid = 'HLV-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    const login = (email || '').split('@')[0] || ('user' + Math.floor(Math.random() * 10000));
    const { data: created, error: createErr } = await sb
      .from('wallets')
      .insert({
        user_id: uid,
        login,
        wallet_id: wid,
        balance_usd: 0,
        portfolio: {},
        tg_claimed: false,
        blocked: false
      })
      .select()
      .single();
    if (createErr) { console.error(createErr); wallet = null; return; }
    data = created;
  }
  wallet = data;
}

async function restoreSession() {
  const { data } = await sb.auth.getSession();
  const session = data && data.session;
  if (!session) { wallet = null; return; }
  await ensureWalletForCurrentUser((session.user && session.user.email) || '');
}

/* ---------- Смена логина / пароля ---------- */
async function changeLogin() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const newLogin = prompt('Новый логин:');
  if (!newLogin || newLogin.length < 3) return;
  const { data: existing } = await sb.from('wallets').select('login').eq('login', newLogin).maybeSingle();
  if (existing) return showToast('Логин занят', 'err');
  wallet.login = newLogin;
  await saveWalletToDb();
  showToast('Логин изменён', 'ok');
  renderProfile(); renderSettings();
}

async function changePass() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const newPass = prompt('Новый пароль (мин 6):');
  if (!newPass || newPass.length < 6) return;
  const { error } = await sb.auth.updateUser({ password: newPass });
  if (error) return showToast('Ошибка: ' + error.message, 'err');
  showToast('Пароль изменён', 'ok');
}

/* ---------- Админ-панель ---------- */
let admType = 'asset';
let admAsset = 'hapls';
let admFoundWallet = null;

function tryAdminEnter() {
  if (isAdminUnlocked()) {
    unlockAdmin();
    document.getElementById('adminKeyInput').value = '';
    renderSettings();
    showScreen('admin');
    return;
  }
  const key = document.getElementById('adminKeyInput').value;
  if (key !== ADMIN_KEY) return showToast('Неверный ключ', 'err');
  unlockAdmin();
  document.getElementById('adminKeyInput').value = '';
  renderSettings();
  showScreen('admin');
}

async function findWalletAdmin(query) {
  return findWalletByQuery(query);
}

async function updateAdminWalletInfo() {
  const q = document.getElementById('admWalletInput').value;
  const info = document.getElementById('admWalletInfo');
  if (!q) { info.textContent = ''; admFoundWallet = null; return; }
  const w = await findWalletAdmin(q);
  admFoundWallet = w;
  if (!w) { info.textContent = 'Кошелёк не найден'; return; }
  info.innerHTML = `Найден: <b>${w.login}</b> · ID <b>${w.wallet_id}</b> · Свободно ${fmtPrice(w.balance_usd)} · Активов ${fmtPrice(portfolioValueUsd(w))}` +
    (w.blocked ? ' · <b>ЗАБЛОКИРОВАН</b>' : '');
}

async function adminOperation(isGrant) {
  const w = admFoundWallet;
  if (!w) return showToast('Кошелёк не найден', 'err');
  const amt = parseFloat(document.getElementById('admAmount').value);
  if (!(amt > 0)) return showToast('Введите количество больше 0', 'err');

  let portfolio = w.portfolio || {};
  let balance = Number(w.balance_usd || 0);

  if (admType === 'asset') {
    const a = ASSETS.find(x => x.id === admAsset);
    const own = Number(portfolio[a.id] || 0);
    if (isGrant) {
      portfolio[a.id] = own + amt;
    } else {
      if (amt > own) return showToast('У кошелька меньше ' + a.ticker, 'err');
      const left = own - amt;
      if (left <= 0) delete portfolio[a.id]; else portfolio[a.id] = left;
    }
    pushAdminLog(`${isGrant ? 'Выдано' : 'Списано'} ${amt} ${a.ticker} → ${w.login} (${w.wallet_id})`);
  } else {
    if (isGrant) balance += amt;
    else {
      if (amt > balance) return showToast('У кошелька меньше свободных средств', 'err');
      balance -= amt;
    }
    pushAdminLog(`${isGrant ? 'Выдано' : 'Списано'} ${amt} USD → ${w.login} (${w.wallet_id})`);
  }

  const { error } = await sb
    .from('wallets')
    .update({ portfolio, balance_usd: balance })
    .eq('wallet_id', w.wallet_id);
  if (error) return showToast('Ошибка: ' + error.message, 'err');

  if (wallet && wallet.wallet_id === w.wallet_id) {
    wallet.portfolio = portfolio;
    wallet.balance_usd = balance;
  }

  document.getElementById('admAmount').value = '';
  await updateAdminWalletInfo();
  renderAdminLog();
  renderCatalog(); renderProfile();
  showToast(isGrant ? 'Выдано' : 'Списано', 'ok');
}

async function adminSetBlocked(blocked) {
  const w = admFoundWallet;
  if (!w) return showToast('Кошелёк не найден', 'err');
  const { error } = await sb
    .from('wallets')
    .update({ blocked })
    .eq('wallet_id', w.wallet_id);
  if (error) return showToast('Ошибка: ' + error.message, 'err');
  w.blocked = blocked;
  if (wallet && wallet.wallet_id === w.wallet_id) wallet.blocked = blocked;
  await updateAdminWalletInfo();
  pushAdminLog(`${blocked ? 'Заблокирован' : 'Разблокирован'} ${w.login} (${w.wallet_id})`);
  renderAdminLog();
  renderProfile(); renderSettings();
  showToast(blocked ? 'Кошелёк заблокирован' : 'Кошелёк разблокирован', 'ok');
}

function pushAdminLog(text) {
  local.adminLog.unshift({ t: Date.now(), text });
  if (local.adminLog.length > 50) local.adminLog.pop();
  saveLocal();
}

function renderAdminLog() {
  const el = document.getElementById('admLog');
  if (!el) return;
  el.innerHTML = '';
  if (!local.adminLog.length) { el.innerHTML = '<p class="muted">Операций пока нет</p>'; return; }
  local.adminLog.forEach(entry => {
    const item = document.createElement('div');
    item.className = 'history-item';
    const time = new Date(entry.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    item.innerHTML = `<span>${entry.text}</span><span class="t-time">${time}</span>`;
    el.appendChild(item);
  });
}

function setAdmType(type) {
  admType = type;
  document.querySelectorAll('#admTypeSeg button').forEach(b => b.classList.toggle('active', b.dataset.type === type));
  document.getElementById('admAssetWrap').classList.toggle('hidden', type !== 'asset');
}
function setAdmAsset(id) {
  admAsset = id;
  document.querySelectorAll('#admAssetSeg button').forEach(b => b.classList.toggle('active', b.dataset.asset === id));
}

/* ---------- Игры: Chipmunk (по реальной цене) ---------- */
let chipAsset = 'hapls';
let chipTimer = null;
let chipStartPrice = null;
let chipChoice = null;

function setChipAsset(id) {
  chipAsset = id;
  document.querySelectorAll('#chipAssetSeg button').forEach(b => b.classList.toggle('active', b.dataset.gasset === id));
}

function updateChipScore() {
  document.getElementById('chipScore').textContent = games.chipScore;
  document.getElementById('chipStreak').textContent = games.chipStreak;
}

function startChipGame(choice) {
  if (chipTimer) return;
  chipChoice = choice;
  chipStartPrice = local.prices[chipAsset] || (ASSETS.find(a => a.id === chipAsset) || {}).startPrice;
  document.getElementById('chipStatus').textContent = 'Прогноз: ' + (choice === 'up' ? 'Вверх' : 'Вниз') + ' · Ждите результат...';
  document.getElementById('chipUpBtn').disabled = true;
  document.getElementById('chipDownBtn').disabled = true;

  chipTimer = setTimeout(async () => {
    // Подтянуть свежую цену из БД
    let endPrice = local.prices[chipAsset];
    try {
      const { data } = await sb.from('market_prices').select('price').eq('asset', chipAsset).maybeSingle();
      if (data && data.price != null) endPrice = Number(data.price);
    } catch (e) {}
    if (endPrice == null) endPrice = chipStartPrice;

    const wentUp = endPrice > chipStartPrice;
    const correct = (chipChoice === 'up' && wentUp) || (chipChoice === 'down' && !wentUp);
    if (correct) {
      games.chipScore += 1;
      games.chipStreak += 1;
      document.getElementById('chipStatus').textContent = 'Верно! Цена пошла ' + (wentUp ? 'вверх' : 'вниз');
    } else {
      games.chipStreak = 0;
      document.getElementById('chipStatus').textContent = 'Не угадали. Цена пошла ' + (wentUp ? 'вверх' : 'вниз');
    }
    saveGames();
    updateChipScore();
    document.getElementById('chipUpBtn').disabled = false;
    document.getElementById('chipDownBtn').disabled = false;
    chipTimer = null;
    chipChoice = null;
  }, 10000);
}

/* ---------- Игры: Поймай пик/дно ---------- */
let rocketRunning = false;
let rocketAnim = null;
let rocketPhase = 0;
let rocketHistory = [];
let rocketAction = null;

function rocketPriceAt(phase) {
  // Волна цены: комбинация двух синусов для «живого» графика
  return Math.sin(phase) * 0.65 + Math.sin(phase * 2.3) * 0.35;
}

function startRocketGame() {
  const canvas = document.getElementById('rocketCanvas');
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  rocketRunning = true;
  rocketPhase = 0;
  rocketHistory = [];
  rocketAction = null;
  document.getElementById('rocketActionBtn').disabled = false;
  document.getElementById('rocketStatus').textContent = 'Купить на дне, продать на пике';

  const draw = () => {
    if (!rocketRunning) return;
    rocketPhase += 0.025;
    const val = rocketPriceAt(rocketPhase);
    rocketHistory.push(val);
    if (rocketHistory.length > 160) rocketHistory.shift();

    ctx.clearRect(0, 0, W, H);

    // сетка
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#222b37';
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (H / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // линия цены
    ctx.beginPath();
    rocketHistory.forEach((v, i) => {
      const x = (i / 160) * W;
      const y = H / 2 - v * (H / 2 - 20);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#4f8cff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // точка на конце
    const lastV = rocketHistory[rocketHistory.length - 1];
    const lx = (rocketHistory.length / 160) * W;
    const ly = H / 2 - lastV * (H / 2 - 20);
    ctx.beginPath();
    ctx.arc(lx, ly, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#4f8cff';
    ctx.fill();

    rocketAnim = requestAnimationFrame(draw);
  };
  draw();
}

function rocketPress(kind) {
  if (!rocketRunning) return;
  const val = rocketPriceAt(rocketPhase);
  // val в диапазоне примерно [-1, 1]
  let points = 0;
  if (kind === 'buy') {
    // чем ближе к минимуму (-1), тем больше очков
    const dist = Math.abs(val + 1) / 2; // 0 — идеально на дне, 1 — на пике
    points = dist < 0.12 ? 5 : dist < 0.3 ? 3 : dist < 0.5 ? 1 : 0;
  } else {
    const dist = Math.abs(1 - val) / 2;
    points = dist < 0.12 ? 5 : dist < 0.3 ? 3 : dist < 0.5 ? 1 : 0;
  }

  rocketRunning = false;
  cancelAnimationFrame(rocketAnim);
  document.getElementById('rocketActionBtn').disabled = true;
  games.rocketScore += points;
  saveGames();
  document.getElementById('rocketScore').textContent = games.rocketScore;
  document.getElementById('rocketStatus').textContent =
    points > 0 ? `Точное попадание! +${points}` : 'Мимо. Попробуйте ещё раз';
}

/* ---------- Навигация ---------- */
function showScreen(name) {
  if (name === 'admin' && !isAdminUnlocked()) return;
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById('screen-' + name);
  if (el) el.classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.screen === name));
  if (name === 'catalog') { currentChartAsset = null; renderCatalog(); }
  if (name === 'profile') renderProfile();
  if (name === 'settings') renderSettings();
  if (name === 'admin') { updateAdminWalletInfo(); renderAdminLog(); }
  if (name === 'games') { updateChipScore(); }
}

/* ---------- Тема ---------- */
function applyTheme() {
  document.documentElement.setAttribute('data-theme', local.theme);
  const btn = document.getElementById('themeBtn');
  if (btn) btn.innerHTML = local.theme === 'dark'
    ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z"/></svg>'
    : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
}
function toggleTheme() {
  local.theme = local.theme === 'dark' ? 'light' : 'dark';
  applyTheme(); saveLocal(); renderSettings();
  if (currentChartAsset) renderChart();
}

/* ---------- Курсы валют ---------- */
async function fetchRates() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    const data = await res.json();
    if (data && data.rates) {
      local.rates.USD = 1;
      local.rates.RUB = data.rates.RUB || local.rates.RUB;
      local.rates.EUR = data.rates.EUR || local.rates.EUR;
      saveLocal();
    }
  } catch (e) { console.warn('Курсы не загружены', e); }
}

/* ---------- Старт ---------- */
async function init() {
  applyTheme();
  renderCatalog();
  await fetchRates();
  await restoreSession();
  if (isAdminUnlocked()) { local.adminUnlocked = true; saveLocal(); }
  await loadMarket();
  renderCatalog(); renderProfile(); renderSettings();
  updateChipScore();
  document.getElementById('rocketScore').textContent = games.rocketScore;

  document.getElementById('themeBtn').addEventListener('click', toggleTheme);
  document.getElementById('chartBack').addEventListener('click', () => showScreen('catalog'));
  document.getElementById('adminBack').addEventListener('click', () => showScreen('settings'));

  document.querySelectorAll('.period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentPeriod = btn.dataset.period;
      document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderChart();
    });
  });

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => showScreen(btn.dataset.screen));
  });

  document.getElementById('tradeAmount').addEventListener('input', updateTradeInfo);
  document.getElementById('tradeMax').addEventListener('click', () => {
    const a = ASSETS.find(x => x.id === currentChartAsset);
    if (!wallet || !a) return;
    const price = local.prices[a.id] || a.startPrice;
    const maxBuy = Number(wallet.balance_usd) / (price * (1 + FEE));
    document.getElementById('tradeAmount').value = +maxBuy.toFixed(6);
    updateTradeInfo();
  });
  document.getElementById('buyBtn').addEventListener('click', buyAsset);
  document.getElementById('sellBtn').addEventListener('click', sellAsset);

  document.querySelectorAll('#currencySeg button').forEach(b => {
    b.addEventListener('click', () => { local.currency = b.dataset.cur; saveLocal(); renderCatalog(); renderProfile(); renderSettings(); if (currentChartAsset) renderChart(); });
  });
  document.querySelectorAll('#themeSeg button').forEach(b => {
    b.addEventListener('click', () => { local.theme = b.dataset.theme; applyTheme(); saveLocal(); renderSettings(); if (currentChartAsset) renderChart(); });
  });
  document.getElementById('addWalletBtn').addEventListener('click', () => { closeAllModals(); openModal('modalRegister'); });
  document.getElementById('switchWalletBtn').addEventListener('click', () => { closeAllModals(); openModal('modalLogin'); });
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await sb.auth.signOut();
    wallet = null;
    renderCatalog(); renderProfile(); renderSettings();
    showToast('Вы вышли из кошелька', 'ok');
  });
  document.getElementById('changeLoginBtn').addEventListener('click', changeLogin);
  document.getElementById('changePassBtn').addEventListener('click', changePass);
  document.getElementById('setPinBtn').addEventListener('click', () => {
    if (!wallet) return openModal('modalLogin');
    if (blockGuard()) return;
    const hasPinNow = !!getPin(wallet.wallet_id);
    openPinModal(hasPinNow ? 'change' : 'set', hasPinNow ? 'Изменить PIN' : 'Установить PIN');
  });
  document.getElementById('clearPinBtn').addEventListener('click', () => {
    if (!wallet) return openModal('modalLogin');
    if (!getPin(wallet.wallet_id)) return showToast('PIN не установлен', 'err');
    if (!confirm('Снять PIN?')) return;
    clearPinStorage(wallet.wallet_id);
    renderSettings();
    showToast('PIN снят', 'ok');
  });
  document.getElementById('tgChannelBtn').addEventListener('click', () => {
    window.open(TG_LINK, '_blank');
  });
  document.getElementById('supportSend').addEventListener('click', () => {
    const msg = document.getElementById('supportMsg').value.trim();
    if (!msg) return showToast('Введите сообщение', 'err');
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=Haplev%20Support&body=${encodeURIComponent(msg)}`;
    document.getElementById('supportMsg').value = '';
  });

  document.getElementById('transferBtn').addEventListener('click', doTransfer);
  document.getElementById('pinSubmit').addEventListener('click', submitPinModal);
  document.getElementById('pinCancel').addEventListener('click', closePinModal);

  document.querySelectorAll('#gameModeSeg button').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#gameModeSeg button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      const mode = b.dataset.gmode;
      document.getElementById('gameChipmunk').style.display = mode === 'chipmunk' ? '' : 'none';
      document.getElementById('gameRocket').style.display = mode === 'rocket' ? '' : 'none';
      if (mode === 'rocket' && !rocketRunning) {
        // сбросить канвас
        const canvas = document.getElementById('rocketCanvas');
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    });
  });

  document.querySelectorAll('#chipAssetSeg button').forEach(b => {
    b.addEventListener('click', () => setChipAsset(b.dataset.gasset));
  });
  document.getElementById('chipUpBtn').addEventListener('click', () => startChipGame('up'));
  document.getElementById('chipDownBtn').addEventListener('click', () => startChipGame('down'));
  document.getElementById('rocketStartBtn').addEventListener('click', () => { if (!rocketRunning) startRocketGame(); });
  document.getElementById('rocketActionBtn').addEventListener('click', () => {
    // определить, какая кнопка нажата: используем data-атрибут? Проще — купить, если нажали на «Купить», продать, если на «Продать».
    // В index.html кнопка одна — «Купить / Продать». Поэтому делаем toggle по текущему положению: если цена ближе к низу — купить, если к верху — продать.
    const val = rocketPriceAt(rocketPhase);
    if (val < 0) rocketPress('buy'); else rocketPress('sell');
  });

  document.getElementById('adminEnterBtn').addEventListener('click', tryAdminEnter);
  document.getElementById('admWalletInput').addEventListener('input', updateAdminWalletInfo);
  document.querySelectorAll('#admTypeSeg button').forEach(b => {
    b.addEventListener('click', () => setAdmType(b.dataset.type));
  });
  document.querySelectorAll('#admAssetSeg button').forEach(b => {
    b.addEventListener('click', () => setAdmAsset(b.dataset.asset));
  });
  document.getElementById('admGrant').addEventListener('click', () => adminOperation(true));
  document.getElementById('admRevoke').addEventListener('click', () => adminOperation(false));
  document.getElementById('admBlock').addEventListener('click', () => adminSetBlocked(true));
  document.getElementById('admUnblock').addEventListener('click', () => adminSetBlocked(false));

  document.getElementById('regSubmit').addEventListener('click', registerWallet);
  document.getElementById('regToLogin').addEventListener('click', () => { closeModal('modalRegister'); openModal('modalLogin'); });
  document.getElementById('logSubmit').addEventListener('click', loginWallet);
  document.getElementById('logToRegister').addEventListener('click', () => { closeModal('modalLogin'); openModal('modalRegister'); });
  document.getElementById('checkEmailOk').addEventListener('click', () => closeModal('modalCheckEmail'));

  document.querySelectorAll('.modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); });
  });

  window.addEventListener('resize', () => { if (currentChartAsset) renderChart(); });
  setInterval(loadMarket, REFRESH_MS);
}

init();
