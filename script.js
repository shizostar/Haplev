/* =========================================================
   HAPLEV — ядро v4 (админ-панель: активы и деньги)
   ========================================================= */

const STORAGE_KEY = 'haplev_state_v3';
const TG_LINK = 'https://t.me/+2N6gpaAfaPVhYzhi';
const SUPPORT_TG = '@nucvec';
const SUPPORT_MAIL = 'nucv3c@gmail.com';
const ADMIN_KEY = '!\\¡H4P13V¡/!'; // в поле вводить: !\¡H4P13V¡/!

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

/* ---------- Состояние ---------- */
function defaultState() {
  return {
    theme: 'dark',
    currency: 'USD',
    rates: { USD: 1, RUB: 92, EUR: 0.92 },
    assets: {},
    feed: [],
    wallets: {},
    activeLogin: null,
    adminLog: [],
    adminUnlocked: false
  };
}
let state = loadState();
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return Object.assign(defaultState(), JSON.parse(raw));
  } catch (e) {}
  return defaultState();
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

function hashPass(p) {
  let h = 5381;
  for (let i = 0; i < p.length; i++) h = ((h << 5) + h) + p.charCodeAt(i);
  return (h >>> 0).toString(16);
}
function getWallet() { return state.activeLogin ? state.wallets[state.activeLogin] : null; }

/* ---------- Инициализация активов ---------- */
function initAssets() {
  let fresh = false;
  ASSETS.forEach(a => {
    if (!state.assets[a.id]) {
      state.assets[a.id] = { price: a.startPrice, history: [] };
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
      state.assets[a.id].price = hist[hist.length - 1].p;
      state.assets[a.id].history = hist;
    });
    saveState();
  }
}

async function fetchRates() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    const data = await res.json();
    if (data && data.rates) {
      state.rates.USD = 1;
      state.rates.RUB = data.rates.RUB || state.rates.RUB;
      state.rates.EUR = data.rates.EUR || state.rates.EUR;
      saveState();
    }
  } catch (e) { console.warn('Курсы не загружены', e); }
}

/* ---------- Форматирование ---------- */
function toCurrency(usd) { return usd * state.rates[state.currency]; }
function fmtPrice(usd) {
  const v = toCurrency(usd);
  const c = state.currency;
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
  ASSETS.forEach(a => {
    const amt = w.portfolio[a.id] || 0;
    if (amt > 0) total += amt * state.assets[a.id].price;
  });
  return total;
}
function totalBalanceUsd(w) {
  if (!w) return 0;
  return (w.balanceUsd || 0) + portfolioValueUsd(w);
}

