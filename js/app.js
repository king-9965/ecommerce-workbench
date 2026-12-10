/* 电商全品工作台 · 纯前端版
 * 数据：js/data.js 中的 window.WORKBENCH_DATA（导出快照）
 * 用户状态：localStorage（收藏/跟进/利润输入/执行进度/测款记录/链接/清单/素材记录）
 */
(function () {
'use strict';
var D = window.WORKBENCH_DATA;
if (!D || !Array.isArray(D.products) || !D.products.length) {
  document.body.innerHTML = '<main style="max-width:640px;margin:60px auto;padding:24px;font-family:sans-serif">' +
    '<h1>电商全品工作台</h1><p>数据文件 js/data.js 未能加载，工作台无法启动。请确认 data.js 与 index.html 在同一项目目录后刷新；若在线访问，请稍后重试。</p></main>';
  return;
}
var PF = { pdd: '拼多多', jd: '京东', dy: '抖音', tb: '淘宝/天猫' };
var HEAT = { strong: '强信号', high: '高热度', medium: '中热度' };
var RISK = { low: '退货低风险', medium: '退货中风险', high: '退货高风险' };
var FOLLOW = { none: '未跟进', watching: '观察中', sourcing: '找货源中', listed: '已上架', dropped: '放弃' };
var VERDICT = { untested: '未测款', pending: '待样本', optimize: '优化中', scale: '可放量', stop: '建议止损' };

/* ---------- 状态 ---------- */
var LS_KEY = 'ecom-workbench-state-v1';
var state = loadState();
function defaultState() {
  return { favorites: {}, follow: {}, profitInputs: {}, execution: {}, testRounds: {}, competitorLinks: {},
    sourcingLinks: {}, checklistDone: {}, creativeRecords: [], todoDone: {}, theme: '', stockCalc: {},
    promoCalc: {}, guideSeen: false, ledger: [], contacts: [], schedule: [] };
}
function isPlainObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
/* 旧版本/导入备份的字段类型可能不对，统一清洗，避免空数据或脏数据导致整页崩溃 */
function sanitizeState(raw) {
  var out = defaultState();
  if (!isPlainObj(raw)) return out;
  ['favorites', 'follow', 'profitInputs', 'execution', 'testRounds', 'competitorLinks',
   'sourcingLinks', 'checklistDone', 'todoDone', 'stockCalc', 'promoCalc'].forEach(function (k) {
    if (isPlainObj(raw[k])) out[k] = raw[k];
  });
  ['creativeRecords', 'ledger', 'contacts', 'schedule'].forEach(function (k) {
    if (Array.isArray(raw[k])) out[k] = raw[k].filter(isPlainObj);
  });
  if (raw.theme === 'dark' || raw.theme === 'light') out.theme = raw.theme;
  out.guideSeen = !!raw.guideSeen;
  Object.keys(out.execution).forEach(function (id) {
    var e = out.execution[id];
    out.execution[id] = { done: isPlainObj(e && e.done) ? e.done : {}, startDate: (e && typeof e.startDate === 'string') ? e.startDate : '' };
  });
  ['testRounds', 'competitorLinks', 'sourcingLinks'].forEach(function (k) {
    Object.keys(out[k]).forEach(function (id) {
      out[k][id] = Array.isArray(out[k][id]) ? out[k][id].filter(isPlainObj) : [];
    });
  });
  Object.keys(out.competitorLinks).forEach(function (id) {
    out.competitorLinks[id].forEach(function (l) {
      if (!Array.isArray(l.prices)) l.prices = [];
      l.prices = l.prices.filter(function (x) { return isPlainObj(x) && isFinite(parseFloat(x.price)); });
    });
  });
  Object.keys(out.profitInputs).forEach(function (id) {
    if (!isPlainObj(out.profitInputs[id])) delete out.profitInputs[id];
  });
  /* 清理 30 天前的待办勾选，避免 localStorage 无限增长 */
  var cutoff = Date.now() - 30 * 86400000;
  Object.keys(out.todoDone).forEach(function (k) {
    var t = Date.parse(k.replace(/-(\d)$/, '-0$1').replace(/-(\d)-/, '-0$1-'));
    if (isFinite(t) && t < cutoff) delete out.todoDone[k];
    if (!isPlainObj(out.todoDone[k])) delete out.todoDone[k];
  });
  return out;
}
function loadState() {
  try { return sanitizeState(JSON.parse(localStorage.getItem(LS_KEY) || '{}')); }
  catch (e) { return defaultState(); }
}
var saveWarned = false;
function saveState() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
  catch (e) {
    if (!saveWarned) { saveWarned = true; showToast('⚠️ 本地保存失败（浏览器存储空间不足或被禁用），刷新后记录可能丢失，请到「设置」导出备份。'); }
  }
}
function showToast(msg) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(function () { el.classList.remove('show'); }, 3600);
}
/* 只允许 http/https 链接，防 javascript: 等危险协议；无协议时自动补 https:// */
function safeUrl(u) {
  var t = String(u || '').trim();
  if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
  try {
    var url = new URL(t);
    return (url.protocol === 'http:' || url.protocol === 'https:') ? url.href : null;
  } catch (e) { return null; }
}

/* ---------- 工具 ---------- */
function $(s, el) { return (el || document).querySelector(s); }
function $all(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : (d || 0); }
function money(v) { return '¥' + (Math.round(v * 100) / 100).toLocaleString('zh-CN'); }
function byId(id) { return D.products.filter(function (p) { return p.id === id; })[0]; }

/* ---------- 利润测算（与托管版同公式） ---------- */
function profitInputs(p) {
  var base = Object.assign({}, p.profit.inputs);
  var saved = isPlainObj(state.profitInputs[p.id]) ? state.profitInputs[p.id] : {};
  Object.keys(saved).forEach(function (k) { if (saved[k] !== null && saved[k] !== undefined && saved[k] !== '') base[k] = saved[k]; });
  return base;
}
function calcProfit(inp) {
  var price = num(inp.sellingPrice), cost = num(inp.purchaseCost), ship = num(inp.shippingPackaging),
      freight = num(inp.freightInsurance), comm = price * num(inp.platformCommissionRate) / 100,
      infl = price * num(inp.influencerCommissionRate) / 100, r = num(inp.returnRatePct) / 100,
      loss = num(inp.returnLossPerOrder);
  var dealGross = price - cost - ship - freight - comm - infl;
  var contribution = (1 - r) * dealGross - r * loss;
  var margin = price > 0 ? contribution / price : 0;
  var out = {
    dealGross: dealGross, contribution: contribution, margin: margin,
    marginPct: margin * 100,
    breakevenRoi: margin > 0 ? 1 / margin : null,
    adCap: contribution,
    targetRoi: margin > 0.10 ? 1 / (margin - 0.10) : null,
    health: margin >= 0.35 ? 'healthy' : (margin >= 0.20 ? 'thin' : 'dangerous'),
    healthLabel: margin >= 0.35 ? '健康' : (margin >= 0.20 ? '偏薄' : '危险'),
    actualAdFee: null, actualNet: null
  };
  if (inp.actualRoi && num(inp.actualRoi) > 0) out.actualAdFee = price / num(inp.actualRoi);
  else if (inp.adFeeRatioPct !== null && inp.adFeeRatioPct !== undefined && inp.adFeeRatioPct !== '') out.actualAdFee = price * num(inp.adFeeRatioPct) / 100;
  if (out.actualAdFee !== null) out.actualNet = contribution - out.actualAdFee;
  return out;
}
function productProfit(p) { return calcProfit(profitInputs(p)); }

/* ---------- 测款判断 ---------- */
function testRounds(p) { return Array.isArray(state.testRounds[p.id]) ? state.testRounds[p.id] : []; }
function judgeTest(p) {
  var rounds = testRounds(p), th = (p.testReview && p.testReview.thresholds) || { ctrLow: 2, addLow: 5, convLow: 2 }, be = productProfit(p).breakevenRoi;
  if (!rounds.length) return { verdict: 'untested', actions: ['先按执行清单阶段 3 测款：4 套主图同预算轮测，每套跑够 500–1000 展现再录入第一轮数据。'] };
  var last = rounds[rounds.length - 1];
  var actions = [];
  if (num(last.impressions) < 500) return { verdict: 'pending', actions: ['样本不足（展现 <500）：继续跑量，别急着下结论；同预算、同人群跑满再对比。'] };
  function badCount(rd) {
    var n = 0;
    if (num(rd.ctr) < th.ctrLow * 0.7) n++;
    if (num(rd.addRate) < th.addLow * 0.7) n++;
    if (num(rd.convRate) < th.convLow * 0.7) n++;
    return n;
  }
  if (rounds.length >= 2 && badCount(rounds[rounds.length - 1]) >= 2 && badCount(rounds[rounds.length - 2]) >= 2) {
    actions.push('连续 2 轮多项指标低于门槛 30% 以上：建议止损，换图换价无改善就放弃该品，把预算留给达标品。');
    if (last.roi && be && num(last.roi) < be) actions.push('实际 ROI ' + last.roi + ' 低于保本 ROI ' + be.toFixed(2) + '，投放处于亏损区。');
    return { verdict: 'stop', actions: actions };
  }
  var ctrOk = num(last.ctr) >= th.ctrLow, convOk = num(last.convRate) >= th.convLow, addOk = num(last.addRate) >= th.addLow;
  var roiOk = !last.roi || !be || num(last.roi) >= be;
  if (!ctrOk && convOk) actions.push('点击低、转化高：问题在主图/标题，换首图卖点与价格锚点再测。');
  if (ctrOk && !convOk) actions.push('点击高、转化低：查到手价、运费、详情页前 5 屏与评价，别先加预算。');
  if (addOk && !convOk) actions.push('加购高、转化低：上优惠券/限时活动催付，检查库存与发货时效承诺。');
  if (!addOk) actions.push('加购率低于门槛：卖点或价格带没打中人群，复核人群与 SKU 阶梯。');
  if (last.roi && be && num(last.roi) < be) actions.push('实际 ROI ' + last.roi + ' 低于保本 ROI ' + be.toFixed(2) + '：先优化素材/价格，或压成本，别放量。');
  if (last.returnRate !== '' && last.returnRate != null && num(last.returnRate) > p.testReview.estimatedReturnRatePct)
    actions.push('实测退货率 ' + last.returnRate + '% 高于预估 ' + p.testReview.estimatedReturnRatePct + '%：回利润测算修正退货率与退货损失，再决定是否放量。');
  if (ctrOk && convOk && roiOk) {
    actions.unshift('核心指标达标且 ROI 过保本线：可放量，预算每日递增 20%–30%，盯住 ROI 不跌破保本线。');
    return { verdict: 'scale', actions: actions };
  }
  if (!actions.length) actions.push('指标接近门槛：单变量优化（只换图或只换价）再跑一轮对比。');
  return { verdict: 'optimize', actions: actions };
}

/* ---------- 执行进度 ---------- */
function execState(p) {
  var s = state.execution[p.id] || { done: {}, startDate: '' };
  if (!isPlainObj(s.done)) s = { done: {}, startDate: s.startDate || '' };
  var total = 0, done = 0;
  p.execution.phases.forEach(function (ph) { ph.steps.forEach(function (st) { total++; if (s.done[st.key]) done++; }); });
  return { done: s.done, startDate: s.startDate || '', doneCount: done, total: total, pct: total ? Math.round(done / total * 100) : 0 };
}

/* ---------- 榜单 ---------- */
var curPlatform = '';
function initBoard() {
  $('#weekLabel').textContent = D.weekLabel + ' · 四平台共 ' + D.products.length + ' 个单品';
  var chips = [''].concat(Object.keys(PF));
  $('#platformChips').innerHTML = chips.map(function (k) {
    return '<button class="chip' + (k === curPlatform ? ' active' : '') + '" data-pf="' + k + '">' + (k ? PF[k] + ' TOP20' : '全部平台') + '</button>';
  }).join('');
  $all('#platformChips .chip').forEach(function (b) {
    b.onclick = function () { curPlatform = b.dataset.pf; initBoardChips(); renderBoard(); };
  });
  var cats = [];
  D.products.forEach(function (p) { if (cats.indexOf(p.category) < 0) cats.push(p.category); });
  $('#fCategory').innerHTML = '<option value="">全部品类</option>' + cats.sort().map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  ['fSearch', 'fCategory', 'fPrice', 'fHeat', 'fReturn', 'fHealth', 'fVerdict', 'fSort', 'fFav'].forEach(function (id) {
    $('#' + id).addEventListener('input', renderBoard);
    $('#' + id).addEventListener('change', renderBoard);
  });
  renderBoard();
}
function initBoardChips() {
  $all('#platformChips .chip').forEach(function (b) { b.classList.toggle('active', b.dataset.pf === curPlatform); });
}
function filteredProducts() {
  var q = $('#fSearch').value.trim(), cat = $('#fCategory').value, price = $('#fPrice').value,
      heat = $('#fHeat').value, ret = $('#fReturn').value, health = $('#fHealth').value,
      verdict = $('#fVerdict').value, sort = $('#fSort').value, favOnly = $('#fFav').checked;
  var list = D.products.filter(function (p) {
    if (curPlatform && p.platform !== curPlatform) return false;
    if (cat && p.category !== cat) return false;
    if (heat && p.heatLevel !== heat) return false;
    if (ret && p.returnRisk !== ret) return false;
    if (health && productProfit(p).health !== health) return false;
    if (verdict && judgeTest(p).verdict !== verdict) return false;
    if (favOnly && !state.favorites[p.id]) return false;
    if (price) { var a = price.split('-').map(Number); if (p.priceLow > a[1] || p.priceHigh < a[0]) return false; }
    if (q && !fuzzyMatch(q, p)) return false;
    return true;
  });
  var pfOrder = { pdd: 0, jd: 1, dy: 2, tb: 3 };
  list.sort(function (a, b) {
    switch (sort) {
      case 'marginDesc': return productProfit(b).margin - productProfit(a).margin;
      case 'marginAsc': return productProfit(a).margin - productProfit(b).margin;
      case 'returnAsc': return (a.returnLow + a.returnHigh) - (b.returnLow + b.returnHigh);
      case 'returnDesc': return (b.returnLow + b.returnHigh) - (a.returnLow + a.returnHigh);
      case 'priceAsc': return a.priceLow - b.priceLow;
      case 'priceDesc': return b.priceLow - a.priceLow;
      case 'smartDesc': return smartScore(b).total - smartScore(a).total;
      default: return pfOrder[a.platform] - pfOrder[b.platform] || a.rank - b.rank;
    }
  });
  return list;
}
function renderBoard() {
  var list = filteredProducts();
  $('#countText').textContent = '当前筛选 ' + list.length + ' 个单品（导出 Excel 导出的是当前筛选结果）';
  $('#productList').innerHTML = list.map(function (p) {
    var pr = productProfit(p), ex = execState(p), v = judgeTest(p).verdict, sm = smartScore(p).total;
    return     '<article class="pcard' + (batchMode && batchSel[p.id] ? ' selected' : '') + '" data-id="' + p.id + '" tabindex="0" role="button" aria-label="查看单品：' + esc(p.name) + '">' +
      '<div class="row1">' + (batchMode ? '<input type="checkbox" class="sel-check" data-sel="' + p.id + '" aria-label="勾选 ' + esc(p.name) + '"' + (batchSel[p.id] ? ' checked' : '') + '>' : '') +
      '<h3>' + esc(p.name) + '</h3><span class="rank">#' + p.rank + '</span></div>' +
      '<div class="badges"><span class="badge pf">' + PF[p.platform] + '</span>' +
      '<span class="badge">' + esc(p.category) + '</span>' +
      '<span class="badge ' + p.heatLevel + '">' + HEAT[p.heatLevel] + '</span>' +
      '<span class="badge risk-' + p.returnRisk + '">退货 ' + esc(p.returnText) + '</span>' +
      '<span class="badge ' + pr.health + '">毛利 ' + pr.marginPct.toFixed(1) + '% · ' + pr.healthLabel + '</span>' +
      '<span class="badge ' + v + '">' + VERDICT[v] + '</span>' +
      '<span class="badge ' + (sm >= 75 ? 'smart-hot' : 'smart') + '">🧠 智能分 ' + sm + '</span>' +
      (ex.doneCount ? '<span class="badge">执行 ' + ex.doneCount + '/' + ex.total + ' 步</span>' : '') +
      (state.follow[p.id] && state.follow[p.id] !== 'none' ? '<span class="badge">' + FOLLOW[state.follow[p.id]] + '</span>' : '') +
      '</div>' +
      '<div><span class="price">¥' + esc(p.priceText) + '</span> <span class="meta">参考客单价</span>' +
      (state.favorites[p.id] ? ' <span style="color:#f59e0b">★ 已收藏</span>' : '') + '</div>' +
      '<p class="signal">' + esc(p.heatSignal) + '</p>' +
      '<p class="meta">热度来源：' + esc(p.heatSource) + '</p></article>';
  }).join('') || '<div class="card"><b>没有符合筛选的单品。</b><p style="color:var(--muted)">试试放宽价格带/热度条件，或清空全部筛选重新看。</p><button class="btn" id="clearFilters">清空全部筛选</button></div>';
  var cf = $('#clearFilters');
  if (cf) cf.onclick = function () {
    curPlatform = ''; initBoardChips();
    ['fSearch', 'fCategory', 'fPrice', 'fHeat', 'fReturn', 'fHealth', 'fVerdict'].forEach(function (id) { $('#' + id).value = ''; });
    $('#fSort').value = 'rank'; $('#fFav').checked = false; renderBoard();
  };
  $all('.pcard').forEach(function (c) {
    c.onclick = function (e) {
      if (batchMode) {
        var id = Number(c.dataset.id);
        batchSel[id] = !batchSel[id];
        if (!batchSel[id]) delete batchSel[id];
        updateBatchBar(); renderBoard();
        return;
      }
      openDetail(Number(c.dataset.id));
    };
    c.onkeydown = function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); c.click(); }
    };
  });
}

