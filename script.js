/* =========================================================
   HAPLEV — ядро v9 (свечной график, спокойный рынок)
   ========================================================= */

const SUPABASE_URL = 'https://pgprtjkcxqdhxcnnspcy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_VkNlTRayMkLm6xwZ9j9orw_0JXbjOiG';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const TG_LINK = 'https://t.me/+2N6gpaAfaPVhYzhi';
const SUPPORT_EMAIL = 'haplev.support@gmail.com';
const ADMIN_KEY = '!\\¡H4P13V¡/!';
const ADMIN_FLAG_KEY = 'haplev_admin_unlocked';

/* ---------- Активы (спокойнее рынок) ---------- */
const ASSETS = [
  { id: 'hapls', name: 'Hapls', ticker: 'HAPL', color: '#4f8cff', startPrice: 10,     drift: 0.00008, vol: 0.0045, target: null },
  { id: 'twads', name: 'Twads', ticker: 'TWAD', color: '#a855f7', startPrice: 0.0012, drift: 0.00025, vol: 0.0100, target: null },
  { id: 'blues', name: 'Blues', ticker: 'BLUS', color: '#1fbf6b', startPrice: 0.0244, drift: 0.00030, vol: 0.0120, target: 5 }
];

const PERIOD_MS = { hour: 3600e3, day: 86400e3, week: 7*86400e3, month: 30*86400e3, year: 365*86400e3 };
/* Интервал одной свечи для каждого периода */
const CANDLE_MS = {
  hour:  60e3,            // 1 минута
  day:   15 * 60e3,       // 15 минут
  week:  2 * 3600e3,      // 2 часа
  month: 12 * 3600e3,     // 12 часов
  year:  24 * 3600e3      // 1 день
};
const HISTORY_MAX = 6000;
const FEED_MAX = 40;
const TICK_MS = 7000;       // тик раз в 7 секунд
const FEE = 0.05;

/* ---------- Локальное состояние ---------- */
const LOCAL_KEY = 'haplev_local_v9';
function defaultLocal() {
  return {
    theme: 'dark',
    currency: 'USD',
    rates: { USD: 1, RUB: 92, EUR: 0.92 },
    assets: {},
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

let wallet = null;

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
    alert('Кошелёк заблокирован. Свяжитесь с поддержкой: ' + SUPPORT_EMAIL);
    return true;
  }
  return false;
}

/* ---------- Инициализация активов + история ---------- */
function initAssets() {
  let fresh = false;
  ASSETS.forEach(a => {
    if (!local.assets[a.id]) {
      local.assets[a.id] = { price: a.startPrice, history: [] };
      fresh = true;
    }
  });
  if (fresh) {
    const now = Date.now();
    const totalPoints = 1800;
    const span = PERIOD_MS.year;
    ASSETS.forEach(a => {
      const hist = [];
      for (let i = totalPoints; i >= 0; i--) {
        const t = now - (span * i / totalPoints);
        const progress = (totalPoints - i) / totalPoints;
        const base = a.startPrice * (1 + a.drift * totalPoints * progress);
        const noise = (Math.random() - 0.5) * a.vol * base;
        const price = Math.max(base + noise, a.startPrice * 0.2);
        hist.push({ t: Math.round(t), p: +price.toFixed(8) });
      }
      local.assets[a.id].price = hist[hist.length - 1].p;
      local.assets[a.id].history = hist;
    });
    saveLocal();
  }
}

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
    if (amt > 0) total += amt * local.assets[a.id].price;
  });
  return total;
}
function totalBalanceUsd(w) {
  if (!w) return 0;
  return Number(w.balance_usd || 0) + portfolioValueUsd(w);
}

