/* 电商全品工作台 · 纯前端版
 * 数据：js/data.js 中的 window.WORKBENCH_DATA（导出快照）
 * 用户状态：localStorage（收藏/跟进/利润输入/执行进度/测款记录/链接/清单/素材记录）
 */
(function () {
'use strict';
var D = window.WORKBENCH_DATA;
var PF = { pdd: '拼多多', jd: '京东', dy: '抖音', tb: '淘宝/天猫' };
var HEAT = { strong: '强信号', high: '高热度', medium: '中热度' };
var RISK = { low: '退货低风险', medium: '退货中风险', high: '退货高风险' };
var FOLLOW = { none: '未跟进', watching: '观察中', sourcing: '找货源中', listed: '已上架', dropped: '放弃' };
var VERDICT = { untested: '未测款', pending: '待样本', optimize: '优化中', scale: '可放量', stop: '建议止损' };

/* ---------- 状态 ---------- */
var LS_KEY = 'ecom-workbench-state-v1';
var state = loadState();
function loadState() {
  try {
    var s = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    return Object.assign({ favorites: {}, follow: {}, profitInputs: {}, execution: {}, testRounds: {}, competitorLinks: {}, sourcingLinks: {}, checklistDone: {}, creativeRecords: [] }, s);
  } catch (e) { return { favorites: {}, follow: {}, profitInputs: {}, execution: {}, testRounds: {}, competitorLinks: {}, sourcingLinks: {}, checklistDone: {}, creativeRecords: [] }; }
}
function saveState() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {} }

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
  var saved = state.profitInputs[p.id] || {};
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
function testRounds(p) { return state.testRounds[p.id] || []; }
function judgeTest(p) {
  var rounds = testRounds(p), th = p.testReview.thresholds, be = productProfit(p).breakevenRoi;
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
    if (q && (p.name + p.category + p.heatSignal + p.breakdown.searchKeyword).indexOf(q) < 0) return false;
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
      default: return pfOrder[a.platform] - pfOrder[b.platform] || a.rank - b.rank;
    }
  });
  return list;
}
function renderBoard() {
  var list = filteredProducts();
  $('#countText').textContent = '当前筛选 ' + list.length + ' 个单品（导出 Excel 导出的是当前筛选结果）';
  $('#productList').innerHTML = list.map(function (p) {
    var pr = productProfit(p), ex = execState(p), v = judgeTest(p).verdict;
    return '<article class="pcard" data-id="' + p.id + '">' +
      '<div class="row1"><h3>' + esc(p.name) + '</h3><span class="rank">#' + p.rank + '</span></div>' +
      '<div class="badges"><span class="badge pf">' + PF[p.platform] + '</span>' +
      '<span class="badge">' + esc(p.category) + '</span>' +
      '<span class="badge ' + p.heatLevel + '">' + HEAT[p.heatLevel] + '</span>' +
      '<span class="badge risk-' + p.returnRisk + '">退货 ' + esc(p.returnText) + '</span>' +
      '<span class="badge ' + pr.health + '">毛利 ' + pr.marginPct.toFixed(1) + '% · ' + pr.healthLabel + '</span>' +
      '<span class="badge ' + v + '">' + VERDICT[v] + '</span>' +
      (ex.doneCount ? '<span class="badge">执行 ' + ex.doneCount + '/' + ex.total + ' 步</span>' : '') +
      (state.follow[p.id] && state.follow[p.id] !== 'none' ? '<span class="badge">' + FOLLOW[state.follow[p.id]] + '</span>' : '') +
      '</div>' +
      '<div><span class="price">¥' + esc(p.priceText) + '</span> <span class="meta">参考客单价</span>' +
      (state.favorites[p.id] ? ' <span style="color:#f59e0b">★ 已收藏</span>' : '') + '</div>' +
      '<p class="signal">' + esc(p.heatSignal) + '</p>' +
      '<p class="meta">热度来源：' + esc(p.heatSource) + '</p></article>';
  }).join('') || '<div class="card">没有符合筛选的单品，换个条件试试。</div>';
  $all('.pcard').forEach(function (c) { c.onclick = function () { openDetail(Number(c.dataset.id)); }; });
}