/* ---------- 单品详情 ---------- */
var curId = null;
var lastFocusEl = null;
function openDetail(id) {
  if ($('#drawer').classList.contains('hidden')) lastFocusEl = document.activeElement;
  curId = id;
  renderDetail();
  $('#drawer').classList.remove('hidden');
  $('#drawerMask').classList.remove('hidden');
  $('#drawer').scrollTop = 0;
  var dc = $('#drawerClose'); if (dc) dc.focus();
}
function closeDetail() {
  if ($('#drawer').classList.contains('hidden')) return;
  $('#drawer').classList.add('hidden');
  $('#drawerMask').classList.add('hidden');
  renderBoard();
  if (lastFocusEl && document.contains(lastFocusEl)) lastFocusEl.focus();
}
function listHtml(arr) { return '<ol>' + (arr || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'; }
function priceSpark(prices) {
  if (!prices || prices.length < 2) return '';
  var vals = prices.map(function (x) { return num(x.price); });
  var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rg = (mx - mn) || 1;
  var pts = vals.map(function (v, i) {
    return (i / (vals.length - 1) * 118 + 1).toFixed(1) + ',' + (30 - (v - mn) / rg * 26).toFixed(1);
  }).join(' ');
  var up = vals[vals.length - 1] >= vals[0];
  return '<svg class="spark" viewBox="0 0 120 34" width="120" height="34"><polyline points="' + pts +
    '" fill="none" stroke="' + (up ? '#dc2626' : '#16a34a') + '" stroke-width="2"/></svg>';
}
function compPriceHtml(l, i) {
  var prices = (l.prices || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  var html = '<div class="comp-price">';
  if (prices.length) {
    var last = prices[prices.length - 1], first = prices[0];
    var chg = first.price > 0 ? (last.price - first.price) / first.price * 100 : 0;
    html += '<div><b>竞品价格记录</b> 最新 ' + money(last.price) + '（' + esc(last.date) + '）' +
      (prices.length > 1 ? ' · 较首次 ' + (chg >= 0 ? '▲ +' : '▼ ') + chg.toFixed(1) + '%' : '') +
      (chg <= -5 ? ' <span class="badge dangerous">⚠️ 竞品降价超5%，复核你的到手价</span>' : '') +
      (chg >= 5 ? ' <span class="badge healthy">竞品涨价，价格空间变宽</span>' : '') + '</div>' +
      priceSpark(prices) +
      '<div class="price-records">' + prices.map(function (x, j) {
        return '<span>' + esc(x.date) + ' ' + money(x.price) +
          ' <button class="btn small" data-del-price="' + i + ':' + j + '" title="删除这条记录">×</button></span>';
      }).join('') + '</div>';
  } else html += '<div style="color:var(--muted)">还没有价格记录，隔几天记一次就能看竞品涨跌走势。</div>';
  html +=       '<div class="linkrow"><input type="number" step="any" min="0" data-price-input="' + i + '" aria-label="今日竞品价" placeholder="今日竞品价（元）" style="flex:0 1 160px">' +
    '<input type="date" data-price-date="' + i + '" aria-label="记录日期" value="' + isoToday() + '" style="flex:0 1 160px">' +
    '<button class="btn small" data-add-price="' + i + '">记录价格</button></div></div>';
  return html;
}
function linksHtml(p, kind) {
  var links = (kind === 'competitor' ? state.competitorLinks[p.id] : state.sourcingLinks[p.id]) || [];
  if (!links.length) return '<p class="meta" style="color:var(--muted)">还没有保存的链接，在下方粘贴添加。</p>';
  return links.map(function (l, i) {
    var href = safeUrl(l.url);
    return '<div class="saved-link"><span style="flex:1">' +
      (href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + esc(l.url) + '</a>' : esc(l.url) + ' <small>（链接格式异常，未生成跳转）</small>') +
      (l.note ? '<br><small>' + esc(l.note) + '</small>' : '') +
      (l.price ? '<br><small>拿货价：' + esc(l.price) + '</small>' : '') +
      (kind === 'competitor' ? compPriceHtml(l, i) : '') +
      '</span><button class="btn small" data-del-link="' + kind + ':' + i + '">删除</button></div>';
  }).join('');
}
function renderDetail() {
  var p = byId(curId); if (!p) return;
  var drawerEl = $('#drawer'), keepScroll = drawerEl && !drawerEl.classList.contains('hidden') ? drawerEl.scrollTop : 0;
  var b = p.breakdown, s = p.sourcing, pr = productProfit(p), inp = profitInputs(p),
      ex = execState(p), jt = judgeTest(p), rounds = testRounds(p);
  var fav = !!state.favorites[p.id];
  var html = '';
  html += '<h2>' + esc(p.name) + '</h2>';
  html += '<div class="badges"><span class="badge pf">' + PF[p.platform] + ' #' + p.rank + '</span><span class="badge">' + esc(p.category) + '</span>' +
    '<span class="badge ' + p.heatLevel + '">' + HEAT[p.heatLevel] + '</span>' +
    '<span class="badge risk-' + p.returnRisk + '">退货率估算 ' + esc(p.returnText) + '</span>' +
    '<span class="badge ' + pr.health + '">贡献毛利率 ' + pr.marginPct.toFixed(1) + '%</span>' +
    '<span class="badge ' + jt.verdict + '">' + VERDICT[jt.verdict] + '</span></div>';
  html += '<div class="follow-row"><button class="star' + (fav ? ' on' : '') + '" id="favBtn" title="收藏" aria-label="' + (fav ? '取消收藏' : '收藏这个单品') + '" aria-pressed="' + fav + '">★</button>' +
    '<label>跟进状态 <select id="followSel">' + Object.keys(FOLLOW).map(function (k) {
      return '<option value="' + k + '"' + ((state.follow[p.id] || 'none') === k ? ' selected' : '') + '>' + FOLLOW[k] + '</option>';
    }).join('') + '</select></label>' +
    '<button class="btn small" id="toCreative">🎨 用这个品生成素材</button></div>';
  html += '<div class="kv">' +
    '<div class="item"><div class="k">参考客单价</div><div class="v">¥' + esc(p.priceText) + '</div></div>' +
    '<div class="item"><div class="k">退货率（品类参考估算）</div><div class="v">' + esc(p.returnText) + '</div></div>' +
    '<div class="item"><div class="k">保本 ROI</div><div class="v">' + (pr.breakevenRoi ? pr.breakevenRoi.toFixed(2) : '无法保本') + '</div></div>' +
    '<div class="item"><div class="k">执行进度</div><div class="v">' + ex.doneCount + '/' + ex.total + ' 步 · ' + ex.pct + '%</div></div></div>';
  html += '<div class="sec"><h3>热度信号与选品建议</h3><p><b>信号：</b>' + esc(p.heatSignal) + '</p><p><b>来源：</b>' + esc(p.heatSource) + '</p><p><b>建议：</b>' + esc(p.suggestion) + '</p><p><b>退货主因与降退货：</b>' + esc(p.returnNote) + '</p></div>';

  /* 九项拆解 */
  html += '<div class="sec"><h3>爆款拆解（九项）</h3>' +
    '<h4>1 · 链接（找竞品）</h4><p>搜索关键词：<b>' + esc(b.searchKeyword) + '</b></p><p>' + esc(b.findLinkMethod) + '</p>' +
    '<div id="compLinks">' + linksHtml(p, 'competitor') + '</div>' +
    '<div class="linkrow"><input type="url" id="compUrl" aria-label="竞品链接" placeholder="粘贴竞品链接"><input type="text" id="compNote" aria-label="竞品备注" placeholder="备注（价格/SKU/销量）"><button class="btn small" id="addComp">保存竞品链接</button></div>' +
    '<h4>2 · SKU 结构</h4><p>' + esc(b.skuText) + '</p>' +
    '<h4>3 · 标题</h4><p>' + esc(b.titleFormula) + '</p><p>示例：<b>' + esc(b.titleExample) + '</b></p>' +
    '<h4>4 · 价格打法</h4><p>锚点价：' + esc(b.anchorPrice) + '<br>日常价：' + esc(b.dailyPrice) + '<br>活动到手价：' + esc(b.eventPrice) + '</p><p>' + esc(b.priceNote) + '</p>' +
    '<h4>5 · 优惠券打法</h4><p>' + esc(b.couponPlay) + '</p>' +
    '<h4>6 · 营销打法</h4><p>' + esc(b.marketingPlay) + '</p>' +
    '<h4>7 · 活动打法</h4><p>' + esc(b.activityPlay) + '</p>' +
    '<h4>8 · 主图打法</h4><p>' + esc(b.mainImagePrinciple) + '</p><p>' + esc(b.mainImageExample) + '</p>' + listHtml(b.mainImageShots) + '<p>' + esc(b.mainImageTest) + '</p>' +
    '<h4>9 · 详情页结构（8 屏）</h4>' + listHtml(b.detailScreens) + '<p>' + esc(b.detailFocus) + '</p><p>' + esc(b.detailPitfalls) + '</p></div>';

  /* 利润测算 */
  var fields = [
    ['sellingPrice', '售价（元）'], ['purchaseCost', '进货成本（元）'], ['shippingPackaging', '快递+包装（元）'],
    ['platformCommissionRate', '平台佣金率 %'], ['freightInsurance', '运费险（元/单）'],
    ['returnRatePct', '退货率 %'], ['returnLossPerOrder', '每单退货净损失（元）'],
    ['influencerCommissionRate', '达人/分销佣金率 %'], ['adFeeRatioPct', '广告费占比 %（可选）'], ['actualRoi', '实际 ROI（可选）']
  ];
  html += '<div class="sec"><h3>利润测算</h3><p style="color:var(--muted)">默认值为参考估算，填入真实成本后点保存。贡献利润未扣房租工资等固定成本与税费。</p>' +
    '<div class="form-grid">' + fields.map(function (f) {
      return '<label>' + f[1] + '<input type="number" step="any" data-profit="' + f[0] + '" value="' + (inp[f[0]] === null || inp[f[0]] === undefined ? '' : inp[f[0]]) + '"></label>';
    }).join('') + '</div>' +
    '<div class="linkrow"><button class="btn primary small" id="saveProfit">保存测算输入</button><button class="btn small" id="resetProfit">恢复默认</button></div>' +
    '<div id="profitResult">' + profitResultHtml(pr) + '</div><div id="sensitivityOut">' + sensitivityHtml(inp) + '</div></div>';

  /* 货源 */
  html += '<div class="sec"><h3>供应链货源</h3>' +
    (s.brandWarning ? '<div class="warnbox">' + esc(s.brandWarning) + '</div>' : '') +
    '<h4>1688 找货关键词矩阵（点词复制）</h4><div class="badges">' +
    (s.searchTerms || []).map(function (t) { return '<button class="chip copy-term">' + esc(t) + '</button>'; }).join('') + '</div>' +
    '<p>核心词：' + esc(s.keywordCore) + '｜材质/工艺：' + esc(s.keywordMaterial) + '｜场景：' + esc(s.keywordScene) + '｜人群：' + esc(s.keywordAudience) + '</p>' +
    '<p>' + esc(s.filterAdvice) + '</p>' +
    '<div class="kv"><div class="item"><div class="k">一件代发价（估算）</div><div class="v">¥' + s.dropshipLow + '–' + s.dropshipHigh + '</div></div>' +
    '<div class="item"><div class="k">批量拿货价（估算）</div><div class="v">¥' + s.bulkLow + '–' + s.bulkHigh + '</div></div>' +
    '<div class="item"><div class="k">批量成本占比</div><div class="v">' + s.bulkCostPct + '%</div></div></div>' +
    '<p>' + esc(s.purchaseNote) + '</p><p><b>起订量：</b>' + esc(s.moqAdvice) + '</p><p><b>阶梯价：</b>' + esc(s.ladderAdvice) + '</p>' +
    '<p><b>备货周期：</b>' + esc(s.cycleAdvice) + '</p><p><b>产业带：</b>' + esc(s.originText) + '</p>' +
    (s.seasonalNote ? '<div class="notebox">' + esc(s.seasonalNote) + '</div>' : '') +
    '<h4>供应商筛选清单</h4>' + listHtml(s.checklist) +
    '<h4>已存货源链接</h4><div id="srcLinks">' + linksHtml(p, 'sourcing') + '</div>' +
    '<div class="linkrow"><input type="url" id="srcUrl" aria-label="货源链接" placeholder="粘贴 1688/供应商链接"><input type="text" id="srcNote" aria-label="货源备注" placeholder="备注"><input type="text" id="srcPrice" aria-label="拿货价" placeholder="拿货价" style="flex:0 1 110px"><button class="btn small" id="addSrc">保存货源</button></div></div>';

  /* 执行清单 */
  html += '<div class="sec"><h3>上架执行清单（22 步）</h3>' +
    '<div class="linkrow"><label>开始日期 <input type="date" id="execStart" value="' + esc(ex.startDate) + '"></label>' +
    '<span id="execDayText">' + execDayText(ex) + '</span></div>' +
    '<div class="progress"><i style="width:' + ex.pct + '%"></i></div><p>总进度 ' + ex.doneCount + '/' + ex.total + ' · ' + ex.pct + '%</p>' +
    p.execution.phases.map(function (ph) {
      return '<h4>' + esc(ph.name) + '（' + esc(ph.timing) + '）</h4><p style="color:var(--muted)">' + esc(ph.note) + '</p>' +
        ph.steps.map(function (st) {
          return '<div class="step"><input type="checkbox" data-step="' + st.key + '"' + (ex.done[st.key] ? ' checked' : '') + '>' +
            '<div><b>' + esc(st.title) + '</b><div>' + esc(st.detail) + '</div><div class="gate">过关指标：' + esc(st.gate) + '</div></div></div>';
        }).join('');
    }).join('') + '</div>';

  /* 测款复盘 */
  html += '<div class="sec"><h3>测款数据复盘</h3><p>' + esc(p.testReview.thresholds.note) + '</p>' +
    '<p><b>当前判断：' + VERDICT[jt.verdict] + '</b></p><ul>' + jt.actions.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' +
    (rounds.length ? '<div class="table-wrap"><table><tr><th>日期</th><th>版本</th><th>展现</th><th>点击率%</th><th>加购率%</th><th>转化率%</th><th>ROI</th><th>广告费</th><th>单量</th><th>退货率%</th><th></th></tr>' +
      rounds.map(function (r, i) {
        return '<tr><td>' + esc(r.date) + '</td><td>' + esc(r.version) + '</td><td>' + esc(r.impressions) + '</td><td>' + esc(r.ctr) + '</td><td>' + esc(r.addRate) + '</td><td>' + esc(r.convRate) + '</td><td>' + esc(r.roi) + '</td><td>' + esc(r.adSpend) + '</td><td>' + esc(r.orders) + '</td><td>' + esc(r.returnRate) + '</td>' +
          '<td><button class="btn small" data-del-round="' + i + '">删</button></td></tr>';
      }).join('') + '</table></div>' : '<p style="color:var(--muted)">还没有测款记录。</p>') +
    '<h4>📋 智能导入后台数据</h4><p style="color:var(--muted)">把千川 / 多多推广 / 直通车后台复制的数据粘贴进来，自动解析并预填下方表单，核对无误再点保存。</p>' +
    '<textarea id="testPaste" rows="3" aria-label="粘贴后台测款数据" placeholder="例：展现量 12,500 点击率 3.2% 加购率 9.1% 支付转化率 3.8% ROI 4.6 花费 860 成交单量 42"></textarea>' +
    '<div class="linkrow"><button class="btn small primary" id="parseTest">解析并预填</button><span id="parseTestMsg" style="color:var(--muted);font-size:13px"></span></div>' +
    '<h4>录入新一轮</h4><div class="form-grid">' +
    [['date', '日期', 'date'], ['version', '主图/素材版本', 'text'], ['impressions', '展现量', 'number'], ['ctr', '点击率 %', 'number'],
     ['addRate', '加购率 %', 'number'], ['convRate', '支付转化率 %', 'number'], ['roi', '实际 ROI', 'number'],
     ['adSpend', '广告花费（元）', 'number'], ['orders', '成交单量', 'number'], ['returnRate', '实测退货率 %', 'number'], ['note', '备注', 'text']
    ].map(function (f) { return '<label>' + f[1] + '<input type="' + f[2] + '" data-round="' + f[0] + '"></label>'; }).join('') +
    '</div><div class="linkrow"><button class="btn primary small" id="addRound">保存这一轮并判断</button></div></div>';

  html += stockPromoHtml(p) + pricingHtml(p) + copyGenHtml(p) + crossHtml(p);
  $('#drawerBody').innerHTML = html;
  bindDetail(p);
  bindDetailExtras(p);
  if (keepScroll) drawerEl.scrollTop = keepScroll;
}
function execDayText(ex) {
  if (!ex.startDate) return '';
  var days = Math.floor((Date.now() - new Date(ex.startDate).getTime()) / 86400000) + 1;
  return days > 0 ? '已执行第 ' + days + ' 天' : '';
}
function profitResultHtml(pr) {
  if (pr.contribution <= 0) {
    return '<div class="warnbox"><b>贡献毛利 ' + money(pr.contribution) + '（毛利率 ' + pr.marginPct.toFixed(1) + '%）：不投广告也亏，无法保本。</b>先压成本、提价或放弃该品。</div>' +
      '<div class="kv" style="margin-top:10px"><div class="item"><div class="k">成交单毛利</div><div class="v">' + money(pr.dealGross) + '</div></div></div>';
  }
  return '<div class="kv">' +
    '<div class="item"><div class="k">成交单毛利</div><div class="v">' + money(pr.dealGross) + '</div></div>' +
    '<div class="item"><div class="k">摊薄后单均贡献毛利</div><div class="v">' + money(pr.contribution) + '</div></div>' +
    '<div class="item"><div class="k">贡献毛利率</div><div class="v">' + pr.marginPct.toFixed(1) + '% · ' + pr.healthLabel + '</div></div>' +
    '<div class="item"><div class="k">保本 ROI</div><div class="v">' + pr.breakevenRoi.toFixed(2) + '</div></div>' +
    '<div class="item"><div class="k">保本广告费上限/单</div><div class="v">' + money(pr.adCap) + '</div></div>' +
    '<div class="item"><div class="k">目标利润率 10% 所需 ROI</div><div class="v">' + (pr.targetRoi ? pr.targetRoi.toFixed(2) : '毛利不足') + '</div></div>' +
    (pr.actualNet !== null ? '<div class="item"><div class="k">单均广告费</div><div class="v">' + money(pr.actualAdFee) + '</div></div>' +
      '<div class="item"><div class="k">单均净利</div><div class="v" style="color:' + (pr.actualNet >= 0 ? 'var(--ok)' : 'var(--bad)') + '">' + money(pr.actualNet) + (pr.actualNet >= 0 ? '（赚）' : '（亏）') + '</div></div>' : '') +
    '</div>';
}
function bindDetail(p) {
  $('#favBtn').onclick = function () {
    state.favorites[p.id] = !state.favorites[p.id]; saveState(); renderDetail();
    var fb = $('#favBtn'); if (fb) fb.focus();
    showToast(state.favorites[p.id] ? '★ 已收藏，进「我的选品池」可横向对比' : '已取消收藏');
  };
  $('#followSel').onchange = function (e) { state.follow[p.id] = e.target.value; saveState(); };
  $('#toCreative').onclick = function () { closeDetail(); switchTab('creative'); prefillCreative(p); };
  function addLink(kind, urlId, noteId, priceId) {
    var url = $(urlId).value.trim(); if (!url) { alert('先粘贴链接'); return; }
    if (!safeUrl(url)) { alert('链接格式不对：请粘贴 http:// 或 https:// 开头的完整链接。'); return; }
    var store = kind === 'competitor' ? state.competitorLinks : state.sourcingLinks;
    store[p.id] = store[p.id] || [];
    store[p.id].push({ url: url, note: $(noteId).value.trim(), price: priceId ? $(priceId).value.trim() : '' });
    saveState(); renderDetail();
  }
  $('#addComp').onclick = function () { addLink('competitor', '#compUrl', '#compNote'); };
  $('#addSrc').onclick = function () { addLink('sourcing', '#srcUrl', '#srcNote', '#srcPrice'); };
  $all('[data-del-link]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('删除这条链接？竞品链接下的价格记录也会一起删除。')) return;
      var parts = b.dataset.delLink.split(':'), store = parts[0] === 'competitor' ? state.competitorLinks : state.sourcingLinks;
      store[p.id].splice(Number(parts[1]), 1); saveState(); renderDetail();
    };
  });
  $all('.copy-term').forEach(function (b) {
    b.onclick = function () {
      var t = b.textContent;
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { b.textContent = '已复制 ✓'; setTimeout(function () { b.textContent = t; }, 1200); });
    };
  });
  function readProfit() {
    var inp = {};
    $all('[data-profit]').forEach(function (i) { inp[i.dataset.profit] = i.value === '' ? null : Number(i.value); });
    return inp;
  }
  $all('[data-profit]').forEach(function (i) {
    i.addEventListener('input', function () {
      var inp2 = readProfit();
      $('#profitResult').innerHTML = profitResultHtml(calcProfit(inp2));
      var so = $('#sensitivityOut'); if (so) so.innerHTML = sensitivityHtml(inp2);
    });
  });
  $all('[data-add-price]').forEach(function (b) {
    b.onclick = function () {
      var i = Number(b.dataset.addPrice);
      var pv = num($('[data-price-input="' + i + '"]').value);
      var pd = $('[data-price-date="' + i + '"]').value || new Date().toISOString().slice(0, 10);
      if (!(pv > 0)) { alert('先填竞品价格'); return; }
      var link = state.competitorLinks[p.id][i];
      link.prices = link.prices || [];
      var exist = link.prices.filter(function (x) { return x.date === pd; })[0];
      if (exist) exist.price = pv; else link.prices.push({ date: pd, price: pv });
      saveState(); renderDetail();
    };
  });
  $all('[data-del-price]').forEach(function (b) {
    b.onclick = function () {
      var parts = b.dataset.delPrice.split(':');
      var link = state.competitorLinks[p.id][Number(parts[0])];
      var sorted = (link.prices || []).slice().sort(function (a, b2) { return a.date < b2.date ? -1 : 1; });
      var target = sorted[Number(parts[1])];
      link.prices = link.prices.filter(function (x) { return x !== target; });
      saveState(); renderDetail();
    };
  });
  var parseBtn = $('#parseTest');
  if (parseBtn) parseBtn.onclick = function () {
    var r = parseTestText($('#testPaste').value);
    Object.keys(r.fields).forEach(function (k) {
      var el = $('[data-round="' + k + '"]'); if (el) el.value = r.fields[k];
    });
    $('#parseTestMsg').textContent = r.found.length
      ? '✅ 已解析：' + r.found.join('、') + (r.missing.length ? '；未识别（请手填）：' + r.missing.join('、') : '；全部识别，核对后保存。')
      : '⚠️ 没解析到数据：请确认粘贴内容含「展现/点击率/转化率/ROI/花费」等标签，或手动填写。';
  };
  $('#saveProfit').onclick = function () {
    var inp = readProfit();
    if (!(num(inp.sellingPrice) > 0)) { alert('售价必须大于 0 才能保存测算。'); return; }
    var rateKeys = ['platformCommissionRate', 'influencerCommissionRate', 'returnRatePct', 'adFeeRatioPct'];
    for (var i = 0; i < rateKeys.length; i++) {
      var rv = inp[rateKeys[i]];
      if (rv !== null && rv !== undefined && (rv < 0 || rv > 100)) { alert('百分比字段应在 0–100 之间，请检查后保存。'); return; }
    }
    var neg = ['purchaseCost', 'shippingPackaging', 'freightInsurance', 'returnLossPerOrder'].filter(function (k) { return num(inp[k]) < 0; });
    if (neg.length) { alert('成本类字段不能为负数，请检查后保存。'); return; }
    state.profitInputs[p.id] = inp; saveState(); renderDetail(); showToast('✅ 测算输入已保存，智能分与毛利已按新成本更新');
  };
  $('#resetProfit').onclick = function () { delete state.profitInputs[p.id]; saveState(); renderDetail(); };
  $('#execStart').onchange = function (e) {
    state.execution[p.id] = state.execution[p.id] || { done: {}, startDate: '' };
    state.execution[p.id].startDate = e.target.value; saveState(); renderDetail();
    if (e.target.value && e.target.value > isoToday()) showToast('⚠️ 开始日期在未来，执行天数暂不计算，请核对日期。');
  };
  $all('[data-step]').forEach(function (c) {
    c.onchange = function () {
      state.execution[p.id] = state.execution[p.id] || { done: {}, startDate: '' };
      state.execution[p.id].done[c.dataset.step] = c.checked; saveState();
      if (c.checked && c.dataset.step.indexOf('sku') >= 0 && confirm('已勾选上架步骤，把跟进状态改为「已上架」？')) state.follow[p.id] = 'listed';
      saveState(); renderDetail();
      var again = $('[data-step="' + c.dataset.step + '"]'); if (again) again.focus();
    };
  });
  $('#addRound').onclick = function () {
    var r = {};
    $all('[data-round]').forEach(function (i) { r[i.dataset.round] = i.value; });
    var pctKeys = ['ctr', 'addRate', 'convRate', 'returnRate'];
    for (var i = 0; i < pctKeys.length; i++) {
      if (r[pctKeys[i]] !== '' && (num(r[pctKeys[i]]) < 0 || num(r[pctKeys[i]]) > 100)) {
        alert('点击率/加购率/转化率/退货率应在 0–100 之间（填百分数，如 3.2 表示 3.2%）。'); return;
      }
    }
    if (!r.impressions && !r.ctr && !r.convRate && !r.roi) { alert('至少填展现量、点击率、转化率或 ROI 中的一项再保存。'); return; }
    if (!r.date) r.date = isoToday();
    state.testRounds[p.id] = state.testRounds[p.id] || [];
    state.testRounds[p.id].push(r); saveState(); renderDetail();
  };
  $all('[data-del-round]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('删除这一轮测款记录？')) return;
      state.testRounds[p.id].splice(Number(b.dataset.delRound), 1); saveState(); renderDetail();
    };
  });
}