/* ---------- NPC-рынок (спокойнее) ---------- */
let tickCounter = 0;
function marketTick() {
  tickCounter++;

  ASSETS.forEach(a => {
    const asset = local.assets[a.id];
    let p = asset.price;
    let change = (Math.random() - 0.5 + a.drift) * a.vol;
    if (a.target && p < a.target) {
      const gap = (a.target - p) / a.target;
      change += gap * 0.0005; // мягче подталкиваем к цели
    }
    p = p * (1 + change);
    p = Math.max(p, a.startPrice * 0.1);
    asset.price = +p.toFixed(8);
    asset.history.push({ t: Date.now(), p: asset.price });
    if (asset.history.length > HISTORY_MAX) asset.history.shift();
  });

  // Сделки реже: примерно раз в 2–3 тика
  if (tickCounter % 2 === 0) {
    const a = ASSETS[Math.floor(Math.random() * ASSETS.length)];
    const side = Math.random() < 0.5 ? 'buy' : 'sell';
    const baseAmt = a.id === 'twads' ? 800 : (a.id === 'blues' ? 400 : 12);
    const amount = +(Math.random() * baseAmt + baseAmt * 0.1).toFixed(2);
    local.feed.unshift({ t: Date.now(), asset: a.id, ticker: a.ticker, side, amount, price: local.assets[a.id].price });
    while (local.feed.length > FEED_MAX) local.feed.pop();
  }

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

  list.innerHTML = '';
  ASSETS.forEach(a => {
    const asset = local.assets[a.id];
    const hist = asset.history;
    const hourAgo = Date.now() - PERIOD_MS.hour;
    let ref = hist[0];
    for (let i = hist.length - 1; i >= 0; i--) { if (hist[i].t <= hourAgo) { ref = hist[i]; break; } }
    const changePct = ref ? ((asset.price - ref.p) / ref.p) * 100 : 0;
    const cls = changePct >= 0 ? 'up' : 'down';
    const sign = changePct >= 0 ? '+' : '';

    const row = document.createElement('div');
    row.className = 'asset-row';
    row.innerHTML = `
      <div class="asset-icon" style="background:${a.color}">${a.ticker[0]}</div>
      <div class="asset-name-block">
        <div class="asset-name">${a.name}</div>
        <div class="asset-ticker">${a.ticker}</div>
      </div>
      <div class="asset-price-block">
        <div class="asset-price">${fmtPrice(asset.price)}</div>
        <div class="asset-change ${cls}">${sign}${changePct.toFixed(2)}%</div>
      </div>`;
    row.addEventListener('click', () => openChart(a.id));
    list.appendChild(row);
  });
  renderFeed();
}

