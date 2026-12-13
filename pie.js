// 圓餅圖：滑鼠移過去或手機點一下，顯示類別、金額和比例
(function () {
  'use strict';
  const PALETTE = ['#4a7fb5', '#d98b3a', '#2f9e7a', '#c2556b', '#8a6fc4', '#c9a227', '#3fa3b5', '#9a7b5f', '#7a8794', '#b86fa8'];
  window.fdPie = function (box, list, title, F) {
    box.innerHTML = '';
    if (!list.length) { const p = document.createElement('p'); p.className = 'note'; p.textContent = '本月還沒有花費。'; box.append(p); return; }
    const NS = 'http://www.w3.org/2000/svg';
    const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const total = list.reduce((a, c) => a + c.金額, 0) || 1;
    const svg = el('svg', { viewBox: '-80 -80 160 160', role: 'img', 'aria-label': title + '各類別：' + list.map((c) => c.類別 + ' ' + F(c.金額) + '（' + c.占比 + '%）').join('，') });
    const ul = document.createElement('ul');
    const tip = document.createElement('div'); tip.className = 'ptip'; tip.hidden = true;
    const R = 76, r = 46;
    const pt = (rad, a) => [rad * Math.sin(a), -rad * Math.cos(a)];
    let a0 = 0, sel = -1;
    const center = el('text', { x: 0, y: -2, 'text-anchor': 'middle', class: 'pc' }); center.textContent = F(total);
    const sub = el('text', { x: 0, y: 14, 'text-anchor': 'middle', class: 'ps' }); sub.textContent = '合計';
    const paths = [], items = [];
    const show = (i, ev) => {
      sel = i;
      svg.classList.toggle('hl', i >= 0);
      paths.forEach((p, k) => p.classList.toggle('on', k === i));
      items.forEach((li, k) => li.classList.toggle('on', k === i));
      if (i < 0) { tip.hidden = true; center.textContent = F(total); sub.textContent = '合計'; return; }
      const c = list[i];
      center.textContent = F(c.金額); sub.textContent = c.占比 + '%';
      tip.replaceChildren(document.createTextNode(c.類別 + '　'), Object.assign(document.createElement('b'), { textContent: F(c.金額) }), document.createTextNode('（' + c.占比 + '%）'));
      tip.hidden = false;
      const br = box.getBoundingClientRect();
      let x, y;
      if (ev && ev.clientX != null && ev.pointerType !== 'touch') { x = ev.clientX - br.left + 12; y = ev.clientY - br.top + 12; }
      else { const sr = svg.getBoundingClientRect(); const mid = (c._a0 + c._a1) / 2; const [px, py] = pt((R + r) / 2, mid); const k = sr.width / 160; x = sr.left - br.left + (80 + px) * k; y = sr.top - br.top + (80 + py) * k - 36; }
      tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, x)) + 'px';
      tip.style.top = Math.max(0, y) + 'px';
    };
    list.forEach((c, i) => {
      const frac = c.金額 / total, a1 = a0 + frac * Math.PI * 2;
      c._a0 = a0; c._a1 = a1;
      const color = PALETTE[i % PALETTE.length];
      let d;
      if (frac >= 0.9999) d = 'M0,-76A76,76 0 1,1 -0.01,-76L-0.01,-46A46,46 0 1,0 0,-46Z';
      else {
        const big = a1 - a0 > Math.PI ? 1 : 0;
        const [x0, y0] = pt(R, a0), [x1, y1] = pt(R, a1), [x2, y2] = pt(r, a1), [x3, y3] = pt(r, a0);
        d = 'M' + x0 + ',' + y0 + 'A' + R + ',' + R + ' 0 ' + big + ',1 ' + x1 + ',' + y1 + 'L' + x2 + ',' + y2 + 'A' + r + ',' + r + ' 0 ' + big + ',0 ' + x3 + ',' + y3 + 'Z';
      }
      const p = el('path', { d, fill: color });
      p.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'touch') show(i, ev); });
      p.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') show(-1); });
      p.addEventListener('click', (ev) => { show(sel === i && ev.pointerType === 'touch' ? -1 : i, ev); });
      svg.append(p); paths.push(p);
      const li = document.createElement('li');
      const sw = document.createElement('i'); sw.style.background = color;
      const name = document.createElement('span'); name.textContent = c.類別;
      const val = document.createElement('span'); val.textContent = c.占比 + '%';
      li.append(sw, name, val);
      li.addEventListener('pointerenter', (ev) => { if (ev.pointerType !== 'touch') show(i); });
      li.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') show(-1); });
      li.addEventListener('click', () => show(sel === i ? -1 : i));
      ul.append(li); items.push(li);
      a0 = a1;
    });
    svg.append(center, sub);
    box.append(svg, ul, tip);
  };
})();