/* ---------- 四平台对比 ---------- */
function distHtml(title, fn) {
  var rows = Object.keys(PF).map(function (pf) {
    var ps = D.products.filter(function (p) { return p.platform === pf; });
    return '<tr><td><b>' + PF[pf] + '</b></td><td>' + fn(ps) + '</td></tr>';
  }).join('');
  return '<div class="card"><h3>' + title + '</h3><div class="table-wrap"><table>' + rows + '</table></div></div>';
}
function playbookTable(title, books, labels) {
  var head = '<tr><th>维度</th>' + Object.keys(PF).map(function (pf) { return '<th>' + PF[pf] + '</th>'; }).join('') + '</tr>';
  var rows = Object.keys(labels).map(function (k) {
    return '<tr><td><b>' + labels[k] + '</b></td>' + Object.keys(PF).map(function (pf) {
      return '<td>' + esc((books[pf] || {})[k] || '') + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return '<div class="card"><h3>' + title + '</h3><div class="table-wrap"><table>' + head + rows + '</table></div></div>';
}
function renderCompare() {
  var html = '<div class="grid2">' + Object.keys(PF).map(function (pf) {
    var o = D.overviews[pf] || {};
    return '<div class="card"><h3>' + PF[pf] + ' 本周概览</h3>' + Object.keys(o).map(function (k) {
      return '<p><b>' + esc(k) + '：</b>' + esc(o[k]) + '</p>';
    }).join('') + '</div>';
  }).join('') + '</div>';
  html += distHtml('退货风险分布（20 品）', function (ps) {
    var c = { low: 0, medium: 0, high: 0 };
    ps.forEach(function (p) { c[p.returnRisk]++; });
    return '低风险 ' + c.low + ' · 中风险 ' + c.medium + ' · 高风险 ' + c.high;
  });
  html += distHtml('利润健康度分布（按默认估算）', function (ps) {
    var c = { healthy: 0, thin: 0, dangerous: 0 };
    ps.forEach(function (p) { c[productProfit(p).health]++; });
    return '健康 ' + c.healthy + ' · 偏薄 ' + c.thin + ' · 危险 ' + c.dangerous;
  });
  html += distHtml('测款判断分布', function (ps) {
    var c = {};
    ps.forEach(function (p) { var v = judgeTest(p).verdict; c[v] = (c[v] || 0) + 1; });
    return Object.keys(c).map(function (k) { return VERDICT[k] + ' ' + c[k]; }).join(' · ');
  });
  html += playbookTable('四平台打法对照', D.playbooks, {
    linkMethod: '找竞品链接', titleStyle: '标题', pricePlay: '价格', couponPlay: '优惠券',
    marketingPlay: '营销', activityPlay: '活动', mainImagePlay: '主图打法', detailPagePlay: '详情页结构'
  });
  html += playbookTable('四平台利润结构对照', D.profitPlaybooks, {
    summary: '总览', commission: '佣金', freightInsurance: '运费险', influencer: '达人佣金', returnLoss: '退货损耗', adCost: '广告费'
  });
  html += playbookTable('四平台货源策略对照', D.sourcingPlaybooks, {
    summary: '总览', strategy: '策略', dropship: '一件代发', stocking: '备货'
  });
  html += playbookTable('四平台冷启动节奏对照', D.executionPlaybooks, {
    summary: '总览', prep: '准备', coldStart: '冷启动', testing: '测款', scaling: '放量'
  });
  html += playbookTable('四平台测款门槛对照（经验值）', D.testPlaybooks, {
    summary: '总览', ctr: '点击率', addCart: '加购率', conversion: '转化率', roi: 'ROI', budget: '测款预算'
  });
  html += '<div class="card"><h3>数据来源与口径</h3>' + Object.keys(PF).map(function (pf) {
    var s = D.sources[pf] || {};
    return '<h4>' + PF[pf] + '</h4>' + Object.keys(s).map(function (k) { return '<p><b>' + esc(k) + '：</b>' + esc(s[k]) + '</p>'; }).join('');
  }).join('') + '</div>';
  $('#tab-compare').innerHTML = html;
}

/* ---------- 行动清单 ---------- */
function renderChecklist() {
  var doneCount = D.checklist.filter(function (c) { return state.checklistDone[c.id]; }).length;
  $('#tab-checklist').innerHTML = '<div class="card"><h3>本周行动清单（' + doneCount + '/' + D.checklist.length + '）</h3>' +
    '<div class="progress"><i style="width:' + (D.checklist.length ? doneCount / D.checklist.length * 100 : 0) + '%"></i></div>' +
    D.checklist.map(function (c) {
      var done = !!state.checklistDone[c.id];
      return '<div class="check-item' + (done ? ' done' : '') + '"><input type="checkbox" data-check="' + c.id + '"' + (done ? ' checked' : '') + '>' +
        '<div><span class="badge pf">' + (PF[c.platform] || c.platform) + '</span> <span class="badge">' + esc(c.priority) + '</span> ' +
        '<b class="action">' + esc(c.action) + '</b> <span style="color:var(--muted)">截止：' + esc(c.deadline) + '</span><div>' + esc(c.detail) + '</div></div></div>';
    }).join('') + '</div>';
  $all('[data-check]').forEach(function (c) {
    c.onchange = function () { state.checklistDone[c.dataset.check] = c.checked; saveState(); renderChecklist(); };
  });
}

/* ---------- 导出 Excel ---------- */
function exportRows(list) {
  var sheets = {};
  sheets['榜单总览'] = [['平台', '排名', '单品', '品类', '参考客单价', '热度', '增速/热度信号', '热度来源', '退货率估算', '贡献毛利率%', '利润健康度', '保本ROI', '收藏', '跟进状态', '执行进度', '测款判断', '选品建议']];
  sheets['爆款拆解'] = [['平台', '单品', '搜索关键词', '找竞品方法', 'SKU结构', '标题公式', '标题示例', '锚点价', '日常价', '活动到手价', '优惠券打法', '营销打法', '活动打法', '主图原则', '首图示例', '主图排布', '测图方法', '详情8屏', '品类重点', '避坑']];
  sheets['利润测算'] = [['平台', '单品', '售价', '进货成本', '快递包装', '佣金率%', '运费险', '退货率%', '退货损失', '达人佣金率%', '成交单毛利', '单均贡献毛利', '贡献毛利率%', '保本ROI', '广告费上限', '健康度']];
  sheets['供应链货源'] = [['平台', '单品', '1688搜索词', '筛选建议', '一件代发价估算', '批量拿货价估算', '起订量', '阶梯价谈法', '备货周期', '产业带', '季节提示', '品牌警示', '已存货源链接']];
  sheets['上架执行清单'] = [['平台', '单品', '阶段', '步骤', '过关指标', '已完成']];
  sheets['测款复盘'] = [['平台', '单品', '日期', '版本', '展现', '点击率%', '加购率%', '转化率%', 'ROI', '广告费', '单量', '退货率%', '备注', '当前判断']];
  list.forEach(function (p) {
    var pr = productProfit(p), inp = profitInputs(p), ex = execState(p), b = p.breakdown, s = p.sourcing;
    sheets['榜单总览'].push([PF[p.platform], p.rank, p.name, p.category, p.priceText, HEAT[p.heatLevel], p.heatSignal, p.heatSource, p.returnText,
      Math.round(pr.marginPct * 10) / 10, pr.healthLabel, pr.breakevenRoi ? Math.round(pr.breakevenRoi * 100) / 100 : '无法保本',
      state.favorites[p.id] ? '是' : '', FOLLOW[state.follow[p.id] || 'none'], ex.doneCount + '/' + ex.total, VERDICT[judgeTest(p).verdict], p.suggestion]);
    sheets['爆款拆解'].push([PF[p.platform], p.name, b.searchKeyword, b.findLinkMethod, b.skuText, b.titleFormula, b.titleExample, b.anchorPrice, b.dailyPrice, b.eventPrice,
      b.couponPlay, b.marketingPlay, b.activityPlay, b.mainImagePrinciple, b.mainImageExample, (b.mainImageShots || []).join('\n'), b.mainImageTest,
      (b.detailScreens || []).join('\n'), b.detailFocus, b.detailPitfalls]);
    sheets['利润测算'].push([PF[p.platform], p.name, inp.sellingPrice, inp.purchaseCost, inp.shippingPackaging, inp.platformCommissionRate, inp.freightInsurance,
      inp.returnRatePct, inp.returnLossPerOrder, inp.influencerCommissionRate, Math.round(pr.dealGross * 100) / 100, Math.round(pr.contribution * 100) / 100,
      Math.round(pr.marginPct * 10) / 10, pr.breakevenRoi ? Math.round(pr.breakevenRoi * 100) / 100 : '无法保本', Math.round(pr.adCap * 100) / 100, pr.healthLabel]);
    sheets['供应链货源'].push([PF[p.platform], p.name, (s.searchTerms || []).join(' / '), s.filterAdvice,
      '¥' + s.dropshipLow + '–' + s.dropshipHigh, '¥' + s.bulkLow + '–' + s.bulkHigh, s.moqAdvice, s.ladderAdvice, s.cycleAdvice, s.originText,
      s.seasonalNote || '', s.brandWarning || '', ((state.sourcingLinks[p.id] || []).map(function (l) { return l.url + (l.price ? '（' + l.price + '）' : ''); }).join('\n'))]);
    p.execution.phases.forEach(function (ph) {
      ph.steps.forEach(function (st) {
        sheets['上架执行清单'].push([PF[p.platform], p.name, ph.name, st.title, st.gate, ex.done[st.key] ? '✓' : '']);
      });
    });
    testRounds(p).forEach(function (r) {
      sheets['测款复盘'].push([PF[p.platform], p.name, r.date, r.version, r.impressions, r.ctr, r.addRate, r.convRate, r.roi, r.adSpend, r.orders, r.returnRate, r.note, VERDICT[judgeTest(p).verdict]]);
    });
  });
  sheets['数据来源与口径'] = [['项目', '说明'],
    ['统计周', D.weekLabel], ['数据更新时间', D.updatedAt],
    ['口径', '公开信号选品清单，非各平台官方周销量排名；单品周销量未公开，无公开数据只给热度等级，未编造百分比。'],
    ['退货率/拿货价', '品类参考估算，非单品真实数据；上架前复核竞品到手价与供应商真实报价。'],
    ['利润测算', '贡献利润未扣房租工资等固定成本与税费；默认值为参考估算。']];
  Object.keys(PF).forEach(function (pf) {
    var src = D.sources[pf] || {};
    Object.keys(src).forEach(function (k) { sheets['数据来源与口径'].push([PF[pf] + ' · ' + k, src[k]]); });
  });
  return sheets;
}
function downloadBlob(blob, name) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function exportExcel() {
  exportList(filteredProducts(), curPlatform ? PF[curPlatform] : '全部平台');
}
function exportList(list, pfName) {
  if (!list || !list.length) { alert('当前筛选结果为空，没有可导出的单品。先放宽筛选条件。'); return; }
  var sheets = exportRows(list);
  var date = new Date().toISOString().slice(0, 10);
  if (window.XLSX) {
    var wb = XLSX.utils.book_new();
    Object.keys(sheets).forEach(function (name) {
      var ws = XLSX.utils.aoa_to_sheet(sheets[name]);
      ws['!cols'] = sheets[name][0].map(function (h) { return { wch: Math.min(42, Math.max(12, String(h).length * 2 + 6)) }; });
      ws['!sheetViews'] = [{ state: 'frozen', ySplit: 1 }];
      XLSX.utils.book_append_sheet(wb, ws, name);
    });
    XLSX.writeFile(wb, '电商全品工作台_' + pfName + '_' + date + '.xlsx');
  } else {
    /* 离线降级：导出榜单 CSV（UTF-8 BOM，Excel 可直接打开） */
    var csv = sheets['榜单总览'].map(function (row) { return row.map(csvCell).join(','); }).join('\r\n');
    downloadBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), '电商全品工作台_' + pfName + '_' + date + '.csv');
    alert('未加载到 SheetJS（可能离线），已降级导出 CSV。联网后可导出完整 7-sheet Excel。');
  }
}

/* ---------- 素材一键生成 ---------- */
var creative = { images: [], mainIdx: 0, refColor: '', style: 'fresh', results: [] };
var STYLES = {
  fresh: { name: '清新简约', bg: ['#f7fbff', '#e3f0ff'], ink: '#12314f', accent: '#2563eb', badge: '#2563eb' },
  promo: { name: '促销爆款', bg: ['#fff3e6', '#ffe0d6'], ink: '#5b1a08', accent: '#e63b2e', badge: '#e63b2e' },
  premium: { name: '高级质感', bg: ['#23242a', '#3a3b44'], ink: '#f5f0e6', accent: '#c9a45c', badge: '#c9a45c' },
  guochao: { name: '国潮年货', bg: ['#fdf3e3', '#fbe3c2'], ink: '#5a2410', accent: '#b91c1c', badge: '#b91c1c' }
};
var PF_SIZE = { pdd: [800, 800, 5], jd: [800, 800, 6], dy: [900, 1200, 5], tb: [800, 800, 5] };
var EXTREME = ['最便宜', '第一', '国家级', '顶级', '极致', '全网最低', '100%有效', '永久', '绝对', '最佳', '最强', '销量冠军'];
function renderCreative() {
  var opts = D.products.map(function (p) { return '<option value="' + p.id + '">' + PF[p.platform] + ' · ' + esc(p.name) + '</option>'; }).join('');
  $('#tab-creative').innerHTML =
    '<div class="card"><h3>素材一键生成</h3>' +
    '<p style="color:var(--muted)">基于你上传的真实产品图做智能排版合成，不 AI 重绘产品本身（防货不对板）；参考爆款只借鉴版式与配色，不抓取、不复制他人图片。图片只在本地浏览器处理，不上传服务器。</p>' +
    '<div class="form-grid"><label>从工作台单品带入文案<select id="crProduct"><option value="">手动填写</option>' + opts + '</select></label>' +
    '<label>目标平台<select id="crPlatform">' + Object.keys(PF).map(function (k) { return '<option value="' + k + '">' + PF[k] + '</option>'; }).join('') + '</select></label></div>' +
    '<h4>1 · 上传产品图（JPG/PNG/WebP/GIF/BMP，可多张）</h4>' +
    '<div class="upload-zone" id="crDrop" tabindex="0" role="button" aria-label="上传产品图">点击或拖拽图片到这里上传<input type="file" id="crFiles" accept="image/*" multiple hidden></div>' +
    '<div class="thumbs" id="crThumbs"></div><p id="crImgInfo" style="color:var(--muted)"></p>' +
    '<div class="linkrow"><label class="btn small">上传爆款参考图（提取配色）<input type="file" id="crRef" accept="image/*" hidden></label>' +
    '<span id="crRefInfo"></span></div>' +
    '<div class="linkrow"><input type="url" id="crCompLink" placeholder="竞品爆款链接（仅作参考记录，不抓取图片）"></div>' +
    '<h4>2 · 产品信息与卖点</h4><div class="form-grid">' +
    '<label>产品名<input type="text" id="crName" placeholder="如：加绒抓绒衣"></label>' +
    '<label>品类<input type="text" id="crCategory"></label>' +
    '<label>售价（元）<input type="number" id="crPrice"></label>' +
    '<label>活动价（元）<input type="number" id="crEventPrice"></label>' +
    '<label>目标人群<input type="text" id="crAudience" placeholder="如：通勤上班族"></label>' +
    '<label>促销信息<input type="text" id="crPromo" placeholder="如：2件装更划算 / 限时立减"></label></div>' +
    '<label>特点<textarea id="crFeatures" rows="2" placeholder="材质、规格、工艺等"></textarea></label>' +
    '<label>卖点（每行一条，第一条作主图大标题）<textarea id="crPoints" rows="4" placeholder="加绒加厚&#10;显瘦版型&#10;不起球"></textarea></label>' +
    '<label>规格参数<textarea id="crSpecs" rows="2" placeholder="尺码/容量/功率等"></textarea></label>' +
    '<p id="crWarn" class="warnbox hidden"></p>' +
    '<h4>3 · 选择风格</h4><div class="style-pick" id="crStyles">' +
    Object.keys(STYLES).map(function (k) {
      return '<div class="style-card' + (k === creative.style ? ' active' : '') + '" data-style="' + k + '" tabindex="0" role="button" aria-pressed="' + (k === creative.style) + '" aria-label="风格 ' + STYLES[k].name + '" style="background:linear-gradient(135deg,' + STYLES[k].bg[0] + ',' + STYLES[k].bg[1] + ');color:' + STYLES[k].ink + '">' + STYLES[k].name + '</div>';
    }).join('') + '</div>' +
    '<div class="linkrow" style="margin-top:16px"><button class="btn primary" id="crGenerate">🎨 一键生成素材包</button>' +
    '<button class="btn" id="crDownloadAll" disabled>打包下载全部</button></div>' +
    '<p style="color:var(--muted);font-size:13px">平台规范：拼多多/淘宝 800×800（淘宝前五张入搜索展示）、京东 800×800 共 6 张且第 1 张白底图、抖音 900×1200 竖版；详情图宽 750px。文字克制、不遮挡产品主体。</p>' +
    '<div class="gallery" id="crGallery"></div></div>' +
    '<div class="card"><h3>✍️ 文案多版生成</h3>' +
    '<p style="color:var(--muted)">按上面的产品名、卖点、人群生成痛点/数字/场景/促销四版标题，点一条设为主图大标题。</p>' +
    '<div class="linkrow"><button class="btn" id="crCopyGen">生成四版文案</button></div><div id="crCopyOut"></div></div>' +
    '<div class="card"><h3>✂️ 智能抠图换背景</h3>' +
    '<p style="color:var(--muted)">对主图做本地色差抠图（白底/纯色背景效果最好，复杂背景有限），生成透明底 PNG 并换上场景背景，结果自动加入素材包。</p>' +
    '<div class="form-grid"><label>场景背景<select id="crBg">' +
    '<option value="gradient">清新渐变</option><option value="home">家居氛围</option>' +
    '<option value="festival">节日红</option><option value="premium">高级灰</option><option value="white">纯白</option></select></label>' +
    '<label>抠图容差 <span id="crTolVal">42</span><input type="range" id="crTol" min="10" max="90" value="42"></label></div>' +
    '<div class="linkrow"><button class="btn" id="crCutout">抠图并换背景</button></div><div id="crCutoutOut"></div></div>' +
    '<div class="card"><h3>生成记录（只存文字与参数）</h3><div id="crRecords"></div></div>';
  bindCreative();
  renderCreativeRecords();
  if (creative.images.length) renderThumbs();
  if (creative.results.length) { renderGallery(); syncDownloadBtn(); }
}
function syncDownloadBtn() {
  var b = $('#crDownloadAll');
  if (!b) return;
  b.disabled = !creative.results.length;
  b.textContent = creative.results.length ? '打包下载全部（' + creative.results.length + ' 张）' : '打包下载全部';
}
var previewUrls = [];
function renderGallery() {
  var g = $('#crGallery'); if (!g) return;
  previewUrls.forEach(function (u) { URL.revokeObjectURL(u); });
  previewUrls = [];
  g.innerHTML = creative.results.map(function (r, i) {
    return '<div class="gitem"><img data-preview="' + i + '" alt="' + esc(r.cap) + '">' +
      '<div class="cap">' + esc(r.cap) + '<br>' + r.canvas.width + '×' + r.canvas.height + '</div>' +
      '<button class="btn small" data-dl="' + i + '">下载 PNG</button></div>';
  }).join('');
  /* 用 Blob URL 预览，避免把 20 张大图转成 base64 塞进 DOM 造成卡顿/内存暴涨 */
  creative.results.forEach(function (r, i) {
    r.canvas.toBlob(function (blob) {
      if (!blob) return;
      var u = URL.createObjectURL(blob); previewUrls.push(u);
      var img = g.querySelector('[data-preview="' + i + '"]');
      if (img) img.src = u;
    }, 'image/png');
  });
  $all('[data-dl]', g).forEach(function (b) {
    b.onclick = function () {
      var r = creative.results[Number(b.dataset.dl)];
      r.canvas.toBlob(function (blob) { if (blob) downloadBlob(blob, r.file); }, 'image/png');
    };
  });
}
function renderCreativeRecords() {
  var el = $('#crRecords'); if (!el) return;
  el.innerHTML = state.creativeRecords.length ? state.creativeRecords.map(function (r, i) {
    return '<div class="saved-link"><span>' + esc(r.time) + ' · ' + (PF[r.platform] || '未知平台') + ' · ' + esc(r.name || '未命名') + ' · ' + (STYLES[r.style] ? STYLES[r.style].name : '默认风格') + '</span>' +
      '<span><button class="btn small" data-cr-restore="' + i + '">恢复填写</button> <button class="btn small" data-cr-del="' + i + '">删除</button></span></div>';
  }).join('') : '<p style="color:var(--muted)">暂无记录。</p>';
  $all('[data-cr-restore]').forEach(function (b) {
    b.onclick = function () {
      var r = state.creativeRecords[Number(b.dataset.crRestore)];
      if (!r) return;
      creative.style = STYLES[r.style] ? r.style : 'fresh';
      renderCreative(); /* 先重渲染再填值，否则填写会被重渲染冲掉 */
      $('#crPlatform').value = PF[r.platform] ? r.platform : 'pdd';
      $('#crName').value = r.name || ''; $('#crCategory').value = r.category || '';
      $('#crPrice').value = r.price || ''; $('#crEventPrice').value = r.eventPrice || '';
      $('#crAudience').value = r.audience || ''; $('#crPromo').value = r.promo || '';
      $('#crFeatures').value = r.features || ''; $('#crPoints').value = r.points || '';
      $('#crSpecs').value = r.specs || '';
      var cl = $('#crCompLink'); if (cl) cl.value = r.compLink || '';
      checkExtreme();
      window.scrollTo(0, 0);
      showToast('已恢复生成记录的填写内容（产品图需重新上传，图片不存本地）');
    };
  });
  $all('[data-cr-del]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('删除这条生成记录？')) return;
      state.creativeRecords.splice(Number(b.dataset.crDel), 1); saveState(); renderCreativeRecords();
    };
  });
}
function prefillCreative(p) {
  if (!p || !$('#crPlatform')) return;
  var sel = $('#crProduct'); if (sel) sel.value = p.id;
  $('#crPlatform').value = p.platform;
  $('#crName').value = p.breakdown.searchKeyword || p.name;
  $('#crCategory').value = p.category;
  $('#crPrice').value = p.priceHigh;
  $('#crEventPrice').value = p.priceLow;
  $('#crPoints').value = [p.breakdown.mainImageExample.split('「')[1] ? p.breakdown.mainImageExample.split('「')[1].split('」')[0] : p.name,
    p.suggestion].join('\n');
  $('#crSpecs').value = p.breakdown.skuText;
  checkExtreme();
}
function bindCreative() {
  var drop = $('#crDrop'), files = $('#crFiles');
  drop.onclick = function () { files.click(); };
  drop.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); files.click(); } };
  drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('drag'); };
  drop.ondragleave = function () { drop.classList.remove('drag'); };
  drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove('drag'); addCreativeFiles(e.dataTransfer.files); };
  files.onchange = function () { addCreativeFiles(files.files); files.value = ''; };
  $('#crRef').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return;
    loadImageFile(f, function (img) {
      creative.refColor = dominantColor(img);
      var an = analyzeRefImage(img);
      $('#crRefInfo').innerHTML = '参考图主色：<span style="display:inline-block;width:18px;height:18px;border-radius:4px;vertical-align:middle;background:' + creative.refColor + '"></span> ' + creative.refColor +
        '<br>风格分析：' + an.brightness + ' · ' + an.saturation + ' · ' + an.density + '<br>差异化建议：' + an.advice;
    });
  };
  $('#crProduct').onchange = function (e) { if (e.target.value) prefillCreative(byId(Number(e.target.value))); };
  $all('#crStyles .style-card').forEach(function (c) {
    function pickStyle() {
      creative.style = c.dataset.style;
      $all('#crStyles .style-card').forEach(function (x) {
        x.classList.toggle('active', x === c);
        x.setAttribute('aria-pressed', x === c ? 'true' : 'false');
      });
    }
    c.onclick = pickStyle;
    c.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickStyle(); } };
  });
  ['crName', 'crPoints', 'crFeatures', 'crPromo', 'crSpecs', 'crCategory', 'crAudience'].forEach(function (id) {
    $('#' + id).addEventListener('input', checkExtreme);
  });
  $('#crGenerate').onclick = generateCreative;
  $('#crCopyGen').onclick = renderCopyVariants;
  $('#crTol').addEventListener('input', function (e) { $('#crTolVal').textContent = e.target.value; });
  $('#crCutout').onclick = doCutout;
  $('#crDownloadAll').onclick = downloadAllCreative;
}
function checkExtreme() {
  var text = ['crName', 'crPoints', 'crFeatures', 'crPromo', 'crSpecs', 'crCategory', 'crAudience'].map(function (id) { var el = $('#' + id); return el ? el.value : ''; }).join(' ');
  var hit = EXTREME.filter(function (w) { return text.indexOf(w) >= 0; });
  var el = $('#crWarn');
  if (hit.length) { el.classList.remove('hidden'); el.textContent = '⚠ 合规提醒：文案含疑似极限词「' + hit.join('、') + '」，广告法禁用绝对化用语，建议改掉再上架。'; }
  else el.classList.add('hidden');
}
function loadImageFile(file, cb) {
  var url = URL.createObjectURL(file), img = new Image();
  img.onload = function () { cb(img, url); };
  img.onerror = function () { URL.revokeObjectURL(url); alert('图片无法解码：' + file.name + '（请用 JPG/PNG/WebP 等常见格式）'); };
  img.src = url;
}
function addCreativeFiles(fileList) {
  Array.prototype.slice.call(fileList).forEach(function (f) {
    if (!/^image\//.test(f.type)) { alert('跳过非图片文件：' + f.name); return; }
    if (f.size > 15 * 1024 * 1024) { alert('跳过过大的图片（>15MB，易卡顿）：' + f.name + '，请压缩后再上传。'); return; }
    if (creative.images.length >= 12) { alert('产品图最多保留 12 张，请先删除不用的。'); return; }
    loadImageFile(f, function (img, url) {
      creative.images.push({ img: img, url: url, name: f.name });
      renderThumbs();
    });
  });
}
function renderThumbs() {
  $('#crThumbs').innerHTML = creative.images.map(function (im, i) {
    return '<div class="thumb' + (i === creative.mainIdx ? ' main' : '') + '"><img src="' + im.url + '" alt="产品图 ' + (i + 1) + '" tabindex="0" role="button" aria-label="设为产品主图">' +
      '<button data-thumb-del="' + i + '" aria-label="删除这张产品图">✕</button><div class="tag">' + (i === creative.mainIdx ? '主产品图' : '点击设为主图') + '<br>' + im.img.naturalWidth + '×' + im.img.naturalHeight + '</div></div>';
  }).join('');
  $all('.thumb').forEach(function (t, i) {
    var im = t.querySelector('img');
    im.onclick = function () { creative.mainIdx = i; renderThumbs(); };
    im.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); creative.mainIdx = i; renderThumbs(); } };
  });
  $all('[data-thumb-del]').forEach(function (b) {
    b.onclick = function () {
      var gone = creative.images.splice(Number(b.dataset.thumbDel), 1)[0];
      if (gone) URL.revokeObjectURL(gone.url);
      if (creative.mainIdx >= creative.images.length) creative.mainIdx = 0;
      renderThumbs();
    };
  });
  if (creative.images.length) {
    var m = creative.images[creative.mainIdx].img;
    $('#crImgInfo').textContent = '主产品图 ' + m.naturalWidth + '×' + m.naturalHeight + '，主色调 ' + dominantColor(m) +
      (Math.min(m.naturalWidth, m.naturalHeight) < 800 ? '；⚠ 分辨率偏低，生成 800px 主图可能模糊，建议换高清图。' : '；清晰度可用。');
  } else $('#crImgInfo').textContent = '';
}
function dominantColor(img) {
  var c = document.createElement('canvas'); c.width = c.height = 24;
  var x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
  var data = x.getImageData(0, 0, 24, 24).data, r = 0, g = 0, b = 0, n = 0;
  for (var i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
  return 'rgb(' + Math.round(r / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n) + ')';
}
/* Canvas 绘制工具 */
function makeCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function drawBg(x, w, h, style) {
  var g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, style.bg[0]); g.addColorStop(1, style.bg[1]);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
}
function drawCover(x, img, dx, dy, dw, dh) {
  var s = Math.max(dw / img.naturalWidth, dh / img.naturalHeight);
  var sw = dw / s, sh = dh / s;
  x.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, dx, dy, dw, dh);
}
function roundRect(x, a, b, w, h, r) {
  x.beginPath();
  x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
  x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
function wrapText(x, text, cx, y, maxW, lineH, maxLines) {
  var chars = String(text || '').split(''), line = '', lines = [];
  chars.forEach(function (ch) {
    if (x.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; } else line += ch;
  });
  if (line) lines.push(line);
  lines.slice(0, maxLines || 3).forEach(function (l, i) { x.fillText(l, cx, y + i * lineH); });
  return Math.min(lines.length, maxLines || 3) * lineH;
}
function creativeInputs() {
  return {
    platform: $('#crPlatform').value, name: $('#crName').value.trim(), category: $('#crCategory').value.trim(),
    price: $('#crPrice').value, eventPrice: $('#crEventPrice').value, audience: $('#crAudience').value.trim(),
    promo: $('#crPromo').value.trim(), features: $('#crFeatures').value.trim(),
    points: $('#crPoints').value, specs: $('#crSpecs').value.trim(),
    pointList: $('#crPoints').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
    style: creative.style
  };
}
function drawMainImage(w, h, style, img, inp, variant) {
  var c = makeCanvas(w, h), x = c.getContext('2d');
  var accent = creative.refColor || style.accent;
  if (variant === 'white') { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); drawCover(x, img, w * 0.06, h * 0.06, w * 0.88, h * 0.88); return c; }
  drawBg(x, w, h, style);
  var headH = h * 0.20;
  x.textAlign = 'center'; x.fillStyle = style.ink;
  x.font = '800 ' + Math.round(w * 0.072) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
  var title = variant === 'price' ? (inp.promo || inp.pointList[0] || inp.name) :
              variant === 'scene' ? (inp.audience ? inp.audience + '必备' : inp.pointList[0] || inp.name) :
              variant === 'compare' ? (inp.pointList[1] || inp.pointList[0] || inp.name) :
              (inp.pointList[0] || inp.name || '核心卖点');
  wrapText(x, title, w / 2, headH * 0.52, w * 0.88, w * 0.085, 2);
  if (inp.name && title !== inp.name) {
    x.font = '500 ' + Math.round(w * 0.034) + 'px sans-serif'; x.globalAlpha = 0.85;
    x.fillText(inp.name, w / 2, headH * 0.92); x.globalAlpha = 1;
  }
  x.save(); roundRect(x, w * 0.05, headH, w * 0.90, h - headH - h * 0.13, 28); x.clip();
  drawCover(x, img, w * 0.05, headH, w * 0.90, h - headH - h * 0.13); x.restore();
  /* 价格角标 */
  var priceText = inp.eventPrice ? '¥' + inp.eventPrice + ' 起' : (inp.price ? '¥' + inp.price : '');
  if (priceText) {
    x.font = '800 ' + Math.round(w * 0.052) + 'px sans-serif';
    var tw = x.measureText(priceText).width + w * 0.07;
    x.fillStyle = accent; roundRect(x, w * 0.05, h - h * 0.115, tw, h * 0.085, h * 0.042); x.fill();
    x.fillStyle = '#fff'; x.textAlign = 'center';
    x.fillText(priceText, w * 0.05 + tw / 2, h - h * 0.115 + h * 0.06);
  }
  if (inp.promo && variant !== 'price') {
    x.font = '600 ' + Math.round(w * 0.033) + 'px sans-serif'; x.fillStyle = style.ink; x.textAlign = 'right';
    x.fillText(inp.promo, w * 0.95, h - h * 0.045);
  }
  return c;
}
function drawTextCard(w, h, style, title, lines, img) {
  var c = makeCanvas(w, h), x = c.getContext('2d');
  drawBg(x, w, h, style);
  x.textAlign = 'center'; x.fillStyle = style.ink;
  x.font = '800 ' + Math.round(w * 0.06) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
  wrapText(x, title, w / 2, h * 0.11, w * 0.88, w * 0.075, 2);
  var top = h * 0.17;
  if (img) {
    x.save(); roundRect(x, w * 0.08, top, w * 0.84, h * 0.46, 24); x.clip();
    drawCover(x, img, w * 0.08, top, w * 0.84, h * 0.46); x.restore();
    top += h * 0.52;
  }
  x.textAlign = 'left'; x.font = '500 ' + Math.round(w * 0.038) + 'px sans-serif';
  var y = top + h * 0.03;
  lines.slice(0, 6).forEach(function (l) {
    x.fillStyle = creative.refColor || style.accent;
    x.beginPath(); x.arc(w * 0.11, y - w * 0.013, w * 0.011, 0, 7); x.fill();
    x.fillStyle = style.ink;
    y += wrapText(x, l, w * 0.15 + x.measureText(l).width / 2 > w * 0.95 ? w / 2 : w * 0.15 + Math.min(x.measureText(l).width, w * 0.78) / 2, y, w * 0.78, w * 0.055, 2) + h * 0.018;
  });
  return c;
}
function drawDetailCrop(w, h, style, img, label, fx, fy) {
  var c = makeCanvas(w, h), x = c.getContext('2d');
  var sw = img.naturalWidth * 0.45, sh = img.naturalHeight * 0.45;
  var sx = Math.max(0, Math.min(img.naturalWidth - sw, img.naturalWidth * fx - sw / 2));
  var sy = Math.max(0, Math.min(img.naturalHeight - sh, img.naturalHeight * fy - sh / 2));
  x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h * 0.84);
  x.fillStyle = style.ink; x.fillRect(0, h * 0.84, w, h * 0.16);
  x.fillStyle = style.bg[0]; x.textAlign = 'center';
  x.font = '700 ' + Math.round(w * 0.045) + 'px sans-serif';
  wrapText(x, label, w / 2, h * 0.925, w * 0.9, w * 0.055, 2);
  return c;
}
function generateCreative() {
  if (!creative.images.length) { alert('先上传至少一张产品图'); return; }
  var inp = creativeInputs(), style = STYLES[inp.style] || STYLES.fresh;
  var compLink = ($('#crCompLink') || {}).value ? $('#crCompLink').value.trim() : '';
  if (compLink && !safeUrl(compLink)) { alert('竞品参考链接格式不对：请填 http:// 或 https:// 开头的完整链接，或清空该栏。'); return; }
  if (num(inp.eventPrice) > 0 && num(inp.price) > 0 && num(inp.eventPrice) > num(inp.price)) {
    if (!confirm('活动价高于售价，价格角标会显得不划算。确定继续生成？')) return;
  }
  if (!inp.name && !inp.pointList.length) showToast('提示：产品名和卖点都是空的，生成图只有图片没有文案，建议先填写。');
  var size = PF_SIZE[inp.platform], W = size[0], H = size[1], mainCount = size[2];
  var mainImg = creative.images[creative.mainIdx].img;
  var altImg = creative.images[(creative.mainIdx + 1) % creative.images.length].img;
  var pts = inp.pointList.length ? inp.pointList : [inp.name || '核心卖点'];
  var results = [];
  function add(canvas, cap, file) { results.push({ canvas: canvas, cap: cap, file: file }); }
  var idx = 1;
  if (inp.platform === 'jd') add(drawMainImage(W, H, style, mainImg, inp, 'white'), '主图1 · 白底图（京东首图）', '主图1-白底图.png'), idx++;
  add(drawMainImage(W, H, style, mainImg, inp, 'sell'), '主图' + idx + ' · 首图核心卖点', '主图' + idx + '-首图.png'); idx++;
  add(drawMainImage(W, H, style, altImg, inp, 'scene'), '主图' + idx + ' · 场景图', '主图' + idx + '-场景图.png'); idx++;
  add(drawTextCard(W, H, style, pts[1] || pts[0], pts, mainImg), '主图' + idx + ' · 卖点图', '主图' + idx + '-卖点图.png'); idx++;
  add(drawTextCard(W, H, style, '规格参数', (inp.specs || inp.features || '下单前请核对规格').split('\n'), null), '主图' + idx + ' · 规格参数图', '主图' + idx + '-规格图.png'); idx++;
  if (idx <= mainCount) add(drawTextCard(W, H, style, '售后保障', ['7天无理由退换（以平台规则为准）', '运费险可选', '发货时效以商品页承诺为准', inp.promo || '活动价以结算页为准'], null), '主图' + idx + ' · 售后承诺图', '主图' + idx + '-售后图.png');
  ['sell', 'scene', 'price', 'compare'].forEach(function (v, i) {
    add(drawMainImage(W, H, style, mainImg, inp, v), '首图测图变体 ' + 'ABCD'[i], '首图变体' + 'ABCD'[i] + '.png');
  });
  [[0.5, 0.3], [0.3, 0.65], [0.7, 0.65]].forEach(function (pos, i) {
    add(drawDetailCrop(W, H, style, mainImg, pts[i] || pts[0], pos[0], pos[1]), '细节图' + (i + 1) + ' · 局部放大', '细节图' + (i + 1) + '.png');
  });
  var screens = [
    ['第1屏 · 首屏', [pts[0], inp.promo || '', inp.eventPrice ? '活动价 ¥' + inp.eventPrice : ''].filter(Boolean), mainImg],
    ['第2屏 · 痛点场景', [inp.audience ? inp.audience + '的日常困扰' : '你是不是也遇到这些问题', pts[0] + '，一次解决'], altImg],
    ['第3屏 · 核心卖点', pts, mainImg],
    ['第4屏 · 产品特点', (inp.features || pts.join('\n')).split('\n'), altImg],
    ['第5屏 · 规格参数', (inp.specs || '规格以商品页为准').split('\n'), null],
    ['第6屏 · 怎么选', ['按人群/尺码对照表选择', '不确定先咨询客服', pts[1] || pts[0]], mainImg],
    ['第7屏 · 售后保障', ['7天无理由退换（以平台规则为准）', '质量问题包退换', '发货与物流以承诺时效为准'], null],
    ['第8屏 · 下单引导', [inp.eventPrice ? '活动价 ¥' + inp.eventPrice + '，先到先得' : '点击下单', inp.promo || '库存有限，售完恢复日常价'], mainImg]
  ];
  var screenCanvases = screens.map(function (s, i) {
    var c = drawTextCard(750, 1000, style, s[0].split(' · ')[1] || s[0], s[1], s[2]);
    add(c, '详情' + s[0] + '（750px）', '详情屏' + (i + 1) + '.png');
    return c;
  });
  var longC = makeCanvas(750, 1000 * screenCanvases.length), lx = longC.getContext('2d');
  screenCanvases.forEach(function (c, i) { lx.drawImage(c, 0, i * 1000); });
  add(longC, '详情长图（8屏拼接）', '详情长图.png');
  add(drawMainImage(1080, 1920, style, mainImg, inp, 'sell'), '主图视频封面 9:16（抖音）', '视频封面-1080x1920.png');

  creative.results = results;
  renderGallery();
  syncDownloadBtn();
  state.creativeRecords.unshift({
    time: new Date().toLocaleString('zh-CN'), platform: inp.platform, name: inp.name, category: inp.category,
    price: inp.price, eventPrice: inp.eventPrice, audience: inp.audience, promo: inp.promo,
    features: inp.features, points: inp.points, specs: inp.specs, style: inp.style, compLink: compLink
  });
  state.creativeRecords = state.creativeRecords.slice(0, 20);
  saveState(); renderCreativeRecords();
  $('#crGallery').scrollIntoView({ behavior: 'smooth' });
}
function downloadAllCreative() {
  if (!creative.results.length) return;
  if (window.JSZip) {
    var zip = new JSZip(), done = 0;
    creative.results.forEach(function (r) {
      r.canvas.toBlob(function (blob) {
        if (blob) zip.file(r.file, blob);
        if (++done === creative.results.length) zip.generateAsync({ type: 'blob' }).then(function (b) { downloadBlob(b, '电商素材包.zip'); });
      }, 'image/png');
    });
  } else {
    creative.results.forEach(function (r, i) {
      setTimeout(function () { r.canvas.toBlob(function (blob) { downloadBlob(blob, r.file); }, 'image/png'); }, i * 350);
    });
    alert('未加载到 JSZip（可能离线），将逐张下载。');
  }
}