function renderFeed() {
  const feed = document.getElementById('tradeFeed');
  if (!feed) return;
  feed.innerHTML = '';
  local.feed.slice(0, 40).forEach(tr => {
    const sideCls = tr.side === 'buy' ? 'side-buy' : 'side-sell';
    const sideTxt = tr.side === 'buy' ? 'Покупка' : 'Продажа';
    const time = new Date(tr.t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const item = document.createElement('div');
    item.className = 'trade-item';
    item.innerHTML = `<span><span class="${sideCls}">${sideTxt}</span> ${tr.amount} ${tr.ticker}</span><span class="t-time">${time}</span>`;
    feed.appendChild(item);
  });
}

/* ---------- Свечной график ---------- */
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

function renderChart() {
  const a = ASSETS.find(x => x.id === currentChartAsset);
  if (!a) return;
  const asset = local.assets[a.id];
  document.getElementById('chartIcon').src = iconDataUrl(a);
  document.getElementById('chartName').textContent = a.name;
  document.getElementById('chartTicker').textContent = a.ticker;
  document.getElementById('chartPrice').textContent = fmtPrice(asset.price);

  const now = Date.now();
  const from = now - PERIOD_MS[currentPeriod];
  let pts = asset.history.filter(p => p.t >= from);
  if (pts.length < 2) pts = asset.history.slice(-2);

  const candles = buildCandles(pts, CANDLE_MS[currentPeriod]);
  drawCandles(candles);
}

function iconDataUrl(a) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" rx="20" fill="${a.color}"/><text x="50%" y="55%" font-family="Arial" font-size="34" font-weight="bold" fill="#fff" text-anchor="middle" dominant-baseline="middle">${a.ticker[0]}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/* Агрегация точек в свечи */
function buildCandles(pts, intervalMs) {
  const candles = [];
  let cur = null;
  pts.forEach(pt => {
    const bucket = Math.floor(pt.t / intervalMs) * intervalMs;
    if (!cur || cur.t !== bucket) {
      if (cur) candles.push(cur);
      cur = { t: bucket, o: pt.p, h: pt.p, l: pt.p, c: pt.p };
    } else {
      cur.h = Math.max(cur.h, pt.p);
      cur.l = Math.min(cur.l, pt.p);
      cur.c = pt.p;
    }
  });
  if (cur) candles.push(cur);
  return candles;
}

function drawCandles(candles) {
  const canvas = document.getElementById('chartCanvas');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const W = rect.width, H = rect.height;
  const padL = 10, padR = 10, padT = 14, padB = 18;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  ctx.clearRect(0, 0, W, H);

  if (!candles.length) {
    document.getElementById('chartInfo').textContent = 'Нет данных за период';
    return;
  }

  const allPrices = candles.flatMap(c => [c.h, c.l]);
  const min = Math.min(...allPrices);
  const max = Math.max(...allPrices);
  const range = (max - min) || 1;

  const x = i => padL + (i + 0.5) * (innerW / candles.length);
  const y = p => padT + (1 - (p - min) / range) * innerH;

  /* ---- Сетка ---- */
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#222b37';
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1;
  const gridLines = 4;
  for (let i = 0; i <= gridLines; i++) {
    const gy = padT + (innerH * i / gridLines);
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(W - padR, gy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  /* ---- Свечи ---- */
  const candleW = Math.max(2, Math.min(10, (innerW / candles.length) * 0.62));

  candles.forEach((c, i) => {
    const cx = x(i);
    const up = c.c >= c.o;
    const color = up ? '#1fbf6b' : '#e5484d';
    const yO = y(c.o), yC = y(c.c), yH = y(c.h), yL = y(c.l);

    // тень
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, yH);
    ctx.lineTo(cx, yL);
    ctx.stroke();

    // тело
    const top = Math.min(yO, yC);
    const bottom = Math.max(yO, yC);
    const bodyH = Math.max(1, bottom - top);
    ctx.fillStyle = color;
    ctx.fillRect(cx - candleW / 2, top, candleW, bodyH);
  });

  /* ---- Последняя цена: пунктир + метка ---- */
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

  /* ---- Инфо под графиком ---- */
  const first = candles[0];
  const pct = ((last.c - first.o) / first.o) * 100;
  document.getElementById('chartInfo').innerHTML =
    `Изменение: <span class="${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%</span> · Мин: ${fmtPrice(min)} · Макс: ${fmtPrice(max)}`;
}

/* ---------- Торговля ---------- */
function updateTradeInfo() {
  const a = ASSETS.find(x => x.id === currentChartAsset);
  if (!a) return;
  const price = local.assets[a.id].price;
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
      portfolio: wallet.portfolio,
      tg_claimed: wallet.tg_claimed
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

async function buyAsset() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const a = ASSETS.find(x => x.id === currentChartAsset); if (!a) return;
  const amt = parseFloat(document.getElementById('tradeAmount').value) || 0;
  if (amt <= 0) return alert('Введите количество');
  const price = local.assets[a.id].price;
  const cost = amt * price * (1 + FEE);
  if (Number(wallet.balance_usd) < cost) return alert('Недостаточно средств');
  wallet.balance_usd = Number(wallet.balance_usd) - cost;
  wallet.portfolio = wallet.portfolio || {};
  wallet.portfolio[a.id] = Number(wallet.portfolio[a.id] || 0) + amt;
  await saveWalletToDb();
  await addTransactionToDb({ asset: a.id, side: 'buy', amount: amt, price, total: cost });
  updateTradeInfo(); renderCatalog(); renderProfile();
  alert('Куплено ' + amt + ' ' + a.ticker);
}

async function sellAsset() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const a = ASSETS.find(x => x.id === currentChartAsset); if (!a) return;
  const amt = parseFloat(document.getElementById('tradeAmount').value) || 0;
  if (amt <= 0) return alert('Введите количество');
  wallet.portfolio = wallet.portfolio || {};
  const own = Number(wallet.portfolio[a.id] || 0);
  if (amt > own) return alert('Недостаточно активов в портфеле');
  const price = local.assets[a.id].price;
  const revenue = amt * price * (1 - FEE);
  const left = own - amt;
  if (left <= 0) delete wallet.portfolio[a.id]; else wallet.portfolio[a.id] = left;
  wallet.balance_usd = Number(wallet.balance_usd) + revenue;
  await saveWalletToDb();
  await addTransactionToDb({ asset: a.id, side: 'sell', amount: amt, price, total: revenue });
  updateTradeInfo(); renderCatalog(); renderProfile();
  alert('Продано ' + amt + ' ' + a.ticker);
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
        item.innerHTML = `<span>${a.name} (${a.ticker})</span><b>${amt} · ${fmtPrice(amt * local.assets[a.id].price)}</b>`;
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
}

/* ---------- Настройки ---------- */
function renderSettings() {
  document.querySelectorAll('#currencySeg button').forEach(b => b.classList.toggle('active', b.dataset.cur === local.currency));
  document.querySelectorAll('#themeSeg button').forEach(b => b.classList.toggle('active', b.dataset.theme === local.theme));
  const tgBtn = document.getElementById('tgBonusBtn');
  if (wallet && wallet.tg_claimed) { tgBtn.disabled = true; tgBtn.textContent = 'Бонус уже получен'; }
  else { tgBtn.disabled = !wallet || isBlocked(); tgBtn.textContent = 'Подписаться и получить 25 HAPL'; }
  document.getElementById('adminEnterBtn').textContent = isAdminUnlocked() ? 'Открыть панель' : 'Войти в панель';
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

  if (!email.includes('@')) return alert('Введите корректный email');
  if (pass.length < 6) return alert('Пароль минимум 6 символов');
  if (pass !== pass2) return alert('Пароли не совпадают');

  const { data, error } = await sb.auth.signUp({ email, password: pass });
  if (error) return alert('Ошибка регистрации: ' + error.message);

  if (data && data.user && data.user.identities && data.user.identities.length === 0) {
    return alert('Этот email уже зарегистрирован');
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
      return alert('Почта не подтверждена. Проверьте письмо и перейдите по ссылке.');
    }
    return alert('Неверный email или пароль');
  }
  await ensureWalletForCurrentUser(email);
  closeModal('modalLogin');
  document.getElementById('logLogin').value = '';
  document.getElementById('logPass').value = '';
  renderCatalog(); renderProfile(); renderSettings();
  maybeOpenTgModal();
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

function maybeOpenTgModal() {
  if (wallet && !wallet.tg_claimed && !wallet.blocked) openModal('modalTg');
}

/* ---------- Telegram-бонус ---------- */
async function claimTgBonus() {
  if (!wallet) { closeModal('modalTg'); openModal('modalLogin'); return; }
  if (blockGuard()) { closeModal('modalTg'); return; }
  if (wallet.tg_claimed) return alert('Бонус уже получен');
  wallet.portfolio = wallet.portfolio || {};
  wallet.portfolio.hapls = Number(wallet.portfolio.hapls || 0) + 25;
  wallet.tg_claimed = true;
  await saveWalletToDb();
  closeModal('modalTg');
  renderCatalog(); renderProfile(); renderSettings();
  alert('Начислено 25 HAPL на портфель');
}

/* ---------- Смена логина / пароля ---------- */
async function changeLogin() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const newLogin = prompt('Новый логин:');
  if (!newLogin || newLogin.length < 3) return;
  const { data: existing } = await sb.from('wallets').select('login').eq('login', newLogin).maybeSingle();
  if (existing) return alert('Логин занят');
  wallet.login = newLogin;
  await saveWalletToDb();
  alert('Логин изменён');
  renderProfile(); renderSettings();
}