/* ---------- NPC-рынок ---------- */
function marketTick() {
  ASSETS.forEach(a => {
    const asset = state.assets[a.id];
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
    state.feed.unshift({ t: Date.now(), asset: a.id, ticker: a.ticker, side, amount, price: state.assets[a.id].price });
  }
  while (state.feed.length > FEED_MAX) state.feed.pop();

  saveState();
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

  const w = getWallet();
  const free = w ? w.balanceUsd : 0;
  const inAssets = portfolioValueUsd(w);
  const total = free + inAssets;

  document.getElementById('balanceValue').textContent = fmtPrice(total);
  document.getElementById('balanceSub').textContent =
    `Свободно: ${fmtPrice(free)} · В активах: ${fmtPrice(inAssets)}`;
  document.getElementById('walletIdInline').textContent = w ? w.id : '—';

  list.innerHTML = '';
  ASSETS.forEach(a => {
    const asset = state.assets[a.id];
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
  state.feed.slice(0, 40).forEach(tr => {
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
  const asset = state.assets[a.id];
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
  const w = getWallet();
  const a = ASSETS.find(x => x.id === currentChartAsset);
  if (!a) return;
  const price = state.assets[a.id].price;
  const amtEl = document.getElementById('tradeAmount');
  const amt = parseFloat(amtEl.value) || 0;
  const cost = amt * price;
  const fee = cost * FEE;
  const own = w ? (w.portfolio[a.id] || 0) : 0;
  document.getElementById('tradeInfo').textContent =
    `Цена: ${fmtPrice(price)} · Комиссия 5% · В портфеле: ${own} ${a.ticker}` +
    (amt > 0 ? ` · К сделке: ${fmtPrice(cost + fee)}` : '');
  document.getElementById('buyBtn').disabled = !w;
  document.getElementById('sellBtn').disabled = !w;
}

function buyAsset() {
  const w = getWallet(); if (!w) return openModal('modalLogin');
  const a = ASSETS.find(x => x.id === currentChartAsset); if (!a) return;
  const amt = parseFloat(document.getElementById('tradeAmount').value) || 0;
  if (amt <= 0) return alert('Введите количество');
  const price = state.assets[a.id].price;
  const cost = amt * price * (1 + FEE);
  if (w.balanceUsd < cost) return alert('Недостаточно средств');
  w.balanceUsd -= cost;
  w.portfolio[a.id] = (w.portfolio[a.id] || 0) + amt;
  w.history.unshift({ t: Date.now(), asset: a.id, ticker: a.ticker, side: 'buy', amount: amt, price, total: cost });
  if (w.history.length > 50) w.history.pop();
  saveState();
  updateTradeInfo(); renderCatalog(); renderProfile();
  alert('Куплено ' + amt + ' ' + a.ticker);
}

function sellAsset() {
  const w = getWallet(); if (!w) return openModal('modalLogin');
  const a = ASSETS.find(x => x.id === currentChartAsset); if (!a) return;
  const amt = parseFloat(document.getElementById('tradeAmount').value) || 0;
  if (amt <= 0) return alert('Введите количество');
  const own = w.portfolio[a.id] || 0;
  if (amt > own) return alert('Недостаточно активов в портфеле');
  const price = state.assets[a.id].price;
  const revenue = amt * price * (1 - FEE);
  w.portfolio[a.id] = own - amt;
  if (w.portfolio[a.id] <= 0) delete w.portfolio[a.id];
  w.balanceUsd += revenue;
  w.history.unshift({ t: Date.now(), asset: a.id, ticker: a.ticker, side: 'sell', amount: amt, price, total: revenue });
  if (w.history.length > 50) w.history.pop();
  saveState();
  updateTradeInfo(); renderCatalog(); renderProfile();
  alert('Продано ' + amt + ' ' + a.ticker);
}

/* ---------- Профиль ---------- */
function renderProfile() {
  const w = getWallet();
  document.getElementById('profLogin').textContent = w ? w.login : '—';
  document.getElementById('profId').textContent = w ? w.id : '—';
  document.getElementById('profBalance').textContent = fmtPrice(totalBalanceUsd(w));

  const port = document.getElementById('portfolio');
  port.innerHTML = '';
  if (!w) { port.innerHTML = '<p class="muted">Войдите в кошелёк</p>'; }
  else {
    let any = false;
    ASSETS.forEach(a => {
      const amt = w.portfolio[a.id] || 0;
      if (amt > 0) {
        any = true;
        const item = document.createElement('div');
        item.className = 'portfolio-item';
        item.innerHTML = `<span>${a.name} (${a.ticker})</span><b>${amt} · ${fmtPrice(amt * state.assets[a.id].price)}</b>`;
        port.appendChild(item);
      }
    });
    if (!any) port.innerHTML = '<p class="muted">Портфель пуст</p>';
  }

  const hist = document.getElementById('history');
  hist.innerHTML = '';
  if (w && w.history.length) {
    w.history.forEach(h => {
      const item = document.createElement('div');
      item.className = 'history-item';
      const side = h.side === 'buy' ? 'Покупка' : 'Продажа';
      const cls = h.side === 'buy' ? 'side-buy' : 'side-sell';
      item.innerHTML = `<span><span class="${cls}">${side}</span> ${h.amount} ${h.ticker}</span><b>${fmtPrice(h.total)}</b>`;
      hist.appendChild(item);
    });
  } else {
    hist.innerHTML = '<p class="muted">Сделок пока нет</p>';
  }
}

/* ---------- Настройки ---------- */
function renderSettings() {
  document.querySelectorAll('#currencySeg button').forEach(b => b.classList.toggle('active', b.dataset.cur === state.currency));
  document.querySelectorAll('#themeSeg button').forEach(b => b.classList.toggle('active', b.dataset.theme === state.theme));
  const w = getWallet();
  const tgBtn = document.getElementById('tgBonusBtn');
  if (w && w.tgClaimed) { tgBtn.disabled = true; tgBtn.textContent = 'Бонус уже получен'; }
  else { tgBtn.disabled = false; tgBtn.textContent = 'Подписаться и получить 25 HAPL'; }
  document.getElementById('adminEnterBtn').textContent = state.adminUnlocked ? 'Открыть панель' : 'Войти в панель';
}

/* ---------- Модалки ---------- */
function openModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }
function closeAllModals() { document.querySelectorAll('.modal').forEach(m => m.classList.remove('active')); }

/* ---------- Регистрация / вход ---------- */
function registerWallet() {
  const login = document.getElementById('regLogin').value.trim();
  const pass = document.getElementById('regPass').value;
  if (login.length < 3) return alert('Логин минимум 3 символа');
  if (pass.length < 4) return alert('Пароль минимум 4 символа');
  if (state.wallets[login]) return alert('Такой логин уже есть');
  const id = 'HLV-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  state.wallets[login] = { login, passHash: hashPass(pass), id, balanceUsd: 0, portfolio: {}, history: [], tgClaimed: false };
  state.activeLogin = login;
  saveState();
  closeModal('modalRegister');
  document.getElementById('regLogin').value = '';
  document.getElementById('regPass').value = '';
  renderCatalog(); renderProfile(); renderSettings();
  openModal('modalTg');
}

function loginWallet() {
  const login = document.getElementById('logLogin').value.trim();
  const pass = document.getElementById('logPass').value;
  const w = state.wallets[login];
  if (!w) return alert('Кошелёк не найден');
  if (w.passHash !== hashPass(pass)) return alert('Неверный пароль');
  state.activeLogin = login;
  saveState();
  closeModal('modalLogin');
  document.getElementById('logLogin').value = '';
  document.getElementById('logPass').value = '';
  renderCatalog(); renderProfile(); renderSettings();
}

/* ---------- Telegram-бонус ---------- */
function claimTgBonus() {
  const w = getWallet();
  if (!w) { closeModal('modalTg'); openModal('modalLogin'); return; }
  if (w.tgClaimed) return alert('Бонус уже получен');
  w.portfolio.hapls = (w.portfolio.hapls || 0) + 25;
  w.tgClaimed = true;
  saveState();
  closeModal('modalTg');
  renderCatalog(); renderProfile(); renderSettings();
  alert('Начислено 25 HAPL на портфель');
}

/* ---------- Смена логина / пароля ---------- */
function changeLogin() {
  const w = getWallet(); if (!w) return openModal('modalLogin');
  const newLogin = prompt('Новый логин:');
  if (!newLogin || newLogin.length < 3) return;
  if (state.wallets[newLogin]) return alert('Логин занят');
  const oldLogin = w.login;
  w.login = newLogin;
  delete state.wallets[oldLogin];
  state.wallets[newLogin] = w;
  state.activeLogin = newLogin;
  saveState(); renderProfile(); renderSettings();
  alert('Логин изменён');
}
function changePass() {
  const w = getWallet(); if (!w) return openModal('modalLogin');
  const oldPass = prompt('Текущий пароль:');
  if (!oldPass || hashPass(oldPass) !== w.passHash) return alert('Неверный пароль');
  const newPass = prompt('Новый пароль (мин 4):');
  if (!newPass || newPass.length < 4) return;
  w.passHash = hashPass(newPass);
  saveState();
  alert('Пароль изменён');
}

/* ---------- Админ-панель ---------- */
let admType = 'asset';
let admAsset = 'hapls';

function tryAdminEnter() {
  if (state.adminUnlocked) { showScreen('admin'); return; }
  const key = document.getElementById('adminKeyInput').value;
  if (key !== ADMIN_KEY) return alert('Неверный ключ');
  state.adminUnlocked = true;
  saveState();
  document.getElementById('adminKeyInput').value = '';
  renderSettings();
  showScreen('admin');
}

// Найти кошелёк по логину или ID
function findWallet(query) {
  if (!query) return null;
  const q = query.trim();
  if (state.wallets[q]) return state.wallets[q];
  for (const login in state.wallets) {
    if (state.wallets[login].id === q) return state.wallets[login];
  }
  return null;
}

function updateAdminWalletInfo() {
  const q = document.getElementById('admWalletInput').value;
  const w = findWallet(q);
  const info = document.getElementById('admWalletInfo');
  if (!q) { info.textContent = ''; return; }
  if (!w) { info.textContent = 'Кошелёк не найден'; return; }
  info.innerHTML = `Найден: <b>${w.login}</b> · ID <b>${w.id}</b> · Свободно ${fmtPrice(w.balanceUsd)} · Активов ${fmtPrice(portfolioValueUsd(w))}`;
}

function adminOperation(isGrant) {
  const q = document.getElementById('admWalletInput').value;
  const w = findWallet(q);
  if (!w) return alert('Кошелёк не найден');
  const amt = parseFloat(document.getElementById('admAmount').value);
  if (!(amt > 0)) return alert('Введите количество больше 0');

  if (admType === 'asset') {
    const a = ASSETS.find(x => x.id === admAsset);
    const own = w.portfolio[a.id] || 0;
    if (isGrant) {
      w.portfolio[a.id] = own + amt;
    } else {
      if (amt > own) return alert('У кошелька меньше ' + a.ticker + ', чем вы хотите списать');
      const left = own - amt;
      if (left <= 0) delete w.portfolio[a.id]; else w.portfolio[a.id] = left;
    }
    pushAdminLog(`${isGrant ? 'Выдано' : 'Списано'} ${amt} ${a.ticker} → ${w.login} (${w.id})`);
  } else {
    if (isGrant) {
      w.balanceUsd += amt;
    } else {
      if (amt > w.balanceUsd) return alert('У кошелька меньше свободных средств');
      w.balanceUsd -= amt;
    }
    pushAdminLog(`${isGrant ? 'Выдано' : 'Списано'} ${amt} USD → ${w.login} (${w.id})`);
  }

  saveState();
  document.getElementById('admAmount').value = '';
  updateAdminWalletInfo();
  renderAdminLog();
  renderCatalog(); renderProfile();
  alert(isGrant ? 'Выдано' : 'Списано');
}

function pushAdminLog(text) {
  state.adminLog.unshift({ t: Date.now(), text });
  if (state.adminLog.length > 50) state.adminLog.pop();
  saveState();
}

function renderAdminLog() {
  const el = document.getElementById('admLog');
  if (!el) return;
  el.innerHTML = '';
  if (!state.adminLog.length) { el.innerHTML = '<p class="muted">Операций пока нет</p>'; return; }
  state.adminLog.forEach(entry => {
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
  if (name === 'admin' && !state.adminUnlocked) return;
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
  document.documentElement.setAttribute('data-theme', state.theme);
  const btn = document.getElementById('themeBtn');
  if (btn) btn.innerHTML = state.theme === 'dark'
    ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z"/></svg>'
    : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
}
function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(); saveState(); renderSettings();
  if (currentChartAsset) renderChart();
}

/* ---------- Старт ---------- */
async function init() {
  applyTheme();
  initAssets();
  await fetchRates();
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
    const w = getWallet(); const a = ASSETS.find(x => x.id === currentChartAsset);
    if (!w || !a) return;
    const price = state.assets[a.id].price;
    const maxBuy = w.balanceUsd / (price * (1 + FEE));
    document.getElementById('tradeAmount').value = +maxBuy.toFixed(6);
    updateTradeInfo();
  });
  document.getElementById('buyBtn').addEventListener('click', buyAsset);
  document.getElementById('sellBtn').addEventListener('click', sellAsset);

  document.querySelectorAll('#currencySeg button').forEach(b => {
    b.addEventListener('click', () => { state.currency = b.dataset.cur; saveState(); renderCatalog(); renderProfile(); renderSettings(); if (currentChartAsset) renderChart(); });
  });
  document.querySelectorAll('#themeSeg button').forEach(b => {
    b.addEventListener('click', () => { state.theme = b.dataset.theme; applyTheme(); saveState(); renderSettings(); if (currentChartAsset) renderChart(); });
  });
  document.getElementById('addWalletBtn').addEventListener('click', () => { closeAllModals(); openModal('modalRegister'); });
  document.getElementById('switchWalletBtn').addEventListener('click', () => { closeAllModals(); openModal('modalLogin'); });
  document.getElementById('logoutBtn').addEventListener('click', () => {
    state.activeLogin = null; saveState(); renderCatalog(); renderProfile(); renderSettings();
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