/* ============================================================
 * 智能化升级：智能选品评分 / 智能推荐 / 智能助手 / 预警中心 / 素材增强
 * 评分公式（0-100）：热度25 + 贡献毛利25 + 退货风险(反向)20
 *                   + 价格带适配10 + 季节窗口10 + 货源难度(反向)10
 * ============================================================ */
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function smartScore(p) {
  var pr = productProfit(p);
  var heat = p.heatLevel === 'strong' ? 25 : (p.heatLevel === 'high' ? 18 : 11);
  var margin = clamp(pr.marginPct, 0, 50) / 50 * 25;
  var retMid = (num(p.returnLow) + num(p.returnHigh)) / 2;
  var ret = clamp(1 - retMid / 80, 0, 1) * 20;
  var midPrice = (p.priceLow + p.priceHigh) / 2;
  var price = (midPrice >= 30 && midPrice <= 300) ? 10 : (midPrice <= 1000 ? 8 : (midPrice < 30 ? 6 : 4));
  var now = new Date(), md = (now.getMonth() + 1) * 100 + now.getDate();
  var text = p.name + p.category;
  var season = 6, seasonNote = '常规品类，无明显季节窗口';
  if (/圣诞|平安果/.test(text)) {
    if (md >= 901 && md <= 1218) { season = 9; seasonNote = '圣诞窗口内，12月18日前完成发货承诺'; }
    else if (md > 1218 && md <= 1225) { season = 4; seasonNote = '圣诞临近，只卖现货，文案转新年'; }
    else if (md > 1225) { season = 1; seasonNote = '圣诞已过，季节窗口关闭，转新年/年货文案'; }
    else { season = 3; seasonNote = '圣诞窗口未到（9月后蓄水），现在备货为时尚早'; }
  } else if (/年货|坚果|礼盒|特产/.test(text)) {
    if (md >= 1201 || md <= 131) { season = 9; seasonNote = '年货节蓄水/放量窗口'; }
    else if (md >= 1001) { season = 7; seasonNote = '年货节临近，可提前谈货源蓄水'; }
    else { season = 5; seasonNote = '非年货窗口，礼盒装靠日常送礼需求'; }
  } else if (/羽绒|保暖|取暖|暖|雪地|冲锋|抓绒|防寒/.test(text)) {
    season = (md >= 1101 || md <= 228) ? 9 : 4; seasonNote = season === 9 ? '冬季保暖刚需窗口' : '非冬季，保暖品需求低谷，清仓为主';
  } else if (/国补|手机|家电|电视|冰箱|空调|洗衣/.test(text)) {
    if (md >= 1001) { season = 9; seasonNote = '国补12月31日截止，额度先到先得'; }
    else { season = 6; seasonNote = '国补政策以当年公告为准，核资格再定价'; }
  }
  var sourcing = 9, sourcingNote = '1688可找同款，注意比价验厂';
  if (/迪卡侬|波司登|鸭鸭|坦博尔|德施曼|旗舰|品牌|iPhone|华为|小米|大疆/.test(text)) { sourcing = 4; sourcingNote = '品牌品：须走授权/经销渠道，货源难度高'; }
  else if (/生鲜|柑橘|水果|鲜|食品/.test(text)) { sourcing = 5; sourcingNote = '生鲜食品：保质期/冷链/坏果损耗要算清'; }
  else if (midPrice > 1000) { sourcing = 6; sourcingNote = '大件/高客单：压货资金与售后成本高'; }
  var dims = [
    { k: '热度信号', v: heat, max: 25 }, { k: '贡献毛利', v: margin, max: 25 },
    { k: '退货风险低', v: ret, max: 20 }, { k: '价格带适配', v: price, max: 10 },
    { k: '季节窗口', v: season, max: 10 }, { k: '货源易得', v: sourcing, max: 10 }
  ];
  var total = Math.round(clamp(dims.reduce(function (a, d) { return a + d.v; }, 0), 0, 100));
  var reasons = [], risks = [];
  if (heat >= 18) reasons.push(HEAT[p.heatLevel] + '：' + String(p.heatSignal || '').slice(0, 42) + '…');
  if (pr.marginPct >= 35) reasons.push('贡献毛利率 ' + pr.marginPct.toFixed(1) + '% 健康，保本ROI ' + (pr.breakevenRoi ? pr.breakevenRoi.toFixed(2) : '—'));
  if (retMid <= 15) reasons.push('退货率估算仅 ' + p.returnText + '，损耗低');
  if (season >= 9) reasons.push(seasonNote);
  if (pr.marginPct < 20) risks.push('贡献毛利率仅 ' + pr.marginPct.toFixed(1) + '%（危险区），先压成本或提价再投');
  if (retMid >= 35) risks.push('退货率估算 ' + p.returnText + ' 偏高，利润测算务必摊退货损耗');
  if (sourcing <= 5) risks.push(sourcingNote);
  if (season <= 4) risks.push(seasonNote);
  var next = pr.marginPct < 20 ? '先询价压成本，毛利率过20%再上架' :
    (sourcing <= 4 ? '先确认品牌授权渠道，再谈价格' :
    (judgeTest(p).verdict === 'scale' ? '测款已达标，按每日+20%~30%放量' : '询价3家→打样→按执行清单上架测款'));
  return { total: total, dims: dims, reasons: reasons, risks: risks, next: next, seasonNote: seasonNote, sourcingNote: sourcingNote };
}
function estFirstOrder(p) { return Math.round(Math.max(0, num(profitInputs(p).purchaseCost)) * 50); }

/* ---------- 智能推荐 ---------- */
var smartFilter = { platform: '', budget: 0 };
function renderSmart() {
  var list = D.products.filter(function (p) {
    if (smartFilter.platform && p.platform !== smartFilter.platform) return false;
    if (smartFilter.budget && estFirstOrder(p) > smartFilter.budget) return false;
    return true;
  }).map(function (p) { return { p: p, s: smartScore(p) }; })
    .sort(function (a, b) { return b.s.total - a.s.total; }).slice(0, 10);
  $('#tab-smart').innerHTML =
    '<div class="card"><h3>🧠 本周智能推荐 TOP10</h3>' +
    '<p style="color:var(--muted)">综合分 = 热度25 + 贡献毛利25 + 退货风险低20 + 价格带适配10 + 季节窗口10 + 货源易得10。分数随你填入的真实成本、当前日期动态变化。</p>' +
    '<div class="filter-grid"><select id="smPlatform"><option value="">全部平台</option>' +
    Object.keys(PF).map(function (k) { return '<option value="' + k + '"' + (smartFilter.platform === k ? ' selected' : '') + '>' + PF[k] + '</option>'; }).join('') + '</select>' +
    '<select id="smBudget"><option value="0">不限预算</option>' +
    [3000, 5000, 10000, 30000].map(function (b) { return '<option value="' + b + '"' + (smartFilter.budget === b ? ' selected' : '') + '>首单预算 ≤ ¥' + b.toLocaleString() + '（按50件估算）</option>'; }).join('') +
    '</select><button class="btn primary" id="shareWeekBtn">🖼 生成本周分享图</button>' +
    '<button class="btn" id="reportTopBtn2">📄 导出 TOP10 报告</button></div>' +
    '<p style="color:var(--muted);font-size:13px;margin:8px 0 0">分享图含本周 TOP10 与活动节点（1080×1350），可发微信/朋友圈。</p></div>' +
    (list.length ? '<div class="rec-grid">' + list.map(function (it, i) {
      var p = it.p, s = it.s, pr = productProfit(p);
      var color = s.total >= 75 ? '#16a34a' : (s.total >= 60 ? '#d97706' : '#dc2626');
      return '<article class="rec-card" data-rec="' + p.id + '" tabindex="0" role="button" aria-label="查看推荐单品：' + esc(p.name) + '"><div class="rec-top"><div>' +
        '<div style="color:var(--muted);font-size:12px">推荐 #' + (i + 1) + ' · ' + PF[p.platform] + ' TOP' + p.rank + '</div>' +
        '<h3 style="margin:4px 0">' + esc(p.name) + '</h3>' +
        '<div class="badges"><span class="badge">¥' + esc(p.priceText) + '</span><span class="badge ' + pr.health + '">毛利 ' + pr.marginPct.toFixed(1) + '%</span>' +
        '<span class="badge risk-' + p.returnRisk + '">退货 ' + esc(p.returnText) + '</span><span class="badge">首单约 ' + money(estFirstOrder(p)) + '</span></div></div>' +
        '<div class="score-ring" style="background:' + color + '">' + s.total + '<small>智能分</small></div></div>' +
        '<div class="score-bar"><i style="width:' + s.total + '%"></i></div>' +
        s.dims.map(function (d) { return '<div class="dim-row"><span>' + d.k + '</span><span>' + d.v.toFixed(1) + ' / ' + d.max + '</span></div>'; }).join('') +
        (s.reasons.length ? '<p style="margin:9px 0 4px"><b>推荐理由：</b>' + esc(s.reasons.join('；')) + '</p>' : '') +
        (s.risks.length ? '<p style="margin:4px 0;color:#991b1b"><b>主要风险：</b>' + esc(s.risks.join('；')) + '</p>' : '') +
        '<p style="margin:4px 0"><b>下一步：</b>' + esc(s.next) + '</p></article>';
    }).join('') + '</div>' : '<div class="card"><b>这个筛选下没有推荐。</b><p style="color:var(--muted)">预算太低或平台无匹配品，放宽预算或切换全部平台再看。</p></div>') +
    '<p class="caliber">智能分是基于公开信号与估算口径的决策参考，不是销量预测；填入真实拿货价后分数更准。</p>';
  $('#smPlatform').onchange = function (e) { smartFilter.platform = e.target.value; renderSmart(); };
  var sw = $('#shareWeekBtn'); if (sw) sw.onclick = generateShareImage;
  var rp = $('#reportTopBtn2'); if (rp) rp.onclick = function () { openReport('top10'); };
  $('#smBudget').onchange = function (e) { smartFilter.budget = Number(e.target.value); renderSmart(); };
  $all('[data-rec]').forEach(function (c) {
    c.onclick = function () { openDetail(Number(c.dataset.rec)); };
    c.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); } };
  });
}

/* ---------- 智能助手（规则引擎，引用工作台真实数据） ---------- */
var chatLog = [];
function miniCard(p) {
  var s = smartScore(p), pr = productProfit(p);
  return '<span class="mini" data-mini="' + p.id + '"><b>' + esc(p.name) + '</b>（' + PF[p.platform] + '）<br>🧠 ' + s.total + ' 分 · ¥' + esc(p.priceText) +
    ' · 毛利 ' + pr.marginPct.toFixed(1) + '% · 退货 ' + esc(p.returnText) + ' · 首单约 ' + money(estFirstOrder(p)) + '</span>';
}
function topBy(fn, n, filter) {
  return D.products.filter(filter || function () { return true; })
    .sort(function (a, b) { return fn(b) - fn(a); }).slice(0, n || 3);
}
function assistantAnswer(q) {
  var extra = assistantExtra(q);
  if (extra) return extra;
  var text = q.trim();
  var pfKey = /拼多多/.test(text) ? 'pdd' : (/京东/.test(text) ? 'jd' : (/抖音/.test(text) ? 'dy' : (/淘宝|天猫/.test(text) ? 'tb' : '')));
  var budgetM = text.match(/预算\s*([0-9]+(?:\.[0-9]+)?)\s*(万|千|k|K)?/) ||
    text.match(/([0-9]+(?:\.[0-9]+)?)\s*(万|千|k|K)?\s*(?:元)?预算/);
  var budget = budgetM ? parseFloat(budgetM[1]) * (budgetM[2] === '万' ? 10000 : (budgetM[2] ? 1000 : 1)) : 0;
  /* 单品能不能投：按品名/搜索词匹配 */
  var hit = D.products.filter(function (p) {
    var kw = p.breakdown.searchKeyword || '';
    return (kw && text.indexOf(kw) >= 0) || text.indexOf(p.name.slice(0, 4)) >= 0;
  }).sort(function (a, b) { return smartScore(b).total - smartScore(a).total; })[0];
  if (hit && /能不能|能投|可以做|值得|怎么样|如何/.test(text)) {
    var s = smartScore(hit), pr = productProfit(hit), v = judgeTest(hit);
    var verdict = s.total >= 75 ? '✅ 值得做' : (s.total >= 60 ? '🟡 可以小步测' : '🔴 不建议优先做');
    return { text: verdict + '：「' + hit.name + '」智能分 ' + s.total + '（' + PF[hit.platform] + ' TOP' + hit.rank + '）\n' +
      '毛利率 ' + pr.marginPct.toFixed(1) + '%，保本ROI ' + (pr.breakevenRoi ? pr.breakevenRoi.toFixed(2) : '无法保本') +
      '，退货估算 ' + hit.returnText + '，测款状态：' + VERDICT[v.verdict] + '。\n' +
      (s.reasons.length ? '理由：' + s.reasons.join('；') + '\n' : '') +
      (s.risks.length ? '风险：' + s.risks.join('；') + '\n' : '') +
      '下一步：' + s.next + '。点下面卡片看完整拆解。', cards: [hit] };
  }
  if (/圣诞/.test(text)) {
    var now = new Date(), md = (now.getMonth() + 1) * 100 + now.getDate();
    var list = topBy(function (p) { return smartScore(p).total; }, 3, function (p) { return /圣诞|平安果|礼盒/.test(p.name + p.category); });
    var advice = md <= 1218 ? '还能做：12月18日前完成发货承诺，圣诞品抓紧上架蓄水。' :
      (md <= 1225 ? '谨慎做：圣诞临近，只卖现货、承诺时效，文案同步转新年/年货。' : '圣诞窗口已过：转做年货礼盒和新年礼赠。');
    return { text: '🎄 ' + advice + '\n相关高分品：', cards: list };
  }
  if (/退货/.test(text)) {
    var low = topBy(function (p) { return -(p.returnLow + p.returnHigh); }, 5, function (p) { return !pfKey || p.platform === pfKey; });
    return { text: '退货率估算最低的品（品类参考口径）：', cards: low };
  }
  if (/毛利|利润|赚钱/.test(text)) {
    var hi = topBy(function (p) { return productProfit(p).marginPct; }, 5, function (p) { return !pfKey || p.platform === pfKey; });
    return { text: '贡献毛利率最高的品（已摊退货损耗，填真实成本后更准）：', cards: hi };
  }
  if (budget || pfKey || /选什么|推荐|做什么品|选品/.test(text)) {
    var rec = topBy(function (p) { return smartScore(p).total; }, 5, function (p) {
      if (pfKey && p.platform !== pfKey) return false;
      if (budget && estFirstOrder(p) > budget) return false;
      return true;
    });
    if (!rec.length) return { text: '这个预算/平台组合下没有匹配的品，试着放宽预算，或去掉平台限制。', cards: [] };
    return { text: (budget ? '预算 ¥' + budget.toLocaleString() + '（首单50件估算）' : '') + (pfKey ? '在' + PF[pfKey] : '') +
      '最值得做的品（按智能分）：\n建议先挑第1个询价打样，毛利率过20%再上架测款。', cards: rec };
  }
  if (/双12|双十二|活动|节点|年货|国补/.test(text)) {
    return { text: '近期关键节点：\n' + alertEvents().map(function (e) {
      return '· ' + e.dateText + ' ' + e.title + '（' + (e.days >= 0 ? '还有 ' + e.days + ' 天' : '已过 ' + (-e.days) + ' 天') + '）';
    }).join('\n') + '\n详情看「预警」标签页。', cards: [] };
  }
  if (/测款|放量|止损/.test(text)) {
    var tested = D.products.filter(function (p) { return judgeTest(p).verdict !== 'untested'; });
    if (!tested.length) return { text: '还没有录入测款数据的品。先选一个智能分高的品上架测款，跑够500展现后在单品详情里录入第一轮数据，我再帮你判断放量还是止损。', cards: topBy(function (p) { return smartScore(p).total; }, 3) };
    return { text: '已测款品的判断：\n' + tested.map(function (p) {
      return '· ' + p.name + '：' + VERDICT[judgeTest(p).verdict] + '——' + judgeTest(p).actions[0];
    }).join('\n'), cards: tested.slice(0, 3) };
  }
  return { text: '我可以帮你：\n· 「预算5000做抖音选什么」——按预算+平台推荐\n· 「退货率低的品」「毛利最高的品」\n· 「抓绒衣能不能投」——报品名给结论\n· 「选品池先推进哪个」——排推进顺序\n· 「这个月赚了多少」——读台账算净利润\n· 「今天做什么」「活动倒计时」\n· 「圣诞品还能做吗」「测款怎么样」\n先给你本周智能分最高的3个品：',
    cards: topBy(function (p) { return smartScore(p).total; }, 3) };
}
function renderAssistant() {
  if (!chatLog.length) chatLog.push({ role: 'bot', text: '你好，我是工作台智能助手。问我选品、预算、退货、毛利、活动节点，或者报个品名问我能不能投。', cards: [] });
  $('#tab-assistant').innerHTML =
    '<div class="card"><h3>💬 智能决策助手</h3>' +
    '<p style="color:var(--muted)">基于工作台80个单品的真实数据与你的利润/测款记录作答（本地规则引擎，不联网）。</p>' +
    '<div class="preset-row">' +
    ['预算5000做抖音选什么', '退货率低的品', '毛利最高的品', '选品池先推进哪个', '这个月赚了多少', '今天做什么', '活动倒计时', '圣诞品还能做吗'].map(function (q) {
      return '<button class="chip" data-preset="' + q + '">' + q + '</button>';
    }).join('') + '</div>' +
    '<div class="chat-box" id="chatBox"></div>' +
    '<div class="ask-row"><input id="askInput" type="text" aria-label="向智能助手提问" placeholder="输入问题，如：预算1万做拼多多选什么 / 羽绒服能不能投">' +
    '<button class="btn primary" id="askBtn">发送</button></div></div>';
  drawChat();
  $all('[data-preset]').forEach(function (b) { b.onclick = function () { askAssistant(b.dataset.preset); }; });
  $('#askBtn').onclick = function () { var v = $('#askInput').value; if (v.trim()) { $('#askInput').value = ''; askAssistant(v); } };
  $('#askInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#askBtn').click(); });
}
function drawChat() {
  var box = $('#chatBox'); if (!box) return;
  box.innerHTML = chatLog.map(function (m) {
    return '<div class="msg ' + m.role + '">' + esc(m.text) + (m.cards || []).map(miniCard).join('') + '</div>';
  }).join('');
  box.scrollTop = box.scrollHeight;
  $all('[data-mini]').forEach(function (c) { c.onclick = function () { openDetail(Number(c.dataset.mini)); }; });
}
function askAssistant(q) {
  chatLog.push({ role: 'user', text: q, cards: [] });
  if (chatLog.length > 60) chatLog = chatLog.slice(-60);
  var a = assistantAnswer(q);
  chatLog.push({ role: 'bot', text: a.text, cards: a.cards });
  drawChat();
}

