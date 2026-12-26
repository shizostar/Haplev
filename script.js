/* =========================================================
   HAPLEV — ядро v5 (Supabase: кошельки + авторизация)
   ========================================================= */

const SUPABASE_URL = 'https://pgprtjkcxqdhxcnnspcy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_VkNlTRayMkLm6xwZ9j9orw_0JXbjOiG';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const TG_LINK = 'https://t.me/+2N6gpaAfaPVhYzhi';
const SUPPORT_TG = '@nucvec';
const SUPPORT_MAIL = 'nucv3c@gmail.com';
const ADMIN_KEY = '!\\¡H4P13V¡/!';

const ASSETS = [
  { id: 'hapls', name: 'Hapls', ticker: 'HAPL', color: '#4f8cff', startPrice: 10,     drift: 0.0002, vol: 0.012, target: null },
  { id: 'twads', name: 'Twads', ticker: 'TWAD', color: '#a855f7', startPrice: 0.0012, drift: 0.0008, vol: 0.03,  target: null },
  { id: 'blues', name: 'Blues', ticker: 'BLUS', color: '#1fbf6b', startPrice: 0.0244, drift: 0.0010, vol: 0.035, target: 5 }
];

const PERIOD_MS = { hour: 3600e3, day: 86400e3, week: 7*86400e3, month: 30*86400e3, year: 365*86400e3 };
const HISTORY_MAX = 4000;
const FEED_MAX = 40;
const TICK_MS = 3000;
const FEE = 0.05;

/* ---------- Локальное состояние (рынок, тема, валюта) ---------- */
const LOCAL_KEY = 'haplev_local_v5';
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

/* ---------- Текущий кошелёк (из Supabase) ---------- */
let wallet = null; // { id, user_id, login, wallet_id, balance_usd, portfolio, tg_claimed }

/* ---------- Инициализация активов + истории ---------- */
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
    const totalPoints = 1500;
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

/* ---------- NPC-рынок (локальный) ---------- */
function marketTick() {
  ASSETS.forEach(a => {
    const asset = local.assets[a.id];
    let p = asset.price;
    let change = (Math.random() - 0.5 + a.drift) * a.vol;
    if (a.target && p < a.target) {
      const gap = (a.target - p) / a.target;
      change += gap * 0.002;
    }
    p = p * (1 + change);
    p = Math.max(p, a.startPrice * 0.1);
    asset.price = +p.toFixed(8);
    asset.history.push({ t: Date.now(), p: asset.price });
    if (asset.history.length > HISTORY_MAX) asset.history.shift();
  });

  const nTrades = 1 + Math.floor(Math.random() * 3);
  for (let i = 0; i < nTrades; i++) {
    const a = ASSETS[Math.floor(Math.random() * ASSETS.length)];
    const side = Math.random() < 0.5 ? 'buy' : 'sell';
    const amount = +(Math.random() * (a.id === 'twads' ? 5000 : 50) + 1).toFixed(2);
    local.feed.unshift({ t: Date.now(), asset: a.id, ticker: a.ticker, side, amount, price: local.assets[a.id].price });
  }
  while (local.feed.length > FEED_MAX) local.feed.pop();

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
  drawChart(pts);
}

function iconDataUrl(a) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" rx="20" fill="${a.color}"/><text x="50%" y="55%" font-family="Arial" font-size="34" font-weight="bold" fill="#fff" text-anchor="middle" dominant-baseline="middle">${a.ticker[0]}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function drawChart(pts) {
  const canvas = document.getElementById('chartCanvas');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height, pad = 16;
  const prices = pts.map(p => p.p);
  const min = Math.min(...prices), max = Math.max(...prices);
  const range = (max - min) || 1;
  ctx.clearRect(0, 0, W, H);
  const growth = prices[prices.length - 1] >= prices[0];
  const lineColor = growth ? '#1fbf6b' : '#e5484d';
  const x = i => pad + (i / (pts.length - 1)) * (W - pad * 2);
  const y = p => H - pad - ((p - min) / range) * (H - pad * 2);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, lineColor + '55');
  grad.addColorStop(1, lineColor + '00');
  ctx.beginPath();
  ctx.moveTo(x(0), y(prices[0]));
  for (let i = 1; i < prices.length; i++) ctx.lineTo(x(i), y(prices[i]));
  ctx.lineTo(x(prices.length - 1), H - pad);
  ctx.lineTo(x(0), H - pad);
  ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x(0), y(prices[0]));
  for (let i = 1; i < prices.length; i++) ctx.lineTo(x(i), y(prices[i]));
  ctx.strokeStyle = lineColor; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(x(prices.length - 1), y(prices[prices.length - 1]), 4, 0, Math.PI * 2);
  ctx.fillStyle = lineColor; ctx.fill();
  const pct = ((prices[prices.length - 1] - prices[0]) / prices[0]) * 100;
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
  document.getElementById('buyBtn').disabled = !wallet;
  document.getElementById('sellBtn').disabled = !wallet;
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
  else { tgBtn.disabled = false; tgBtn.textContent = 'Подписаться и получить 25 HAPL'; }
  document.getElementById('adminEnterBtn').textContent = local.adminUnlocked ? 'Открыть панель' : 'Войти в панель';
}

/* ---------- Модалки ---------- */
function openModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }
function closeAllModals() { document.querySelectorAll('.modal').forEach(m => m.classList.remove('active')); }