async function changePass() {
  if (!wallet) return openModal('modalLogin');
  if (blockGuard()) return;
  const newPass = prompt('Новый пароль (мин 6):');
  if (!newPass || newPass.length < 6) return;
  const { error } = await sb.auth.updateUser({ password: newPass });
  if (error) return alert('Ошибка: ' + error.message);
  alert('Пароль изменён');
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
  if (key !== ADMIN_KEY) return alert('Неверный ключ');
  unlockAdmin();
  document.getElementById('adminKeyInput').value = '';
  renderSettings();
  showScreen('admin');
}

async function findWalletAdmin(query) {
  if (!query) return null;
  const q = query.trim();
  const { data, error } = await sb
    .from('wallets')
    .select('*')
    .or(`login.eq.${q},wallet_id.eq.${q}`)
    .maybeSingle();
  if (error) { console.error(error); return null; }
  return data || null;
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
  if (!w) return alert('Кошелёк не найден');
  const amt = parseFloat(document.getElementById('admAmount').value);
  if (!(amt > 0)) return alert('Введите количество больше 0');

  let portfolio = w.portfolio || {};
  let balance = Number(w.balance_usd || 0);

  if (admType === 'asset') {
    const a = ASSETS.find(x => x.id === admAsset);
    const own = Number(portfolio[a.id] || 0);
    if (isGrant) {
      portfolio[a.id] = own + amt;
    } else {
      if (amt > own) return alert('У кошелька меньше ' + a.ticker + ', чем вы хотите списать');
      const left = own - amt;
      if (left <= 0) delete portfolio[a.id]; else portfolio[a.id] = left;
    }
    pushAdminLog(`${isGrant ? 'Выдано' : 'Списано'} ${amt} ${a.ticker} → ${w.login} (${w.wallet_id})`);
  } else {
    if (isGrant) balance += amt;
    else {
      if (amt > balance) return alert('У кошелька меньше свободных средств');
      balance -= amt;
    }
    pushAdminLog(`${isGrant ? 'Выдано' : 'Списано'} ${amt} USD → ${w.login} (${w.wallet_id})`);
  }

  const { error } = await sb
    .from('wallets')
    .update({ portfolio, balance_usd: balance })
    .eq('wallet_id', w.wallet_id);
  if (error) return alert('Ошибка: ' + error.message);

  if (wallet && wallet.wallet_id === w.wallet_id) {
    wallet.portfolio = portfolio;
    wallet.balance_usd = balance;
  }

  document.getElementById('admAmount').value = '';
  await updateAdminWalletInfo();
  renderAdminLog();
  renderCatalog(); renderProfile();
  alert(isGrant ? 'Выдано' : 'Списано');
}