/* ---------- 预警中心 ---------- */
function alertEvents() {
  var y = new Date().getFullYear();
  var defs = [
    { m: 12, d: 14, title: '双12收官', detail: '淘宝/天猫双12至12月14日23:59，京东至12月13日；收官后转年货蓄水，别再按大促价备货。' },
    { m: 12, d: 18, title: '圣诞发货承诺截止', detail: '圣诞品12月18日前完成发货承诺，之后只卖现货并转新年文案。' },
    { m: 12, d: 20, title: '圣诞品只卖现货', detail: '12月20日后圣诞专属品停止备货，清仓或转新年礼赠。' },
    { m: 12, d: 21, title: '年货节预热', detail: '坚果/特产礼盒、家庭消耗囤货装开始蓄水，腊月两周是高峰。' },
    { m: 12, d: 25, title: '圣诞节', detail: '圣诞需求当日见顶后快速回落。' },
    { m: 12, d: 31, title: '国补截止', detail: '国家补贴12月31日截止、额度先到先得；国补品提前核资格与到手价。' },
    { m: 1, d: 1, title: '元旦', detail: '跨年礼赠与年货节衔接，礼盒装放量。', nextYear: true }
  ];
  var today = new Date(); today.setHours(0, 0, 0, 0);
  return defs.map(function (e) {
    var dt = new Date(y, e.m - 1, e.d);
    var days = Math.round((dt - today) / 86400000);
    if (days < -45) { /* 已过很久的节点滚动到下一年，避免年初还显示去年12月节点 */
      dt = new Date(y + 1, e.m - 1, e.d);
      days = Math.round((dt - today) / 86400000);
    }
    return { title: e.title, detail: e.detail, days: days, dateText: (e.m) + '月' + e.d + '日' };
  }).sort(function (a, b) {
    var ka = a.days < 0 ? 10000 - a.days : a.days, kb = b.days < 0 ? 10000 - b.days : b.days;
    return ka - kb;
  });
}
function collectAlerts() {
  var items = [];
  alertEvents().forEach(function (e) {
    if (e.days >= 0 && e.days <= 21) items.push({ level: e.days <= 3 ? 'urgent' : 'soon', ico: '📅',
      title: e.title + '（' + e.dateText + '）', detail: e.detail, days: e.days });
  });
  D.products.forEach(function (p) {
    var followed = state.favorites[p.id] || (state.follow[p.id] && state.follow[p.id] !== 'none' && state.follow[p.id] !== 'dropped');
    if (followed && productProfit(p).marginPct < 20) items.push({ level: 'urgent', ico: '💸', pid: p.id,
      title: '利润预警：' + p.name, detail: '贡献毛利率仅 ' + productProfit(p).marginPct.toFixed(1) + '%，低于20%经验线。压成本/提价/修正退货率后再投。', days: null });
    var ex = execState(p);
    if (ex.startDate && ex.doneCount > 0 && !testRounds(p).length) {
      var started = new Date(ex.startDate + 'T00:00:00');
      var d = Math.floor((Date.now() - started.getTime()) / 86400000);
      if (d > 14) items.push({ level: 'soon', ico: '🧪', pid: p.id,
        title: '测款提醒：' + p.name, detail: '已执行 ' + d + ' 天还没录测款数据。跑够500展现就录入第一轮，判断放量还是止损。', days: null });
    }
  });
  var upd = D.updatedAt ? new Date(D.updatedAt) : null;
  if (upd && isFinite(upd.getTime())) {
    var weeks = Math.max(0, Math.floor((Date.now() - upd.getTime()) / (7 * 86400000)));
    items.push({ level: weeks >= 1 ? 'soon' : 'ok', ico: '🗂',
      title: '数据新鲜度：' + D.weekLabel,
      detail: weeks >= 1 ? '数据已是 ' + weeks + ' 周前的快照，联系 Muse 更新本周数据文件后重新部署。' : '数据为本周快照，可放心参考。', days: null });
  }
  return items;
}
function updateAlertBadge() {
  var n = collectAlerts().filter(function (a) { return a.level === 'urgent'; }).length;
  var el = $('#alertBadge'); if (!el) return;
  el.textContent = n; el.classList.toggle('hidden', !n);
}
function renderAlerts() {
  var items = collectAlerts();
  $('#tab-alerts').innerHTML =
    '<div class="card"><h3>🔔 预警中心</h3><p style="color:var(--muted)">活动节点按今天（' +
    new Date().toLocaleDateString('zh-CN') + '）动态倒计时；利润与测款预警来自你的收藏/跟进与执行记录。</p>' +
    (items.length ? items.map(function (a) {
      return '<div class="alert-item"><div class="ico">' + a.ico + '</div><div><b>' + esc(a.title) + '</b>' +
        '<div style="color:var(--muted)">' + esc(a.detail) + '</div>' +
        (a.pid ? '<button class="btn small" data-alert-pid="' + a.pid + '">查看单品</button>' : '') + '</div>' +
        (a.days !== null ? '<div class="days ' + a.level + '">' + (a.days === 0 ? '就是今天' : '还有 ' + a.days + ' 天') + '</div>' : '') + '</div>';
    }).join('') : '<p>暂无预警，一切正常。</p>') + '</div>' +
    '<div class="card"><h3>📅 全部活动节点</h3>' + alertEvents().map(function (e) {
      return '<div class="alert-item"><div class="ico">📌</div><div><b>' + e.dateText + ' · ' + esc(e.title) + '</b>' +
        '<div style="color:var(--muted)">' + esc(e.detail) + '</div></div>' +
        '<div class="days ' + (e.days < 0 ? 'ok' : (e.days <= 3 ? 'urgent' : 'soon')) + '">' +
        (e.days < 0 ? '已过 ' + (-e.days) + ' 天' : (e.days === 0 ? '就是今天' : '还有 ' + e.days + ' 天')) + '</div></div>';
    }).join('') + '</div>';
  $all('[data-alert-pid]').forEach(function (b) { b.onclick = function () { openDetail(Number(b.dataset.alertPid)); }; });
  updateAlertBadge();
}

/* ---------- 素材增强：文案多版 / 抠图换背景 / 参考图分析 ---------- */
function renderCopyVariants() {
  var inp = creativeInputs();
  var name = inp.name || '这款好物', pts = inp.pointList.length ? inp.pointList : ['核心卖点'];
  var aud = inp.audience || '上班族', price = inp.eventPrice || inp.price;
  var groups = [
    { t: '痛点版', items: [aud + '的烦恼，一件解决', '还在为' + (inp.category || '挑选') + '纠结？试试' + name, pts[0] + '，告别将就'] },
    { t: '数字版', items: [pts[0] + ' · ' + (pts[1] || '品质看得见'), name + (price ? ' ¥' + price + ' 起' : '') + '，性价比拉满', '3个理由选它：' + pts.slice(0, 3).join(' / ')] },
    { t: '场景版', items: [aud + '必备 · ' + pts[0], '通勤/居家/送礼都合适', '把' + pts[0] + '带进日常'] },
    { t: '促销版', items: [(inp.promo || '限时活动') + ' · ' + name, (price ? '到手价 ¥' + price + '，' : '') + '先到先得', pts[0] + '，活动价别错过'] }
  ];
  $('#crCopyOut').innerHTML = groups.map(function (g) {
    return '<div class="copy-group"><h5>' + g.t + '（点一条设为主图大标题）</h5>' +
      g.items.map(function (t) { return '<button class="copy-chip" data-copy="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>';
  }).join('');
  $all('[data-copy]').forEach(function (b) {
    b.onclick = function () {
      var rest = $('#crPoints').value.split('\n').slice(1).join('\n');
      $('#crPoints').value = b.dataset.copy + (rest ? '\n' + rest : '');
      checkExtreme();
      b.textContent = '✓ 已设为主图大标题：' + b.dataset.copy;
    };
  });
}
function analyzeRefImage(img) {
  var c = makeCanvas(60, 60), x = c.getContext('2d');
  x.drawImage(img, 0, 0, 60, 60);
  var d = x.getImageData(0, 0, 60, 60).data, bright = 0, sat = 0, edge = 0, n = 0, prev = null;
  for (var i = 0; i < d.length; i += 4) {
    var r = d[i], g = d[i + 1], b = d[i + 2];
    var lum = 0.299 * r + 0.587 * g + 0.114 * b;
    bright += lum; sat += Math.max(r, g, b) - Math.min(r, g, b);
    if (prev !== null && Math.abs(lum - prev) > 42) edge++;
    prev = lum; n++;
  }
  bright /= n; sat /= n;
  var density = edge / n;
  return {
    brightness: bright > 170 ? '整体偏亮（浅色底）' : (bright < 90 ? '整体偏暗（深色氛围）' : '明暗适中'),
    saturation: sat > 70 ? '色彩浓烈、促销感强' : (sat < 28 ? '低饱和、高级克制' : '色彩适中'),
    density: density > 0.16 ? '画面元素/文字偏多' : '画面干净、主体突出',
    advice: (bright > 170 ? '你的首图可用深色标题条或彩色角标拉开差异；' : '你的首图可用浅色底+大产品图形成反差；') +
      (density > 0.16 ? '对方信息密度高，你走「一个卖点+大图」极简路线更容易被看见。' : '对方走极简路线，你可用价格锚点+场景图补信息量。')
  };
}
function cutoutCanvas(img, tolerance) {
  var scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
  var w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  var c = makeCanvas(w, h), x = c.getContext('2d');
  x.drawImage(img, 0, 0, w, h);
  var im = x.getImageData(0, 0, w, h), d = im.data;
  /* 背景色取四角平均 */
  var corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
  var br = 0, bg = 0, bb = 0;
  corners.forEach(function (i) { br += d[i]; bg += d[i + 1]; bb += d[i + 2]; });
  br /= 4; bg /= 4; bb /= 4;
  var tol = tolerance * 2.2;
  var seen = new Uint8Array(w * h), queue = [];
  function tryPush(px, py) {
    if (px < 0 || py < 0 || px >= w || py >= h) return;
    var idx = py * w + px; if (seen[idx]) return;
    var i = idx * 4;
    var dist = Math.sqrt(Math.pow(d[i] - br, 2) + Math.pow(d[i + 1] - bg, 2) + Math.pow(d[i + 2] - bb, 2));
    if (dist <= tol) { seen[idx] = 1; queue.push(idx); }
  }
  for (var px = 0; px < w; px++) { tryPush(px, 0); tryPush(px, h - 1); }
  for (var py = 0; py < h; py++) { tryPush(0, py); tryPush(w - 1, py); }
  while (queue.length) {
    var idx = queue.pop(), cx = idx % w, cy = (idx / w) | 0;
    d[idx * 4 + 3] = 0;
    tryPush(cx + 1, cy); tryPush(cx - 1, cy); tryPush(cx, cy + 1); tryPush(cx, cy - 1);
  }
  x.putImageData(im, 0, 0);
  return c;
}
var BG_PRESETS = {
  gradient: ['#f7fbff', '#cfe4ff'], home: ['#f6ead9', '#e8d3b5'],
  festival: ['#b91c1c', '#7f1d1d'], premium: ['#3a3b44', '#17181c'], white: ['#ffffff', '#ffffff']
};
function doCutout() {
  if (!creative.images.length) { alert('先上传产品图（白底/纯色背景效果最好）'); return; }
  var img = creative.images[creative.mainIdx].img;
  var tol = Number($('#crTol').value);
  var cut = cutoutCanvas(img, tol);
  var bgKey = $('#crBg').value, bg = BG_PRESETS[bgKey];
  var comp = makeCanvas(cut.width, cut.height), x = comp.getContext('2d');
  var g = x.createLinearGradient(0, 0, comp.width, comp.height);
  g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]);
  x.fillStyle = g; x.fillRect(0, 0, comp.width, comp.height);
  x.drawImage(cut, 0, 0);
  $('#crCutoutOut').innerHTML =
    '<div class="gallery"><div class="gitem"><img class="cutout-preview" src="' + cut.toDataURL('image/png') + '"><div class="cap">透明底产品图</div>' +
    '<button class="btn small" id="dlCut">下载透明PNG</button></div>' +
    '<div class="gitem"><img src="' + comp.toDataURL('image/png') + '"><div class="cap">换背景效果图</div>' +
    '<button class="btn small" id="dlComp">下载换背景图</button></div></div>' +
    '<p style="color:var(--muted);font-size:13px">抠不干净就调高容差；产品边缘被吃掉就调低。复杂背景建议先拍白底图再抠。</p>';
  $('#dlCut').onclick = function () { cut.toBlob(function (b) { downloadBlob(b, '产品透明底.png'); }, 'image/png'); };
  $('#dlComp').onclick = function () { comp.toBlob(function (b) { downloadBlob(b, '产品换背景.png'); }, 'image/png'); };
  /* 换背景图加入素材包结果（同名替换，避免重复点击堆积），可打包下载 */
  creative.results = creative.results.filter(function (r) { return r.file !== '抠图换背景.png' && r.file !== '产品透明底.png'; });
  creative.results.push({ canvas: comp, cap: '抠图换背景图', file: '抠图换背景.png' });
  creative.results.push({ canvas: cut, cap: '透明底产品图', file: '产品透明底.png' });
  renderGallery();
  syncDownloadBtn();
  showToast('抠图结果已加入素材包（共 ' + creative.results.length + ' 张），可打包下载');
}