/* ---------- 单品详情 ---------- */
var curId = null;
function openDetail(id) {
  curId = id;
  renderDetail();
  $('#drawer').classList.remove('hidden');
  $('#drawerMask').classList.remove('hidden');
  $('#drawer').scrollTop = 0;
}
function closeDetail() {
  $('#drawer').classList.add('hidden');
  $('#drawerMask').classList.add('hidden');
  renderBoard();
}
function listHtml(arr) { return '<ol>' + (arr || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'; }
function linksHtml(p, kind) {
  var links = (kind === 'competitor' ? state.competitorLinks[p.id] : state.sourcingLinks[p.id]) || [];
  if (!links.length) return '<p class="meta" style="color:var(--muted)">还没有保存的链接，在下方粘贴添加。</p>';
  return links.map(function (l, i) {
    return '<div class="saved-link"><span><a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.url) + '</a>' +
      (l.note ? '<br><small>' + esc(l.note) + '</small>' : '') +
      (l.price ? '<br><small>拿货价：' + esc(l.price) + '</small>' : '') +
      '</span><button class="btn small" data-del-link="' + kind + ':' + i + '">删除</button></div>';
  }).join('');
}
function renderDetail() {
  var p = byId(curId); if (!p) return;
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
  html += '<div class="follow-row"><button class="star' + (fav ? ' on' : '') + '" id="favBtn" title="收藏">★</button>' +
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
    '<div class="linkrow"><input type="url" id="compUrl" placeholder="粘贴竞品链接"><input type="text" id="compNote" placeholder="备注（价格/SKU/销量）"><button class="btn small" id="addComp">保存竞品链接</button></div>' +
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
    '<div id="profitResult">' + profitResultHtml(pr) + '</div></div>';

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
    '<div class="linkrow"><input type="url" id="srcUrl" placeholder="粘贴 1688/供应商链接"><input type="text" id="srcNote" placeholder="备注"><input type="text" id="srcPrice" placeholder="拿货价" style="flex:0 1 110px"><button class="btn small" id="addSrc">保存货源</button></div></div>';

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
    '<h4>录入新一轮</h4><div class="form-grid">' +
    [['date', '日期', 'date'], ['version', '主图/素材版本', 'text'], ['impressions', '展现量', 'number'], ['ctr', '点击率 %', 'number'],
     ['addRate', '加购率 %', 'number'], ['convRate', '支付转化率 %', 'number'], ['roi', '实际 ROI', 'number'],
     ['adSpend', '广告花费（元）', 'number'], ['orders', '成交单量', 'number'], ['returnRate', '实测退货率 %', 'number'], ['note', '备注', 'text']
    ].map(function (f) { return '<label>' + f[1] + '<input type="' + f[2] + '" data-round="' + f[0] + '"></label>'; }).join('') +
    '</div><div class="linkrow"><button class="btn primary small" id="addRound">保存这一轮并判断</button></div></div>';

  $('#drawerBody').innerHTML = html;
  bindDetail(p);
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
  $('#favBtn').onclick = function () { state.favorites[p.id] = !state.favorites[p.id]; saveState(); renderDetail(); };
  $('#followSel').onchange = function (e) { state.follow[p.id] = e.target.value; saveState(); };
  $('#toCreative').onclick = function () { closeDetail(); switchTab('creative'); prefillCreative(p); };
  function addLink(kind, urlId, noteId, priceId) {
    var url = $(urlId).value.trim(); if (!url) { alert('先粘贴链接'); return; }
    var store = kind === 'competitor' ? state.competitorLinks : state.sourcingLinks;
    store[p.id] = store[p.id] || [];
    store[p.id].push({ url: url, note: $(noteId).value.trim(), price: priceId ? $(priceId).value.trim() : '' });
    saveState(); renderDetail();
  }
  $('#addComp').onclick = function () { addLink('competitor', '#compUrl', '#compNote'); };
  $('#addSrc').onclick = function () { addLink('sourcing', '#srcUrl', '#srcNote', '#srcPrice'); };
  $all('[data-del-link]').forEach(function (b) {
    b.onclick = function () {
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
    i.addEventListener('input', function () { $('#profitResult').innerHTML = profitResultHtml(calcProfit(readProfit())); });
  });
  $('#saveProfit').onclick = function () { state.profitInputs[p.id] = readProfit(); saveState(); renderDetail(); };
  $('#resetProfit').onclick = function () { delete state.profitInputs[p.id]; saveState(); renderDetail(); };
  $('#execStart').onchange = function (e) {
    state.execution[p.id] = state.execution[p.id] || { done: {}, startDate: '' };
    state.execution[p.id].startDate = e.target.value; saveState(); renderDetail();
  };
  $all('[data-step]').forEach(function (c) {
    c.onchange = function () {
      state.execution[p.id] = state.execution[p.id] || { done: {}, startDate: '' };
      state.execution[p.id].done[c.dataset.step] = c.checked; saveState();
      if (c.checked && c.dataset.step.indexOf('sku') >= 0 && confirm('已勾选上架步骤，把跟进状态改为「已上架」？')) state.follow[p.id] = 'listed';
      saveState(); renderDetail();
    };
  });
  $('#addRound').onclick = function () {
    var r = {};
    $all('[data-round]').forEach(function (i) { r[i.dataset.round] = i.value; });
    if (!r.date) r.date = new Date().toISOString().slice(0, 10);
    state.testRounds[p.id] = state.testRounds[p.id] || [];
    state.testRounds[p.id].push(r); saveState(); renderDetail();
  };
  $all('[data-del-round]').forEach(function (b) {
    b.onclick = function () { state.testRounds[p.id].splice(Number(b.dataset.delRound), 1); saveState(); renderDetail(); };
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
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportExcel() {
  var list = filteredProducts();
  var sheets = exportRows(list);
  var date = new Date().toISOString().slice(0, 10);
  var pfName = curPlatform ? PF[curPlatform] : '全部平台';
  if (window.XLSX) {
    var wb = XLSX.utils.book_new();
    Object.keys(sheets).forEach(function (name) {
      var ws = XLSX.utils.aoa_to_sheet(sheets[name]);
      ws['!cols'] = sheets[name][0].map(function (h) { return { wch: Math.min(42, Math.max(12, String(h).length * 2 + 6)) }; });
      ws['!freeze'] = { xSplit: 0, ySplit: 1 };
      XLSX.utils.book_append_sheet(wb, ws, name);
    });
    XLSX.writeFile(wb, '电商全品工作台_' + pfName + '_' + date + '.xlsx');
  } else {
    /* 离线降级：导出榜单 CSV（UTF-8 BOM，Excel 可直接打开） */
    var csv = sheets['榜单总览'].map(function (row) {
      return row.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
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
    '<div class="upload-zone" id="crDrop">点击或拖拽图片到这里上传<input type="file" id="crFiles" accept="image/*" multiple hidden></div>' +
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
      return '<div class="style-card' + (k === creative.style ? ' active' : '') + '" data-style="' + k + '" style="background:linear-gradient(135deg,' + STYLES[k].bg[0] + ',' + STYLES[k].bg[1] + ');color:' + STYLES[k].ink + '">' + STYLES[k].name + '</div>';
    }).join('') + '</div>' +
    '<div class="linkrow" style="margin-top:16px"><button class="btn primary" id="crGenerate">🎨 一键生成素材包</button>' +
    '<button class="btn" id="crDownloadAll" disabled>打包下载全部</button></div>' +
    '<p style="color:var(--muted);font-size:13px">平台规范：拼多多/淘宝 800×800（淘宝前五张入搜索展示）、京东 800×800 共 6 张且第 1 张白底图、抖音 900×1200 竖版；详情图宽 750px。文字克制、不遮挡产品主体。</p>' +
    '<div class="gallery" id="crGallery"></div></div>' +
    '<div class="card"><h3>生成记录（只存文字与参数）</h3><div id="crRecords"></div></div>';
  bindCreative();
  renderCreativeRecords();
}
function renderCreativeRecords() {
  var el = $('#crRecords'); if (!el) return;
  el.innerHTML = state.creativeRecords.length ? state.creativeRecords.map(function (r, i) {
    return '<div class="saved-link"><span>' + esc(r.time) + ' · ' + PF[r.platform] + ' · ' + esc(r.name || '未命名') + ' · ' + STYLES[r.style].name + '</span>' +
      '<span><button class="btn small" data-cr-restore="' + i + '">恢复填写</button> <button class="btn small" data-cr-del="' + i + '">删除</button></span></div>';
  }).join('') : '<p style="color:var(--muted)">暂无记录。</p>';
  $all('[data-cr-restore]').forEach(function (b) {
    b.onclick = function () {
      var r = state.creativeRecords[Number(b.dataset.crRestore)];
      $('#crPlatform').value = r.platform; $('#crName').value = r.name; $('#crCategory').value = r.category;
      $('#crPrice').value = r.price; $('#crEventPrice').value = r.eventPrice; $('#crAudience').value = r.audience;
      $('#crPromo').value = r.promo; $('#crFeatures').value = r.features; $('#crPoints').value = r.points; $('#crSpecs').value = r.specs;
      creative.style = r.style; renderCreative();
      $('#crPlatform').value = r.platform; $('#crName').value = r.name; $('#crPoints').value = r.points;
      window.scrollTo(0, 0);
    };
  });
  $all('[data-cr-del]').forEach(function (b) {
    b.onclick = function () { state.creativeRecords.splice(Number(b.dataset.crDel), 1); saveState(); renderCreativeRecords(); };
  });
}
function prefillCreative(p) {
  var sel = $('#crProduct'); if (sel) sel.value = p.id;
  $('#crPlatform').value = p.platform;
  $('#crName').value = p.breakdown.searchKeyword || p.name;
  $('#crCategory').value = p.category;
  $('#crPrice').value = p.priceHigh;
  $('#crEventPrice').value = p.priceLow;
  $('#crPoints').value = [p.breakdown.mainImageExample.split('「')[1] ? p.breakdown.mainImageExample.split('「')[1].split('」')[0] : p.name,
    p.suggestion].join('\n');
  $('#crSpecs').value = p.breakdown.skuText;
}
function bindCreative() {
  var drop = $('#crDrop'), files = $('#crFiles');
  drop.onclick = function () { files.click(); };
  drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('drag'); };
  drop.ondragleave = function () { drop.classList.remove('drag'); };
  drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove('drag'); addCreativeFiles(e.dataTransfer.files); };
  files.onchange = function () { addCreativeFiles(files.files); files.value = ''; };
  $('#crRef').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return;
    loadImageFile(f, function (img) {
      creative.refColor = dominantColor(img);
      $('#crRefInfo').innerHTML = '参考图主色：<span style="display:inline-block;width:18px;height:18px;border-radius:4px;vertical-align:middle;background:' + creative.refColor + '"></span> ' + creative.refColor + '（生成时用作强调色）';
    });
  };
  $('#crProduct').onchange = function (e) { if (e.target.value) prefillCreative(byId(Number(e.target.value))); };
  $all('#crStyles .style-card').forEach(function (c) {
    c.onclick = function () {
      creative.style = c.dataset.style;
      $all('#crStyles .style-card').forEach(function (x) { x.classList.toggle('active', x === c); });
    };
  });
  ['crName', 'crPoints', 'crFeatures', 'crPromo'].forEach(function (id) {
    $('#' + id).addEventListener('input', checkExtreme);
  });
  $('#crGenerate').onclick = generateCreative;
  $('#crDownloadAll').onclick = downloadAllCreative;
}
function checkExtreme() {
  var text = ['crName', 'crPoints', 'crFeatures', 'crPromo'].map(function (id) { return $('#' + id).value; }).join(' ');
  var hit = EXTREME.filter(function (w) { return text.indexOf(w) >= 0; });
  var el = $('#crWarn');
  if (hit.length) { el.classList.remove('hidden'); el.textContent = '⚠ 合规提醒：文案含疑似极限词「' + hit.join('、') + '」，广告法禁用绝对化用语，建议改掉再上架。'; }
  else el.classList.add('hidden');
}
function loadImageFile(file, cb) {
  var url = URL.createObjectURL(file), img = new Image();
  img.onload = function () { cb(img, url); };
  img.onerror = function () { alert('图片无法解码：' + file.name + '（请用 JPG/PNG/WebP 等常见格式）'); };
  img.src = url;
}
function addCreativeFiles(fileList) {
  Array.prototype.slice.call(fileList).forEach(function (f) {
    if (!/^image\//.test(f.type)) { alert('跳过非图片文件：' + f.name); return; }
    loadImageFile(f, function (img, url) {
      creative.images.push({ img: img, url: url, name: f.name });
      renderThumbs();
    });
  });
}
function renderThumbs() {
  $('#crThumbs').innerHTML = creative.images.map(function (im, i) {
    return '<div class="thumb' + (i === creative.mainIdx ? ' main' : '') + '"><img src="' + im.url + '" alt="">' +
      '<button data-thumb-del="' + i + '">✕</button><div class="tag">' + (i === creative.mainIdx ? '主产品图' : '点击设为主图') + '<br>' + im.img.naturalWidth + '×' + im.img.naturalHeight + '</div></div>';
  }).join('');
  $all('.thumb').forEach(function (t, i) {
    t.querySelector('img').onclick = function () { creative.mainIdx = i; renderThumbs(); };
  });
  $all('[data-thumb-del]').forEach(function (b) {
    b.onclick = function () {
      creative.images.splice(Number(b.dataset.thumbDel), 1);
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
  var inp = creativeInputs(), style = STYLES[inp.style];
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

  creative.results = results;
  $('#crGallery').innerHTML = results.map(function (r, i) {
    return '<div class="gitem"><img src="' + r.canvas.toDataURL('image/png') + '" alt="' + esc(r.cap) + '">' +
      '<div class="cap">' + esc(r.cap) + '<br>' + r.canvas.width + '×' + r.canvas.height + '</div>' +
      '<button class="btn small" data-dl="' + i + '">下载 PNG</button></div>';
  }).join('');
  $all('[data-dl]').forEach(function (b) {
    b.onclick = function () {
      var r = creative.results[Number(b.dataset.dl)];
      r.canvas.toBlob(function (blob) { downloadBlob(blob, r.file); }, 'image/png');
    };
  });
  $('#crDownloadAll').disabled = false;
  state.creativeRecords.unshift({
    time: new Date().toLocaleString('zh-CN'), platform: inp.platform, name: inp.name, category: inp.category,
    price: inp.price, eventPrice: inp.eventPrice, audience: inp.audience, promo: inp.promo,
    features: inp.features, points: inp.points, specs: inp.specs, style: inp.style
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
        zip.file(r.file, blob);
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

/* ---------- 页签与初始化 ---------- */
function switchTab(name) {
  $all('#tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
  $all('.tabpage').forEach(function (s) { s.classList.toggle('active', s.id === 'tab-' + name); });
  if (name === 'compare') renderCompare();
  if (name === 'checklist') renderChecklist();
  if (name === 'creative' && !$('#tab-creative').innerHTML) renderCreative();
  window.scrollTo(0, 0);
}
document.addEventListener('DOMContentLoaded', function () {
  initBoard();
  $all('#tabs button').forEach(function (b) { b.onclick = function () { switchTab(b.dataset.tab); }; });
  $('#exportBtn').onclick = exportExcel;
  $('#drawerClose').onclick = closeDetail;
  $('#drawerMask').onclick = closeDetail;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });
});
})();
