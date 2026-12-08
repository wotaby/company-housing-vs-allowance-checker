/* BL-073 借上げ社宅・社員寮 vs 住宅手当 vs 一般賃貸 チェッカー (参考目安: 2026年12月時点・令和8年度基準) */
(function (root) {
  'use strict';
  var STORAGE_KEY = 'company_housing_vs_allowance_checker_v1';
  // 令和8年10月1日〜 住宅の現物給与価額 (総面積1㎡あたり, 円)。未掲載県は手入力上書き。
  var UNIT_PRICES = { '東京都':1330,'神奈川県':1010,'埼玉県':840,'京都府':830,'千葉県':830,'大阪府':820,'兵庫県':730,'愛知県':710,'宮城県':680,'福岡県':670,'広島県':670,'北海道':530 };
  var DEFAULTS = { base:250000, bonus:500000, pref:'東京都', unitOverride:'', siRate:14.19, empRate:0.5,
    marketRent:90000, area:25, selfPay:25000, initialA:0, rentalEq:'', qualified:true,
    allowance:30000, rentB:90000, initialB:360000, stayYears:2 };

  function num(v, def) { var n = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : v; return (typeof n === 'number' && isFinite(n) && n > 0) ? n : (def || 0); }
  function sanitize(i) {
    i = i || {};
    var o = {};
    o.base = num(i.base); o.bonus = num(i.bonus); o.pref = i.pref || '東京都';
    var uo = num(i.unitOverride); o.unitPrice = uo > 0 ? uo : (UNIT_PRICES[o.pref] || 0);
    o.unitOverridden = uo > 0;
    o.siRate = (i.siRate === '' || i.siRate == null ? DEFAULTS.siRate : num(i.siRate)) / 100;
    o.empRate = (i.empRate === '' || i.empRate == null ? DEFAULTS.empRate : num(i.empRate)) / 100;
    o.marketRent = num(i.marketRent); o.area = num(i.area); o.selfPay = num(i.selfPay); o.initialA = num(i.initialA);
    var re = num(i.rentalEq);
    o.rentalEqEstimated = !(re > 0);
    o.rentalEq = re > 0 ? re : Math.floor(12 * o.area / 3.3);
    o.qualified = i.qualified !== false && i.qualified !== 'false';
    o.allowance = num(i.allowance); o.rentB = num(i.rentB); o.initialB = num(i.initialB);
    o.stayYears = Math.max(1, num(i.stayYears, 1));
    return o;
  }
  function salaryDeduction(S) {
    if (S <= 1900000) return 740000;
    if (S <= 3600000) return Math.max(740000, Math.floor(S * 0.3 + 80000));
    if (S <= 6600000) return Math.floor(S * 0.2 + 440000);
    if (S <= 8500000) return Math.floor(S * 0.1 + 1100000);
    return 1950000;
  }
  function basicDeduction(inc) {
    if (inc <= 1320000) return 1040000; if (inc <= 3360000) return 880000; if (inc <= 4890000) return 680000;
    if (inc <= 6550000) return 670000; return 620000;
  }
  function incomeTaxBase(t) {
    var br = [[1950000,0.05,0],[3300000,0.10,97500],[6950000,0.20,427500],[9000000,0.23,636000],[18000000,0.33,1536000],[40000000,0.40,2796000],[Infinity,0.45,4796000]];
    for (var k = 0; k < br.length; k++) if (t <= br[k][0]) return Math.floor(t * br[k][1] - br[k][2]);
    return 0;
  }
  function route(o, cash, inKind, taxableBenefit, rentMonthly, initial) {
    var S = (o.base + cash + taxableBenefit) * 12 + o.bonus;
    var siBase = o.base + cash + inKind;
    var annualSi = Math.floor(siBase * o.siRate) * 12 + Math.floor(o.bonus * o.siRate) +
      Math.floor(((o.base + cash) * 12 + o.bonus) * o.empRate);
    var sd = salaryDeduction(S), salaryIncome = Math.max(0, S - sd);
    var taxable = Math.max(0, Math.floor((salaryIncome - annualSi - basicDeduction(salaryIncome)) / 1000) * 1000);
    var incomeTax = Math.floor(incomeTaxBase(taxable) * 1.021);
    var rTaxable = Math.max(0, Math.floor((salaryIncome - annualSi - 430000) / 1000) * 1000);
    var residentTax = rTaxable > 0 ? Math.floor(rTaxable * 0.1) + 5000 : 0;
    var netCash = (o.base + cash) * 12 + o.bonus - annualSi - incomeTax - residentTax;
    var housingCost = rentMonthly * 12 + Math.floor(initial / o.stayYears);
    var free = netCash - housingCost;
    return { annualSi: annualSi, incomeTax: incomeTax, residentTax: residentTax, netCash: netCash, housingCost: housingCost, annualFreeCash: free, monthlyFreeCash: Math.floor(free / 12) };
  }
  function compute(input) {
    var o = sanitize(input);
    var inKindBase = Math.floor(o.area * o.unitPrice);
    var inKindAddition = Math.max(0, inKindBase - o.selfPay);
    var taxableBenefit = o.qualified ? 0 : Math.max(0, o.rentalEq - o.selfPay);
    var A = route(o, 0, inKindAddition, taxableBenefit, o.selfPay, o.initialA);
    var B = route(o, o.allowance, 0, 0, o.rentB, o.initialB);
    var C = route(o, 0, 0, 0, o.rentB, o.initialB);
    var best = 'A', max = A.annualFreeCash;
    if (B.annualFreeCash > max) { best = 'B'; max = B.annualFreeCash; }
    if (C.annualFreeCash > max) { best = 'C'; max = C.annualFreeCash; }
    var realGainYear = B.netCash - C.netCash, realGainMonth = Math.floor(realGainYear / 12);
    var ratio = o.allowance > 0 ? realGainMonth / o.allowance : 0;
    var alerts = [];
    if (o.allowance > 0) alerts.push({ id: 'allowance-erosion', text: '住宅手当は全額が課税・社保対象。月' + o.allowance.toLocaleString('ja-JP') + '円の手当で実質手取り増は約' + realGainMonth.toLocaleString('ja-JP') + '円（手取り率' + (ratio * 100).toFixed(1) + '%）。' });
    alerts.push({ id: 'own-contract', text: '本人名義の賃貸契約への家賃補助は社宅と認められず全額給与課税（国税庁No.2597）。会社名義契約か要確認。' });
    if (inKindAddition > 0) alerts.push({ id: 'unit-price', text: '令和8年10月改正: 現物給与価額' + inKindBase.toLocaleString('ja-JP') + '円−本人負担' + o.selfPay.toLocaleString('ja-JP') + '円＝' + inKindAddition.toLocaleString('ja-JP') + '円が標準報酬月額に算入されます。' });
    if (!o.qualified) alerts.push({ id: 'below-50', text: '本人負担が賃貸料相当額の50%未満の場合、差額' + taxableBenefit.toLocaleString('ja-JP') + '円/月が給与課税されます' + (o.rentalEqEstimated ? '（賃貸料相当額は簡易推定値）' : '') + '。' });
    if (o.initialB / o.stayYears >= 10000) alerts.push({ id: 'initial-cost', text: '一般賃貸の初期費用は居住' + o.stayYears + '年で月換算約' + Math.floor(o.initialB / o.stayYears / 12).toLocaleString('ja-JP') + '円の隠れコスト。' });
    return { inputs: o, inKindBase: inKindBase, inKindAddition: inKindAddition, taxableBenefit: taxableBenefit, A: A, B: B, C: C, best: best,
      allowanceReal: { gainYear: realGainYear, gainMonth: realGainMonth, ratio: ratio }, alerts: alerts };
  }
  var CHECKLIST = ['□ 契約名義は会社（法人）名義ですか？（本人名義＋家賃補助は全額課税）','□ 本人負担額は賃貸料相当額の50%以上ですか？','□ 本人負担額と、社保（標準報酬月額）への現物給与算入の有無・金額','□ 初期費用・更新料・退去時費用の会社負担範囲','□ 退職・異動時の退去猶予期間と転居費用','□ 住宅手当の支給条件（世帯主・家賃下限・上限・在籍年数）','□ 入居可能な物件の総床面積（㎡）と都道府県'];
  root.HousingChecker = { compute: compute, sanitize: sanitize, UNIT_PRICES: UNIT_PRICES, DEFAULTS: DEFAULTS, CHECKLIST: CHECKLIST, STORAGE_KEY: STORAGE_KEY };

  if (typeof module !== 'undefined' && module.exports) { module.exports = root.HousingChecker; return; }
  // ---- UI ----
  var doc = root.document; if (!doc) return;
  var FIELDS = ['base','bonus','pref','unitOverride','siRate','empRate','marketRent','area','selfPay','initialA','rentalEq','allowance','rentB','initialB','stayYears'];
  function yen(n) { return Math.round(n).toLocaleString('ja-JP') + '円'; }
  function $(id) { return doc.getElementById(id); }
  function read() { var d = {}; FIELDS.forEach(function (f) { d[f] = $(f).value; }); d.qualified = $('qualified').checked; return d; }
  function write(d) { FIELDS.forEach(function (f) { if (d[f] != null) $(f).value = d[f]; }); $('qualified').checked = d.qualified !== false; }
  function save(d) { try { root.localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); } catch (e) {} }
  function load() { try { var s = root.localStorage.getItem(STORAGE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function render() {
    var d = read(); save(d); var r = compute(d); var names = { A: 'A: 借上げ社宅・寮', B: 'B: 住宅手当＋一般賃貸', C: 'C: 手当なし一般賃貸' };
    $('routes').innerHTML = ['A','B','C'].map(function (k) { var x = r[k];
      return '<div class="card' + (r.best === k ? ' best' : '') + '"><h3>' + names[k] + (r.best === k ? ' <span class="badge">最有利</span>' : '') + '</h3><p>年間実質自由資金 <b>' + yen(x.annualFreeCash) + '</b></p><p>月間 ' + yen(x.monthlyFreeCash) + '</p><p class="sub">社保 ' + yen(x.annualSi) + ' / 所得税 ' + yen(x.incomeTax) + ' / 住民税 ' + yen(x.residentTax) + '</p></div>'; }).join('');
    $('erosion').textContent = '住宅手当 額面' + yen(r.inputs.allowance) + '/月 → 実質手取り増 ' + yen(r.allowanceReal.gainMonth) + '/月（手取り率 ' + (r.allowanceReal.ratio * 100).toFixed(1) + '%）';
    $('inkind').textContent = '現物給与価額 = ' + r.inputs.area + '㎡ × ' + r.inputs.unitPrice + '円/㎡ = ' + yen(r.inKindBase) + ' − 本人負担 ' + yen(r.inputs.selfPay) + ' ＝ 社保算入額 ' + yen(r.inKindAddition);
    $('alerts').innerHTML = r.alerts.map(function (a) { return '<li class="alert">' + a.text.replace(/</g, '&lt;') + '</li>'; }).join('');
  }
  function init() {
    var sel = $('pref'); Object.keys(UNIT_PRICES).forEach(function (p) { var op = doc.createElement('option'); op.value = p; op.textContent = p + '（' + UNIT_PRICES[p] + '円/㎡）'; sel.appendChild(op); });
    write(load() || DEFAULTS);
    FIELDS.concat(['qualified']).forEach(function (f) { $(f).addEventListener('input', render); $(f).addEventListener('change', render); });
    $('reset').addEventListener('click', function () { try { root.localStorage.removeItem(STORAGE_KEY); } catch (e) {} write(DEFAULTS); render(); });
    $('copy').addEventListener('click', function () { var t = CHECKLIST.join('\n'); if (root.navigator && root.navigator.clipboard) root.navigator.clipboard.writeText(t).then(function () { $('copyMsg').textContent = 'コピーしました'; }); else $('copyMsg').textContent = t; });
    $('checklist').textContent = CHECKLIST.join('\n');
    render();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