/* ============================================================
 * 第二轮智能化：选品池 / 智能定价 / 标题话术 / 今日待办 /
 * 跨平台同类对比 / 深色模式 / 模糊搜索
 * ============================================================ */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  var b = $('#themeBtn'); if (b) b.textContent = t === 'dark' ? '☀️ 浅色' : '🌙 深色';
}
/* 模糊搜索：子序列匹配 + 常用词拼音首字母别名 */
var PY_ALIAS = { '保暖':'bn','羽绒':'yr','手机':'sj','美妆':'mz','宠物':'cw','食品':'sp','家电':'jd','服饰':'fs','礼盒':'lh','智能':'zn','清洁':'qj','雪地':'xd','抓绒':'zr','面霜':'ms','猫粮':'ml','门锁':'ms','冲锋':'cf','取暖':'qn','护肤':'hf','彩妆':'cz','个护':'gh','母婴':'my','潮玩':'cwg','坚果':'jg','生鲜':'sx','水果':'sg','鞋靴':'xx','内衣':'ny','拖鞋':'tx','家居':'jj','厨房':'cf','电脑':'dn','平板':'pb','穿戴':'cd','洗护':'xh','箱包':'xb','教育':'jy','圣诞':'sd','年货':'nh','暖脚':'nj','电热':'dr','加绒':'jr','显瘦':'xs','防寒':'fh','户外':'hw','运动':'yd','日用':'ry','礼赠':'lz','柑橘':'gj','耳机':'ej','手环':'sh','手表':'sb','冰箱':'bx','空调':'kt','电视':'ds','洗衣':'xy','热水':'rs','壁挂':'bg','扫地':'sdj','洗地':'xdj','榨汁':'zz','收纳':'sn','干衣':'gy','烘干':'hg','护腰':'hy','艾灸':'aj','桌垫':'zd','鼠标':'sb','加热':'jr','围巾':'wj','帽子':'mz','手套':'st','袜子':'wz','睡衣':'sy','被子':'bz','枕头':'zt','四件套':'sjt','纸巾':'zj','湿巾':'sjj','洗衣液':'xyy','洗发':'xf','沐浴':'my','牙膏':'yg','口红':'kh','粉底':'fd','眼影':'yy','香水':'xs','防晒':'fs','面膜':'mm','精华':'jh','水乳':'sr','狗粮':'gl','猫砂':'ms','玩具':'wj','积木':'jm','盲盒':'mh','手办':'sbb','茶叶':'cy','咖啡':'kf','零食':'ls','饼干':'bg','巧克力':'qkl' };
function fuzzyMatch(q, p) {
  q = q.toLowerCase().replace(/\s+/g, '');
  var text = (p.name + p.category + p.heatSignal + (p.breakdown.searchKeyword || '')).toLowerCase();
  if (text.indexOf(q) >= 0) return true;
  /* 子序列模糊：如「羽绒长款」跳字匹配 */
  if (/[\u4e00-\u9fa5]/.test(q)) { var i = 0;
    for (var j = 0; j < text.length && i < q.length; j++) if (text[j] === q[i]) i++;
    if (i === q.length) return true; }
  /* 拼音首字母：纯字母查询匹配别名 */
  if (/^[a-z]+$/.test(q)) {
    var initials = '';
    Object.keys(PY_ALIAS).forEach(function (w) { if (text.indexOf(w) >= 0) initials += PY_ALIAS[w] + ' '; });
    var parts = initials.split(' ');
    for (var k = 0; k < parts.length; k++) if (parts[k].indexOf(q) === 0) return true;
  }
  return false;
}
function copyText(t, btn) {
  function done() { if (btn) { var o = btn.textContent; btn.textContent = '已复制 ✓'; setTimeout(function () { btn.textContent = o; }, 1200); } }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, done);
  else { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); done(); }
}
function poolProducts() {
  return D.products.filter(function (p) {
    return state.favorites[p.id] || (state.follow[p.id] && state.follow[p.id] !== 'none' && state.follow[p.id] !== 'dropped');
  });
}
/* ---------- 我的选品池 ---------- */
function renderPool() {
  var list = poolProducts().map(function (p) { return { p: p, s: smartScore(p), pr: productProfit(p), ex: execState(p), v: judgeTest(p) }; });
  list.sort(function (a, b) {
    var va = a.v.verdict === 'scale' ? 30 : (a.v.verdict === 'stop' ? -40 : 0);
    var vb = b.v.verdict === 'scale' ? 30 : (b.v.verdict === 'stop' ? -40 : 0);
    return (b.s.total + vb) - (a.s.total + va);
  });
  if (!list.length) {
    $('#tab-pool').innerHTML = '<div class="card"><h3>🎯 我的选品池</h3><p>选品池还是空的。在榜单或智能推荐里点开单品，点 ★ 收藏或设置跟进状态，它就会进选品池横向对比。</p>' +
      '<p><b>智能推荐前 3（点开可收藏）：</b></p>' + topBy(function (p) { return smartScore(p).total; }, 3).map(miniCard).join('') + '</div>';
    $all('[data-mini]').forEach(function (c) { c.onclick = function () { openDetail(Number(c.dataset.mini)); }; });
    return;
  }
  function best(fn, higher) {
    var vals = list.map(fn); return higher ? Math.max.apply(null, vals) : Math.min.apply(null, vals);
  }
  var bScore = best(function (x) { return x.s.total; }, true),
      bMargin = best(function (x) { return x.pr.marginPct; }, true),
      bRet = best(function (x) { return (x.p.returnLow + x.p.returnHigh) / 2; }, false),
      bRoi = best(function (x) { return x.pr.breakevenRoi || 999; }, false),
      bCost = best(function (x) { return estFirstOrder(x.p); }, false);
  function cell(v, isBest) { return '<td' + (isBest && list.length > 1 ? ' class="best-cell"' : '') + '>' + v + (isBest && list.length > 1 ? ' 🏆' : '') + '</td>'; }
  $('#tab-pool').innerHTML =
    '<div class="card"><h3>🎯 我的选品池（' + list.length + ' 个）</h3>' +
    '<p style="color:var(--muted)">横向对比收藏/跟进中的品，🏆 为该项最优。优先推进顺序 = 智能分 + 测款判断加权（可放量加分、建议止损扣分）。</p>' +
    '<div class="linkrow"><button class="btn" id="reportPoolBtn2">📄 导出选品池报告（打印/PDF）</button></div>' +
    '<div class="table-wrap"><table><tr><th>优先序</th><th>单品</th><th>智能分</th><th>贡献毛利率</th><th>退货率估算</th><th>保本ROI</th><th>执行进度</th><th>测款判断</th><th>首批成本(50件)</th><th>操作</th></tr>' +
    list.map(function (x, i) {
      var p = x.p;
      return '<tr><td><b>' + (i + 1) + '</b></td>' +
        '<td><a href="#" data-pool-open="' + p.id + '"><b>' + esc(p.name) + '</b></a><br><small>' + PF[p.platform] + ' · ¥' + esc(p.priceText) + ' · ' + FOLLOW[state.follow[p.id] || 'none'] + (state.favorites[p.id] ? ' · ★' : '') + '</small></td>' +
        cell(x.s.total, x.s.total === bScore) +
        cell(x.pr.marginPct.toFixed(1) + '%', x.pr.marginPct === bMargin) +
        cell(esc(p.returnText), (p.returnLow + p.returnHigh) / 2 === bRet) +
        cell(x.pr.breakevenRoi ? x.pr.breakevenRoi.toFixed(2) : '无法保本', (x.pr.breakevenRoi || 999) === bRoi) +
        cell(x.ex.doneCount + '/' + x.ex.total + ' 步', false) +
        cell(VERDICT[x.v.verdict], false) +
        cell(money(estFirstOrder(p)), estFirstOrder(p) === bCost) +
        '<td><button class="btn small" data-pool-remove="' + p.id + '">移出</button></td></tr>';
    }).join('') + '</table></div>' +
    '<h4>优先推进顺序建议</h4><ol>' + list.map(function (x) {
      return '<li><b>' + esc(x.p.name) + '</b>（' + PF[x.p.platform] + '，智能分 ' + x.s.total + '）：' + esc(x.s.next) +
        (x.pr.marginPct < 20 ? '；⚠️ 毛利率低于20%，先压成本再推进' : '') + '</li>';
    }).join('') + '</ol></div>';
  var rpb = $('#reportPoolBtn2'); if (rpb) rpb.onclick = function () { openReport('pool'); };
  $all('[data-pool-open]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); openDetail(Number(a.dataset.poolOpen)); }; });
  $all('[data-pool-remove]').forEach(function (b) {
    b.onclick = function () {
      var id = Number(b.dataset.poolRemove);
      var prod = byId(id);
      if (!confirm('把「' + (prod ? prod.name : '该单品') + '」移出选品池？收藏与跟进状态会清除，利润/测款记录保留。')) return;
      state.favorites[id] = false; state.follow[id] = 'none'; saveState(); renderPool();
    };
  });
}
/* ---------- 智能定价 ---------- */
function priceEnding(v) { /* 常用价格尾数 .9 */
  if (v < 20) return Math.max(1, Math.round(v) - 0.1);
  if (v < 100) return Math.round(v) - 0.1;
  return Math.round(v / 10) * 10 - 1;
}
function solvePrice(p, cost, targetMarginPct) {
  var inp = profitInputs(p);
  var r = num(inp.returnRatePct) / 100, c = (num(inp.platformCommissionRate) + num(inp.influencerCommissionRate)) / 100;
  var fixed = cost + num(inp.shippingPackaging) + num(inp.freightInsurance);
  var m = targetMarginPct / 100;
  var denom = (1 - r) * (1 - c) - m;
  if (denom <= 0.02) return null;
  return ((1 - r) * fixed + r * num(inp.returnLossPerOrder)) / denom;
}
function pricingHtml(p) {
  var inp = profitInputs(p);
  return '<div class="sec"><h3>💰 智能定价助手</h3>' +
    '<p style="color:var(--muted)">输入进货成本与目标贡献毛利率（已摊退货损耗、佣金、运费险），反推售价与三档价。榜单参考价带 ¥' + esc(p.priceText) + '。</p>' +
    '<div class="form-grid"><label>进货成本（元）<input type="number" step="any" id="priceCost" value="' + num(inp.purchaseCost) + '"></label>' +
    '<label>目标贡献毛利率 %<input type="number" step="any" id="priceMargin" value="30"></label></div>' +
    '<div id="pricingOut" style="margin-top:10px"></div></div>';
}
function renderPricing(p) {
  var cost = num($('#priceCost').value), target = num($('#priceMargin').value);
  var out = $('#pricingOut'); if (!out) return;
  if (cost < 0 || target <= 0 || target >= 90) { out.innerHTML = '<div class="warnbox">进货成本不能为负，目标毛利率请填 1–89 之间的百分数（如 30 表示 30%）。</div>'; return; }
  var raw = solvePrice(p, cost, target);
  if (!raw || raw <= 0) { out.innerHTML = '<div class="warnbox">目标毛利率过高：扣完佣金与退货损耗后达不到这个毛利率。降低目标，或先压成本/谈低佣金。</div>'; return; }
  var suggest = priceEnding(raw), event = priceEnding(suggest * 0.88);
  var tiers = [['引流款（抢点击）', priceEnding(suggest * 0.85)], ['利润款（主推）', suggest], ['形象款（拉调性）', priceEnding(suggest * 1.25)]];
  var cmp = suggest < p.priceLow ? '⚠️ 建议价低于榜单参考价带下限 ¥' + p.priceLow + '：价格有竞争力，但检查是否减配、或可适当提价留利润。' :
    (suggest > p.priceHigh ? '⚠️ 建议价高于榜单参考价带上限 ¥' + p.priceHigh + '：转化压力大，需强卖点/品牌背书，或压成本降价。' :
    '✅ 建议价落在榜单参考价带 ¥' + p.priceText + ' 内，定价合理。');
  out.innerHTML = '<div class="kv">' +
    '<div class="item"><div class="k">建议售价（利润款）</div><div class="v">' + money(suggest) + '</div></div>' +
    '<div class="item"><div class="k">活动到手价（约88折）</div><div class="v">' + money(event) + '</div></div>' +
    tiers.map(function (t) { return '<div class="item"><div class="k">' + t[0] + '</div><div class="v">' + money(t[1]) + '</div></div>'; }).join('') +
    '</div><p style="margin-top:8px">' + cmp + '</p>' +
    '<p style="color:var(--muted);font-size:13px">活动到手价仍需复核：活动价下贡献毛利率约 ' +
    (function () { var i2 = Object.assign({}, profitInputs(p), { sellingPrice: event, purchaseCost: cost }); return calcProfit(i2).marginPct.toFixed(1); })() +
    '%。划线价须有真实成交依据。</p>';
}
/* ---------- 标题与话术生成 ---------- */
function hookOf(p) {
  var m = (p.breakdown.mainImageExample || '').match(/「([^」]{2,24})」/);
  return m ? m[1] : p.breakdown.searchKeyword;
}
function genTitles(p) {
  var kw = p.breakdown.searchKeyword || p.name, hook = hookOf(p), cat = p.category;
  var pf = p.platform;
  if (pf === 'pdd') return [
    kw + ' ' + hook + ' 厂家直销 现货速发 多规格可选',
    '【' + hook + '】' + kw + ' 家用必备 高性价比 百亿补贴同款',
    kw + ' 新款 ' + cat + ' ' + hook + ' 送运费险',
    '秋冬必备 ' + kw + ' ' + hook + ' 宿舍办公室都能用',
    kw + ' ' + hook + ' 2件装更划算 破损包赔'];
  if (pf === 'jd') return [
    kw + ' ' + hook + ' 官方正品 京东物流 次日达',
    kw + '（' + cat + '）' + hook + ' 全国联保 以旧换新',
    '【国补可享】' + kw + ' ' + hook + ' 自营同款品质',
    kw + ' 升级款 ' + hook + ' 参数实测 价保30天',
    kw + ' ' + hook + ' 送装一体 售后无忧'];
  if (pf === 'dy') return [
    '秋冬通勤必备 ' + kw + ' ' + hook + ' 多色多码',
    '谁懂啊！' + kw + ' ' + hook + ' 直播间同款',
    kw + ' ' + hook + ' 宿舍办公室神器 闭眼入',
    '被问爆了的' + kw + ' ' + hook + ' 显贵不贵',
    kw + ' ' + hook + ' 送礼自用都合适 运费险已安排'];
  return [
    kw + ' ' + hook + ' ' + cat + ' 官方旗舰 88VIP更划算',
    '【' + hook + '】' + kw + ' 新品首发 跨店满减',
    kw + ' ' + hook + ' 设计师款 质感拉满',
    '秋冬焕新 ' + kw + ' ' + hook + ' 多规格可选',
    kw + ' ' + hook + ' 送礼佳选 礼盒装可选'];
}
function genScripts(p) {
  var kw = p.breakdown.searchKeyword || p.name, hook = hookOf(p);
  return {
    videos: [
      { t: '15秒 · 痛点钩子版', s: '【0-3秒钩子】别再将就了！' + kw + '选不对，钱白花。\n【3-10秒卖点】这款主打' + hook + '，你看实测效果（特写演示）。\n【10-13秒证明】参数/材质/评价原图一闪而过，真材实料。\n【13-15秒引导】链接在左下角，活动价¥' + p.priceLow + '起，先到先得。' },
      { t: '30秒 · 场景种草版', s: '【0-5秒场景】上班族/宿舍党的真实日常：痛点画面先行。\n【5-18秒卖点】换上这款' + kw + '，' + hook + '，前后对比直接看。\n【18-25秒证明】细节特写+买家秀，规格怎么选一句话讲清。\n【25-30秒引导】现在下单享活动价，运费险已安排，不合适退。' },
      { t: '30秒 · 对比测评版', s: '【0-5秒钩子】普通款和这款' + kw + '差在哪？30秒测给你看。\n【5-20秒对比】同维度逐项对比：' + hook + '、做工、规格，只比能验证的项。\n【20-27秒结论】预算内闭眼选这款的理由总结。\n【27-30秒引导】评论区扣「1」发链接，活动库存不多。' }
    ],
    liveOpen: '家人们晚上好！今天这场只讲一个品——' + kw + '，主打' + hook + '。先说清三件事：多少钱、适合谁、怎么选规格。价格¥' + p.priceText + '，直播间有专属券，看到最后有惊喜价。',
    livePush: '最后3分钟，这个价下播就恢复！库存就剩这一波，拍下备注优先发货。运费险已经给大家安排上了，收到不满意退，犹豫的先拍下锁价，错过这场下次就是原价。'
  };
}
function copyGenHtml(p) {
  var titles = genTitles(p), sc = genScripts(p);
  var extreme = /最|第一|国家级|顶级|极致|100%|永久/;
  return '<div class="sec"><h3>✍️ 标题与话术生成</h3>' +
    '<h4>5 版标题（' + PF[p.platform] + '公式 · 点复制）</h4>' +
    titles.map(function (t) {
      return '<button class="copy-chip" data-copy-text="' + esc(t) + '">' + esc(t) +
        ' <small style="color:var(--muted)">（' + t.length + '字' + (extreme.test(t) ? ' · ⚠️含极限词，发布前删改' : '') + '）</small></button>';
    }).join('') +
    '<h4>短视频脚本（3 条）</h4>' + sc.videos.map(function (v) {
      return '<div class="notebox" style="margin:8px 0;white-space:pre-wrap"><b>' + v.t + '</b>\n' + esc(v.s) +
        '\n<button class="btn small" data-copy-text="' + esc(v.s) + '">复制脚本</button></div>';
    }).join('') +
    '<h4>直播话术</h4>' +
    '<div class="notebox" style="margin:8px 0"><b>开场：</b>' + esc(sc.liveOpen) + '\n<button class="btn small" data-copy-text="' + esc(sc.liveOpen) + '">复制开场</button></div>' +
    '<div class="notebox" style="margin:8px 0"><b>逼单：</b>' + esc(sc.livePush) + '\n<button class="btn small" data-copy-text="' + esc(sc.livePush) + '">复制逼单</button></div></div>';
}
/* ---------- 跨平台同类对比 ---------- */
function similarProducts(p) {
  function tokens(x) { return (x.category + ' ' + (x.breakdown.searchKeyword || '')).split(/[\/\s]+/).filter(Boolean); }
  function grams(s) { var g = []; for (var i = 0; i + 2 <= s.length; i++) g.push(s.slice(i, i + 2)); return g; }
  var my = tokens(p), myG = grams(p.category + p.name);
  var scored = D.products.filter(function (x) { return x.id !== p.id && x.platform !== p.platform; })
    .map(function (x) {
      var sim = 0;
      if (x.category === p.category) sim += 6;
      tokens(x).forEach(function (t) { if (my.indexOf(t) >= 0) sim += 4; });
      if (x.name.indexOf(p.breakdown.searchKeyword || '###') >= 0) sim += 6;
      grams(x.category + x.name).forEach(function (t) { if (myG.indexOf(t) >= 0) sim += 1; });
      return { p: x, sim: sim };
    }).filter(function (x) { return x.sim > 0; })
    .sort(function (a, b) { return b.sim - a.sim || smartScore(b.p).total - smartScore(a.p).total; });
  var picked = [], usedPf = {};
  scored.forEach(function (x) {
    if (picked.length < 3 && !usedPf[x.p.platform]) { picked.push(x); usedPf[x.p.platform] = 1; }
  });
  scored.forEach(function (x) {
    if (picked.length < 3 && picked.indexOf(x) < 0) picked.push(x);
  });
  return picked.map(function (x) { return x.p; });
}
function crossHtml(p) {
  var sims = similarProducts(p);
  if (!sims.length) return '<div class="sec"><h3>🔀 跨平台同类对比</h3><p style="color:var(--muted)">其他平台暂无同品类/相似品。</p></div>';
  var all = [p].concat(sims);
  var best = all.slice().sort(function (a, b) { return smartScore(b).total - smartScore(a).total; })[0];
  var pfAdvice = { pdd: '拼多多拼价格力与搜索权重，适合低价走量、能压成本的品', jd: '京东拼品牌信任与履约，适合标品/大件/国补品', dy: '抖音拼内容演示与直播爆发，适合可视化强、能拍出效果的品', tb: '淘宝/天猫拼搜索+店铺权重，适合品牌与设计感品类' };
  return '<div class="sec"><h3>🔀 跨平台同类对比</h3>' +
    '<div class="table-wrap"><table><tr><th>平台</th><th>单品</th><th>价格带</th><th>退货率估算</th><th>毛利率</th><th>智能分</th></tr>' +
    all.map(function (x) {
      var pr = productProfit(x);
      return '<tr' + (x.id === p.id ? ' class="current-row"' : '') + '><td>' + PF[x.platform] + (x.id === p.id ? '（当前）' : '') + '</td>' +
        '<td>' + (x.id === p.id ? '<b>' + esc(x.name) + '</b>' : '<a href="#" data-cross-open="' + x.id + '">' + esc(x.name) + '</a>') + '</td>' +
        '<td>¥' + esc(x.priceText) + '</td><td>' + esc(x.returnText) + '</td><td>' + pr.marginPct.toFixed(1) + '%</td><td><b>' + smartScore(x).total + '</b></td></tr>';
    }).join('') + '</table></div>' +
    '<p style="margin-top:8px"><b>结论：</b>同类里智能分最高的是' + PF[best.platform] + '的「' + esc(best.name) + '」（' + smartScore(best).total + ' 分）。' +
    pfAdvice[best.platform] + '。若你在' + PF[p.platform] + '做这个品，参考对方价格带与退货水平定价，别只拼低价。</p></div>';
}
function bindDetailExtras(p) {
  ['stockDaily', 'stockCycle', 'stockLead', 'stockSafety', 'stockCost'].forEach(function (id) {
    var el = $('#' + id); if (el) el.addEventListener('input', function () { renderStock(p); });
  });
  ['promoPrice', 'promoThreshold', 'promoDiscount', 'promoCoupon'].forEach(function (id) {
    var el = $('#' + id); if (el) el.addEventListener('input', function () { renderPromo(p); });
  });
  var pp = $('#promoPreset');
  if (pp) pp.onchange = function () {
    var v = PROMO_PRESETS[pp.value];
    if (v) { $('#promoThreshold').value = v[0]; $('#promoDiscount').value = v[1]; }
    renderPromo(p);
  };
  renderStock(p); renderPromo(p);
  ['priceCost', 'priceMargin'].forEach(function (id) {
    var el = $('#' + id); if (el) el.addEventListener('input', function () { renderPricing(p); });
  });
  renderPricing(p);
  $all('[data-copy-text]').forEach(function (b) {
    b.onclick = function () { copyText(b.dataset.copyText, b); };
  });
  $all('[data-cross-open]').forEach(function (a) {
    a.onclick = function (e) { e.preventDefault(); openDetail(Number(a.dataset.crossOpen)); };
  });
}
/* ---------- 今日待办看板 ---------- */
function todayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function nextStep(p) {
  var ex = execState(p);
  for (var i = 0; i < p.execution.phases.length; i++) {
    var ph = p.execution.phases[i];
    for (var j = 0; j < ph.steps.length; j++) {
      if (!ex.done[ph.steps[j].key]) return { phase: ph.name, step: ph.steps[j] };
    }
  }
  return null;
}
function buildTodos() {
  var tasks = [];
  collectAlerts().forEach(function (a) {
    if (a.level === 'urgent') tasks.push({ id: 'alert:' + a.title, ico: a.ico, title: a.title, detail: a.detail, pid: a.pid || null, pri: 1 });
  });
  alertEvents().forEach(function (e) {
    if (e.days >= 0 && e.days <= 7) tasks.push({ id: 'event:' + e.title, ico: '📅',
      title: e.title + '（' + (e.days === 0 ? '就是今天' : '还有 ' + e.days + ' 天') + '）', detail: e.detail, pri: e.days <= 3 ? 1 : 2 });
  });
  poolProducts().forEach(function (p) {
    var ns = nextStep(p), v = judgeTest(p);
    if (v.verdict === 'scale') tasks.push({ id: 'scale:' + p.id, ico: '🚀', pid: p.id, pri: 1,
      title: '放量：' + p.name, detail: v.actions[0] });
    else if (v.verdict === 'stop') tasks.push({ id: 'stop:' + p.id, ico: '🛑', pid: p.id, pri: 1,
      title: '止损决策：' + p.name, detail: v.actions[0] });
    else if (ns) tasks.push({ id: 'step:' + p.id + ':' + ns.step.key, ico: '▶️', pid: p.id, pri: 2,
      title: p.name + ' · ' + ns.step.title, detail: ns.phase + '｜过关指标：' + ns.step.gate });
    if (productProfit(p).marginPct < 20) tasks.push({ id: 'margin:' + p.id, ico: '💸', pid: p.id, pri: 2,
      title: '利润复核：' + p.name, detail: '贡献毛利率 ' + productProfit(p).marginPct.toFixed(1) + '% 低于20%，用定价助手重算售价或压成本。' });
  });
  dueSchedule().forEach(function (sc) {
    tasks.push({ id: 'sched:' + sc.id, ico: '🗓', pri: sc.date < isoToday() ? 1 : 2,
      title: '排期到期：' + sc.type + ' · ' + (sc.title || sc.product || '未命名'),
      detail: '计划日期 ' + sc.date + '，状态「' + sc.status + '」' + (sc.product ? '，单品：' + sc.product : '') + '。去「🗓 排期」页更新状态。' });
  });
  if (!poolProducts().length) {
    var top = topBy(function (p) { return smartScore(p).total; }, 1)[0];
    tasks.push({ id: 'pick:first', ico: '🎯', pid: top.id, pri: 2,
      title: '选出第一个要做的品', detail: '智能推荐第一名「' + top.name + '」（' + smartScore(top).total + ' 分），点开收藏进选品池，今天先询价。' });
  }
  var seen = {};
  return tasks.filter(function (t) { if (seen[t.id]) return false; seen[t.id] = 1; return true; })
    .sort(function (a, b) { return a.pri - b.pri; });
}
function renderTodo() {
  var key = todayKey();
  state.todoDone = state.todoDone || {};
  var done = state.todoDone[key] || {};
  var tasks = buildTodos();
  var doneCount = tasks.filter(function (t) { return done[t.id]; }).length;
  $('#tab-todo').innerHTML =
    '<div class="card"><h3>✅ 今日待办（' + new Date().toLocaleDateString('zh-CN') + '）</h3>' +
    '<p style="color:var(--muted)">由预警、活动节点、选品池执行进度与测款判断自动生成，勾选按日期保存。今日完成 ' + doneCount + '/' + tasks.length + '。</p>' +
    '<div class="progress"><i style="width:' + (tasks.length ? Math.round(doneCount / tasks.length * 100) : 0) + '%"></i></div>' +
    (tasks.length ? tasks.map(function (t) {
      return '<div class="check-item' + (done[t.id] ? ' done' : '') + '"><input type="checkbox" data-todo="' + esc(t.id) + '"' + (done[t.id] ? ' checked' : '') + '>' +
        '<div><b>' + t.ico + ' ' + esc(t.title) + '</b><div class="action" style="color:var(--muted)">' + esc(t.detail) + '</div>' +
        (t.pid ? '<button class="btn small" data-todo-open="' + t.pid + '">打开单品</button>' : '') + '</div></div>';
    }).join('') : '<p>今天没有待办，去智能推荐挑个品推进吧。</p>') + '</div>';
  $all('[data-todo]').forEach(function (c) {
    c.onchange = function () {
      state.todoDone[key] = state.todoDone[key] || {};
      state.todoDone[key][c.dataset.todo] = c.checked;
      saveState(); renderTodo();
    };
  });
  $all('[data-todo-open]').forEach(function (b) { b.onclick = function () { openDetail(Number(b.dataset.todoOpen)); }; });
}


/* ---------- 第三轮：测款智能导入 / 敏感性 / 备货 / 凑单 / 分享图 / 新手引导 ---------- */
function parseTestText(text) {
  var t = String(text || '').replace(/,/g, '').replace(/，/g, ' ');
  var fields = {}, found = [];
  function grab(re, key, label, isPct) {
    var m = t.match(re);
    if (!m) return null;
    var v = parseFloat(m[1]);
    if (!isFinite(v)) return null;
    if (/万/.test(m[0])) v = v * 10000;
    if (isPct && v > 0 && v < 1 && m[0].indexOf('%') < 0) v = v * 100; /* 后台导出小数形式 0.032 转 3.2% */
    fields[key] = Math.round(v * 100) / 100;
    found.push(label);
    return v;
  }
  var imp = grab(/(?:展现量|展现次数|曝光量|展现|曝光)\s*[:：]?\s*([\d.]+)\s*万?/, 'impressions', '展现量');
  var clicks = null;
  var cm = t.match(/(?:点击量|点击次数|点击数)\s*[:：]?\s*([\d.]+)\s*万?/);
  if (cm) { clicks = parseFloat(cm[1]) * (/万/.test(cm[0]) ? 10000 : 1); }
  var ctr = grab(/(?:点击率|CTR)\s*[:：]?\s*([\d.]+)\s*%?/i, 'ctr', '点击率', true);
  if (ctr === null && imp && clicks) { fields.ctr = Math.round(clicks / imp * 10000) / 100; found.push('点击率（点击÷展现）'); }
  grab(/(?:加购率)\s*[:：]?\s*([\d.]+)\s*%?/, 'addRate', '加购率', true);
  grab(/(?:支付转化率|转化率|CVR)\s*[:：]?\s*([\d.]+)\s*%?/i, 'convRate', '转化率', true);
  var spend = grab(/(?:广告花费|花费|消耗|广告费|投入)\s*[:：]?\s*¥?\s*([\d.]+)\s*万?/, 'adSpend', '广告花费');
  var roi = grab(/(?:支付ROI|结算ROI|ROI|投产比|ROAS)\s*[:：]?\s*([\d.]+)/i, 'roi', 'ROI');
  var gmvM = t.match(/(?:成交金额|支付金额|成交额|GMV)\s*[:：]?\s*¥?\s*([\d.]+)\s*(万)?/i);
  if (roi === null && gmvM && spend) {
    var gmv = parseFloat(gmvM[1]) * (gmvM[2] ? 10000 : 1);
    fields.roi = Math.round(gmv / spend * 100) / 100; found.push('ROI（成交额÷花费）');
  }
  grab(/(?:成交单量|支付单量|成交订单量|订单量|单量)\s*[:：]?\s*([\d.]+)\s*单?/, 'orders', '成交单量');
  grab(/(?:退货率|退款率)\s*[:：]?\s*([\d.]+)\s*%?/, 'returnRate', '退货率', true);
  var labels = { impressions: '展现量', ctr: '点击率', addRate: '加购率', convRate: '转化率', roi: 'ROI', adSpend: '广告花费', orders: '成交单量' };
  var missing = Object.keys(labels).filter(function (k) { return fields[k] === undefined; }).map(function (k) { return labels[k]; });
  return { fields: fields, found: found, missing: missing };
}
function sensitivityHtml(inp) {
  var base = calcProfit(inp);
  function scen(mut) { var i2 = Object.assign({}, inp); mut(i2); return calcProfit(i2); }
  var rows = [
    { k: '进货成本', lo: scen(function (i) { i.purchaseCost = num(i.purchaseCost) * 0.9; }), hi: scen(function (i) { i.purchaseCost = num(i.purchaseCost) * 1.1; }), loT: '成本 -10%', hiT: '成本 +10%' },
    { k: '退货率', lo: scen(function (i) { i.returnRatePct = Math.max(0, num(i.returnRatePct) - 10); }), hi: scen(function (i) { i.returnRatePct = Math.min(95, num(i.returnRatePct) + 10); }), loT: '退货 -10pp', hiT: '退货 +10pp' },
    { k: '售价', lo: scen(function (i) { i.sellingPrice = num(i.sellingPrice) * 0.9; }), hi: scen(function (i) { i.sellingPrice = num(i.sellingPrice) * 1.1; }), loT: '售价 -10%', hiT: '售价 +10%' }
  ];
  rows.forEach(function (r) { r.swing = Math.abs(r.hi.marginPct - r.lo.marginPct); });
  var most = rows.slice().sort(function (a, b) { return b.swing - a.swing; })[0];
  function cell(pr) {
    return pr.marginPct.toFixed(1) + '%<br><small>保本ROI ' + (pr.breakevenRoi ? pr.breakevenRoi.toFixed(2) : '无法保本') + '</small>';
  }
  function bar(pr) {
    var w = clamp(Math.abs(pr.marginPct), 0, 60) / 60 * 100;
    return '<div class="sens-bar"><i style="width:' + w + '%;background:' + (pr.marginPct >= 20 ? 'var(--ok)' : (pr.marginPct >= 0 ? 'var(--warn)' : 'var(--bad)')) + '"></i></div>';
  }
  /* 安全边际：售价最多能降多少 / 成本最多能涨多少，贡献毛利归零 */
  function tolerance(mut, lo, hi) {
    for (var n = 0; n < 40; n++) {
      var mid = (lo + hi) / 2, i2 = Object.assign({}, inp); mut(i2, mid);
      if (calcProfit(i2).contribution > 0) lo = mid; else hi = mid;
    }
    return lo;
  }
  var priceTol = base.contribution > 0 ? tolerance(function (i, f) { i.sellingPrice = num(inp.sellingPrice) * (1 - f); }, 0, 0.9) : 0;
  var costTol = base.contribution > 0 ? tolerance(function (i, f) { i.purchaseCost = num(inp.purchaseCost) * (1 + f); }, 0, 3) : 0;
  return '<h4 style="margin-top:16px">📐 利润敏感性分析</h4>' +
    '<p style="color:var(--muted)">当前贡献毛利率 <b>' + base.marginPct.toFixed(1) + '%</b>。最敏感因素是 <b>' + most.k + '</b>（毛利率摆动 ' + most.swing.toFixed(1) + ' 个百分点），谈判/运营优先盯它。</p>' +
    '<div class="table-wrap"><table><tr><th>因素</th><th>乐观情形</th><th></th><th>悲观情形</th><th></th><th>摆动</th></tr>' +
    rows.map(function (r) {
      return '<tr' + (r === most ? ' class="best-cell"' : '') + '><td><b>' + r.k + '</b></td>' +
        '<td>' + r.loT + '<br>' + cell(r.lo) + '</td><td style="min-width:90px">' + bar(r.lo) + '</td>' +
        '<td>' + r.hiT + '<br>' + cell(r.hi) + '</td><td style="min-width:90px">' + bar(r.hi) + '</td>' +
        '<td><b>' + r.swing.toFixed(1) + 'pp</b></td></tr>';
    }).join('') + '</table></div>' +
    (base.contribution > 0
      ? '<p style="margin-top:8px">🛡 安全边际：售价最多可降 <b>' + (priceTol * 100).toFixed(1) + '%</b>、进货成本最多可涨 <b>' + (costTol * 100).toFixed(1) + '%</b>，贡献毛利才归零（未计广告费）。</p>'
      : '<div class="warnbox">当前贡献毛利为负，没有安全边际：先压成本或提价到毛利转正。</div>');
}
var PROMO_PRESETS = { tb: [300, 50], jd: [300, 50], pdd: [200, 30], dy: [199, 30] };
function stockPromoHtml(p) {
  var inp = profitInputs(p);
  var sc = (state.stockCalc || {})[p.id] || {};
  var pc = (state.promoCalc || {})[p.id] || {};
  var preset = PROMO_PRESETS[p.platform] || [300, 50];
  return '<div class="sec"><h3>📦 备货计算器</h3>' +
    '<p style="color:var(--muted)">按日均单量推首批备货、补货点与资金占用。测款未达标前建议先一件代发，达标后再备货。</p>' +
    '<div class="form-grid">' +
    '<label>预计日均单量<input type="number" id="stockDaily" value="' + (sc.daily || 20) + '"></label>' +
    '<label>备货覆盖天数<input type="number" id="stockCycle" value="' + (sc.cycle || 15) + '"></label>' +
    '<label>供应商交期（天）<input type="number" id="stockLead" value="' + (sc.lead || 5) + '"></label>' +
    '<label>安全库存天数<input type="number" id="stockSafety" value="' + (sc.safety || 5) + '"></label>' +
    '<label>单件成本（元）<input type="number" step="any" id="stockCost" value="' + (sc.cost || num(inp.purchaseCost)) + '"></label></div>' +
    '<div id="stockOut" style="margin-top:10px"></div></div>' +
    '<div class="sec"><h3>🧮 活动凑单计算器</h3>' +
    '<p style="color:var(--muted)">满减档位为常见预设，以活动页实际规则为准，可手动改。</p>' +
    '<div class="form-grid">' +
    '<label>平台档位预设<select id="promoPreset">' +
    Object.keys(PF).map(function (k) { return '<option value="' + k + '"' + (k === p.platform ? ' selected' : '') + '>' + PF[k] + ' 每满' + PROMO_PRESETS[k][0] + '减' + PROMO_PRESETS[k][1] + '</option>'; }).join('') + '</select></label>' +
    '<label>商品价（元）<input type="number" step="any" id="promoPrice" value="' + (pc.price || num(inp.sellingPrice)) + '"></label>' +
    '<label>满减门槛（元）<input type="number" step="any" id="promoThreshold" value="' + (pc.threshold || preset[0]) + '"></label>' +
    '<label>满减金额（元）<input type="number" step="any" id="promoDiscount" value="' + (pc.discount || preset[1]) + '"></label>' +
    '<label>额外优惠券（元）<input type="number" step="any" id="promoCoupon" value="' + (pc.coupon || 0) + '"></label></div>' +
    '<div id="promoOut" style="margin-top:10px"></div></div>';
}
function renderStock(p) {
  var out = $('#stockOut'); if (!out) return;
  var daily = Math.max(0, num($('#stockDaily').value)), cycle = Math.max(0, num($('#stockCycle').value)),
      lead = Math.max(0, num($('#stockLead').value)), safety = Math.max(0, num($('#stockSafety').value)),
      cost = Math.max(0, num($('#stockCost').value));
  if (!(daily > 0)) { out.innerHTML = '<p style="color:var(--muted)">填入预计日均单量（大于 0）后自动计算备货量。</p>'; return; }
  state.stockCalc = state.stockCalc || {};
  state.stockCalc[p.id] = { daily: daily, cycle: cycle, lead: lead, safety: safety, cost: cost };
  saveState();
  var first = Math.ceil(daily * (cycle + lead + safety));
  var reorder = Math.ceil(daily * (lead + safety));
  var text = p.name + p.category;
  var seasonWarn = '';
  if (/圣诞|平安果/.test(text)) seasonWarn = '⚠️ 圣诞品：12月20日后只卖现货，备货量按剩余可售天数封顶，宁可断货别压仓。';
  else if (/年货|坚果|礼盒|特产/.test(text)) seasonWarn = '⚠️ 年货品：高峰在腊月两周，节后需求骤降，最后一批备货控制在节前一周销量内。';
  else if (/羽绒|保暖|取暖|暖|雪地|抓绒|防寒/.test(text)) seasonWarn = '⚠️ 保暖品：2月下旬起需求回落，1月底后逐步收紧备货、准备清仓。';
  out.innerHTML = '<div class="kv">' +
    '<div class="item"><div class="k">首批备货量</div><div class="v">' + first.toLocaleString() + ' 件</div></div>' +
    '<div class="item"><div class="k">补货点（库存降到）</div><div class="v">' + reorder.toLocaleString() + ' 件</div></div>' +
    '<div class="item"><div class="k">首批资金占用</div><div class="v">' + money(first * cost) + '</div></div>' +
    '<div class="item"><div class="k">库存周转</div><div class="v">约 ' + (cycle + lead + safety) + ' 天</div></div></div>' +
    '<p style="margin-top:8px">补货节奏：库存降到 ' + reorder.toLocaleString() + ' 件时下补货单（覆盖交期 ' + lead + ' 天 + 安全 ' + safety + ' 天），每批约 ' + Math.ceil(daily * cycle).toLocaleString() + ' 件。</p>' +
    (seasonWarn ? '<div class="notebox">' + seasonWarn + '</div>' : '');
}
function renderPromo(p) {
  var out = $('#promoOut'); if (!out) return;
  var price = num($('#promoPrice').value), th = num($('#promoThreshold').value),
      disc = Math.max(0, num($('#promoDiscount').value)), coupon = Math.max(0, num($('#promoCoupon').value));
  state.promoCalc = state.promoCalc || {};
  state.promoCalc[p.id] = { price: price, threshold: th, discount: disc, coupon: coupon };
  saveState();
  if (!(price > 0 && th > 0)) { out.innerHTML = '<p style="color:var(--muted)">填入商品价与满减门槛（均大于 0）后自动计算。</p>'; return; }
  if (disc >= th) { out.innerHTML = '<div class="warnbox">满减金额不能大于等于门槛，请核对活动规则后再算。</div>'; return; }
  var tiers = Math.floor(price / th);
  var gap = tiers >= 1 && price % th === 0 ? 0 : th - (price % th);
  var aloneOff = tiers * disc + coupon;
  var alonePay = Math.max(0, price - aloneOff);
  var withFillerTotal = price + gap, withFillerOff = (tiers + 1) * disc + coupon;
  var fillerPay = Math.max(0, withFillerTotal - withFillerOff);
  var extra = fillerPay - alonePay;
  out.innerHTML = '<div class="kv">' +
    '<div class="item"><div class="k">单买券后到手价</div><div class="v">' + money(alonePay) + '</div></div>' +
    '<div class="item"><div class="k">距下一档满减还差</div><div class="v">' + (gap > 0 ? money(gap) : '已整档') + '</div></div>' +
    (gap > 0 ? '<div class="item"><div class="k">建议凑单品价格带</div><div class="v">' + money(gap) + ' – ' + money(Math.round(gap * 1.3)) + '</div></div>' +
      '<div class="item"><div class="k">凑满后总支付</div><div class="v">' + money(fillerPay) + '</div></div>' : '') +
    '<div class="item"><div class="k">综合优惠率</div><div class="v">' + (price > 0 ? (aloneOff / price * 100).toFixed(1) : 0) + '%</div></div></div>' +
    '<p style="margin-top:8px">' + (gap > 0
      ? '凑单逻辑：再加一件 ' + money(gap) + ' 左右的凑单品，多减 ' + money(disc) + '，实际多付 ' + money(extra) + ' 就能多拿一件凑单品。详情页/直播间把凑单品挂出来，并标注「凑单更划算」。'
      : '已达到满减整档，直接宣传到手价 ' + money(alonePay) + ' 即可。') + '</p>' +
    '<p style="color:var(--muted);font-size:13px">注意：满减分摊后单品退款金额按比例计算；划线价与到手价标注须真实。</p>';
}
function generateShareImage() {
  var list = D.products.map(function (p) { return { p: p, s: smartScore(p) }; })
    .sort(function (a, b) { return b.s.total - a.s.total; }).slice(0, 10);
  var events = alertEvents().filter(function (e) { return e.days >= 0; }).slice(0, 3);
  var c = makeCanvas(1080, 1350), x = c.getContext('2d');
  var g = x.createLinearGradient(0, 0, 1080, 1350);
  g.addColorStop(0, '#17181c'); g.addColorStop(1, '#3b1d5e');
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = '#fff'; x.textAlign = 'left';
  x.font = '800 64px "PingFang SC","Microsoft YaHei",sans-serif';
  x.fillText('🛒 电商全品工作台', 64, 110);
  x.font = '400 34px "PingFang SC","Microsoft YaHei",sans-serif'; x.fillStyle = '#c9ccd4';
  x.fillText('本周智能推荐 TOP10 · ' + D.weekLabel, 64, 162);
  var y = 226;
  list.forEach(function (it, i) {
    var p = it.p, pr = productProfit(p);
    x.fillStyle = i < 3 ? 'rgba(230,59,46,.92)' : 'rgba(255,255,255,.10)';
    roundRect(x, 64, y, 952, 78, 18); x.fill();
    x.fillStyle = '#fff'; x.font = '800 36px "PingFang SC","Microsoft YaHei",sans-serif';
    var label = (i + 1) + '. ' + p.name;
    while (label.length > 4 && x.measureText(label).width > 560) label = label.slice(0, -1);
    if (label.length < ((i + 1) + '. ' + p.name).length) label += '…';
    x.fillText(label, 92, y + 50);
    x.textAlign = 'right'; x.font = '700 32px "PingFang SC","Microsoft YaHei",sans-serif';
    x.fillText(PF[p.platform] + ' · ' + it.s.total + '分 · 毛利' + pr.marginPct.toFixed(0) + '%', 988, y + 50);
    x.textAlign = 'left';
    y += 92;
  });
  y += 18;
  x.fillStyle = '#ffd166'; x.font = '800 38px "PingFang SC","Microsoft YaHei",sans-serif';
  x.fillText('📅 近期活动节点', 64, y); y += 54;
  x.fillStyle = '#fff'; x.font = '400 33px "PingFang SC","Microsoft YaHei",sans-serif';
  events.forEach(function (e) {
    x.fillText('· ' + e.dateText + ' ' + e.title + '（' + (e.days === 0 ? '就是今天' : '还有' + e.days + '天') + '）', 64, y);
    y += 48;
  });
  x.fillStyle = '#9aa1ad'; x.font = '400 27px "PingFang SC","Microsoft YaHei",sans-serif';
  x.fillText('智能分=热度+毛利+退货风险+价格带+季节窗口+货源难度 · 公开信号选品清单，非官方排名', 64, 1306);
  c.toBlob(function (blob) {
    downloadBlob(blob, '本周智能推荐TOP10_' + new Date().toISOString().slice(0, 10) + '.png');
  }, 'image/png');
}
var guideStep = 0;
var GUIDE_STEPS = [
  { ico: '🧠', title: '第一步：智能选品', text: '打开「智能推荐」看本周 TOP10 综合分，点开感兴趣的品，收藏进「我的选品池」横向对比。预算有限时用预算筛选。' },
  { ico: '💰', title: '第二步：算清利润', text: '在单品详情里填真实拿货价，利润测算自动算贡献毛利与保本 ROI；用智能定价反推售价，敏感性分析看安全边际。' },
  { ico: '🎨', title: '第三步：做素材上架', text: '「素材生成」上传产品图一键出主图/详情图，按 22 步执行清单上架测款，后台数据粘贴进测款复盘自动判断放量还是止损。' }
];
function showGuide(step) {
  guideStep = step || 0;
  var ov = $('#guideOverlay'); if (!ov) return;
  var s = GUIDE_STEPS[guideStep];
  $('#guideBody').innerHTML = '<div style="font-size:52px">' + s.ico + '</div><h3>' + s.title + '</h3><p>' + s.text + '</p>' +
    '<div class="guide-dots">' + GUIDE_STEPS.map(function (_, i) { return '<i class="' + (i === guideStep ? 'on' : '') + '"></i>'; }).join('') + '</div>';
  $('#guideNext').textContent = guideStep >= GUIDE_STEPS.length - 1 ? '开始使用' : '下一步';
  ov.classList.remove('hidden');
  var gn = $('#guideNext'); if (gn) gn.focus();
}
function hideGuide() {
  $('#guideOverlay').classList.add('hidden');
  state.guideSeen = true; saveState();
}


/* ============================================================
 * 第四轮升级：数据备份恢复 / 经营台账 / 供应商达人通讯录 /
 * 内容排期 / 榜单批量操作 / 助手新意图 / 选品报告导出
 * ============================================================ */
function isoToday() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function csvCell(c) {
  var t = String(c == null ? '' : c);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; /* 防 CSV 公式注入 */
  return '"' + t.replace(/"/g, '""') + '"';
}
function downloadCsv(rows, name) {
  var csv = rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  downloadBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), name);
}

