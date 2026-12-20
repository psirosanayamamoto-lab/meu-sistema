/* Documento profissional (relatórios, evoluções, compilados): visualização, impressão/PDF e Word (.docx) */
'use strict';
(function () {
  const { esc, icon } = App;
  const Doc = (App.Doc = {});
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  Doc.longDate = (d = new Date()) => { d = d instanceof Date ? d : App.parse(d); return `${String(d.getDate()).padStart(2, '0')} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };
  Doc.safeFile = (s) => String(s || 'documento').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\s.-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);

  /*
   * Modelo do documento:
   * { title, subtitle, blocks: [...], sign: { name, title, register, image, place } | null, footer }
   * Blocos: {t:'h',text} {t:'p',text} {t:'kv',rows:[[rótulo,valor]]} {t:'table',head:[],rows:[[]]}
   *         {t:'entry',head,meta,text,foot} {t:'note',text} {t:'stats',items:[[valor,rótulo]]}
   */
  const paras = (text) => String(text || '').replace(/\r/g, '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/^([^\n<]{3,70}:)(?=\n)/, '<b>$1</b>').replace(/\n/g, '<br>')}</p>`).join('');

  /* ---------- papel timbrado ----------
   * Cabeçalho: símbolo da marca num quadrado na cor da clínica, nome em versalete e um traço.
   * Rodapé (todas as páginas): profissional, CRP, e-mail, telefone e endereço. */
  const crpOf = (r) => String(r || '').replace(/^\s*CRP[\s:.-]*/i, '').trim();
  Doc.crp = crpOf;
  Doc.profTitle = (t) => (!t || /psic[oó]log[oa]\s+respons/i.test(t) ? 'Psicóloga' : t);
  Doc.city = () => localStorage.getItem('doc-local') || (App.state.settings || {}).city || '';
  Doc.letter = (m = {}) => {
    const s = App.state.settings || {}; const p = m.sign || {};
    const crp = crpOf(p.register);
    const contact = [crp ? `CRP: ${crp}` : '', s.email ? `E-mail: ${s.email}` : ''].filter(Boolean).join(' - ') + (s.phone ? `${crp || s.email ? ' / ' : ''}Fone: ${s.phone}` : '');
    return {
      mark: App.brand('simbolo') || App.brand('simbolo_claro') || App.brand('selo'),
      wide: App.brand('document'),
      head: s.doc_header || `${s.clinic_name || ''} – Psicologia Clínica`,
      foot1: s.doc_footer || `Psicóloga Clínica ${p.name || s.clinic_name || ''}`.trim(),
      foot2: contact, foot3: s.address || '',
    };
  };
  Doc.header = (m) => {
    const L = Doc.letter(m);
    return `<header class="rd-head lh">
      ${L.mark ? `<div class="rd-mark"><img src="${esc(L.mark)}" alt=""></div>` : L.wide ? `<img class="wide" src="${esc(L.wide)}" alt="">` : `<img src="img/logo.svg" alt="">`}
      <div class="rd-headtxt">${esc(L.head)}</div>
    </header>`;
  };
  Doc.footerHTML = (m) => { const L = Doc.letter(m); return `<div class="rd-pagefoot"><b>${esc(L.foot1)}</b>${L.foot2 ? `<span>${esc(L.foot2)}</span>` : ''}${L.foot3 ? `<span>${esc(L.foot3)}</span>` : ''}</div>`; };

  Doc.render = (m) => `<article class="report-doc pro">
    ${Doc.header(m)}
    <div class="rd-titles"><h2 class="rd-title">${esc(m.title)}</h2>${m.subtitle ? `<div class="rd-sub">${esc(m.subtitle)}</div>` : ''}</div>
    ${(m.blocks || []).map(Doc.block).join('')}
    ${m.sign ? Doc.signHTML(m.sign) : ''}
    ${m.footer ? `<footer class="rd-foot">${esc(m.footer)}</footer>` : ''}
    ${Doc.footerHTML(m)}
  </article>`;

  Doc.block = (b) => {
    switch (b.t) {
      case 'h': return `<h3 class="rd-h">${esc(b.text)}</h3>`;
      case 'p': return `<div class="rd-p">${paras(b.text) || '<p class="rd-empty">—</p>'}</div>`;
      case 'note': return `<p class="rd-note">${esc(b.text)}</p>`;
      case 'idlines': return `<div class="rd-idlines">${b.rows.map((r) => `<div>${r.map((x) => (x.b ? `<b>${esc(x.text)}</b>` : esc(x.text))).join('')}</div>`).join('')}</div>`;
      case 'list': return b.items.length ? `<div class="rd-p">${b.intro ? `<p>${esc(b.intro)}</p>` : ''}<ul class="rd-list">${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '';
      case 'kv': return `<table class="rd-kv">${b.rows.filter((r) => r[1]).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
      case 'table': return `<table class="rd-table"><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      case 'stats': return `<div class="rd-stats">${b.items.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
      case 'entry': return `<section class="rd-entry"><div class="rd-entry-h"><b>${esc(b.head)}</b>${b.meta ? `<span>${esc(b.meta)}</span>` : ''}</div>
        <div class="rd-p">${paras(b.text) || '<p class="rd-empty">Sem registro escrito.</p>'}</div>${b.foot ? `<div class="rd-entry-f">${esc(b.foot)}</div>` : ''}</section>`;
      default: return '';
    }
  };

  Doc.signLines = (s) => [s.title || 'Psicóloga', crpOf(s.register) ? `CRP: ${crpOf(s.register)}` : '', ...(s.extra || [])].filter(Boolean);
  Doc.signHTML = (s) => `<div class="rd-sign">
    ${s.closing ? `<div class="rd-closing">${esc(s.closing)}</div>` : ''}
    ${s.place ? `<div class="rd-place">${esc(s.place)}</div>` : ''}
    <div class="${s.others ? 'rd-sign-pair' : ''}">${(s.others || []).map((o) => `<div class="rd-sign-box"><div class="rd-sig-space"></div><hr><b>${esc(o.name || '')}</b>${(o.lines || []).map((l) => `<br>${esc(l)}`).join('')}</div>`).join('')}
    <div class="rd-sign-box">${s.image ? `<img class="rd-sig-img" src="${esc(s.image)}" alt="Assinatura">${s.others ? '<hr>' : ''}` : '<div class="rd-sig-space"></div><hr>'}
      <b>${esc(s.name || '')}</b>${Doc.signLines(s).map((l) => `<br>${esc(l)}`).join('')}</div></div>
  </div>`;

  /* Texto simples (para guardar cópia no prontuário) */
  Doc.toText = (m) => {
    const L = [m.title.toUpperCase(), m.subtitle || '', ''];
    for (const b of m.blocks || []) {
      if (b.t === 'h') L.push('', b.text.toUpperCase());
      else if (b.t === 'p' || b.t === 'note') L.push(b.text || '');
      else if (b.t === 'idlines') b.rows.forEach((r) => L.push(r.map((x) => x.text).join('')));
      else if (b.t === 'list') { if (b.intro) L.push(b.intro); b.items.forEach((i) => L.push(`• ${i}`)); }
      else if (b.t === 'kv') b.rows.filter((r) => r[1]).forEach(([k, v]) => L.push(`${k}: ${v}`));
      else if (b.t === 'stats') L.push(b.items.map(([v, l]) => `${l}: ${v}`).join(' · '));
      else if (b.t === 'table') { L.push(b.head.join(' | ')); b.rows.forEach((r) => L.push(r.join(' | '))); }
      else if (b.t === 'entry') L.push('', `${b.head}${b.meta ? ` — ${b.meta}` : ''}`, b.text || '', b.foot || '');
    }
    if (m.sign) {
      L.push('', m.sign.closing || '', '', m.sign.place || '');
      for (const o of m.sign.others || []) L.push('', '______________________________', o.name || '', ...(o.lines || []));
      L.push('', '______________________________', m.sign.name || '', ...Doc.signLines(m.sign));
    }
    return L.join('\n').replace(/\n{4,}/g, '\n\n\n');
  };

  /* ---------- Imprimir / PDF ---------- */
  Doc.print = (filename, asPdf) => {
    const old = document.title;
    if (filename) document.title = Doc.safeFile(filename); // o navegador sugere o título como nome do PDF
    const s = App.state.settings || {};
    let st = document.getElementById('doc-page-style');
    if (!st) { st = document.createElement('style'); st.id = 'doc-page-style'; document.head.appendChild(st); }
    // rodapé em todas as páginas (Chrome/Edge): linhas do papel timbrado + número da página
    const L = Doc.letter(Doc._lastModel || {});
    const q = (t) => String(t || '').replace(/["\\]/g, '');
    const lines = [L.foot1, L.foot2, L.foot3].filter(Boolean).map(q).join('\\A ');
    st.textContent = `@page { size: A4; margin: 16mm 20mm 26mm; @bottom-center { content: "${lines}"; white-space: pre; font: italic 8pt Calibri, Carlito, sans-serif; color: #8a8a8a; text-align: center; vertical-align: middle; } @bottom-right { content: counter(page) "/" counter(pages); font: 7pt sans-serif; color: #b0b0b0; } }`;
    if (asPdf) App.toast('Na janela de impressão, escolha o destino “Salvar como PDF”.');
    const restore = () => { document.title = old; removeEventListener('afterprint', restore); };
    addEventListener('afterprint', restore);
    setTimeout(() => window.print(), asPdf ? 350 : 50);
  };

  /* ---------- Word (.docx) ---------- */
  const x = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const FONT_T = 'Georgia'; const FONT_B = 'Calibri';
  const run = (text, o = {}) => {
    const pr = `${o.font ? `<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}" w:cs="${o.font}"/>` : ''}${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.caps ? '<w:caps/>' : ''}${o.u ? '<w:u w:val="single"/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ''}${o.spacing ? `<w:spacing w:val="${o.spacing}"/>` : ''}`;
    return String(text ?? '').split('\n').map((ln, i) => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(ln)}</w:t></w:r>`).join('');
  };
  const para = (runs, o = {}) => `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.keep ? '<w:keepNext/>' : ''}${o.pageBreak ? '<w:pageBreakBefore/>' : ''}${o.border ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="${o.border}"/></w:pBdr>` : ''}${o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : ''}<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 120}"${o.line ? ` w:line="${o.line}" w:lineRule="auto"` : ''}/>${o.ind ? `<w:ind w:left="${o.ind}"/>` : ''}${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${runs}</w:p>`;
  const cell = (content, o = {}) => `<w:tc><w:tcPr>${o.w ? `<w:tcW w:w="${o.w}" w:type="dxa"/>` : ''}${o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : ''}<w:vAlign w:val="${o.v || 'top'}"/></w:tcPr>${content || '<w:p/>'}</w:tc>`;
  const table = (rows, widths, o = {}) => {
    const bd = o.borders === false ? 'none' : 'single';
    const c = o.borderColor || 'D9D4C7';
    return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="${o.inner === false && k.startsWith('inside') ? 'none' : bd}" w:sz="4" w:space="0" w:color="${c}"/>`).join('')}</w:tblBorders>
      <w:tblCellMar><w:top w:w="${o.pad ?? 70}" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="${o.pad ?? 70}" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr>
      <w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>
      ${rows.map((r, ri) => `<w:tr>${ri === 0 && o.header ? '<w:trPr><w:tblHeader/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${r.map((cc, ci) => cell(cc, { w: widths[ci], shade: (o.header && ri === 0) || (o.firstColShade && ci === 0) ? 'F4F1EA' : null })).join('')}</w:tr>`).join('')}</w:tbl>`;
  };
  const EMU = 9525;
  const drawing = (rid, id, wPx, hPx, name) => `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${Math.round(wPx * EMU)}" cy="${Math.round(hPx * EMU)}"/><wp:docPr id="${id}" name="${name}"/>
    <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
    <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>
    <pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
    <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(wPx * EMU)}" cy="${Math.round(hPx * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>
    </a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';

  /* converte qualquer imagem (PNG, JPG, SVG) em PNG, para o Word */
  async function toPng(src, maxW = 900) {
    if (!src) return null;
    try {
      const img = new Image();
      img.decoding = 'async';
      await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = src; });
      let w = img.naturalWidth || 600; let h = img.naturalHeight || 200;
      const k = Math.min(1, maxW / w); w = Math.round(w * k); h = Math.round(h * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
    } catch { return null; }
  }

  /* símbolo da marca sobre um quadrado na cor da clínica (como no papel timbrado) */
  async function markPng(src, color, size = 360) {
    try {
      const img = new Image();
      await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = src; });
      const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
      const g = cv.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, size, size);
      const k = (size * 0.66) / Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
      const w = (img.naturalWidth || size) * k; const h = (img.naturalHeight || size) * k;
      g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), w: size, h: size };
    } catch { return null; }
  }

  Doc.toDocx = async (m) => {
    const s = App.state.settings || {};
    const media = []; const rels = [];
    const addImg = (img, name) => { const rid = `rIdImg${media.length + 1}`; media.push({ name: `media/${name}.png`, bytes: img.bytes }); rels.push({ id: rid, target: `media/${name}.png` }); return rid; };
    const L = Doc.letter(m);
    const accent = String(s.accent || '#5d7052').replace('#', '').toUpperCase();
    const sig = m.sign && m.sign.image ? await toPng(m.sign.image, 900) : null;

    // cabeçalho: símbolo num quadrado na cor da clínica, centralizado, nome em versalete e um traço
    const hdrRels = [];
    let logoRun = '';
    const mark = L.mark ? await markPng(L.mark, '#' + accent) : await toPng(L.wide || 'img/logo.svg', 1200);
    if (mark) {
      media.push({ name: 'media/logo.png', bytes: mark.bytes }); hdrRels.push({ id: 'rIdLogo', target: 'media/logo.png' });
      const hPx = L.mark ? 92 : 64; const wPx = Math.min(320, mark.w * (hPx / mark.h));
      logoRun = drawing('rIdLogo', 1, wPx, wPx * (mark.h / mark.w), 'Logotipo');
    }
    const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>
      ${para(logoRun, { align: 'center', after: 60 })}${para(run(L.head, { b: true, caps: true, sz: 20, color: accent }), { align: 'center', after: 0, border: '7F7F7F' })}</w:hdr>`;
    const fl = (t, o) => para(run(t, { i: true, sz: 17, color: '8A8A8A', ...o }), { align: 'center', after: 0, line: 240 });
    const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>${fl(L.foot1, { b: true, color: '8DB360', sz: 18 })}${L.foot2 ? fl(L.foot2) : ''}${L.foot3 ? fl(L.foot3) : ''}</w:ftr>`;

    // corpo
    const B = [];
    B.push(para(run(m.title, { b: true, u: true, caps: true, sz: 28 }), { align: 'center', after: m.subtitle ? 60 : 420, before: 240 }));
    if (m.subtitle) B.push(para(run(m.subtitle, { sz: 18, color: '8A8A8A', i: true }), { align: 'center', after: 360 }));
    // cada linha vira um parágrafo (quebras simples dentro de texto justificado esticam as palavras no Word)
    const textParas = (t, o = {}) => (String(t || '').replace(/\r/g, '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
      .map((p) => { const ls = p.split('\n'); return ls.map((ln, i) => para(run(ln, { sz: 23, b: ls.length > 1 && i === 0 && /:\s*$/.test(ln) }), { after: i === ls.length - 1 ? 200 : 20, line: 276, align: 'both', keep: i < ls.length - 1 && /:\s*$/.test(ln), ...o })).join(''); }).join('')
      || para(run('—', { sz: 23, color: '9A9A9A' })));
    for (const b of m.blocks || []) {
      if (b.t === 'h') B.push(para(run(b.text, { b: true, sz: 23 }), { keep: true, before: 200, after: 200 }));
      else if (b.t === 'p') B.push(textParas(b.text));
      else if (b.t === 'idlines') B.push(b.rows.map((r, i) => para(r.map((x) => run(x.text, { sz: 23, b: x.b })).join(''), { after: i === b.rows.length - 1 ? 360 : 0 })).join(''));
      else if (b.t === 'list') {
        if (b.intro) B.push(para(run(b.intro, { sz: 23 }), { after: 120, line: 276, align: 'both', keep: true }));
        B.push(b.items.map((it, i) => para(run(`•  ${it}`, { sz: 23 }), { ind: 720, after: i === b.items.length - 1 ? 200 : 40 })).join(''));
      } else if (b.t === 'note') B.push(para(run(b.text, { sz: 18, i: true, color: '6F6F6F' }), { after: 160, line: 276, align: 'both' }));
      else if (b.t === 'kv') {
        const rows = b.rows.filter((r) => r[1]).map(([k, v]) => [para(run(k, { sz: 19, b: true, color: '4D5A44' }), { after: 0 }), para(run(v, { sz: 20 }), { after: 0 })]);
        if (rows.length) B.push(table(rows, [2600, 6470], { firstColShade: true }), para('', { after: 80 }));
      } else if (b.t === 'stats') {
        const w = Math.floor(9070 / b.items.length);
        B.push(table([b.items.map(([v, l]) => para(run(String(v), { sz: 28, b: true, color: accent }) + run(`\n${l}`, { sz: 16, color: '7A7A7A' }), { align: 'center', after: 0 }))], b.items.map(() => w)), para('', { after: 80 }));
      } else if (b.t === 'table') {
        const w = Math.floor(9070 / b.head.length);
        B.push(table([b.head.map((h) => para(run(h, { sz: 18, b: true, color: '4D5A44' }), { after: 0 })), ...b.rows.map((r) => r.map((c) => para(run(c, { sz: 18 }), { after: 0 })))], b.head.map(() => w), { header: true }), para('', { after: 80 }));
      } else if (b.t === 'entry') {
        B.push(para(run(b.head, { b: true, sz: 21, color: '3F4B37' }) + (b.meta ? run(`   ${b.meta}`, { sz: 17, color: '8A7A5C' }) : ''), { keep: true, before: 200, after: 80, shade: 'F6F3EC' }));
        B.push(textParas(b.text, { ind: 120 }));
        if (b.foot) B.push(para(run(b.foot, { sz: 16, i: true, color: '8A8A8A' }), { ind: 120, after: 120 }));
      }
    }
    if (m.sign) {
      // como no papel timbrado da clínica: fechamento, local e data e assinatura alinhados à direita
      if (m.sign.closing) B.push(para(run(m.sign.closing, { sz: 23 }), { before: 600, after: 360, align: 'right', keep: true }));
      if (m.sign.place) B.push(para(run(m.sign.place, { sz: 23 }), { before: m.sign.closing ? 0 : 480, after: 300, align: 'right', keep: true }));
      const sw = sig ? Math.min(170, sig.w * (56 / sig.h)) : 0;
      const box = [
        sig ? para(drawing(addImg(sig, 'assinatura'), 2, sw, sw * (sig.h / sig.w), 'Assinatura'), { align: 'center', after: 0, keep: true })
          : para('', { before: 700, after: 0, keep: true }) + para(run('______________________________', { color: '6F6F6F' }), { align: 'center', after: 20, keep: true }),
        para(run(m.sign.name || '', { b: true, sz: 20 }), { align: 'center', after: 0, keep: true, line: 240 }),
        ...Doc.signLines(m.sign).map((l, i, a) => para(run(l, { b: i === a.length - 1, sz: 18 }), { align: 'center', after: 0, line: 240, keep: i < a.length - 1 })),
      ].join('');
      if (m.sign.others && m.sign.others.length) {
        const ob = (o) => [para('', { before: 700, after: 0, keep: true }), para(run('______________________________', { color: '6F6F6F' }), { align: 'center', after: 20, keep: true }),
          para(run(o.name || '', { b: true, sz: 20 }), { align: 'center', after: 0, keep: true, line: 240 }),
          ...(o.lines || []).map((l) => para(run(l, { sz: 18 }), { align: 'center', after: 0, line: 240, keep: true }))].join('');
        B.push(table([[ob(m.sign.others[0]), box]], [4535, 4535], { borders: false, pad: 0 }));
      } else B.push(table([['<w:p/>', box]], [5070, 4000], { borders: false, pad: 0 }));
    }
    if (m.footer) B.push(para(run(m.footer, { sz: 16, i: true, color: '8A8A8A' }), { before: 480, align: 'both' }));

    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${B.join('')}
      <w:sectPr><w:headerReference w:type="default" r:id="rIdHdr2"/><w:headerReference w:type="first" r:id="rIdHdr"/><w:footerReference w:type="default" r:id="rIdFtr"/><w:footerReference w:type="first" r:id="rIdFtr"/>
      <w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1700" w:left="1418" w:header="600" w:footer="500" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT_B}" w:hAnsi="${FONT_B}" w:cs="${FONT_B}" w:eastAsia="${FONT_B}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="2B2B2B"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault>
      <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
    const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      ${rel('rIdStyles', 'styles', 'styles.xml')}${rel('rIdHdr', 'header', 'header1.xml')}${rel('rIdHdr2', 'header', 'header2.xml')}${rel('rIdFtr', 'footer', 'footer1.xml')}${rels.map((r) => rel(r.id, 'image', r.target)).join('')}</Relationships>`;
    const hdrRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hdrRels.map((r) => rel(r.id, 'image', r.target)).join('')}</Relationships>`;
    const user = App.state.user || {};
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>
        <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
        <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
        <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
        <Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
        <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
        <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
      ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
        <dc:title>${x(m.title)}</dc:title><dc:creator>${x(user.name || '')}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`],
      ['word/document.xml', document], ['word/styles.xml', styles], ['word/header1.xml', header], ['word/header2.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:p/></w:hdr>`], ['word/footer1.xml', footer],
      ['word/_rels/document.xml.rels', docRels], ['word/_rels/header1.xml.rels', hdrRelsXml],
      ...media.map((md) => [`word/${md.name}`, md.bytes]),
    ];
    return new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  };

  /* zip sem compressão (suficiente para .docx) */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zipStore(files) {
    const enc = new TextEncoder(); const parts = []; const central = []; let off = 0;
    const d = new Date(); const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(); const tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    for (const [name, content] of files) {
      const nb = enc.encode(name); const data = typeof content === 'string' ? enc.encode(content) : content; const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, tm, true); lh.setUint16(12, dt, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), nb, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, tm, true); ch.setUint16(14, dt, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), nb);
      off += 30 + nb.length + data.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)]);
  }

  Doc.saveBlob = (blob, filename) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  /** Barra "Baixar PDF · Baixar Word · Imprimir". getModel() devolve o modelo atual do documento. */
  Doc.exportBar = (extra = '') => `<div class="doc-export no-print">
      <button class="btn" data-x="pdf">${icon('pdf')} Baixar PDF</button>
      <button class="btn" data-x="word">${icon('word')} Baixar Word</button>
      <button class="btn" data-x="print">${icon('print')} Imprimir</button>${extra}</div>`;
  Doc.bindExport = (root, getModel, auditFn) => root.addEventListener('click', async (e) => {
    const b = e.target.closest('.doc-export [data-x]'); if (!b) return;
    const m = await getModel(); if (!m) return;
    Doc._lastModel = m;
    const fname = Doc.safeFile(m.filename || m.title);
    if (auditFn) auditFn(b.dataset.x);
    if (b.dataset.x === 'word') {
      try { await App.busy(b, async () => Doc.saveBlob(await Doc.toDocx(m), `${fname}.docx`)); App.toast('Documento Word gerado.'); } catch (ex) { App.handle(ex); }
    } else Doc.print(fname, b.dataset.x === 'pdf');
  });

  /* ---------- assinatura do(a) profissional ---------- */
  let sigCache;
  Doc.mySignature = async (refresh) => { if (sigCache === undefined || refresh) sigCache = (await App.get('/me/signature')).data_url; return sigCache; };
  Doc.openSignatureSetup = async (onDone) => {
    const current = await Doc.mySignature(true);
    App.modal({
      title: 'Minha assinatura', icon: 'pen', size: 'wide',
      body: `<p class="faint" style="margin:0 0 14px;font-size:13.5px;line-height:1.6">Desenhe sua assinatura abaixo (com o mouse, o dedo ou uma caneta) ou envie uma imagem escaneada. Ela é guardada com criptografia e só aparece nos documentos que <b>você</b> emitir.</p>
        <div class="sig-pad-wrap"><canvas id="sig-pad" width="900" height="260"></canvas><span class="sig-hint" id="sig-hint">Assine aqui</span></div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn sm" id="sig-clear">${icon('x', 'sm')} Limpar</button>
          <label class="btn sm">${icon('upload', 'sm')} Enviar imagem<input type="file" id="sig-file" accept="image/png,image/jpeg" hidden></label>
          ${current ? `<button class="btn sm danger" id="sig-remove" style="margin-left:auto">${icon('trash', 'sm')} Remover assinatura salva</button>` : ''}
        </div>
        ${current ? `<div class="sig-current"><span class="faint">Assinatura salva:</span><img src="${esc(current)}" alt=""></div>` : ''}
        <div class="info-banner" style="margin-top:14px">${icon('shield', 'sm')}<span>A imagem da assinatura identifica visualmente o documento. Para validade jurídica plena, assine também o PDF com certificado digital (ICP-Brasil ou assinatura gov.br).</span></div>`,
      foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="sig-save">${icon('check')} Salvar assinatura</button>`,
      onMount(m, close) {
        const cv = m.querySelector('#sig-pad'); const g = cv.getContext('2d');
        let drawn = false; let down = false; let last = null;
        g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1d2a4a';
        const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height), p: e.pressure || 0.5 }; };
        cv.addEventListener('pointerdown', (e) => { down = true; last = pos(e); cv.setPointerCapture(e.pointerId); m.querySelector('#sig-hint').hidden = true; });
        cv.addEventListener('pointermove', (e) => {
          if (!down) return; const p = pos(e);
          g.lineWidth = 2.2 + p.p * 3.2; g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke(); last = p; drawn = true;
        });
        const up = () => { down = false; };
        cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
        m.querySelector('#sig-clear').onclick = () => { g.clearRect(0, 0, cv.width, cv.height); drawn = false; m.querySelector('#sig-hint').hidden = false; };
        m.querySelector('#sig-file').onchange = (e) => {
          const f = e.target.files[0]; if (!f) return;
          const img = new Image(); img.onload = () => {
            g.clearRect(0, 0, cv.width, cv.height);
            const k = Math.min(cv.width / img.width, cv.height / img.height); const w = img.width * k; const h = img.height * k;
            g.drawImage(img, (cv.width - w) / 2, (cv.height - h) / 2, w, h); drawn = true; m.querySelector('#sig-hint').hidden = true; URL.revokeObjectURL(img.src);
          };
          img.src = URL.createObjectURL(f);
        };
        // recorta as bordas vazias e deixa o fundo transparente (fundo branco de imagens escaneadas)
        const exportSig = () => {
          const d = g.getImageData(0, 0, cv.width, cv.height); const px = d.data;
          let x0 = cv.width; let y0 = cv.height; let x1 = 0; let y1 = 0;
          for (let i = 0; i < px.length; i += 4) {
            if (px[i] > 225 && px[i + 1] > 225 && px[i + 2] > 225) px[i + 3] = 0;
            if (px[i + 3] > 20) { const p = i / 4; const xx = p % cv.width; const yy = (p / cv.width) | 0; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
          }
          if (x1 <= x0 || y1 <= y0) return null;
          g.putImageData(d, 0, 0);
          const pad = 8; const out = document.createElement('canvas');
          out.width = x1 - x0 + pad * 2; out.height = y1 - y0 + pad * 2;
          out.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
          return out.toDataURL('image/png');
        };
        m.querySelector('#sig-save').onclick = async () => {
          if (!drawn) return App.toast('Desenhe ou envie a assinatura primeiro.', 'err');
          const data = exportSig(); if (!data) return App.toast('A assinatura ficou vazia.', 'err');
          try { await App.busy(m.querySelector('#sig-save'), () => App.put('/me/signature', { data_url: data })); sigCache = data; close(); App.toast('Assinatura salva.'); if (onDone) onDone(data); } catch (ex) { App.handle(ex); }
        };
        const rm = m.querySelector('#sig-remove');
        if (rm) rm.onclick = async () => {
          if (!await App.confirm('Remover assinatura', 'A imagem da sua assinatura deixará de aparecer nos documentos.', { okText: 'Remover', danger: true })) return;
          try { await App.del('/me/signature'); sigCache = null; close(); App.toast('Assinatura removida.'); if (onDone) onDone(null); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };
})();
