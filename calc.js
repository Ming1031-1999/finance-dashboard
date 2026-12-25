// 汯洺財務儀表板：所有數字的算法都在這裡。
// 這個檔案不含任何帳務資料，資料是打開網頁時才向你自己的 Google Apps Script 讀取。
(function (root) {
  'use strict';

  // ===== 可以自己調整的設定 =====
  const CONFIG = {
    我的每月預算: 15866,  // 每月可自由花的錢（我的錢包）
    發薪日: 1,            // 每月幾號發薪
    // 私帳備註裡出現這些字的支出算「固定支出」，不算進我的每週額度
    固定支出: /加油|eTag|ETC|過路|訂閱|Claude|YouTube|Netflix|iCloud|Spotify|房租|租金|水費|電費|水電|瓦斯|電信|手機/i,
    不算花費的私帳類別: ['代墊', '轉入共同帳戶'], // 這些是錢搬家，不是花掉
    個人標記欄: 9,       // 共同帳本 J 欄（從 0 數起是 9）：寫了名字的，是用共同的錢付、但只花在我身上
    個人標記: '汯洺',
    還款: /還款|還錢/,   // 備註有這些字的收入是別人還我的錢，不算收入
    代墊帳戶: '汯洺代墊', // 共同帳本裡代表「我先墊、還沒還」的帳戶
  };
  const 我的每週額度 = () => Math.round(CONFIG.我的每月預算 * 7 / 31);

  // ===== 小工具 =====
  const num = (s) => { const x = Number(String(s == null ? '' : s).replace(/[^0-9.\-]/g, '')); return isFinite(x) ? x : 0; };
  const day = (s) => {
    const m = String(s || '').trim().split(' ')[0].replace(/\//g, '-').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : '';
  };
  const todayStr = (now) => (now || new Date()).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
  const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
  const weekday = (d) => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; // 週一 = 0
  const mondayOf = (d) => addDays(d, -weekday(d));

  // 試算表的格子 → 一列一筆
  function table(values, key, nums, skipPrefix) {
    if (!values || !values.length) return [];
    const head = values[0].map((h) => String(h).trim());
    const rows = [];
    for (const r of values.slice(1)) {
      const o = {};
      head.forEach((h, i) => { if (h) o[h] = r[i] == null ? '' : String(r[i]); });
      const k = String(o[key] || '').trim();
      if (!k || (skipPrefix && k.startsWith(skipPrefix))) continue;
      for (const n of nums) o[n] = num(o[n]);
      rows.push(o);
    }
    return rows;
  }

  // 共同帳本的 J 欄沒有標題也讀得到
  function 加個人標記欄(values) {
    if (!values || !values.length) return values;
    const head = values[0].slice();
    while (head.length < CONFIG.個人標記欄) head.push('');
    head[CONFIG.個人標記欄] = '個人標記';
    return [head, ...values.slice(1)];
  }

  function parse(data) {
    return {
      私帳: table(data.p_ledger, '紀錄時間', ['金額']),
      共同: table(加個人標記欄(data.s_ledger), '紀錄時間', ['金額']),
      帳戶: table(data.p_assets, '帳戶名稱', ['初始餘額', '累積收入/轉入', '累積支出/轉出', '目前及時餘額']),
      信用卡: table(data.p_cards, '信用卡名稱', ['初始未繳金額', '本期新增刷卡', '累積已繳卡費', '目前待繳卡費']),
      共同帳戶: table(data.s_assets, '共同帳戶名稱', ['初始餘額', '累積撥入/收入', '累積支出/轉出', '目前剩餘公積金']),
      分期: table(data.p_inst, '分期項目名稱', ['分期總金額', '總期數', '啟用前已繳期數', '系統紀錄期數', '總已還期數', '已還款金額', '剩餘還款金額']),
      訂閱: table(data.subs, '服務名稱', ['目前單期費用 (NT$)', '折合月均費用 (NT$)', '單期手續費 (NT$)'], '合計'),
    };
  }

  const 不算花費 = (r) => CONFIG.不算花費的私帳類別.includes(String(r['消費類別'] || '').trim());
  const 是固定 = (r) => CONFIG.固定支出.test(String(r['備註'] || ''));
  const 是我個人 = (r) => String(r['個人標記'] || '').trim() === CONFIG.個人標記;
  const 是還款 = (r) => r['消費類別'] === '代墊還款' || CONFIG.還款.test(String(r['備註'] || ''));
  const 備註 = (r) => String(r['備註'] || '').trim() || '（沒寫備註）';

  // 每一筆花費，分成兩個錢包：
  //   我：私帳支出（不算代墊、轉入共同帳戶、固定支出）
  //   共同：共同帳的所有支出，全額；其中 J 欄標了我名字的，另外註記「個人」
  function 花費明細(d) {
    const out = [];
    for (const r of d.私帳) {
      const dd = day(r['紀錄時間']);
      if (!dd || r['交易類型'] !== '支出' || 不算花費(r) || 是固定(r)) continue;
      out.push({ 日期: dd, 錢包: '我', 類別: r['消費類別'] || '未分類', 備註: 備註(r), 金額: r['金額'] });
    }
    for (const r of d.共同) {
      const dd = day(r['紀錄時間']);
      if (!dd || r['交易類型'] !== '支出') continue;
      out.push({ 日期: dd, 錢包: '共同', 類別: r['消費類別'] || '未分類', 備註: 備註(r), 金額: r['金額'], 記帳人: r['記帳人'] || '', 個人: 是我個人(r) });
    }
    return out;
  }

  const 加總類別 = (items) => {
    const m = new Map();
    for (const x of items) {
      const c = m.get(x.類別) || { 類別: x.類別, 金額: 0, 項: [] };
      c.金額 += x.金額; c.項.push(x); m.set(x.類別, c);
    }
    return [...m.values()].map((c) => ({ ...c, 金額: Math.round(c.金額), 項: c.項.sort((a, b) => b.金額 - a.金額) })).sort((a, b) => b.金額 - a.金額);
  };

  function 本週(d, today) {
    const 週一 = mondayOf(today), 週日 = addDays(週一, 6);
    const items = 花費明細(d).filter((x) => x.日期 >= 週一 && x.日期 <= 週日);
    const 我 = items.filter((x) => x.錢包 === '我'), 共 = items.filter((x) => x.錢包 === '共同');
    const 已花 = Math.round(我.reduce((a, x) => a + x.金額, 0));
    const 共同已花 = Math.round(共.reduce((a, x) => a + x.金額, 0));
    const 額度 = 我的每週額度();
    const 剩幾天 = 7 - weekday(today);
    return {
      週一, 週日, 已花, 額度, 還能花: 額度 - 已花,
      已花比例: Math.round(已花 / 額度 * 1000) / 10,
      剩幾天, 每天還能花: Math.max(0, Math.round((額度 - 已花) / 剩幾天)),
      今天: Math.round(我.filter((x) => x.日期 === today).reduce((a, x) => a + x.金額, 0)),
      類別: 加總類別(我), 共同已花,
      共同個人: Math.round(共.filter((x) => x.個人).reduce((a, x) => a + x.金額, 0)), 共同類別: 加總類別(共),
    };
  }

  // 從有記帳的第一週到這週，每一天兩個錢包各花多少
  function 每天(d, today) {
    const items = 花費明細(d);
    const 這週一 = mondayOf(today);
    let 最早 = 這週一;
    for (const x of items) if (x.日期 < 最早) 最早 = x.日期;
    const days = [];
    const at = new Map();
    const 星期 = ['一', '二', '三', '四', '五', '六', '日'];
    for (let w = mondayOf(最早); w <= 這週一; w = addDays(w, 7)) {
      for (let i = 0; i < 7; i++) {
        const dd = addDays(w, i);
        const o = { 日期: dd, 週一: w, 星期: 星期[i], 我: 0, 共同: 0, 項: [] };
        days.push(o); at.set(dd, o);
      }
    }
    for (const x of items) {
      const o = at.get(x.日期);
      if (!o) continue;
      o[x.錢包] += x.金額; o.項.push(x);
    }
    for (const o of days) { o.原始我 = o.我; o.我 = Math.round(o.我); o.共同 = Math.round(o.共同); o.項.sort((a, b) => b.金額 - a.金額); }
    return days;
  }

  function 每週(days) {
    const m = new Map();
    for (const x of days) {
      const w = m.get(x.週一) || { 週一: x.週一, 週日: addDays(x.週一, 6), 已花: 0, 共同: 0, 額度: 我的每週額度() };
      w.已花 += x.原始我; w.共同 += x.共同; m.set(x.週一, w);
    }
    // 先加總再四捨五入，和「本週」卡片的數字一致
    return [...m.values()].map((w) => ({ ...w, 已花: Math.round(w.已花) }));
  }

  function 本月(d, today) {
    const 月 = today.slice(0, 7);
    const 在本月 = (r) => day(r['紀錄時間']).slice(0, 7) === 月;
    let 我 = 0, 固定 = 0, 收入 = 0, 共同支出 = 0, 共同匯入 = 0, 共同個人 = 0, 個人已還 = 0;
    const 我項 = [], 共項 = [];
    for (const r of d.私帳) {
      if (!在本月(r)) continue;
      if (r['交易類型'] === '收入' && !是還款(r)) 收入 += r['金額'];
      if (r['交易類型'] !== '支出' || 不算花費(r)) continue;
      我 += r['金額'];
      if (是固定(r)) 固定 += r['金額'];
      我項.push({ 類別: r['消費類別'] || '未分類', 金額: r['金額'] });
    }
    for (const r of d.共同) {
      if (!在本月(r)) continue;
      if (r['交易類型'] === '收入' && 是我個人(r) && 是還款(r)) 個人已還 += r['金額'];
      // 匯入只算類別或備註有「撥入」「匯入」的收入，退款、還款之類的不算
      if (r['交易類型'] === '收入' && !是還款(r) && /撥入|匯入/.test(String(r['消費類別'] || '') + String(r['備註'] || ''))) 共同匯入 += r['金額'];
      if (r['交易類型'] !== '支出') continue;
      共同支出 += r['金額'];
      if (是我個人(r)) 共同個人 += r['金額'];
      共項.push({ 類別: r['消費類別'] || '未分類', 金額: r['金額'] });
    }
    const pct = (list) => { const 總 = list.reduce((a, c) => a + c.金額, 0) || 1; return list.map((c) => ({ ...c, 占比: Math.round(c.金額 / 總 * 1000) / 10 })); };
    return {
      月份: Number(月.slice(5)), 我的花費: Math.round(我), 固定支出: Math.round(固定), 本月收入: Math.round(收入),
      預算: CONFIG.我的每月預算, 我的類別: pct(加總類別(我項)),
      共同支出: Math.round(共同支出), 共同匯入: Math.round(共同匯入),
      共同個人: Math.round(共同個人), 共同家用: Math.round(共同支出 - 共同個人), 個人已還: Math.round(個人已還),
      共同類別: pct(加總類別(共項)),
    };
  }

  function 錢(d, today) {
    const 帳戶合計 = d.帳戶.reduce((a, r) => a + r['目前及時餘額'], 0);
    const 卡費待繳 = d.信用卡.reduce((a, r) => a + r['目前待繳卡費'], 0);
    const 公積金 = d.共同帳戶.filter((r) => r['共同帳戶名稱'] !== CONFIG.代墊帳戶).reduce((a, r) => a + r['目前剩餘公積金'], 0);
    const 代墊列 = d.共同帳戶.find((r) => r['共同帳戶名稱'] === CONFIG.代墊帳戶);
    const 代墊未還 = 代墊列 ? Math.max(0, -代墊列['目前剩餘公積金']) : 0;
    const t = new Date(today + 'T00:00:00Z');
    let pay = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), CONFIG.發薪日));
    if (pay <= t) pay = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, CONFIG.發薪日));
    return {
      帳戶合計, 卡費待繳, 扣掉卡費後: 帳戶合計 - 卡費待繳, 公積金, 代墊未還,
      下次發薪: (pay.getUTCMonth() + 1) + '/' + pay.getUTCDate(), 距發薪天數: Math.round((pay - t) / 864e5),
      帳戶: d.帳戶, 信用卡: d.信用卡, 共同帳戶: d.共同帳戶,
    };
  }

  function 分期(d, today) {
    let 每月 = 0, 剩餘 = 0, 已還 = 0, 總額 = 0, 最多期 = 0;
    for (const r of d.分期) {
      const 剩期 = r['總期數'] - r['總已還期數'];
      剩餘 += r['剩餘還款金額']; 已還 += r['已還款金額']; 總額 += r['分期總金額'];
      if (剩期 > 0 && r['總期數'] > 0) { 每月 += r['分期總金額'] / r['總期數']; 最多期 = Math.max(最多期, 剩期); }
    }
    const t = new Date(today + 'T00:00:00Z');
    const end = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 最多期, 1));
    return {
      每月分期: Math.round(每月), 剩餘總額: Math.round(剩餘), 已還比例: 總額 ? Math.round(已還 / 總額 * 1000) / 10 : 0,
      全部還清: 最多期 ? end.getUTCFullYear() + '/' + String(end.getUTCMonth() + 1).padStart(2, '0') : '已還清',
      明細: d.分期,
    };
  }

  function 訂閱(d, today) {
    const end = addDays(today, 30);
    const rows = d.訂閱.filter((r) => !/已取消|停止/.test(r['狀態'] || '') || r['折合月均費用 (NT$)'] > 0);
    const 月均合計 = Math.round(d.訂閱.reduce((a, r) => a + r['折合月均費用 (NT$)'], 0));
    const 近期 = d.訂閱
      .map((r) => ({ 服務: r['服務名稱'], 費用: r['目前單期費用 (NT$)'] + (r['單期手續費 (NT$)'] || 0), 下次續訂: day(r['下次續訂日']), 狀態: r['狀態'] || '' }))
      .filter((r) => r.下次續訂 && r.下次續訂 >= today && r.下次續訂 <= end && !/已取消/.test(r.狀態))
      .sort((a, b) => (a.下次續訂 < b.下次續訂 ? -1 : 1))
      .map((r) => ({ ...r, 天數: Math.round((new Date(r.下次續訂 + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 864e5) }));
    return { 月均合計, 項數: d.訂閱.length, 近期, 付費中: rows.length };
  }

  function compute(data, now) {
    const today = todayStr(now);
    const d = parse(data);
    const days = 每天(d, today);
    return {
      today, 本週: 本週(d, today), 每天: days, 每週: 每週(days),
      本月: 本月(d, today), 錢: 錢(d, today), 分期: 分期(d, today), 訂閱: 訂閱(d, today),
    };
  }

  const api = { CONFIG, compute, parse, day, addDays, mondayOf, 我的每週額度 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FD = api;
})(typeof window !== 'undefined' ? window : globalThis);