/* ---------- 1. 数据备份与恢复 ---------- */
var STATE_KEYS = ['favorites', 'follow', 'profitInputs', 'execution', 'testRounds', 'competitorLinks',
  'sourcingLinks', 'checklistDone', 'creativeRecords', 'todoDone', 'theme', 'stockCalc', 'promoCalc',
  'guideSeen', 'ledger', 'contacts', 'schedule'];
function exportBackup() {
  var payload = { app: 'ecom-workbench', version: 1, exportedAt: new Date().toISOString(), state: sanitizeState(state) };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
    '电商工作台备份_' + isoToday() + '.json');
}
function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return '文件不是有效的 JSON 对象';
  var s = obj.app === 'ecom-workbench' ? obj.state : obj;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return '找不到 state 数据，可能不是工作台备份文件';
  var known = STATE_KEYS.filter(function (k) { return k in s; });
  if (!known.length) return '备份里没有任何工作台数据字段';
  var arrayKeys = ['creativeRecords', 'ledger', 'contacts', 'schedule'];
  for (var i = 0; i < arrayKeys.length; i++) {
    if (arrayKeys[i] in s && !Array.isArray(s[arrayKeys[i]])) return '字段 ' + arrayKeys[i] + ' 格式不对（应为数组）';
    if (Array.isArray(s[arrayKeys[i]]) && s[arrayKeys[i]].some(function (x) { return !isPlainObj(x); }))
      return '字段 ' + arrayKeys[i] + ' 里有损坏的记录';
  }
  if ('theme' in s && s.theme !== 'dark' && s.theme !== 'light' && s.theme !== '') return '字段 theme 格式不对';
  var objKeys = ['favorites', 'follow', 'profitInputs', 'execution', 'testRounds', 'competitorLinks', 'sourcingLinks', 'checklistDone', 'todoDone'];
  for (var j = 0; j < objKeys.length; j++) {
    if (objKeys[j] in s && (typeof s[objKeys[j]] !== 'object' || s[objKeys[j]] === null || Array.isArray(s[objKeys[j]])))
      return '字段 ' + objKeys[j] + ' 格式不对（应为对象）';
  }
  return null;
}
function backupSummary(s) {
  function n(v) { return Array.isArray(v) ? v.length : Object.keys(v || {}).length; }
  return '收藏 ' + Object.keys(s.favorites || {}).filter(function (k) { return s.favorites[k]; }).length +
    ' 个、台账 ' + n(s.ledger) + ' 条、通讯录 ' + n(s.contacts) + ' 条、排期 ' + n(s.schedule) +
    ' 条、测款记录 ' + Object.keys(s.testRounds || {}).reduce(function (a, k) { return a + (s.testRounds[k] || []).length; }, 0) + ' 轮';
}
function importBackupFile(file) {
  var reader = new FileReader();
  reader.onload = function () {
    var obj;
    try { obj = JSON.parse(String(reader.result)); }
    catch (e) { alert('导入失败：文件不是有效的 JSON，现有数据未被覆盖。'); return; }
    var err = validateBackup(obj);
    if (err) { alert('导入失败：' + err + '。现有数据未被覆盖。'); return; }
    var s = obj.app === 'ecom-workbench' ? obj.state : obj;
    if (!confirm('确认用备份覆盖当前全部本地数据？\n备份内容：' + backupSummary(s) +
      (obj.exportedAt ? '\n导出时间：' + obj.exportedAt.slice(0, 10) : '') +
      '\n当前数据：' + backupSummary(state) + '\n覆盖后无法撤销，建议先导出一份当前备份。')) return;
    state = sanitizeState(s);
    saveState();
    applyTheme(state.theme || 'light');
    ledgerEditId = null; contactEditId = null; batchSel = {}; updateBatchBar();
    refreshAllViews();
    alert('✅ 恢复成功：' + backupSummary(state));
  };
  reader.onerror = function () { alert('导入失败：读不到文件，现有数据未被覆盖。'); };
  reader.readAsText(file);
}
function refreshAllViews() {
  renderBoard(); renderSmart(); renderPool(); renderTodo(); renderAlerts();
  renderCompare(); renderChecklist(); renderLedger(); renderContacts();
  renderSchedule(); renderSettings(); updateAlertBadge();
  if ($('#tab-creative').innerHTML) renderCreativeRecords();
}
function renderSettings() {
  $('#tab-settings').innerHTML =
    '<div class="card"><h3>⚙️ 设置 · 数据备份与恢复</h3>' +
    '<p style="color:var(--muted)">你的收藏、跟进、利润输入、执行进度、测款、台账、通讯录、排期等全部保存在当前浏览器 localStorage。换电脑、清缓存前先导出备份，新设备上导入即可恢复。</p>' +
    '<div class="kv"><div class="item"><div class="k">当前数据</div><div class="v" style="font-size:14px">' + esc(backupSummary(state)) + '</div></div></div>' +
    '<div class="linkrow" style="margin-top:14px">' +
    '<button class="btn primary" id="backupExportBtn">⬇ 导出全部数据备份（JSON）</button>' +
    '<label class="btn" style="cursor:pointer">⬆ 导入备份恢复<input type="file" id="backupImportInput" accept=".json,application/json" style="display:none"></label></div>' +
    '<p style="color:var(--muted);font-size:13px">导入时会校验文件格式并二次确认；校验失败不会覆盖现有数据。备份文件只含你自己的本地数据，不含榜单快照（榜单随站点更新）。</p></div>' +
    '<div class="card"><h3>📄 选品报告导出</h3>' +
    '<p style="color:var(--muted)">生成打印友好的报告页（智能分、毛利、退货、风险、下一步），在新窗口用浏览器「打印 → 另存为 PDF」保存或分享。</p>' +
    '<div class="linkrow"><button class="btn" id="reportPoolBtn">导出选品池报告</button>' +
    '<button class="btn" id="reportTopBtn">导出智能推荐 TOP10 报告</button></div></div>';
  $('#backupExportBtn').onclick = exportBackup;
  $('#backupImportInput').onchange = function (e) { if (e.target.files[0]) importBackupFile(e.target.files[0]); e.target.value = ''; };
  $('#reportPoolBtn').onclick = function () { openReport('pool'); };
  $('#reportTopBtn').onclick = function () { openReport('top10'); };
}

/* ---------- 7. 选品报告（打印存 PDF） ---------- */
function reportList(kind) {
  if (kind === 'pool' && poolProducts().length)
    return poolProducts().sort(function (a, b) { return smartScore(b).total - smartScore(a).total; });
  return topBy(function (p) { return smartScore(p).total; }, 10);
}
function openReport(kind) {
  var list = reportList(kind);
  var title = kind === 'pool' && poolProducts().length ? '我的选品池报告' : '本周智能推荐 TOP10 报告';
  var rows = list.map(function (p, i) {
    var s = smartScore(p), pr = productProfit(p);
    return '<tr><td>' + (i + 1) + '</td><td><b>' + esc(p.name) + '</b><br><small>' + PF[p.platform] + ' · ' + esc(p.category) + ' · ¥' + esc(p.priceText) + '</small></td>' +
      '<td style="text-align:center;font-weight:800">' + s.total + '</td>' +
      '<td>' + pr.marginPct.toFixed(1) + '%<br><small>保本ROI ' + (pr.breakevenRoi ? pr.breakevenRoi.toFixed(2) : '无法保本') + '</small></td>' +
      '<td>' + esc(p.returnText) + '</td>' +
      '<td>' + esc(s.risks.join('；') || '暂无明显风险') + '</td>' +
      '<td>' + esc(s.next) + '</td></tr>';
  }).join('');
  var html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>' + title + '</title>' +
    '<style>body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#17181c;max-width:960px;margin:24px auto;padding:0 18px}' +
    'h1{font-size:22px;margin:0 0 4px}.sub{color:#6b7280;font-size:13px;margin-bottom:16px}' +
    'table{border-collapse:collapse;width:100%;font-size:13.5px}th,td{border:1px solid #e5e7eb;padding:8px;text-align:left;vertical-align:top}' +
    'th{background:#17181c;color:#fff}.note{color:#6b7280;font-size:12px;margin-top:14px;line-height:1.7}' +
    '.btn{background:#e63b2e;color:#fff;border:none;border-radius:9px;padding:9px 18px;font-size:14px;cursor:pointer;margin-bottom:16px}' +
    '@media print{.btn{display:none}body{margin:0}}</style></head><body>' +
    '<button class="btn" onclick="window.print()">🖨 打印 / 另存为 PDF</button>' +
    '<h1>🛒 电商全品工作台 · ' + title + '</h1>' +
    '<div class="sub">' + esc(D.weekLabel) + ' · 生成于 ' + new Date().toLocaleDateString('zh-CN') + ' · 共 ' + list.length + ' 个单品</div>' +
    '<table><tr><th>#</th><th>单品</th><th>智能分</th><th>贡献毛利率</th><th>退货率估算</th><th>主要风险</th><th>下一步</th></tr>' + rows + '</table>' +
    '<p class="note">口径：公开信号选品清单，非各平台官方周销量排名；退货率、拿货价为品类参考估算，智能分基于热度/毛利/退货/价格带/季节窗口/货源难度综合计算。' +
    '填入真实拿货价后毛利与分数更准，上架前请复核竞品到手价与供应商报价。贡献利润未扣房租工资等固定成本与税费。</p>' +
    '</body></html>';
  var w = window.open('', '_blank');
  if (!w) { alert('浏览器拦截了新窗口，请允许本站弹窗后重试。'); return; }
  w.document.write(html); w.document.close();
}