async function adminSetBlocked(blocked) {
  const w = admFoundWallet;
  if (!w) return alert('Кошелёк не найден');
  const { error } = await sb
    .from('wallets')
    .update({ blocked })
    .eq('wallet_id', w.wallet_id);
  if (error) return alert('Ошибка: ' + error.message);
  w.blocked = blocked;
  if (wallet && wallet.wallet_id === w.wallet_id) wallet.blocked = blocked;
  await updateAdminWalletInfo();
  pushAdminLog(`${blocked ? 'Заблокирован' : 'Разблокирован'} ${w.login} (${w.wallet_id})`);
  renderAdminLog();
  renderProfile(); renderSettings();
  alert(blocked ? 'Кошелёк заблокирован' : 'Кошелёк разблокирован');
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

/* ---------- Старт ---------- */
async function init() {
  applyTheme();
  initAssets();
  await fetchRates();
  await restoreSession();
  if (isAdminUnlocked()) { local.adminUnlocked = true; saveLocal(); }
  renderCatalog(); renderProfile(); renderSettings();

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
    const price = local.assets[a.id].price;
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
    alert('Вы вышли из кошелька');
  });
  document.getElementById('changeLoginBtn').addEventListener('click', changeLogin);
  document.getElementById('changePassBtn').addEventListener('click', changePass);
  document.getElementById('tgBonusBtn').addEventListener('click', () => {
    if (!wallet) return openModal('modalLogin');
    if (blockGuard()) return;
    openModal('modalTg');
  });
  document.getElementById('supportSend').addEventListener('click', () => {
    const msg = document.getElementById('supportMsg').value.trim();
    if (!msg) return alert('Введите сообщение');
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=Haplev%20Support&body=${encodeURIComponent(msg)}`;
    document.getElementById('supportMsg').value = '';
  });

  // Админка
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

  document.getElementById('tgLink').href = TG_LINK;
  document.getElementById('tgLink').addEventListener('click', () => {
    window.open(TG_LINK, '_blank');
  });
  document.getElementById('tgClaimed').addEventListener('click', claimTgBonus);
  document.getElementById('tgLater').addEventListener('click', () => closeModal('modalTg'));

  document.querySelectorAll('.modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); });
  });

  window.addEventListener('resize', () => { if (currentChartAsset) renderChart(); });
  setInterval(marketTick, TICK_MS);
  marketTick();
}

init();