/* ---------- Авторизация через Supabase ---------- */
function loginToEmail(login) {
  return login.trim().toLowerCase() + '@haplev.local';
}

async function registerWallet() {
  const login = document.getElementById('regLogin').value.trim();
  const pass = document.getElementById('regPass').value;
  if (login.length < 3) return alert('Логин минимум 3 символа');
  if (pass.length < 4) return alert('Пароль минимум 4 символа');

  const email = loginToEmail(login);
  const { data: signData, error: signError } = await sb.auth.signUp({ email, password: pass });
  if (signError) return alert('Ошибка регистрации: ' + signError.message);

  const userId = signData.user && signData.user.id;
  if (!userId) return alert('Не удалось получить пользователя');

  // Проверяем, нет ли уже кошелька с таким логином
  const { data: existing } = await sb.from('wallets').select('login').eq('login', login).maybeSingle();
  if (existing) return alert('Такой логин уже есть');

  const wid = 'HLV-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const { data: wData, error: wError } = await sb.from('wallets').insert({
    user_id: userId,
    login,
    wallet_id: wid,
    balance_usd: 0,
    portfolio: {},
    tg_claimed: false
  }).select().single();

  if (wError) return alert('Ошибка создания кошелька: ' + wError.message);

  wallet = wData;
  closeModal('modalRegister');
  document.getElementById('regLogin').value = '';
  document.getElementById('regPass').value = '';
  renderCatalog(); renderProfile(); renderSettings();
  openModal('modalTg');
}

async function loginWallet() {
  const login = document.getElementById('logLogin').value.trim();
  const pass = document.getElementById('logPass').value;
  const email = loginToEmail(login);
  const { error } = await sb.auth.signInWithPassword({ email, password: pass });
  if (error) return alert('Неверный логин или пароль');
  await loadWalletForCurrentUser(login);
  closeModal('modalLogin');
  document.getElementById('logLogin').value = '';
  document.getElementById('logPass').value = '';
  renderCatalog(); renderProfile(); renderSettings();
}

async function loadWalletForCurrentUser(login) {
  const { data: userData } = await sb.auth.getUser();
  const uid = userData && userData.user && userData.user.id;
  if (!uid) { wallet = null; return; }
  let query = sb.from('wallets').select('*').eq('user_id', uid);
  if (login) query = query.eq('login', login);
  const { data, error } = await query.maybeSingle();
  if (error) { console.error(error); wallet = null; return; }
  wallet = data || null;
}

/* ---------- Telegram-бонус ---------- */
async function claimTgBonus() {
  if (!wallet) { closeModal('modalTg'); openModal('modalLogin'); return; }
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
  const newLogin = prompt('Новый логин:');
  if (!newLogin || newLogin.length < 3) return;
  const { data: existing } = await sb.from('wallets').select('login').eq('login', newLogin).maybeSingle();
  if (existing) return alert('Логин занят');
  const oldLogin = wallet.login;
  wallet.login = newLogin;
  await saveWalletToDb();
  alert('Логин изменён (email для входа остался прежним: ' + oldLogin + '@haplev.local)');
  renderProfile(); renderSettings();
}

async function changePass() {
  if (!wallet) return openModal('modalLogin');
  const newPass = prompt('Новый пароль (мин 4):');
  if (!newPass || newPass.length < 4) return;
  const { error } = await sb.auth.updateUser({ password: newPass });
  if (error) return alert('Ошибка: ' + error.message);
  alert('Пароль изменён');
}

/* ---------- Админ-панель (через Supabase) ---------- */
let admType = 'asset';
let admAsset = 'hapls';
let admFoundWallet = null;

function tryAdminEnter() {
  if (local.adminUnlocked) { showScreen('admin'); return; }
  const key = document.getElementById('adminKeyInput').value;
  if (key !== ADMIN_KEY) return alert('Неверный ключ');
  local.adminUnlocked = true;
  saveLocal();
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
  info.innerHTML = `Найден: <b>${w.login}</b> · ID <b>${w.wallet_id}</b> · Свободно ${fmtPrice(w.balance_usd)} · Активов ${fmtPrice(portfolioValueUsd(w))}`;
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

  // Если это тот же кошелёк, что залогинен — обновим локально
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
  if (name === 'admin' && !local.adminUnlocked) return;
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

/* ---------- Восстановление сессии ---------- */
async function restoreSession() {
  const { data } = await sb.auth.getSession();
  const session = data && data.session;
  if (!session) { wallet = null; return; }
  await loadWalletForCurrentUser();
}

/* ---------- Старт ---------- */
async function init() {
  applyTheme();
  initAssets();
  await fetchRates();
  await restoreSession();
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
  document.getElementById('tgBonusBtn').addEventListener('click', () => openModal('modalTg'));
  document.getElementById('supportSend').addEventListener('click', () => {
    const msg = document.getElementById('supportMsg').value.trim();
    if (!msg) return alert('Введите сообщение');
    window.open(`https://t.me/${SUPPORT_TG.replace('@','')}`, '_blank');
    alert('Напишите нам в Telegram @nucvec или на ' + SUPPORT_MAIL);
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

  document.getElementById('regSubmit').addEventListener('click', registerWallet);
  document.getElementById('regToLogin').addEventListener('click', () => { closeModal('modalRegister'); openModal('modalLogin'); });
  document.getElementById('logSubmit').addEventListener('click', loginWallet);
  document.getElementById('logToRegister').addEventListener('click', () => { closeModal('modalLogin'); openModal('modalRegister'); });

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