/* ---------- 2. 经营台账 ---------- */
var ledgerEditId = null;
function ledgerItems() { return (state.ledger || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }); }
function ledgerNet(r) { return num(r.sales) - num(r.cost) - num(r.ad); }
function ledgerSummary(list) {
  var s = { orders: 0, sales: 0, cost: 0, ad: 0, returns: 0, net: 0, count: list.length };
  list.forEach(function (r) {
    s.orders += num(r.orders); s.sales += num(r.sales); s.cost += num(r.cost);
    s.ad += num(r.ad); s.returns += num(r.returns); s.net += ledgerNet(r);
  });
  s.netRate = s.sales > 0 ? s.net / s.sales * 100 : 0;
  s.returnRate = s.orders > 0 ? s.returns / s.orders * 100 : 0;
  return s;
}
function ledgerMonth(monthKey) {
  return ledgerItems().filter(function (r) { return String(r.date).slice(0, 7) === monthKey; });
}
function renderLedger() {
  var items = ledgerItems();
  var now = new Date(), mk = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  var month = ledgerSummary(ledgerMonth(mk)), all = ledgerSummary(items);
  var months = {};
  items.forEach(function (r) { var k = String(r.date).slice(0, 7); (months[k] = months[k] || []).push(r); });
  var monthKeys = Object.keys(months).sort().slice(-6);
  var maxAbs = Math.max.apply(null, monthKeys.map(function (k) { return Math.abs(ledgerSummary(months[k]).net); }).concat([1]));
  var edit = ledgerEditId ? items.filter(function (r) { return r.id === ledgerEditId; })[0] : null;
  function v(key, dflt) { return edit ? esc(edit[key]) : (dflt || ''); }
  $('#tab-ledger').innerHTML =
    '<div class="card"><h3>📒 经营台账</h3>' +
    '<p style="color:var(--muted)">按天或按笔记录：净利润 = 销售额 − 成本合计（货款+快递+平台费等）− 广告费。数据保存在本地，记得在「设置」里定期备份。</p>' +
    '<div class="kv">' +
    '<div class="item"><div class="k">本月净利润</div><div class="v" style="color:' + (month.net >= 0 ? 'var(--ok)' : 'var(--bad)') + '">' + money(month.net) + '</div></div>' +
    '<div class="item"><div class="k">本月销售额 / 单量</div><div class="v">' + money(month.sales) + ' · ' + month.orders + ' 单</div></div>' +
    '<div class="item"><div class="k">本月净利率 / 退货率</div><div class="v">' + month.netRate.toFixed(1) + '% / ' + month.returnRate.toFixed(1) + '%</div></div>' +
    '<div class="item"><div class="k">累计净利润（' + all.count + ' 条）</div><div class="v" style="color:' + (all.net >= 0 ? 'var(--ok)' : 'var(--bad)') + '">' + money(all.net) + '</div></div></div>' +
    (monthKeys.length ? '<h4 style="margin:16px 0 8px">近 ' + monthKeys.length + ' 个月净利润趋势</h4>' + monthKeys.map(function (k) {
      var net = ledgerSummary(months[k]).net;
      return '<div class="trend-row"><span>' + k + '</span><div class="sens-bar"><i style="width:' +
        Math.round(Math.abs(net) / maxAbs * 100) + '%;background:' + (net >= 0 ? 'var(--ok)' : 'var(--bad)') + '"></i></div><b>' + money(net) + '</b></div>';
    }).join('') : '') + '</div>' +
    '<div class="card"><h3>' + (edit ? '✏️ 修改记录' : '➕ 记一笔') + '</h3>' +
    '<div class="form-grid">' +
    '<label>日期<input type="date" id="lgDate" value="' + v('date', isoToday()) + '"></label>' +
    '<label>单品<input type="text" id="lgProduct" list="lgProducts" placeholder="如 护肤面霜套装" value="' + v('product') + '">' +
    '<datalist id="lgProducts">' + D.products.map(function (p) { return '<option value="' + esc(p.name) + '">'; }).join('') + '</datalist></label>' +
    '<label>单量<input type="number" id="lgOrders" min="0" value="' + v('orders') + '"></label>' +
    '<label>销售额 ¥<input type="number" id="lgSales" min="0" step="0.01" value="' + v('sales') + '"></label>' +
    '<label>成本合计 ¥<input type="number" id="lgCost" min="0" step="0.01" placeholder="货款+快递+平台费" value="' + v('cost') + '"></label>' +
    '<label>广告费 ¥<input type="number" id="lgAd" min="0" step="0.01" value="' + v('ad') + '"></label>' +
    '<label>退货单量<input type="number" id="lgReturns" min="0" value="' + v('returns') + '"></label></div>' +
    '<div class="linkrow"><button class="btn primary" id="lgSave">' + (edit ? '保存修改' : '添加记录') + '</button>' +
    (edit ? '<button class="btn" id="lgCancel">取消修改</button>' : '') +
    '<button class="btn" id="lgCsv">⬇ 导出台账 CSV</button></div></div>' +
    '<div class="card"><h3>记录列表（' + items.length + ' 条）</h3>' +
    (items.length ? '<div class="table-wrap"><table><tr><th>日期</th><th>单品</th><th>单量</th><th>销售额</th><th>成本</th><th>广告费</th><th>退货</th><th>净利润</th><th>净利率</th><th>操作</th></tr>' +
      items.map(function (r) {
        var net = ledgerNet(r);
        return '<tr><td>' + esc(r.date) + '</td><td>' + esc(r.product || '—') + '</td><td>' + num(r.orders) + '</td>' +
          '<td>' + money(num(r.sales)) + '</td><td>' + money(num(r.cost)) + '</td><td>' + money(num(r.ad)) + '</td>' +
          '<td>' + num(r.returns) + (num(r.orders) ? '（' + (num(r.returns) / num(r.orders) * 100).toFixed(1) + '%）' : '') + '</td>' +
          '<td style="font-weight:700;color:' + (net >= 0 ? 'var(--ok)' : 'var(--bad)') + '">' + money(net) + '</td>' +
          '<td>' + (num(r.sales) ? (net / num(r.sales) * 100).toFixed(1) + '%' : '—') + '</td>' +
          '<td><button class="btn small" data-lg-edit="' + r.id + '">改</button> <button class="btn small" data-lg-del="' + r.id + '">删</button></td></tr>';
      }).join('') + '</table></div>' +
      '<h4 style="margin:16px 0 8px">按月汇总</h4><div class="table-wrap"><table><tr><th>月份</th><th>单量</th><th>销售额</th><th>成本</th><th>广告费</th><th>退货率</th><th>净利润</th><th>净利率</th></tr>' +
      Object.keys(months).sort().reverse().map(function (k) {
        var s = ledgerSummary(months[k]);
        return '<tr><td>' + k + '</td><td>' + s.orders + '</td><td>' + money(s.sales) + '</td><td>' + money(s.cost) + '</td><td>' + money(s.ad) +
          '</td><td>' + s.returnRate.toFixed(1) + '%</td><td style="font-weight:700;color:' + (s.net >= 0 ? 'var(--ok)' : 'var(--bad)') + '">' + money(s.net) +
          '</td><td>' + s.netRate.toFixed(1) + '%</td></tr>';
      }).join('') + '</table></div>'
      : '<p style="color:var(--muted)">还没有记录。上架出单后把每天的单量、销售额、成本、广告费记进来，助手里问「这个月赚了多少」就能直接答。</p>') + '</div>';
  $('#lgSave').onclick = function () {
    var rec = {
      id: edit ? edit.id : uid(), date: $('#lgDate').value || isoToday(),
      product: $('#lgProduct').value.trim(), orders: num($('#lgOrders').value),
      sales: num($('#lgSales').value), cost: num($('#lgCost').value),
      ad: num($('#lgAd').value), returns: num($('#lgReturns').value)
    };
    if (!rec.sales && !rec.orders) { alert('至少填单量或销售额再保存。'); return; }
    if (rec.orders < 0 || rec.sales < 0 || rec.cost < 0 || rec.ad < 0 || rec.returns < 0) { alert('台账数字不能为负数，请检查后保存。'); return; }
    if (rec.orders > 0 && rec.returns > rec.orders) { alert('退货单量不能大于单量，请核对后再保存。'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) { alert('日期格式不对，请重新选择日期。'); return; }
    state.ledger = state.ledger || [];
    if (edit) state.ledger = state.ledger.map(function (r) { return r.id === rec.id ? rec : r; });
    else state.ledger.push(rec);
    ledgerEditId = null; saveState(); renderLedger();
  };
  var cancel = $('#lgCancel'); if (cancel) cancel.onclick = function () { ledgerEditId = null; renderLedger(); };
  $('#lgCsv').onclick = function () {
    if (!items.length) { alert('台账还是空的，先记一笔再导出。'); return; }
    downloadCsv([['日期', '单品', '单量', '销售额', '成本合计', '广告费', '退货单量', '净利润', '净利率%', '退货率%']].concat(
      items.map(function (r) {
        var net = ledgerNet(r);
        return [r.date, r.product || '', num(r.orders), num(r.sales), num(r.cost), num(r.ad), num(r.returns),
          Math.round(net * 100) / 100, num(r.sales) ? Math.round(net / num(r.sales) * 1000) / 10 : '',
          num(r.orders) ? Math.round(num(r.returns) / num(r.orders) * 1000) / 10 : ''];
      })), '经营台账_' + isoToday() + '.csv');
  };
  $all('[data-lg-edit]').forEach(function (b) { b.onclick = function () { ledgerEditId = b.dataset.lgEdit; renderLedger(); window.scrollTo(0, 0); }; });
  $all('[data-lg-del]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('删除这条台账记录？')) return;
      state.ledger = (state.ledger || []).filter(function (r) { return r.id !== b.dataset.lgDel; });
      if (ledgerEditId === b.dataset.lgDel) ledgerEditId = null;
      saveState(); renderLedger();
    };
  });
}

/* ---------- 3. 供应商与达人通讯录 ---------- */
var contactEditId = null, contactFilter = { q: '', type: '' };
function renderContacts() {
  var all = state.contacts || [];
  var list = all.filter(function (c) {
    if (contactFilter.type && c.type !== contactFilter.type) return false;
    if (contactFilter.q && (c.name + c.platform + c.products + c.note).toLowerCase().indexOf(contactFilter.q.toLowerCase()) < 0) return false;
    return true;
  });
  var edit = contactEditId ? all.filter(function (c) { return c.id === contactEditId; })[0] : null;
  function v(k) { return edit ? esc(edit[k]) : ''; }
  function stars(n) { var s = ''; for (var i = 1; i <= 5; i++) s += i <= num(n) ? '★' : '☆'; return s; }
  $('#tab-contacts').innerHTML =
    '<div class="card"><h3>🤝 供应商与达人通讯录（' + all.length + ' 条）</h3>' +
    '<p style="color:var(--muted)">询价比价、达人合作都记在这里：报价/佣金、评级、备注一目了然。数据保存在本地。</p>' +
    '<div class="filter-grid"><input id="ctSearch" type="search" placeholder="搜索名称 / 平台 / 合作品 / 备注…" value="' + esc(contactFilter.q) + '">' +
    '<select id="ctType"><option value="">全部类型</option>' +
    ['供应商', '达人'].map(function (t) { return '<option' + (contactFilter.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="card"><h3>' + (edit ? '✏️ 修改联系人' : '➕ 新增联系人') + '</h3><div class="form-grid">' +
    '<label>类型<select id="ctFType">' + ['供应商', '达人'].map(function (t) { return '<option' + (edit && edit.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
    '<label>名称<input type="text" id="ctName" placeholder="如 义乌XX饰品厂 / 小红书达人XX" value="' + v('name') + '"></label>' +
    '<label>平台/渠道<input type="text" id="ctPlatform" placeholder="1688 / 抖音 / 小红书…" value="' + v('platform') + '"></label>' +
    '<label>联系方式<input type="text" id="ctContact" placeholder="微信 / 电话 / 店铺链接" value="' + v('contact') + '"></label>' +
    '<label>合作品<input type="text" id="ctProducts" placeholder="如 护肤面霜、宠物窝" value="' + v('products') + '"></label>' +
    '<label>报价/佣金<input type="text" id="ctQuote" placeholder="如 拿货¥18.5 / 佣金20%" value="' + v('quote') + '"></label>' +
    '<label>评级<select id="ctRating">' + [5, 4, 3, 2, 1].map(function (n) { return '<option value="' + n + '"' + (edit && num(edit.rating) === n ? ' selected' : '') + '>' + stars(n) + ' ' + n + '分</option>'; }).join('') + '</select></label>' +
    '<label>备注<input type="text" id="ctNote" placeholder="交期、起订量、合作注意事项" value="' + v('note') + '"></label></div>' +
    '<div class="linkrow"><button class="btn primary" id="ctSave">' + (edit ? '保存修改' : '添加联系人') + '</button>' +
    (edit ? '<button class="btn" id="ctCancel">取消修改</button>' : '') + '</div></div>' +
    '<div class="card"><h3>列表（' + list.length + ' 条）</h3>' +
    (list.length ? '<div class="table-wrap"><table><tr><th>类型</th><th>名称</th><th>平台</th><th>联系方式</th><th>合作品</th><th>报价/佣金</th><th>评级</th><th>备注</th><th>操作</th></tr>' +
      list.map(function (c) {
        return '<tr><td><span class="badge">' + esc(c.type) + '</span></td><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.platform || '—') +
          '</td><td style="word-break:break-all">' + esc(c.contact || '—') + '</td><td>' + esc(c.products || '—') + '</td><td>' + esc(c.quote || '—') +
          '</td><td style="color:#f59e0b;white-space:nowrap">' + stars(c.rating) + '</td><td>' + esc(c.note || '—') + '</td>' +
          '<td><button class="btn small" data-ct-edit="' + c.id + '">改</button> <button class="btn small" data-ct-del="' + c.id + '">删</button></td></tr>';
      }).join('') + '</table></div>'
      : '<p style="color:var(--muted)">' + (all.length ? '没有符合筛选的联系人。' : '通讯录还是空的。询价时把供应商报价记进来，下次比价不用翻聊天记录。') + '</p>') + '</div>';
  $('#ctSearch').addEventListener('input', function (e) {
    contactFilter.q = e.target.value;
    var pos = e.target.selectionStart; renderContacts();
    var el = $('#ctSearch'); el.focus(); el.setSelectionRange(pos, pos);
  });
  $('#ctType').onchange = function (e) { contactFilter.type = e.target.value; renderContacts(); };
  $('#ctSave').onclick = function () {
    var name = $('#ctName').value.trim();
    if (!name) { alert('先填名称再保存。'); return; }
    var rec = {
      id: edit ? edit.id : uid(), type: $('#ctFType').value, name: name,
      platform: $('#ctPlatform').value.trim(), contact: $('#ctContact').value.trim(),
      products: $('#ctProducts').value.trim(), quote: $('#ctQuote').value.trim(),
      rating: num($('#ctRating').value), note: $('#ctNote').value.trim()
    };
    state.contacts = state.contacts || [];
    if (edit) state.contacts = state.contacts.map(function (c) { return c.id === rec.id ? rec : c; });
    else state.contacts.push(rec);
    contactEditId = null; saveState(); renderContacts();
  };
  var cancel = $('#ctCancel'); if (cancel) cancel.onclick = function () { contactEditId = null; renderContacts(); };
  $all('[data-ct-edit]').forEach(function (b) { b.onclick = function () { contactEditId = b.dataset.ctEdit; renderContacts(); window.scrollTo(0, 0); }; });
  $all('[data-ct-del]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('删除这个联系人？')) return;
      state.contacts = (state.contacts || []).filter(function (c) { return c.id !== b.dataset.ctDel; });
      if (contactEditId === b.dataset.ctDel) contactEditId = null;
      saveState(); renderContacts();
    };
  });
}

/* ---------- 4. 内容排期日历 ---------- */
var SCHED_TYPES = ['短视频', '直播', '上新', '其他'];
var SCHED_STATUS = ['待拍', '已拍', '已发'];
function scheduleItems() {
  return (state.schedule || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
}
function dueSchedule() {
  var today = isoToday();
  return scheduleItems().filter(function (s) { return s.date <= today && s.status !== '已发'; });
}
function renderSchedule() {
  var items = scheduleItems(), today = isoToday();
  var due = dueSchedule().length;
  $('#tab-schedule').innerHTML =
    '<div class="card"><h3>🗓 内容排期</h3>' +
    '<p style="color:var(--muted)">排短视频 / 直播 / 上新计划。到期未发的会自动进「今日待办」提醒。' +
    (due ? '<b style="color:var(--bad)">当前有 ' + due + ' 条到期未发。</b>' : '') + '</p>' +
    '<div class="form-grid">' +
    '<label>日期<input type="date" id="scDate" value="' + today + '"></label>' +
    '<label>类型<select id="scType">' + SCHED_TYPES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></label>' +
    '<label>关联单品<input type="text" id="scProduct" list="scProducts" placeholder="可选">' +
    '<datalist id="scProducts">' + D.products.map(function (p) { return '<option value="' + esc(p.name) + '">'; }).join('') + '</datalist></label>' +
    '<label>标题/主题<input type="text" id="scTitle" placeholder="如 护肤面霜开箱测评"></label>' +
    '<label>状态<select id="scStatus">' + SCHED_STATUS.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></label></div>' +
    '<div class="linkrow"><button class="btn primary" id="scAdd">添加排期</button></div></div>' +
    '<div class="card"><h3>排期列表（' + items.length + ' 条）</h3>' +
    (items.length ? items.map(function (s) {
      var overdue = s.date < today && s.status !== '已发';
      var isToday = s.date === today && s.status !== '已发';
      return '<div class="check-item"><div style="flex:1"><b>' + esc(s.date) + (overdue ? ' <span style="color:var(--bad)">已逾期</span>' : (isToday ? ' <span style="color:var(--warn)">今天到期</span>' : '')) +
        ' · ' + esc(s.type) + ' · ' + esc(s.title || '（无标题）') + '</b>' +
        (s.product ? '<div class="action" style="color:var(--muted)">单品：' + esc(s.product) + '</div>' : '') + '</div>' +
        '<select data-sc-status="' + s.id + '">' + SCHED_STATUS.map(function (t) { return '<option' + (s.status === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select>' +
        '<button class="btn small" data-sc-del="' + s.id + '">删</button></div>';
    }).join('') : '<p style="color:var(--muted)">还没有排期。先排本周的短视频和直播，到期会自动提醒。</p>') + '</div>';
  $('#scAdd').onclick = function () {
    var title = $('#scTitle').value.trim(), product = $('#scProduct').value.trim();
    if (!title && !product) { alert('至少填标题或关联单品。'); return; }
    if (!$('#scDate').value) { alert('请选择排期日期。'); return; }
    state.schedule = state.schedule || [];
    state.schedule.push({ id: uid(), date: $('#scDate').value || today, type: $('#scType').value, product: product, title: title, status: $('#scStatus').value });
    saveState(); renderSchedule();
  };
  $all('[data-sc-status]').forEach(function (sel) {
    sel.onchange = function () {
      state.schedule = (state.schedule || []).map(function (s) {
        if (s.id === sel.dataset.scStatus) s.status = sel.value;
        return s;
      });
      saveState(); renderSchedule();
    };
  });
  $all('[data-sc-del]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('删除这条排期？')) return;
      state.schedule = (state.schedule || []).filter(function (s) { return s.id !== b.dataset.scDel; });
      saveState(); renderSchedule();
    };
  });
}

/* ---------- 5. 榜单批量操作 ---------- */
var batchMode = false, batchSel = {};
function batchSelectedList() { return D.products.filter(function (p) { return batchSel[p.id]; }); }
function updateBatchBar() {
  var bar = $('#batchBar'); if (!bar) return;
  bar.classList.toggle('hidden', !batchMode);
  var n = batchSelectedList().length;
  var el = $('#batchCount'); if (el) el.textContent = '已选 ' + n + ' 个';
  var btn = $('#batchToggle'); if (btn) btn.textContent = batchMode ? '✕ 退出多选' : '☑ 批量操作';
  ['batchFav', 'batchFollowApply', 'batchExport'].forEach(function (id) {
    var b = $('#' + id); if (b) b.disabled = !n;
  });
}
function initBatch() {
  var toggle = $('#batchToggle'); if (!toggle) return;
  toggle.onclick = function () { batchMode = !batchMode; if (!batchMode) batchSel = {}; updateBatchBar(); renderBoard(); };
  $('#batchAll').onclick = function () {
    filteredProducts().forEach(function (p) { batchSel[p.id] = true; });
    updateBatchBar(); renderBoard();
  };
  $('#batchClear').onclick = function () { batchSel = {}; updateBatchBar(); renderBoard(); };
  $('#batchFav').onclick = function () {
    var list = batchSelectedList();
    if (!list.length) { alert('先勾选单品再批量收藏。'); return; }
    list.forEach(function (p) { state.favorites[p.id] = true; });
    saveState(); renderBoard(); updateBatchBar();
    alert('已收藏 ' + list.length + ' 个单品，进「我的选品池」可横向对比。');
  };
  $('#batchFollowApply').onclick = function () {
    var list = batchSelectedList(), val = $('#batchFollow').value;
    if (!list.length) { alert('先勾选单品再批量改跟进状态。'); return; }
    list.forEach(function (p) { state.follow[p.id] = val; });
    saveState(); renderBoard(); updateBatchBar();
    alert('已把 ' + list.length + ' 个单品的跟进状态改为「' + FOLLOW[val] + '」。');
  };
  $('#batchExport').onclick = function () {
    var list = batchSelectedList();
    if (!list.length) { alert('先勾选单品再导出。'); return; }
    exportList(list, '选中' + list.length + '个单品');
  };
  updateBatchBar();
}

/* ---------- 6. 智能助手新意图 ---------- */
function assistantExtra(q) {
  var text = q.trim();
  /* 台账利润查询 */
  if (/台账|赚了|赚多少|净利润|净赚|销售额|营业额|利润多少/.test(text) && !/毛利最高|利润最高|这个品|该品|单品/.test(text)) {
    var items = ledgerItems();
    if (!items.length) return { text: '台账还是空的，没法算赚了多少。去「📒 台账」页把每天的单量、销售额、成本、广告费记进来，再问我「这个月赚了多少」。', cards: [] };
    var now = new Date();
    var label, list;
    if (/上个?月/.test(text)) {
      var pm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      var pmk = pm.getFullYear() + '-' + String(pm.getMonth() + 1).padStart(2, '0');
      label = '上个月（' + pmk + '）'; list = ledgerMonth(pmk);
    } else if (/今年|全年|累计|总共|一共/.test(text)) {
      label = '累计'; list = items;
    } else {
      var mk = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      label = '这个月（' + mk + '）'; list = ledgerMonth(mk);
    }
    if (!list.length) return { text: label + '台账里没有记录。去「📒 台账」页补记后我再帮你算。', cards: [] };
    var s = ledgerSummary(list);
    var byProduct = {};
    list.forEach(function (r) { var k = r.product || '未标注单品'; byProduct[k] = (byProduct[k] || 0) + ledgerNet(r); });
    var top = Object.keys(byProduct).sort(function (a, b) { return byProduct[b] - byProduct[a]; })[0];
    return { text: '📒 ' + label + '：净利润 ' + money(s.net) + '（净利率 ' + s.netRate.toFixed(1) + '%）\n' +
      '销售额 ' + money(s.sales) + ' · ' + s.orders + ' 单 · 成本 ' + money(s.cost) + ' · 广告费 ' + money(s.ad) +
      ' · 退货率 ' + s.returnRate.toFixed(1) + '%（' + s.count + ' 条记录）\n' +
      '最赚钱的单品：' + top + '（净利润 ' + money(byProduct[top]) + '）。明细看「📒 台账」页。', cards: [] };
  }
  /* 选品池推进建议 */
  if (/选品池|先做哪个|先推进|推进顺序|优先做/.test(text)) {
    var pool = poolProducts();
    if (!pool.length) return { text: '选品池还是空的。先从智能推荐里收藏 2–3 个品进选品池，我再帮你排推进顺序。当前最高分：',
      cards: topBy(function (p) { return smartScore(p).total; }, 3) };
    var sorted = pool.slice().sort(function (a, b) {
      function w(p) { var v = judgeTest(p).verdict; return smartScore(p).total + (v === 'scale' ? 30 : (v === 'stop' ? -40 : 0)); }
      return w(b) - w(a);
    });
    return { text: '🎯 选品池共 ' + pool.length + ' 个品，推进顺序建议：\n' + sorted.map(function (p, i) {
      var s = smartScore(p), pr = productProfit(p);
      return (i + 1) + '. ' + p.name + '（' + PF[p.platform] + '，智能分 ' + s.total + '，毛利 ' + pr.marginPct.toFixed(1) +
        '%，测款：' + VERDICT[judgeTest(p).verdict] + '）→ ' + s.next +
        (pr.marginPct < 20 ? '；⚠️ 毛利率低于20%，先压成本' : '');
    }).join('\n') + '\n先集中精力推进第 1 个，别同时开太多线。', cards: sorted.slice(0, 3) };
  }
  /* 今日待办汇总 */
  if (/今天做什么|今日待办|今天.*任务|待办/.test(text)) {
    var tasks = buildTodos();
    var done = (state.todoDone || {})[todayKey()] || {};
    var left = tasks.filter(function (t) { return !done[t.id]; });
    if (!tasks.length) return { text: '✅ 今天没有待办。去智能推荐挑个品推进，或在「🗓 排期」里排本周内容。', cards: [] };
    return { text: '✅ 今日待办 ' + tasks.length + ' 项，已完成 ' + (tasks.length - left.length) + ' 项。' +
      (left.length ? '还剩：\n' + left.map(function (t) { return '· ' + t.ico + ' ' + t.title; }).join('\n') +
        '\n去「✅ 今日待办」页逐项勾选完成。' : '全部完成了，干得漂亮。'), cards: [] };
  }
  /* 活动倒计时 */
  if (/倒计时|还有几天|几天后/.test(text)) {
    var future = alertEvents().filter(function (e) { return e.days >= 0; });
    if (!future.length) return { text: '近期活动节点都已过，详情看「🔔 预警」页。', cards: [] };
    return { text: '📅 活动倒计时：\n' + future.map(function (e) {
      return '· ' + e.title + '（' + e.dateText + '）：' + (e.days === 0 ? '就是今天' : '还有 ' + e.days + ' 天');
    }).join('\n'), cards: [] };
  }
  return null;
}


/* ---------- 页签与初始化 ---------- */
function switchTab(name) {
  $all('#tabs button').forEach(function (b) {
    b.classList.toggle('active', b.dataset.tab === name);
    b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false');
  });
  $all('.tabpage').forEach(function (s) { s.classList.toggle('active', s.id === 'tab-' + name); });
  if (name === 'smart') renderSmart();
  if (name === 'pool') renderPool();
  if (name === 'todo') renderTodo();
  $all('#bottomNav button').forEach(function (b) {
    b.classList.toggle('active', b.dataset.tab === name);
    if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (name === 'assistant') renderAssistant();
  if (name === 'alerts') renderAlerts();
  if (name === 'compare') renderCompare();
  if (name === 'checklist') renderChecklist();
  if (name === 'creative' && !$('#tab-creative').innerHTML) renderCreative();
  if (name === 'ledger') renderLedger();
  if (name === 'contacts') renderContacts();
  if (name === 'schedule') renderSchedule();
  if (name === 'settings') renderSettings();
  window.scrollTo(0, 0);
}
document.addEventListener('DOMContentLoaded', function () {
  applyTheme(state.theme || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('#themeBtn').onclick = function () { applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); state.theme = document.documentElement.dataset.theme; saveState(); };
  $all('#bottomNav button').forEach(function (b) { b.onclick = function () { switchTab(b.dataset.tab); }; });
  initBoard();
  initBatch();
  updateAlertBadge();
  $all('#tabs button').forEach(function (b) { b.onclick = function () { switchTab(b.dataset.tab); }; });
  $('#exportBtn').onclick = exportExcel;
  var gb = $('#guideBtn'); if (gb) gb.onclick = function () { showGuide(0); };
  var gn = $('#guideNext'); if (gn) gn.onclick = function () { if (guideStep >= GUIDE_STEPS.length - 1) hideGuide(); else showGuide(guideStep + 1); };
  var gs = $('#guideSkip'); if (gs) gs.onclick = hideGuide;
  if (!state.guideSeen) showGuide(0);
  $('#drawerClose').onclick = closeDetail;
  $('#drawerMask').onclick = closeDetail;
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!$('#guideOverlay').classList.contains('hidden')) hideGuide();
    else closeDetail();
  });
});
})();
