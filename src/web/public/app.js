// Live Wire — public client (minimal single-column live page).
// All feed-derived text is inserted with textContent; no innerHTML.
(() => {
  'use strict';
  const TZ = 'Asia/Kolkata';
  const TOPIC_LABEL = {
    elections: 'Elections', parliament_government: 'Parliament & government', parties_leaders: 'Parties & leaders', state_politics: 'State politics',
    courts_institutions: 'Courts & institutions', protests: 'Protests', international: 'International', policy_economy: 'Policy & economy',
    security: 'Security', other_politics: 'Politics',
  };
  const VER_LABEL = { unverified_single_source: 'Unverified', corroborated: 'Corroborated', officially_confirmed: 'Officially confirmed', disputed: 'Disputed' };
  const VER_LONG = {
    unverified_single_source: 'Unverified — single independent source', corroborated: 'Corroborated — two or more independent sources',
    officially_confirmed: 'Officially confirmed — official record attached', disputed: 'Disputed — credible sources conflict',
  };
  const LANG_LABEL = { en: 'English', hi: 'Hindi', ta: 'Tamil', bn: 'Bengali', kn: 'Kannada', ml: 'Malayalam', gu: 'Gujarati', te: 'Telugu', mr: 'Marathi', or: 'Odia', pa: 'Punjabi', ur: 'Urdu', as: 'Assamese' };
  const VIEWS = [['all', 'India News'], ['world', 'International News'], ['leaders', 'Leaders'], ['social', 'Social'], ['youtube', 'YouTube'], ['briefing', 'Briefing'], ['trends', 'Analytics']];
  // India News and International News are the same list, split by where the outlet is based.
  const isList = () => state.view === 'all' || state.view === 'world' || state.view === 'leaders';
  // Leaders: political news on the five leaders, or all news on one of them (political or not).
  const LEADER_TABS = [['political', 'Political'], ['modi', 'Narendra Modi', 'Modi'], ['shah', 'Amit Shah', 'Shah'], ['vaishnaw', 'Ashwini Vaishnaw', 'Vaishnaw'], ['sitharaman', 'Nirmala Sitharaman', 'Sitharaman'], ['goyal', 'Piyush Goyal', 'Goyal']];
  const PORTFOLIO_TABS = [['', 'All'], ['railways', 'Railways'], ['it', 'Electronics & IT'], ['ib', 'I&B']];
  const VIEW_LOADERS = {};
  const FILTER_KEYS = ['q', 'sentiment', 'from', 'to', 'watch', 'ministry', 'person', 'party', 'state'];
  // Explore: browse the news by ministry, person, party or state (one at a time). [filter key, tab label, tag label, facet]
  const EXPLORE = [['ministry', 'Ministries', 'Ministry', 'ministries'], ['person', 'People', 'Person', 'people'], ['party', 'Parties', 'Party', 'parties'], ['state', 'States', 'State', 'states']];
  const exploreActive = () => EXPLORE.find(([k]) => state.filters[k]);
  // Party spellings fold to one name (the static build provides the alias table).
  const normPartyUI = (x) => (typeof normPartyLocal === 'function' ? normPartyLocal(x) : String(x).trim());
  const STANCE_LABEL = { favourable: 'Favourable to Govt', unfavourable: 'Unfavourable to Govt', neutral: 'Neutral on Govt', not_applicable: 'Govt not involved' };
  const KEEP_DAYS = 90;
  const istDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  const istTime = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

  // ── Minimal .xlsx writer (no libraries): one sheet, bold frozen header, filters, wrapped text. ──
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const enc = new TextEncoder(); const parts = []; const central = []; let off = 0;
    for (const [name, text] of files) {
      const nb = enc.encode(name), db = enc.encode(text), crc = crc32(db);
      const lh = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, 0x21, 2], [14, crc, 4], [18, db.length, 4], [22, db.length, 4], [26, nb.length, 2], [28, 0, 2]]
        .forEach(([o, v, s]) => (s === 4 ? lh.setUint32(o, v, true) : lh.setUint16(o, v, true)));
      const ch = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, 0x21, 2], [16, crc, 4], [20, db.length, 4], [24, db.length, 4], [28, nb.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]]
        .forEach(([o, v, s]) => (s === 4 ? ch.setUint32(o, v, true) : ch.setUint16(o, v, true)));
      parts.push(new Uint8Array(lh.buffer), nb, db); central.push(new Uint8Array(ch.buffer), nb);
      off += 30 + nb.length + db.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, csize, 4], [16, off, 4], [20, 0, 2]]
      .forEach(([o, v, s]) => (s === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true)));
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type });
  }
  const xesc = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').slice(0, 32000);
  const colName = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
  function sheetXml({ headers, rows, widths, linkCol }) {
    const cell = (v, r, c, style) => {
      const ref = `${colName(c)}${r}`;
      if (c === linkCol && v) return `<c r="${ref}" t="str" s="3"><f>HYPERLINK("${xesc(v).replace(/&quot;/g, '""')}","Open")</f><v>Open</v></c>`;
      return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
    };
    const sheetRows = [`<row r="1">${headers.map((v, c) => cell(v, 1, c, 1)).join('')}</row>`,
      ...rows.map((row, i) => `<row r="${i + 2}">${row.map((v, c) => cell(v, i + 2, c, 2)).join('')}</row>`)].join('');
    const last = `${colName(headers.length - 1)}${rows.length + 1}`;
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
    return sheet;
  }
  /** Workbook with one sheet per entry: [{ name, headers, rows, widths, linkCol }]. */
  function xlsxBook(sheets) {
    return zip([
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((x, i) => `<sheet name="${xesc(x.name).slice(0, 31)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF1F3A68"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3A68"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
      ...sheets.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(x)]),
    ]);
  }
  const xlsx = (headers, rows, widths, linkCol) => xlsxBook([{ name: 'Live Wire', headers, rows, widths, linkCol }]);
  const VER_TEXT = { official_confirmation: 'Official confirmation', corroborated: 'Corroborated', single_source: 'Single source', unverified_single_source: 'Single source', disputed: 'Disputed', needs_review: 'Under review' };
  function downloadExcel(flashes) {
    const when = (f) => f.published_at || f.updated_at;
    const list = [...flashes].sort((a, b) => (Date.parse(when(b)) || 0) - (Date.parse(when(a)) || 0));
    const headers = ['Date (IST)', 'Time (IST)', 'Headline', 'Summary', 'Key points', 'Publisher', 'Author', 'Also reported by', 'Verification', 'Sentiment (event)', 'Coverage of Govt', 'Ministries', 'Urgency', 'Topics', 'States', 'Parties', 'People', 'Original headline', 'Language', 'Link'];
    const rows = list.map((f) => [
      when(f) ? istDate(new Date(when(f))) : '', when(f) ? istTime(when(f)) : '', f.headline_en, f.summary_en,
      (f.key_points || []).map((k) => `• ${k}`).join('\n'), f.source?.name, f.source?.author || '',
      (f.related_sources || []).map((s) => s.name).filter((v, i, a) => a.indexOf(v) === i).join(', '),
      VER_TEXT[f.verification_status] || f.verification_status || '', f.sentiment || 'neutral', f.govt_stance ? STANCE_LABEL[f.govt_stance] : '', (f.ministries || []).join(', '), f.urgency || '',
      (f.topics || []).map((t) => t.replace(/_/g, ' ')).join(', '), (f.states || []).join(', '), (f.entities?.parties || []).join(', '),
      (f.entities?.people || []).join(', '), f.original_headline !== f.headline_en ? f.original_headline : '', f.original_language || '', f.source?.url || '',
    ]);
    const blob = xlsx(headers, rows, [11, 8, 50, 60, 70, 22, 20, 28, 16, 12, 20, 22, 11, 24, 18, 18, 28, 40, 9, 9], headers.length - 1);
    const from = state.filters.from || (list.length ? istDate(new Date(when(list[list.length - 1]))) : istDate(new Date()));
    const to = state.filters.to || (list.length ? istDate(new Date(when(list[0]))) : istDate(new Date()));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Live-Wire_${from === to ? from : `${from}_to_${to}`}.xlsx`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  const SENT_LABEL = { positive: 'Positive', neutral: 'Neutral', negative: 'Negative' };

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }
  const safeHref = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');
  const ext = (href, ...kids) => h('a', { href: safeHref(href), target: '_blank', rel: 'noopener noreferrer nofollow' }, ...kids);
  const fmt = (iso) => {
    if (!iso) return 'unknown';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? 'unknown'
      : new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + ' IST';
  };
  const hm = (iso) => (iso ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—');
  const ago = (iso) => {
    if (!iso) return '';
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const hr = Math.round(m / 60);
    return hr < 48 ? `${hr}h ago` : `${Math.round(hr / 24)}d ago`;
  };
  const dayLabel = (iso) => {
    if (!iso) return 'Time unknown';
    const f = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
    const d = f(new Date(iso)), today = f(new Date()), yest = f(new Date(Date.now() - 86400_000));
    if (d === today) return 'Today';
    if (d === yest) return 'Yesterday';
    return new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
  };
  async function api(path) {
    const r = await fetch(path, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
    return r.json();
  }

  const state = { view: 'all', filters: {}, cursor: null, flashes: [], keys: new Set(), status: null, mode: 'connecting', facets: null, pendingNew: 0,
    explore: { open: false, tab: 'ministry', find: '', all: false } };
  const app = document.getElementById('app');

  function readUrl() {
    const p = new URLSearchParams(location.search);
    state.filters = {};
    for (const k of FILTER_KEYS) if (p.get(k)) state.filters[k] = p.get(k);
    state.view = VIEWS.some(([v]) => v === p.get('view')) ? p.get('view') : 'all';
    state.socialHandle = p.get('account') || '';
    state.leader = LEADER_TABS.some(([v]) => v === p.get('leader')) ? p.get('leader') : 'political';
    state.portfolio = PORTFOLIO_TABS.some(([v]) => v && v === p.get('pf')) ? p.get('pf') : '';
  }
  function writeUrl() {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(state.filters)) if (v) p.set(k, v);
    if (state.view !== 'all') p.set('view', state.view);
    if (state.view === 'social' && state.socialHandle) p.set('account', state.socialHandle);
    if (state.view === 'leaders') { if (state.leader !== 'political') p.set('leader', state.leader); if (state.leader === 'vaishnaw' && state.portfolio) p.set('pf', state.portfolio); }
    history.replaceState(null, '', `${location.pathname}${p.toString() ? `?${p}` : ''}`);
  }
  const queryString = (extra = {}) => {
    const lead = state.view === 'leaders' ? { leader: state.leader, pf: state.leader === 'vaishnaw' ? state.portfolio : '' } : {};
    const p = new URLSearchParams({ ...state.filters, scope: state.view === 'world' ? 'international' : state.view === 'leaders' ? 'all' : 'india', ...lead, ...extra });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    return p.toString();
  };

  // ── Header: wordmark, quiet live status, clock. Staleness is plain text, not a band. ──
  // ── Left menu: Live Wire's sections, indexed, plus the two desk tools. Collapses to a slim rail; a drawer on phones. ──
  // Theme: light or dark, remembered in this browser.
  const THEME = (() => { let t = 'light'; try { t = localStorage.getItem('lw-theme') || 'light'; } catch { /* storage unavailable */ } return t === 'dark' ? 'dark' : 'light'; })();
  let theme = THEME; document.documentElement.dataset.theme = theme;
  const setTheme = (t) => { theme = t; document.documentElement.dataset.theme = t; try { localStorage.setItem('lw-theme', t); } catch { /* storage unavailable */ }
    const sd = document.querySelector('.side'); if (sd) sd.replaceWith(sidebar()); };
  const SIDE = (() => { let c = false; try { c = localStorage.getItem('lw-side') === 'rail'; } catch { /* storage unavailable */ } return { collapsed: c, open: false }; })();
  const TOOLS = [['Narratives', 'What is rising and what is ongoing', 'narratives.html', 'trend'],
    ['On Record', 'What leaders said, who replied, what they promised', 'on-record.html', 'quote'],
    ['Fore See', 'Early warning: issues that can become political triggers', 'https://claude.ai/artifact/5CBvit4GZzw1b6hzxfcPVp', 'eye'],
    ['OSD Desk', 'Minister Sir updates, ready to send', 'https://claude.ai/artifact/SFSaigFM2KouhmeuoVcRUH', 'note']];
  const ICON = {
    india: 'M4 5h16v14H4zM4 9h16M9 9v10', world: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18',
    leaders: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3 3 3 6', social: 'M4 5h16v11H9l-5 4z',
    youtube: 'M3 7.5C3 6 4 5 5.5 5h13C20 5 21 6 21 7.5v9c0 1.5-1 2.5-2.5 2.5h-13C4 19 3 18 3 16.5zM10 9v6l5-3z', briefing: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
    analytics: 'M4 20V10M10 20V4M16 20v-7M22 20H2', eye: 'M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
    quote: 'M12 3a8 8 0 1 1-3.2 15.3L4 20l1.5-4.7A8 8 0 0 1 12 3zM12 10a1 1 0 1 0 0 2a1 1 0 1 0 0-2', trend: 'M3 17l6-6l4 4l8-8M15 7h6v6', note: 'M5 4h14v12l-4 4H5zM15 20v-4h4M8 9h8M8 13h5', status: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8v5l3 2', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    menu: 'M4 6h16M4 12h16M4 18h16', moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z', sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4', dl: 'M12 4v11M7 10l5 5l5-5M5 20h14', fold: 'M15 6l-6 6l6 6' };
  const icon = (k) => { const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ic'); p.setAttribute('d', ICON[k]); svg.append(p); return svg; };
  const chakra = (cls) => { const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 400 400'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
    const el = (t, at) => { const n = document.createElementNS(NS, t); for (const k in at) n.setAttribute(k, at[k]); svg.append(n); };
    el('circle', { cx: 200, cy: 200, r: 180, fill: 'none', stroke: 'currentColor', 'stroke-width': 22 }); el('circle', { cx: 200, cy: 200, r: 32, fill: 'currentColor' });
    for (let i = 0; i < 24; i++) el('path', { d: 'M200 172L207 105L200 26L193 105Z', fill: 'currentColor', transform: `rotate(${i * 15} 200 200)` }); return svg; };
  document.addEventListener('click', (e) => { const sd = document.querySelector('.side.open'); if (sd && !sd.contains(e.target) && !e.target.closest('.burger')) { sd.classList.remove('open'); SIDE.open = false; } });
  // Tabs inside the page (YouTube, Analytics, Leaders) change state without a full render: keep the menu's highlight in step.
  document.addEventListener('click', (e) => { if (e.target.closest('main')) setTimeout(() => { const sd = document.querySelector('.side'); if (sd) { const nx = sidebar(); sd.replaceWith(nx); } }, 0); }, true);
  function sidebar() {
    const go = (fn) => () => { fn(); SIDE.open = false; if (/sources/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); render(); window.scrollTo({ top: 0 }); };
    const Y = () => (state.yt ||= { tab: 'from', leader: '', group: '', sort: 'latest', kind: 'media', win: 24 });
    const sections = [
      ['india', '1', 'India News', () => state.view === 'all', () => { state.view = 'all'; }],
      ['world', '2', 'International News', () => state.view === 'world', () => { state.view = 'world'; }],
      ['leaders', '3', 'Leaders', () => state.view === 'leaders', () => { state.view = 'leaders'; },
        [['political', 'Political'], ['modi', 'Narendra Modi'], ['shah', 'Amit Shah'], ['vaishnaw', 'Ashwini Vaishnaw'], ['sitharaman', 'Nirmala Sitharaman'], ['goyal', 'Piyush Goyal']]
          .map(([v, l]) => [l, () => state.view === 'leaders' && state.leader === v, () => { state.view = 'leaders'; state.leader = v; state.portfolio = ''; }])],
      ['social', '4', 'Social', () => state.view === 'social', () => { state.view = 'social'; }],
      ['youtube', '5', 'YouTube', () => state.view === 'youtube', () => { state.view = 'youtube'; },
        [['from', 'From the leaders'], ['about', 'About the leaders'], ['insights', 'Insights'], ['channels', 'All channels']]
          .map(([v, l]) => [l, () => state.view === 'youtube' && Y().tab === v, () => { state.view = 'youtube'; Y().tab = v; }])],
      ['briefing', '6', 'Daily Briefing', () => state.view === 'briefing', () => { state.view = 'briefing'; }],
      ['analytics', '7', 'Analytics', () => state.view === 'trends', () => { state.view = 'trends'; },
        [['media', 'Media Intelligence'], ['map', 'State map'], ['weekly', 'Weekly report'], ['tables', 'Coverage tables']]
          .map(([v, l]) => [l, () => state.view === 'trends' && (state.analytics || 'media') === v, () => { state.view = 'trends'; state.analytics = v; }])],
    ];
    const onSrc = /sources/.test(location.hash) || location.pathname === '/sources';
    const item = ([ic, n, label, on0, set, subs]) => { const on = () => !onSrc && on0(); return h('li', {},
      h('button', { type: 'button', class: `si${on() ? ' on' : ''}`, 'aria-current': on() ? 'page' : null, title: label, onclick: go(set) },
        icon(ic), h('span', { class: 'sl' }, label)),
      subs && on() ? h('ul', { class: 'sub' }, ...subs.map(([l, a, set2], i) => h('li', {}, h('button', { type: 'button', class: a() ? 'on' : '', onclick: go(set2) }, l)))) : null); };
    const fold = () => { SIDE.collapsed = !SIDE.collapsed; try { localStorage.setItem('lw-side', SIDE.collapsed ? 'rail' : 'full'); } catch { /* storage unavailable */ } render(); };
    return h('aside', { class: `side${SIDE.open ? ' open' : ''}`, 'aria-label': 'Live Wire menu' },
      h('div', { class: 'side-top' }, chakra('chk'), h('div', { class: 'side-name' }, h('b', {}, 'Live Wire'), h('span', {}, 'Political Intelligence Desk')),
        h('button', { type: 'button', class: 'fold', 'aria-label': SIDE.collapsed ? 'Expand menu' : 'Collapse menu', title: SIDE.collapsed ? 'Expand menu' : 'Collapse menu', onclick: fold }, icon('fold'))),
      h('nav', { class: 'side-nav' },
        h('p', { class: 'sh' }, 'Live Wire'), h('ul', {}, ...sections.map(item)),
        h('p', { class: 'sh' }, 'Desk tools'),
        h('ul', {}, ...TOOLS.map(([name, sub, url, ic], i) => h('li', {}, h('a', { class: 'si tool', href: url, ...(/^https:/.test(url) ? { target: '_blank', rel: 'noopener', title: `${name}: opens in Claude` } : { title: name }) },
          icon(ic), h('span', { class: 'sl' }, name, h('small', {}, sub)), /^https:/.test(url) ? icon('out') : null)))),
        isList() ? h('p', { class: 'sh' }, 'Export') : null,
        isList() ? h('ul', {}, h('li', {}, h('button', { type: 'button', class: 'si', title: 'Download the stories shown (current dates and search) as an Excel file', onclick: (e) => excelDownload(e.currentTarget) },
          icon('dl'), h('span', { class: 'sl' }, 'Download Excel', h('small', {}, 'Stories on screen, with your filters'))))) : null,
        h('p', { class: 'sh' }, 'System'),
        h('ul', {}, h('li', {}, h('a', { class: `si${onSrc ? ' on' : ''}`, href: '#/sources', title: 'Sources & status', onclick: () => { SIDE.open = false; } }, icon('status'), h('span', { class: 'sl' }, 'Sources & status'))),
          h('li', {}, h('button', { type: 'button', class: 'si', 'aria-pressed': String(theme === 'dark'), title: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', onclick: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
            icon(theme === 'dark' ? 'sun' : 'moon'), h('span', { class: 'sl' }, theme === 'dark' ? 'Light mode' : 'Dark mode'))))),
      h('p', { class: 'side-note' }, 'Fore See and OSD Desk open in Claude.'));
  }

  function header() {
    const clock = h('span', { class: 'clock' });
    const tick = () => { clock.textContent = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()) + ' IST'; };
    tick(); setInterval(tick, 15_000);
    // Heartbeat line under the header: a quiet base trace with a red pulse sweeping across it every few seconds.
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'beat'); svg.setAttribute('viewBox', '0 0 720 28'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
    const d = 'M0 18 H300 L312 18 L320 6 L330 26 L340 2 L350 22 L358 18 H720';
    for (const cls of ['beat-base', 'beat-sweep']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('pathLength', '1000'); svg.append(p); }
    return h('div', { class: 'masthead' }, h('header', { class: 'top' },
      h('button', { type: 'button', class: 'burger', 'aria-label': 'Open menu', onclick: () => { SIDE.open = true; document.querySelector('.side')?.classList.add('open'); } }, icon('menu')),
      h('a', { class: 'brand', href: '#/', 'aria-label': 'Live Wire — home' }, h('span', { class: 'beacon', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { class: 'word' }, 'Live ', h('b', {}, 'Wire'))),
      h('span', { class: 'status', id: 'status' }, h('span', { class: 'dot', id: 'dot', 'aria-hidden': 'true' }), h('span', { id: 'status-text' }, 'Connecting')),
      clock), svg);
  }
  function stateLine() {
    return h('p', { class: 'stale', id: 'stale', role: 'status', hidden: true });
  }
  function applyStatus(s) {
    state.status = s;
    const el = document.getElementById('stale');
    if (el) {
      el.hidden = !s.stale;
      if (s.stale) {
        const last = s.ingest?.last_successful_poll_at;
        el.textContent = `Stale data — ${!s.worker_ok ? 'the update service is not reporting' : 'feeds have not updated recently'}. Last update: ${last ? `${fmt(last)} (${ago(last)})` : 'none yet'}.`;
      }
    }
    renderStatus();
  }
  function setMode(mode) { state.mode = mode; renderStatus(); }
  function renderStatus() {
    const dot = document.getElementById('dot'), txt = document.getElementById('status-text');
    if (!dot || !txt) return;
    const stale = state.status?.stale;
    dot.className = `dot ${stale ? 'is-stale' : state.mode === 'stream' || state.mode === 'polling' ? 'is-live' : ''}`;
    document.documentElement.classList.toggle('feed-stale', !!stale);
    const last = state.status?.ingest?.last_successful_poll_at;
    const live = state.mode === 'stream' || state.mode === 'polling';
    txt.textContent = stale ? 'Delayed' : live ? `Live${last ? ` · updated ${ago(last)}` : ''}` : state.mode === 'offline' ? 'Offline' : 'Connecting';
  }

  // Fallback text used when no AI summary exists; not worth showing on every card.
  const isPlaceholderSummary = (f) => /AI summary is unavailable|English translation is pending/.test(f.summary_en || '');

  // Headlines only: the site is built with this on while AI summaries are switched off.
  const HEADLINES_ONLY = !!window.LW_HEADLINES_ONLY;

  // ── Flash ──
  function flashItem(f, { detail = false } = {}) {
    const strong = f.verification_status === 'disputed';
    const loc = [...f.states, ...f.entities.locations.filter((l) => !f.states.includes(l))].slice(0, 4);
    const orgs = f.entities.organizations.slice(0, 6);
    const pick = (key, names) => names.map((n, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'xl', title: 'See all news on this', onclick: () => setExplore(key, n) }, n)]);
    const partiesN = [...new Set(f.entities.parties.map(normPartyUI))];
    const showOrig = f.original_language !== 'en' || f.original_headline !== f.headline_en;
    const sources = [f.source, ...f.related_sources];
    const row = (k, ...v) => h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, ...v));
    // Only show facts that add something: skip unknowns, defaults and boilerplate.
    const known = (v) => v && !/^unknown/i.test(String(v));
    const noteText = (f.caveat || '').split(/(?<=\.)\s+/).filter((x) => x && !/Publication time unknown|Automated summary unavailable|English translation pending|replaced with the fetch time|UNVERIFIED high-stakes/i.test(x)).join(' ');
    const more = h('dl', { class: 'facts' },
      !HEADLINES_ONLY && known(f.why_it_matters) && !/AI summaries are switched off|automated analysis unavailable|Unknown from available reporting/i.test(f.why_it_matters) ? row('Why it matters', f.why_it_matters) : null,
      showOrig ? row(`Original (${LANG_LABEL[f.original_language] || f.original_language})`, h('span', { lang: f.original_language }, f.original_headline)) : null,
      f.published_at ? row('Published', fmt(f.published_at)) : null,
      f.event_at ? row('Event time', fmt(f.event_at)) : null,
      f.revision > 1 ? row('Updated', `${fmt(f.updated_at)} · revision ${f.revision}`) : null,
      f.states.length ? row('State', ...pick('state', f.states.slice(0, 4))) : null,
      loc.filter((l) => !f.states.includes(l)).length ? row('Location', loc.filter((l) => !f.states.includes(l)).join(', ')) : null,
      f.entities.people.length ? row('People', ...pick('person', f.entities.people.slice(0, 8))) : null,
      partiesN.length ? row('Parties', ...pick('party', partiesN.slice(0, 6))) : null,
      orgs.length ? row('Organisations', orgs.join(', ')) : null,
      f.topics.some((t) => t !== 'other_politics') ? row('Topic', f.topics.filter((t) => t !== 'other_politics').map((t) => TOPIC_LABEL[t] || t).join(', ')) : null,
      f.verification_status !== 'unverified_single_source' ? row('Verification', VER_LONG[f.verification_status]) : null,
      f.sentiment && f.sentiment !== 'neutral' ? row('Sentiment', `${SENT_LABEL[f.sentiment]} (tone of the reported event)`) : null,
      f.govt_stance && f.govt_stance !== 'not_applicable' ? row('Coverage of Govt', STANCE_LABEL[f.govt_stance]) : null,
      f.ministries?.length ? row('Ministry', ...pick('ministry', f.ministries)) : null,
      sources.length > 1 ? row('Timeline', h('ol', { class: 'timeline' }, ...sources
        .map((s, i) => ({ s, t: i === 0 ? f.published_at : s.published_at }))
        .sort((a, b) => (Date.parse(a.t) || Infinity) - (Date.parse(b.t) || Infinity))
        .map(({ s, t }, i) => h('li', {}, h('span', { class: 'tl-t' }, t ? `${hm(t)}${dayLabel(t) !== dayLabel(f.published_at || t) ? ` (${dayLabel(t)})` : ''}` : '—'), ' ',
          ext(s.url, s.name), i === 0 ? h('span', { class: 'first' }, ' · broke first') : null)))) : null,
      row(sources.length > 1 ? `Sources (${sources.length})` : 'Source', h('span', { class: 'srcs' }, ...sources.map((s, i) => [i ? ', ' : '', ext(s.url, s.name)]))),
      noteText && !strong ? row('Note', noteText) : null,
      !detail ? row('', h('a', { href: `/flash/${encodeURIComponent(f.event_key)}` }, 'Full record and revision history')) : null);
    return h('article', { class: `flash${f.urgency === 'breaking' ? ' breaking' : ''}`, 'data-key': f.event_key, 'aria-labelledby': `h-${f.event_key}` },
      h('time', { class: 'when', datetime: f.published_at || '' }, hm(f.published_at)),
      h('div', { class: 'body' },
        h('p', { class: 'meta' },
          f.urgency !== 'routine' ? h('span', { class: `urg ${f.urgency}` }, f.urgency === 'breaking' ? 'Breaking' : 'Developing') : null,
          h('span', {}, f.source.name + (f.related_sources.length ? ` +${f.related_sources.length}` : '')),
          f.source.author ? h('span', { class: 'byline' }, `By ${f.source.author}`) : null,
          f.govt_stance === 'favourable' || f.govt_stance === 'unfavourable' ? h('span', { class: `stance s-${f.govt_stance}`, title: 'How this coverage reflects on the Union Government' }, f.govt_stance === 'favourable' ? 'Govt +' : 'Govt −') : null,
          f.verification_status !== 'unverified_single_source' ? h('span', { class: `ver v-${f.verification_status}`, title: VER_LONG[f.verification_status] }, VER_LABEL[f.verification_status]) : null,
          f.published_at ? h('span', {}, ago(f.published_at)) : h('span', {}, 'time unknown'),
          f.is_demo ? h('span', { class: 'demo', title: 'Fictional sample data, not news' }, 'Demo') : null,
),
        h('h2', { id: `h-${f.event_key}` }, detail ? f.headline_en : h('a', { href: `/flash/${encodeURIComponent(f.event_key)}` }, f.headline_en)),
        HEADLINES_ONLY || isPlaceholderSummary(f) ? null : h('p', { class: 'summary' }, f.summary_en),
        strong ? h('p', { class: 'caution' }, (f.caveat || '').split(/(?<=\.)\s+/).filter((x) => !/Automated summary unavailable|Publication time unknown|English translation pending|replaced with the fetch time|UNVERIFIED high-stakes/i.test(x)).join(' ')) : null,
        !HEADLINES_ONLY && f.key_points?.length ? h('details', { class: 'kp', open: detail || null }, h('summary', {}, 'Summary'),
          h('ul', { class: 'points' }, ...f.key_points.map((k) => h('li', {}, k)))) : null,
        detail ? more : h('details', {}, h('summary', {}, 'Details'), more),
        h('button', { type: 'button', class: 'addb', 'aria-pressed': String(basket.has(f.event_key)), onclick: (e) => toggleBasket(f, e.currentTarget) }, basket.has(f.event_key) ? '✓ In brief' : '+ Add to brief')));
  }

  // ── Search and sentiment (News) / views ──
  function controls() {
    let t;
    const seg = (key, current, options) => h('div', { class: 'seg', role: 'group' }, ...options.map(([v, l]) =>
      h('button', { type: 'button', 'aria-pressed': String((current || '') === v), onclick: () => setFilter(key, v) }, l)));
    return h('form', { class: 'controls', role: 'search', onsubmit: (e) => e.preventDefault() },
      h('div', { class: 'bar' },
        h('div', { class: 'barleft' },
          null && h('div', { class: 'seg views', role: 'group', 'aria-label': 'View' },
            h('button', { type: 'button', 'aria-pressed': String(state.view === 'all'), onclick: () => { state.view = 'all'; render(); } }, h('span', { class: 'lg' }, 'India News'), h('span', { class: 'sm' }, 'India')),
            ...VIEWS.filter(([v]) => v !== 'all').map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(state.view === v), onclick: () => { state.view = v; render(); } }, v === 'world' ? [h('span', { class: 'lg' }, label), h('span', { class: 'sm' }, 'World')] : label))),
          !isList() || state.view === 'leaders' ? null : exploreButton()),
        ),
      state.view !== 'leaders' ? null : leaderTabs(),
      !isList() ? null : h('div', { class: 'searchline' },
        h('input', { type: 'search', 'aria-label': 'Search', placeholder: state.view === 'leaders' ? 'Search these stories' : 'Search political news', value: state.filters.q || '', maxlength: '100',
          oninput: (e) => { clearTimeout(t); t = setTimeout(() => setFilter('q', e.target.value.trim()), 350); } })),
      !isList() ? null : dateControls(),
      !isList() || state.view === 'leaders' ? null : h('div', { class: 'bar bar2' }, selectsEl()),
      !isList() || state.view === 'leaders' ? null : h('div', { id: 'explore', hidden: !state.explore.open }, state.explore.open ? explorePanel() : null),
    );
  }

  // ── Leaders: one row of name tabs; Vaishnaw adds a row of portfolio chips ──
  function leaderTabs() {
    const pick = (v) => { state.leader = v; state.portfolio = ''; render(); };
    return h('div', { class: 'leaders' },
      h('div', { class: 'ltabs', role: 'tablist', 'aria-label': 'Leaders' }, ...LEADER_TABS.map(([v, full, short]) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': String(state.leader === v), class: v === 'political' ? 'pol' : '', onclick: () => pick(v) },
          short ? [h('span', { class: 'lg' }, full), h('span', { class: 'sm' }, short)] : full))),
      state.leader !== 'vaishnaw' ? null : h('div', { class: 'pchips', role: 'group', 'aria-label': 'Portfolio' }, ...PORTFOLIO_TABS.map(([v, l]) =>
        h('button', { type: 'button', 'aria-pressed': String(state.portfolio === v), onclick: () => { state.portfolio = v; render(); } }, l))),
      h('p', { class: 'lnote' }, state.leader === 'political' ? 'Political stories on the five leaders.'
        : state.leader === 'vaishnaw' ? (state.portfolio ? `All ${PORTFOLIO_TABS.find(([v]) => v === state.portfolio)[1]} news, whether or not it names him.` : 'All news naming Ashwini Vaishnaw or about his ministries, political or not.')
          : `All news naming ${LEADER_TABS.find(([v]) => v === state.leader)[1]}, political or not.`));
  }

  // ── Explore: one quiet button; the panel lists ministries / people / parties / states with story counts ──
  function exploreButton() {
    const on = !!exploreActive();
    return h('button', { type: 'button', class: 'explore-btn', id: 'explore-btn', 'aria-expanded': String(state.explore.open), 'aria-controls': 'explore',
      onclick: () => toggleExplore() }, `Explore${on ? ' · 1' : ''} `, h('span', { class: 'car', 'aria-hidden': 'true' }, state.explore.open ? '▲' : '▼'));
  }
  function toggleExplore(open = !state.explore.open) {
    state.explore.open = open;
    const box = document.getElementById('explore');
    if (box) { box.hidden = !open; box.replaceChildren(...(open ? [explorePanel()] : [])); }
    const b = document.getElementById('explore-btn'); if (b) b.replaceWith(exploreButton());
    if (open) document.querySelector('#explore .xfind')?.focus({ preventScroll: true });
  }
  function setExplore(key, value) {
    for (const [k] of EXPLORE) delete state.filters[k];
    if (value) state.filters[key] = value;
    if (value && !state.filters.from && !state.filters.to) state.filters.from = exploreFrom();
    if (!value && state.filters.from === exploreFrom() && !state.filters.to) delete state.filters.from;
    state.explore.open = false; state.explore.find = '';
    if (!isList()) { state.view = 'all'; render(); return; }
    const box = document.getElementById('explore'); if (box) { box.hidden = true; box.replaceChildren(); }
    const b = document.getElementById('explore-btn'); if (b) b.replaceWith(exploreButton());
    writeUrl(); load(true);
    window.scrollTo({ top: 0 });
  }
  // With no dates chosen, Explore covers the last 7 days (today alone may not be tagged yet).
  const EXPLORE_DAYS = 7;
  const exploreFrom = () => istDate(new Date(Date.now() - (EXPLORE_DAYS - 1) * 86400_000));
  async function loadExploreFacets() {
    const ex = state.explore;
    if (state.filters.from || state.filters.to) return;
    const scope = state.view === 'world' ? 'international' : 'india';
    if (ex.facets && ex.facetsScope === scope && Date.now() - ex.facetsAt < 300_000) return;
    if (ex.facetsScope !== scope) ex.facets = null;
    try { ex.facets = await api(`/api/facets?${new URLSearchParams({ from: exploreFrom(), scope })}`); ex.facetsAt = Date.now(); ex.facetsScope = scope; } catch { ex.facets = null; }
    if (ex.open) toggleExplore(true);
  }
  function explorePanel() {
    const ex = state.explore;
    const useWeek = !state.filters.from && !state.filters.to;
    if (useWeek && (!ex.facets || ex.facetsScope !== (state.view === 'world' ? 'international' : 'india'))) { ex.facets = null; loadExploreFacets(); }
    const [key, , tag, facet] = EXPLORE.find(([k]) => k === ex.tab) || EXPLORE[0];
    // Counts come from the facets call; if that failed, count the stories already on the page.
    let counts = useWeek && ex.facets ? ex.facets[facet] : state.facets?.[facet];
    if (!counts || !Object.keys(counts).length) {
      counts = {};
      const add = (k) => { if (k) counts[k] = (counts[k] || 0) + 1; };
      for (const f of state.flashes) {
        const e = f.entities || {};
        const vals = facet === 'ministries' ? f.ministries : facet === 'people' ? e.people : facet === 'parties' ? (e.parties || []).map(normPartyUI) : f.states;
        [...new Set(vals || [])].forEach(add);
      }
    }
    let items = Object.entries(counts).filter(([n]) => n && n.length < 80);
    if (key === 'ministry') for (const m of window.RW_MINISTRIES || []) if (!(m in counts)) items.push([m, 0]);
    items.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const q = ex.find.trim().toLowerCase();
    const zeroes = items.filter(([, c]) => !c).length;
    const limit = key === 'ministry' ? Infinity : 60;
    let shown = q ? items.filter(([n]) => n.toLowerCase().includes(q)) : items.filter(([, c]) => c || ex.all);
    const more = !q && shown.length > limit && !ex.all;
    if (more) shown = shown.slice(0, limit);
    const f = state.filters;
    const range = f.from || f.to ? `${f.from ? shortDate(f.from) : 'start'} – ${f.to ? shortDate(f.to) : 'today'}` : `the last ${EXPLORE_DAYS} days`;
    const chips = h('div', { class: 'chips' }, ...(shown.length ? shown.map(([n, c]) =>
      h('button', { type: 'button', class: `chip${c ? '' : ' zero'}${state.filters[key] === n ? ' sel' : ''}`, onclick: () => setExplore(key, n) }, n, h('i', {}, String(c))))
      : [h('p', { class: 'meta' }, q ? 'No match.' : useWeek && !ex.facets ? 'Counting…' : 'Nothing tagged in these stories yet.')]));
    const tabs = h('div', { class: 'xtabs', role: 'tablist' }, ...EXPLORE.map(([k, label]) =>
      h('button', { type: 'button', role: 'tab', class: k === ex.tab ? 'on' : '', 'aria-selected': String(k === ex.tab),
        onclick: () => { ex.tab = k; ex.find = ''; ex.all = false; toggleExplore(true); } }, label)));
    const find = h('input', { class: 'xfind', type: 'search', placeholder: `Find a ${tag.toLowerCase()}…`, value: ex.find, 'aria-label': `Find a ${tag.toLowerCase()}`,
      oninput: (e) => { ex.find = e.target.value; const box = document.querySelector('#explore .chips'); const fresh = explorePanel().querySelector('.chips'); if (box && fresh) box.replaceWith(fresh); } });
    return h('div', { class: 'xpanel' },
      h('div', { class: 'xhead' }, tabs, find),
      h('p', { class: 'xnote' }, `Number of stories in ${range} · choose one to see its news`),
      chips,
      key === 'ministry' && !q && zeroes ? h('button', { type: 'button', class: 'xmore', onclick: () => { ex.all = !ex.all; toggleExplore(true); } },
        ex.all ? 'Hide ministries with no coverage' : `Show all ${items.length} ministries and departments, including those with no coverage ›`) : null,
      more ? h('button', { type: 'button', class: 'xmore', onclick: () => { ex.all = true; toggleExplore(true); } }, `Show all ${items.length} ›`) : null);
  }
  // Summary line above the list while an Explore choice is active.
  function focusLine() {
    const act = exploreActive();
    if (!act) return null;
    const [key, , tag] = act;
    const list = state.flashes;
    const n = list.length;
    const s = { positive: 0, neutral: 0, negative: 0 };
    for (const f of list) s[f.sentiment || 'neutral'] = (s[f.sentiment || 'neutral'] || 0) + 1;
    const pc = (x) => (n ? Math.round((100 * x) / n) : 0);
    const names = {};
    for (const f of list) for (const p of new Set(f.entities?.people || [])) if (!(key === 'person' && p.toLowerCase() === state.filters.person.toLowerCase())) names[p] = (names[p] || 0) + 1;
    const top = Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p]) => p);
    const f = state.filters;
    const range = f.from || f.to ? `${f.from ? shortDate(f.from) : 'start'} – ${f.to ? shortDate(f.to) : 'today'}` : 'recent';
    return h('div', { class: 'focus' },
      h('span', { class: 'tag' }, `${tag}: ${state.filters[key]}`, h('button', { type: 'button', title: 'Clear', 'aria-label': 'Clear', onclick: () => setExplore(key, '') }, '✕')),
      h('span', { class: 'stat' }, h('b', {}, `${n}${state.cursor ? '+' : ''} ${n === 1 ? 'story' : 'stories'}`), ` · ${range}`),
      n ? h('span', { class: 'stat' }, 'Tone ', h('span', { class: 'mini', 'aria-hidden': 'true' },
        h('span', { class: 'p', style: `width:${pc(s.positive)}%` }), h('span', { class: 'n', style: `width:${pc(s.neutral)}%` }), h('span', { class: 'x', style: `width:${pc(s.negative)}%` })),
        ` ${pc(s.positive)}% positive · ${pc(s.negative)}% negative`) : null,
      top.length ? h('span', { class: 'stat' }, 'Most named: ', h('b', {}, top[0]), top.slice(1).map((p) => `, ${p}`).join('')) : null);
  }
  const selectsEl = () => h('div', { class: 'selects' },
    (window.RW_WATCH || []).length ? h('button', { type: 'button', class: 'watch', 'aria-pressed': String(!!state.filters.watch), title: `Watchlist: ${window.RW_WATCH.join(', ')}`, onclick: () => setFilter('watch', state.filters.watch ? '' : '1') }, '★ Watchlist') : null,
  );
  function select(key, allLabel, facet) {
    const counts = state.facets?.[facet] || {};
    const cur = state.filters[key] || '';
    const opts = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k]) => k);
    if (cur && !opts.includes(cur)) opts.unshift(cur);
    return h('select', { 'aria-label': allLabel.replace('All ', 'Filter by '), onchange: (e) => setFilter(key, e.target.value) },
      h('option', { value: '' }, allLabel), ...opts.map((o) => h('option', { value: o, selected: o === cur || null }, counts[o] ? `${o} (${counts[o]})` : o)));
  }
  function dateControls() {
    const today = istDate(new Date());
    const min = istDate(new Date(Date.now() - (KEEP_DAYS - 1) * 86400_000));
    const f = state.filters;
    const pend = { from: f.from || '', to: f.to || '' };
    const setRange = (from, to) => {
      if (from && !to) to = today; if (to && !from) from = to;
      if (from && to && from > to) [from, to] = [to, from];
      for (const [k, v] of [['from', from], ['to', to]]) { if (v) state.filters[k] = v; else delete state.filters[k]; }
      render();
    };
    const fmt = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const active = !!(f.from || f.to);
    const go = h('button', { type: 'button', class: 'go', disabled: true, onclick: () => setRange(pend.from, pend.to) }, 'Go');
    const input = (k, label) => h('label', { class: 'date', title: `${label} date` },
      h('input', { type: 'date', min, max: today, value: f[k] || '', 'aria-label': `${label} date`,
        oninput: (e) => { pend[k] = e.target.value; go.disabled = pend.from === (f.from || '') && pend.to === (f.to || ''); },
        onkeydown: (e) => { if (e.key === 'Enter' && !go.disabled) go.click(); } }));
    return h('div', { class: `dates${active ? ' on' : ''}`, role: 'group', 'aria-label': 'Date range' },
      h('span', { class: 'dstate', title: active ? 'Showing older news for the dates picked' : 'Showing the latest news' }, active ? (f.from === f.to ? fmt(f.from) : `${fmt(f.from)} – ${fmt(f.to)}`) : 'Latest'),
      input('from', 'From'), h('span', { class: 'dto', 'aria-hidden': 'true' }, '–'), input('to', 'To'), go,
      active ? h('button', { type: 'button', class: 'reset', title: 'Back to the latest news', 'aria-label': 'Reset to latest news', onclick: () => setRange('', '') }, '↺') : null);
  }
  async function excelDownload(b) {
    if (b.dataset.busy) return; b.dataset.busy = '1'; const txt = [...b.childNodes]; b.replaceChildren('Preparing…');
    try { downloadExcel(await allMatching()); } catch (err) { alert(`Download failed: ${err.message}`); } finally { delete b.dataset.busy; b.replaceChildren(...txt); }
  }
  async function allMatching() {
    let out = [...state.flashes]; let cursor = state.cursor; let guard = 0;
    while (cursor && guard++ < 100) {
      const r = await api(`/api/flashes?${queryString({ limit: 100, before: cursor })}`);
      out = out.concat(r.flashes); cursor = r.next_cursor;
    }
    return out;
  }
  function setFilter(k, v) {
    if (v) state.filters[k] = v; else delete state.filters[k];
    writeUrl();
    load(true);
  }

  // ── List grouped by IST day ──
  function renderList() {
    const list = document.getElementById('list');
    if (!list) return;
    if (!state.flashes.length) {
      list.replaceChildren(...[focusLine(), h('p', { class: 'empty' }, Object.keys(state.filters).length ? 'Nothing matches.' : state.view === 'world' ? 'No foreign-media reports on India yet. They appear here as international outlets publish them.' : state.view === 'leaders' ? 'No stories here yet.' : 'No flashes yet.')].filter(Boolean));
    } else {
      const out = [focusLine()].filter(Boolean);
      let lastDay = null;
      const when = (f) => Date.parse(f.published_at || f.updated_at) || 0;
      state.flashes.sort((a, b) => when(b) - when(a));
      for (const f of state.flashes) {
        const d = dayLabel(f.published_at || f.updated_at);
        if (d !== lastDay) { out.push(h('h3', { class: 'day' }, d)); lastDay = d; }
        out.push(flashItem(f));
      }
      list.replaceChildren(...out);
    }
    const more = document.getElementById('more');
    if (more) more.hidden = !state.cursor;
  }

  let loadToken = 0;
  async function load(reset) {
    const token = ++loadToken;
    const list = document.getElementById('list');
    if (reset && list && !state.flashes.length) list.replaceChildren(h('p', { class: 'empty' }, 'Loading…'));
    try {
      const [r, fc] = await Promise.all([
        api(`/api/flashes?${queryString({ limit: 30, ...(reset ? {} : { before: state.cursor }) })}`),
        reset ? api(`/api/facets?${queryString()}`).catch(() => null) : Promise.resolve(state.facets),
      ]);
      if (token !== loadToken) return;
      const facetsChanged = reset && JSON.stringify(fc) !== JSON.stringify(state.facets);
      state.facets = fc;
      if (facetsChanged) { const c = document.querySelector('.selects'); if (c) c.replaceWith(selectsEl()); if (state.explore.open) toggleExplore(true); }
      state.flashes = reset ? r.flashes : [...state.flashes, ...r.flashes];
      state.keys = new Set(state.flashes.map((f) => `${f.event_key}:${f.revision}`));
      state.cursor = r.next_cursor;
      state.pendingNew = 0;
      const pill = document.getElementById('pill'); if (pill) pill.hidden = true;
      renderList();
    } catch (e) {
      if (list) list.replaceChildren(h('p', { class: 'empty error', role: 'alert' }, `Could not load flashes (${e.message}).`));
    }
  }

  async function refreshTop() {
    try {
      const r = await api(`/api/flashes?${queryString({ limit: 30 })}`);
      const fresh = r.flashes.filter((f) => !state.keys.has(`${f.event_key}:${f.revision}`));
      if (!fresh.length) return;
      if (window.scrollY > 300) {
        state.pendingNew += fresh.length;
        const pill = document.getElementById('pill');
        if (pill) { pill.hidden = false; pill.textContent = `${state.pendingNew} new`; }
        return;
      }
      const freshKeys = new Set(fresh.map((f) => f.event_key));
      state.flashes = [...r.flashes, ...state.flashes.filter((f) => !r.flashes.some((x) => x.event_key === f.event_key))];
      state.keys = new Set(state.flashes.map((f) => `${f.event_key}:${f.revision}`));
      renderList();
      for (const el of document.querySelectorAll('.flash')) if (freshKeys.has(el.dataset.key)) el.classList.add('fresh');
    } catch { /* retried on next event */ }
  }

  function footer() { return null; }
  // Footer retired: Sources & status lives in the left menu.

  function render() {
    writeUrl();
    app.replaceChildren(h('div', { class: `shell${SIDE.collapsed ? ' rail' : ''}` }, sidebar(), h('div', { class: 'page' }, header(), stateLine(),
      h('main', {},
        controls(),
        h('button', { class: 'pill', id: 'pill', hidden: true, onclick: () => { window.scrollTo({ top: 0 }); load(true); } }),
        state.view === 'social' ? h('div', { id: 'social', 'aria-live': 'polite' }) : isList() ? [state.view === 'world' ? h('p', { class: 'meta world-note' }, 'How foreign media are reporting India: stories from international outlets only. Indian outlets are under India News.') : null, h('div', { id: 'list', 'aria-live': 'polite' })] : h('div', { id: 'view', 'aria-live': 'polite' }),
        h('button', { class: 'text more', id: 'more', hidden: true, onclick: () => load(false) }, 'Older flashes')),
      footer())));
    if (state.status) applyStatus(state.status); else renderStatus();
    renderBasketBar();
    if (state.view === 'social') loadSocial(); else if (isList()) load(true); else VIEW_LOADERS[state.view]?.();
  }

  // ── Briefing basket: stories ticked while reading, downloadable as one Word brief (kept in this browser only) ──
  const BASKET_KEY = 'rw-basket-v1';
  const basket = (() => { try { return new Map(JSON.parse(localStorage.getItem(BASKET_KEY) || '[]')); } catch { return new Map(); } })();
  const saveBasket = () => { try { localStorage.setItem(BASKET_KEY, JSON.stringify([...basket])); } catch { /* storage unavailable */ } renderBasketBar(); };
  function toggleBasket(f, btn) {
    if (basket.has(f.event_key)) basket.delete(f.event_key); else basket.set(f.event_key, f);
    if (btn) { const on = basket.has(f.event_key); btn.setAttribute('aria-pressed', String(on)); btn.textContent = on ? '✓ In brief' : '+ Add to brief'; }
    saveBasket();
  }
  function renderBasketBar() {
    let bar = document.getElementById('basket');
    if (!basket.size) { bar?.remove(); return; }
    if (!bar) { bar = h('div', { id: 'basket', class: 'basket', role: 'region', 'aria-label': 'Briefing basket' }); document.body.append(bar); }
    bar.replaceChildren(h('span', {}, h('b', {}, `${basket.size}`), ` stor${basket.size === 1 ? 'y' : 'ies'} in your brief`),
      h('button', { type: 'button', class: 'dl', onclick: () => downloadBrief([...basket.values()]) }, 'Download Word'),
      h('button', { type: 'button', class: 'text', onclick: () => { if (confirm('Remove all stories from your brief?')) { basket.clear(); saveBasket(); document.querySelectorAll('.addb').forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.textContent = '+ Add to brief'; }); } } }, 'Clear'));
  }
  function downloadBrief(list) {
    const esc = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const rels = [];
    const link = (url, text) => { if (!/^https?:\/\//i.test(url || '')) return `<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`; const id = `rL${rels.length + 1}`; rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(url)}" TargetMode="External"/>`); return `<w:hyperlink r:id="${id}"><w:r><w:rPr><w:color w:val="1F3A68"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:hyperlink>`; };
    const p = (style, inner) => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${style === 'Bul' ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}</w:pPr>${inner}</w:p>`;
    const t = (text, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
    const when = (f) => f.published_at || f.updated_at;
    const sorted = [...list].sort((a, b) => (Date.parse(when(b)) || 0) - (Date.parse(when(a)) || 0));
    const now = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date());
    let body = p('Title', t('Live Wire — Briefing note')) + p('Sub', t(`${sorted.length} selected stor${sorted.length === 1 ? 'y' : 'ies'} · prepared ${now} IST`));
    sorted.forEach((f, i) => {
      const meta = [f.source?.name + (f.related_sources?.length ? ` + ${f.related_sources.length} more` : ''), when(f) ? `${fmt(when(f))}` : '', VER_LABEL[f.verification_status] && f.verification_status !== 'unverified_single_source' ? VER_LABEL[f.verification_status] : '',
        f.sentiment ? `Tone: ${f.sentiment}` : '', f.govt_stance && f.govt_stance !== 'not_applicable' ? STANCE_LABEL[f.govt_stance] : '', f.ministries?.length ? f.ministries.join(', ') : ''].filter(Boolean).join(' · ');
      body += p('H', t(`${i + 1}. ${f.headline_en}`)) + p('Meta', t(meta)) + p('Normal', t(f.summary_en || ''));
      for (const k of f.key_points || []) body += p('Bul', t(k));
      if (f.why_it_matters && !/unknown|unavailable/i.test(f.why_it_matters)) body += p('Normal', t('Why it matters: ', '<w:b/>') + t(f.why_it_matters));
      body += p('Meta', t('Source: ') + link(f.source?.url, f.source?.name || 'Original report'));
    });
    body += p('Meta', t('Summaries and coverage ratings are machine-assisted from public reporting; verify against the linked sources.'));
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const st = (id, name, rpr, ppr = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
    const blob = zip([
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
      ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`],
      ['word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>`
        + st('Title', 'Title', '<w:b/><w:color w:val="1F3A68"/><w:sz w:val="36"/>') + st('Sub', 'Subtitle', '<w:color w:val="555B66"/>', '<w:spacing w:after="240"/>')
        + st('H', 'heading 2', '<w:b/><w:color w:val="1F3A68"/><w:sz w:val="24"/>', '<w:keepNext/><w:spacing w:before="280" w:after="40"/><w:outlineLvl w:val="1"/>')
        + st('Meta', 'Meta', '<w:color w:val="555B66"/><w:sz w:val="18"/>') + st('Bul', 'List Paragraph', '', '<w:ind w:left="360" w:hanging="260"/>') + '</w:styles>'],
      ['word/numbering.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`],
      ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${rels.join('')}</Relationships>`],
    ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Live-Wire-Brief_${istDate(new Date())}.docx`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ── Daily briefing (prepared at 8 AM IST for the previous day; static site files under briefing/) ──

  // ── YouTube: what the leaders post, what others post about them, and the latest from parties and news channels ──
  const YT_LEADERS = [['', 'All'], ['modi', 'Modi'], ['shah', 'Amit Shah'], ['vaishnaw', 'Vaishnaw'], ['sitharaman', 'Sitharaman'], ['goyal', 'Goyal']];
  let YT = null, YT_AT = 0;
  const compact = (n) => (n == null ? '' : n >= 1e7 ? `${(n / 1e7).toFixed(n >= 1e8 ? 0 : 1)} Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)} L` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n));
  const ytLen = (v) => (v.live === 'live' ? 'LIVE' : v.live === 'upcoming' ? 'Upcoming' : v.s == null ? '' : v.s <= 180 && v.s > 0 ? 'Short'
    : v.s >= 3600 ? `${Math.floor(v.s / 3600)}:${String(Math.floor((v.s % 3600) / 60)).padStart(2, '0')}:${String(v.s % 60).padStart(2, '0')}` : `${Math.floor(v.s / 60)}:${String(v.s % 60).padStart(2, '0')}`);
  function ytCard(v, { showSubs, opp, kindTag }) {
    const len = ytLen(v);
    return h('a', { class: 'yt-card', href: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`, target: '_blank', rel: 'noopener noreferrer' },
      h('div', { class: 'yt-thumb' }, v.th ? h('img', { src: v.th, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
        len ? h('span', { class: `yt-len${v.live === 'live' ? ' live' : ''}` }, len) : null),
      h('div', { class: 'yt-title', title: v.t }, v.t),
      h('div', { class: 'yt-meta' }, h('span', { class: 'yt-ch' }, v.c), showSubs && v.cs ? h('span', {}, ` · ${compact(v.cs)} subscribers`) : null),
      opp || kindTag ? h('div', { class: 'yt-tags' }, kindTag ? h('span', { class: `yt-kind k-${ytKind(v)}` }, ({ media: 'Media', creator: 'Creator', party: 'Party' })[ytKind(v)]) : null, opp ? h('span', { class: 'yt-opp' }, 'Opposition') : null) : null,
      h('div', { class: 'yt-meta' }, `${compact(v.v)} views · ${ago(v.at)}`, v.vph >= 500 ? h('span', { class: 'yt-hot', title: 'Views per hour since upload' }, ` · ${compact(v.vph)}/hr`) : null));
  }
  // Who published a video about the leaders: a media house, a party (or its wing), or a creator.
  // Known channels by their group; others by name. Corrections go in YT_KIND_FIX (channel id -> kind).
  const YT_KIND_FIX = {};
  const YT_PARTY_RE = /\b(bjp|bharatiya janata|congress|\binc\b|aam aadmi|\baap\b|samajwadi|trinamool|aitc|\btmc\b|\bdmk\b|aiadmk|shiv ?sena|\bncp\b|\brjd\b|janata dal|jd\s?\(?u\)?|\bbrs\b|telugu desam|\btdp\b|ysrcp|ysr congress|\bcpi\b|cpi ?\(?m\)?|\bbsp\b|bahujan samaj|\bjmm\b|akali|\bmns\b|naam tamilar|\btvk\b|bjym|nsui|youth congress|mahila morcha)\b/i;
  const YT_MEDIA_RE = /(news|newz|\bmint\b|\bet\b|economic|moneycontrol|\bdigital\b|bhaskar|journal|federal|pratidin|\bmedia\b|shabd|awaaz|herald|chronicle|tribune|deccan|telegraph|outlook|india ahead|\btv\b|tv\d|television|\blive\b|times|express|today|\btak\b|samachar|khabar|bharat ?24|ndtv|\bzee\b|\babp|cnbc|aaj ?tak|republic|india ?tv|oneindia|hindustan|the hindu|dainik|patrika|amar ujala|jagran|lokmat|manorama|mathrubhumi|asianet|polimer|thanthi|sakshi|eenadu|\bv6\b|\bntv\b|\bdd\b|doordarshan|sansad|\bpib\b|wion|mirror now|business standard|the print|theprint|the wire|quint|scroll|lallantop|4pm|\bani\b|\bians\b|bulletin|न्यूज़|न्यूज|समाचार|खबर|ख़बर|செய்தி|వార్తలు|খবর|വാർത്ത|ಸುದ್ದಿ)/i;
  const ytKind = (v) => {
    if (YT_KIND_FIX[v.cid]) return YT_KIND_FIX[v.cid];
    const g = YT?.channel_list?.find((c) => c.id === v.cid)?.group;
    if (g === 'parties') return 'party';
    if (g === 'news' || g === 'govt') return 'media';
    if (YT_PARTY_RE.test(v.c)) return 'party';
    if (YT_MEDIA_RE.test(v.c)) return 'media';
    return 'creator';
  };
  // The leaders' own channels belong in "From the leaders", never in About (even before a channel is confirmed in the list).
  const ytIsOwn = (v) => (YT?.channel_list || []).some((c) => c.id === v.cid && c.leader) || /^(narendra modi|pmo india|amit shah|ashwini vaishnaw|nirmala sitharaman|piyush goyal)$/i.test(String(v.c || '').trim());
  const ytAbout = () => (YT.about || []).filter((v) => !ytIsOwn(v));
  const ytOpposition = (v) => ytKind(v) === 'party' && !/\b(bjp|bharatiya janata|bjym|mahila morcha)\b/i.test(v.c);
  const YT_KINDS = [['media', 'Media houses'], ['creator', 'Creators'], ['party', 'Parties']];
  const YT_SCRIPTS = [['Hindi & Marathi', /[\u0900-\u097F]/], ['Bengali & Assamese', /[\u0980-\u09FF]/], ['Punjabi', /[\u0A00-\u0A7F]/], ['Gujarati', /[\u0A80-\u0AFF]/], ['Odia', /[\u0B00-\u0B7F]/],
    ['Tamil', /[\u0B80-\u0BFF]/], ['Telugu', /[\u0C00-\u0C7F]/], ['Kannada', /[\u0C80-\u0CFF]/], ['Malayalam', /[\u0D00-\u0D7F]/], ['Urdu', /[\u0600-\u06FF]/]];
  const ytLang = (t) => (YT_SCRIPTS.find(([, re]) => re.test(t)) || ['English'])[0];

  VIEW_LOADERS.youtube = async () => {
    const box = document.getElementById('view'); if (!box) return;
    const Y = (state.yt ||= { tab: 'from', leader: '', group: '', sort: 'latest', kind: 'media', win: 24 });
    if (!YT || Date.now() - YT_AT > 5 * 60_000) {
      if (!box.firstChild) box.replaceChildren(h('p', { class: 'empty' }, 'Loading…'));
      try { const r = await fetch(`youtube.json?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); YT = await r.json(); YT_AT = Date.now(); }
      catch { box.replaceChildren(h('p', { class: 'empty' }, 'YouTube videos will appear here once the YouTube update is running.')); return; }
    }
    const rerun = () => VIEW_LOADERS.youtube();
    const btns = (cls, label, cur, opts, set) => h('div', { class: cls, role: 'group', 'aria-label': label }, ...opts.map(([v, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(cur === v), onclick: () => { set(v); rerun(); } }, l)));
    const tabs = [['from', 'From the leaders'], ['about', 'About the leaders'], ['insights', 'Insights'], ['channels', 'All channels']];
    const head = h('div', { class: 'ltabs', role: 'tablist', 'aria-label': 'YouTube' }, ...tabs.map(([v, l]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(Y.tab === v), onclick: () => { Y.tab = v; Y.leader = ''; Y.group = ''; rerun(); } }, l)));
    const foot = h('p', { class: 'meta yt-foot' }, `From YouTube \u00b7 updated ${ago(YT.updated_at)}. Videos open on YouTube.`);
    if (Y.tab === 'insights') { box.replaceChildren(h('div', { class: 'yt' }, head, ytInsights(Y, btns), foot)); return; }

    let list = Y.tab === 'about' ? ytAbout() : (YT[Y.tab] || []);
    if (Y.tab === 'from' && Y.leader) list = list.filter((v) => v.by === Y.leader);
    if (Y.tab === 'about') { list = list.filter((v) => ytKind(v) === Y.kind); if (Y.leader) list = list.filter((v) => (v.ld || []).includes(Y.leader)); }
    if (Y.tab === 'channels' && Y.group) list = list.filter((v) => v.g === Y.group);
    list = [...list].sort(Y.sort === 'trending' ? (a, b) => b.vph - a.vph : (a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 60);
    const counts = Y.tab === 'about' ? Object.fromEntries(YT_KINDS.map(([k]) => [k, ytAbout().filter((v) => ytKind(v) === k && (!Y.leader || (v.ld || []).includes(Y.leader))).length])) : {};
    const note = Y.tab === 'from' ? 'Videos posted by the leaders\u2019 own channels and their ministries.'
      : Y.tab === 'about' ? ({ media: 'TV channels, newspapers and news websites.', creator: 'Independent YouTubers, commentators and pages (15,000+ subscribers).', party: 'Party channels and their wings, of every party. Opposition videos are marked.' })[Y.kind]
        : 'Latest uploads from party, news and government channels (Sansad TV, PIB, MyGov).';
    box.replaceChildren(h('div', { class: 'yt' }, head,
      Y.tab === 'about' ? h('div', { class: 'yt-kinds', role: 'group', 'aria-label': 'Who published' }, ...YT_KINDS.map(([k, l]) =>
        h('button', { type: 'button', 'aria-pressed': String(Y.kind === k), onclick: () => { Y.kind = k; rerun(); } }, l, h('span', { class: 'n' }, String(counts[k]))))) : null,
      h('div', { class: 'yt-bar' },
        Y.tab === 'channels' ? btns('pchips', 'Channels', Y.group, [['', 'All'], ['parties', 'Parties'], ['news', 'News channels'], ['govt', 'Government']], (v) => { Y.group = v; })
          : btns('pchips', 'Leader', Y.leader, YT_LEADERS, (v) => { Y.leader = v; }),
        btns('pchips yt-sort', 'Sort', Y.sort, [['latest', 'Latest'], ['trending', 'Trending']], (v) => { Y.sort = v; })),
      h('p', { class: 'lnote' }, note),
      list.length ? h('div', { class: 'yt-grid' }, ...list.map((v) => ytCard(v, { showSubs: Y.tab === 'about', opp: Y.tab === 'about' && ytOpposition(v) }))) : h('p', { class: 'empty' }, 'No videos here in the last three days.'),
      foot));
  };

  function ytHourly(list, winHours, colors) {
    const now = Date.now(), step = winHours > 24 ? 3 : 1, n = Math.ceil(winHours / step);
    const start = now - n * step * 3600_000;
    const bins = Array.from({ length: n }, () => ({ media: 0, creator: 0, party: 0 }));
    for (const v of list) { const i = Math.floor((Date.parse(v.at) - start) / (step * 3600_000)); if (i >= 0 && i < n) bins[i][ytKind(v)]++; }
    const W = Math.max(320, Math.min(1100, (document.getElementById('view')?.clientWidth || 900) - 60)), H = 170, L = 30, B = 22, T = 8;
    const m = Math.max(1, ...bins.map((b) => b.media + b.creator + b.party)), bw = (W - L) / n;
    const y = (v) => H - B - ((H - B - T) * v) / m;
    const wrap = h('div', { class: 'chart' });
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Videos about the leaders per hour' });
    for (const v of [0, Math.round(m / 2), m]) svg.append(sv('line', { x1: L, x2: W, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis' }), sv('text', { x: L - 5, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, String(v)));
    bins.forEach((b, i) => {
      let acc = 0; const x = L + i * bw + 1;
      for (const k of ['media', 'creator', 'party']) { if (!b[k]) continue; svg.append(sv('rect', { x, y: y(acc + b[k]), width: Math.max(1, bw - 2), height: y(acc) - y(acc + b[k]), fill: colors[k] })); acc += b[k]; }
      const t = new Date(start + i * step * 3600_000);
      const hr = Number(new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(t));
      if (hr % (step === 1 ? 3 : 12) === 0) svg.append(sv('text', { x: x + bw / 2, y: H - 6, class: 'tick', 'text-anchor': 'middle' }, new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...(step === 1 ? { hour: 'numeric' } : { day: 'numeric', month: 'short', hour: 'numeric' }) }).format(t)));
      const hit = sv('rect', { x: L + i * bw, y: 0, width: bw, height: H, fill: 'transparent' });
      const show = (ev) => { const r = wrap.getBoundingClientRect(); showTip(wrap, ev.clientX - r.left, ev.clientY - r.top, [new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(t), `${b.media} media \u00b7 ${b.creator} creators \u00b7 ${b.party} parties`]); };
      hit.addEventListener('mousemove', show); hit.addEventListener('mouseleave', () => hideTip(wrap)); svg.append(hit);
    });
    wrap.append(svg);
    return wrap;
  }

  // ── YouTube Insights: what is spreading, about whom, from where ──
  function ytInsights(Y, btns) {
    const now = Date.now(), win = Y.win * 3600_000;
    const about = ytAbout().filter((v) => now - Date.parse(v.at) <= win);
    const own = (YT.from || []).filter((v) => now - Date.parse(v.at) <= win);
    const sum = (l) => l.reduce((a, v) => a + (v.v || 0), 0);
    const L = YT_LEADERS.filter(([id]) => id);
    const kindColor = { media: '#2f5d9a', creator: '#e08a1e', party: '#8a5cc2' };
    const panel = (title, note, ...kids) => h('section', { class: 'mi-card' }, h('h3', {}, title), note ? h('p', { class: 'mi-note' }, note) : null, ...kids);
    const kpi = (label, value, sub) => h('div', { class: 'mi-kpi' }, h('div', { class: 'tl' }, label), h('div', { class: 'tv' }, value), sub ? h('div', { class: 'ts' }, sub) : null);
    const link = (v, text) => h('a', { href: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`, target: '_blank', rel: 'noopener noreferrer' }, text || v.t);
    const viral = [...about].sort((a, b) => b.vph - a.vph);
    const opp = about.filter(ytOpposition).sort((a, b) => b.v - a.v);
    const total = sum(about) || 1;
    // Leaderboard
    const rows = L.map(([id, name]) => {
      const l = about.filter((v) => (v.ld || []).includes(id));
      const byKind = Object.fromEntries(YT_KINDS.map(([k]) => [k, sum(l.filter((v) => ytKind(v) === k))]));
      const mine = own.filter((v) => v.by === id);
      return { id, name, n: l.length, views: sum(l), byKind, own: sum(mine), ownN: mine.length, top: [...l].sort((a, b) => b.v - a.v)[0] };
    }).sort((a, b) => b.views - a.views);
    const maxViews = Math.max(1, ...rows.map((r) => r.views));
    // Channels
    const ch = new Map();
    for (const v of about) { const c = ch.get(v.cid) || { name: v.c, kind: ytKind(v), subs: v.cs, n: 0, views: 0 }; c.n++; c.views += v.v || 0; ch.set(v.cid, c); }
    const topCh = [...ch.values()].sort((a, b) => b.views - a.views).slice(0, 10);
    // Language and format
    const lang = {}; for (const v of about) { const k = ytLang(v.t); lang[k] = (lang[k] || 0) + (v.v || 0); }
    const langRows = Object.entries(lang).sort((a, b) => b[1] - a[1]);
    const shorts = about.filter((v) => v.s > 0 && v.s <= 180), live = about.filter((v) => v.live || v.s === 0);
    const bar = (parts, max) => h('span', { class: 'yt-stack', style: `width:${Math.max(2, (100 * parts.reduce((a, p) => a + p[1], 0)) / max)}%` },
      ...parts.filter((p) => p[1]).map(([k, n]) => h('span', { style: `flex:${n};background:${kindColor[k]}`, title: `${({ media: 'Media houses', creator: 'Creators', party: 'Parties' })[k]}: ${compact(n)} views` })));
    const legend = h('div', { class: 'legend' }, ...YT_KINDS.map(([k, l]) => h('span', {}, h('i', { style: `background:${kindColor[k]}` }), l)));
    const leader = rows[0], top = viral[0];
    // Words and hashtags in titles
    const STOP = new Set('the a an of to in on for and or is are was with by from at as this that it be will has have had not no new news live latest today video full big hindi english update updates says said over after amid into ki ka ke ko se me mein par aur hai hain ne bhi kya ye yeh shorts short viral breaking key top explained watch pm hm shri ji modi narendra amit shah ashwini vaishnaw nirmala sitharaman piyush goyal का की के को से में पर और है हैं ने भी क्या ये नहीं एक मोदी अमित शाह पीएम नरेंद्र प्रधानमंत्री जी'.split(' '));
    const topics = new Map();
    for (const v of about) {
      const words = new Set(String(v.t).toLowerCase().replace(/[|:!?'"“”‘’(),.\-–—…]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w.replace(/^#/, '')) && !/^\d+$/.test(w)));
      for (const w of words) { const t = topics.get(w) || { n: 0, views: 0 }; t.n++; t.views += v.v || 0; topics.set(w, t); }
    }
    const topicRows = [...topics].filter(([, t]) => t.n >= 3).sort((a, b) => b[1].views - a[1].views).slice(0, 24);
    // Leaders' own channels
    const ownRows = L.map(([id, name]) => { const l = own.filter((v) => v.by === id); return { name, n: l.length, views: sum(l), best: [...l].sort((a, b) => b.v - a.v)[0] }; }).sort((a, b) => b.views - a.views);
    // Engagement
    const engaged = about.filter((v) => v.v >= 5000 && v.l != null).sort((a, b) => b.l / b.v - a.l / a.v).slice(0, 6);
    // Co-mentions
    const pairCount = {};
    for (const v of about) { const ld = (v.ld || []).slice().sort(); for (let i = 0; i < ld.length; i++) for (let j = i + 1; j < ld.length; j++) { const nm = (x) => (YT_LEADERS.find(([id]) => id === x) || [x, x])[1]; const k = `${nm(ld[i])} + ${nm(ld[j])}`; pairCount[k] = (pairCount[k] || 0) + 1; } }
    const pairs = Object.entries(pairCount).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return h('div', { class: 'mi yt-ins' },
      h('div', { class: 'yt-bar' }, btns('pchips', 'Period', Y.win, [[24, 'Last 24 hours'], [72, 'Last 3 days']], (v) => { Y.win = v; })),
      h('div', { class: 'mi-kpis' },
        kpi('Videos about the leaders', fmtN(about.length), `${fmtN(about.filter((v) => ytKind(v) === 'media').length)} media \u00b7 ${fmtN(about.filter((v) => ytKind(v) === 'creator').length)} creators \u00b7 ${fmtN(about.filter((v) => ytKind(v) === 'party').length)} parties`),
        kpi('Views on those videos', compact(total), `plus ${compact(sum(own))} on the leaders\u2019 own channels`),
        kpi('Most talked-about', leader?.views ? leader.name : '\u2014', leader?.views ? `${pct(leader.views, total)}% of views \u00b7 ${fmtN(leader.n)} videos` : ''),
        kpi('Opposition party videos', fmtN(opp.length), opp.length ? `${compact(sum(opp))} views` : 'none in this period')),
      top ? panel('Most viral right now', 'Fastest-growing videos about the leaders, by views per hour since upload.',
        h('div', { class: 'yt-grid yt-grid-sm' }, ...viral.slice(0, 8).map((v) => ytCard(v, { showSubs: true, opp: ytOpposition(v), kindTag: true })))) : null,
      panel('Leaders on YouTube', 'Views of videos about each leader, by who published them. Own channel: views of their own uploads in the same period.',
        h('div', { class: 'yt-lb' }, ...rows.map((r) => h('div', { class: 'yt-lb-row' },
          h('div', { class: 'yt-lb-name' }, r.name, h('span', { class: 'mi-sub' }, `${fmtN(r.n)} videos`)),
          h('div', { class: 'yt-lb-bar' }, bar(YT_KINDS.map(([k]) => [k, r.byKind[k]]), maxViews)),
          h('div', { class: 'yt-lb-val' }, compact(r.views), h('span', { class: 'mi-sub' }, r.ownN ? ` \u00b7 own ${compact(r.own)}` : '')),
          r.top ? h('div', { class: 'yt-lb-top' }, 'Top: ', link(r.top, r.top.t.length > 80 ? `${r.top.t.slice(0, 78)}\u2026` : r.top.t), ` \u00b7 ${r.top.c} \u00b7 ${compact(r.top.v)} views`) : null))),
        legend),
      h('div', { class: 'mi-cols2' },
        panel('Opposition watch', 'Videos about the leaders from non-BJP party channels, by views.',
          opp.length ? h('ol', { class: 'wk-top' }, ...opp.slice(0, 8).map((v) => h('li', {}, link(v), h('div', { class: 'mi-sub' }, `${v.c} \u00b7 ${compact(v.v)} views \u00b7 ${ago(v.at)}`)))) : h('p', { class: 'meta' }, 'No opposition party videos about the leaders in this period.')),
        panel('Who is talking most', 'Channels with the most views on videos about the leaders.',
          h('table', { class: 'yt-tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Channel'), h('th', {}, 'Type'), h('th', {}, 'Videos'), h('th', {}, 'Views'))),
            h('tbody', {}, ...topCh.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, h('span', { class: 'yt-kind', style: `background:${kindColor[c.kind]}` }, ({ media: 'Media', creator: 'Creator', party: 'Party' })[c.kind])),
              h('td', {}, fmtN(c.n)), h('td', {}, compact(c.views)))))))),
      panel('When the videos came out', `Videos about the leaders per hour, by who published them${Y.win > 24 ? ' (last 3 days)' : ' (last 24 hours)'}. Tall bars show when a story broke on YouTube.`, ytHourly(about, Y.win, kindColor), legend),
      h('div', { class: 'mi-cols2' },
        panel('What the videos are saying', 'Most frequent words and hashtags in the titles (leaders\u2019 names left out), with the views behind them.',
          topicRows.length ? h('div', { class: 'yt-topics' }, ...topicRows.map(([w, t]) => h('span', { class: 'yt-topic', style: `font-size:${13 + Math.round(7 * Math.sqrt(t.views / (topicRows[0][1].views || 1)))}px`, title: `${t.n} videos \u00b7 ${compact(t.views)} views` }, w, h('span', { class: 'n' }, compact(t.views))))) : h('p', { class: 'meta' }, 'Not enough titles yet.')),
        panel('Leaders\u2019 own channels', 'How their own uploads did in this period.',
          h('table', { class: 'yt-tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Leader'), h('th', {}, 'Uploads'), h('th', {}, 'Views'), h('th', {}, 'Best video'))),
            h('tbody', {}, ...ownRows.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, fmtN(r.n)), h('td', {}, compact(r.views)),
              h('td', { class: 'yt-best' }, r.best ? link(r.best, r.best.t.length > 48 ? `${r.best.t.slice(0, 46)}\u2026` : r.best.t) : '\u2014'))))))),
      h('div', { class: 'mi-cols2' },
        panel('Most engaged', 'Videos about the leaders with the most likes per 100 views (at least 5,000 views): where audiences are reacting, not just watching.',
          engaged.length ? h('ol', { class: 'wk-top' }, ...engaged.map((v) => h('li', {}, link(v), h('div', { class: 'mi-sub' }, `${v.c} \u00b7 ${(100 * v.l / v.v).toFixed(1)} likes per 100 views \u00b7 ${compact(v.v)} views`)))) : h('p', { class: 'meta' }, 'Not enough data yet.')),
        panel('Mentioned together', 'Leaders who appear in the same videos, and how often.',
          pairs.length ? h('div', { class: 'mi-sov' }, ...pairs.map(([k, n]) => h('div', { class: 'mi-sov-row' }, h('span', { class: 'mi-sov-name' }, k),
            h('span', { class: 'mi-sov-bar' }, h('span', { class: 'mi-type-fill', style: `width:${(100 * n) / pairs[0][1]}%` })), h('span', { class: 'mi-sov-val' }, `${fmtN(n)} videos`)))) : h('p', { class: 'meta' }, 'No videos name two leaders in this period.'))),
      h('div', { class: 'mi-cols2' },
        panel('Language of the videos', 'Share of views, by the script of the title.',
          h('div', { class: 'mi-sov' }, ...langRows.map(([l, n]) => h('div', { class: 'mi-sov-row' }, h('span', { class: 'mi-sov-name' }, l),
            h('span', { class: 'mi-sov-bar' }, h('span', { class: 'mi-type-fill', style: `width:${(100 * n) / (langRows[0]?.[1] || 1)}%` })), h('span', { class: 'mi-sov-val' }, `${pct(n, total)}%`))))),
        panel('Format', 'Shorts, live streams and regular videos about the leaders.',
          h('div', { class: 'mi-sov' }, ...[['Shorts', shorts], ['Live streams', live], ['Regular videos', about.filter((v) => !shorts.includes(v) && !live.includes(v))]].map(([l, list]) =>
            h('div', { class: 'mi-sov-row' }, h('span', { class: 'mi-sov-name' }, l), h('span', { class: 'mi-sov-bar' }, h('span', { class: 'mi-type-fill', style: `width:${pct(list.length, about.length || 1)}%` })),
              h('span', { class: 'mi-sov-val' }, `${fmtN(list.length)} \u00b7 ${pct(sum(list), total)}% of views`)))))),
      h('p', { class: 'mi-note' }, 'Views are YouTube\u2019s counts at the last update. "Media houses", "Creators" and "Parties" are worked out from the channel; tell us if one is in the wrong group.'));
  }

  VIEW_LOADERS.briefing = async (day) => {
    const box = document.getElementById('view'); if (!box) return;
    box.replaceChildren(h('p', { class: 'empty' }, 'Loading…'));
    let index;
    try { const r = await fetch(`briefing/index.json?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error(); index = await r.json(); }
    catch { box.replaceChildren(h('p', { class: 'empty' }, 'Daily briefings are published on the live site.')); return; }
    const days = Object.keys(index.days || {});
    if (!days.length) { box.replaceChildren(h('p', { class: 'empty' }, `The first daily briefing is prepared at ${index.ready_hour_ist || 8} AM IST for the previous day.`)); return; }
    const d = day && days.includes(day) ? day : days[0];
    let b;
    try { const r = await fetch(`briefing/${d}.json`); b = await r.json(); } catch { box.replaceChildren(h('p', { class: 'empty error' }, 'Could not load the briefing.')); return; }
    const long = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00+05:30`));
    const a = b.analysis; const s = b.stats;
    const ul = (items) => h('ul', { class: 'points' }, ...items.map((x) => h('li', {}, x)));
    const bar = (label, n, total, cls) => h('div', { class: 'sbar' }, h('span', { class: 'sl' }, label),
      h('span', { class: 'track' }, h('span', { class: `fill ${cls}`, style: `width:${total ? Math.round((n / total) * 100) : 0}%` })), h('span', { class: 'sn' }, `${n}`));
    box.replaceChildren(h('section', { class: 'brief' },
      h('div', { class: 'brief-head' },
        h('div', {}, h('h2', {}, 'Daily Political Briefing'), h('p', { class: 'meta' }, h('span', {}, long), h('span', {}, `${s.stories} stories · ${s.reports} reports`))),
        h('div', { class: 'brief-actions' },
          h('select', { 'aria-label': 'Choose day', onchange: (e) => VIEW_LOADERS.briefing(e.target.value) },
            ...days.map((x) => { const info = index.days[x] || {}; const label = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${x}T12:00:00+05:30`));
              return h('option', { value: x, selected: x === d || null }, info.partial ? `${x === istDate(new Date()) ? 'Today' : label} — so far (${hm(info.as_of)})` : label); })),
          h('a', { class: 'dl', href: `briefing/${d}.docx`, download: `Live-Wire-Briefing_${d}.docx` }, 'Download Word'))),
      b.partial ? h('p', { class: 'inprogress' }, `Day in progress — covers reporting up to ${hm(b.generated_at)} IST. Updated about every hour; the final edition follows at 8 AM tomorrow.`) : null,
      b.analysis_as_of ? h('p', { class: 'meta' }, `Analysis as of ${hm(b.analysis_as_of)} IST; story counts as of ${hm(b.generated_at)} IST.`) : null,
      a ? [h('h3', {}, 'Executive summary'), ul(a.executive_summary),
        h('h3', {}, 'Top developments'),
        ...a.top_developments.map((t, i) => h('div', { class: 'dev' }, h('h4', {}, `${i + 1}. ${t.title}`), h('p', {}, t.what_happened),
          h('p', {}, h('b', {}, 'Why it matters: '), t.why_it_matters), t.watch ? h('p', {}, h('b', {}, 'Watch: '), t.watch) : null,
          t.stories?.length ? h('p', { class: 'meta' }, ...t.stories.map((x) => h('span', {}, ext(x.url, x.outlet || 'Report')))) : null)),
        h('h3', {}, 'Coverage of the Union Government'), h('p', {}, a.government_coverage.summary)]
        : h('p', { class: 'meta' }, 'Automated analysis was unavailable for this edition; key statistics and the most-reported stories are below.'),
      s.stance_rated ? h('div', { class: 'bars' },
        ...['favourable', 'neutral', 'unfavourable'].map((k) => bar(STANCE_LABEL[k].replace(' to Govt', '').replace(' on Govt', ''), s.stance[k], s.stance_rated, `st-${k}`))) : h('p', { class: 'meta' }, 'Coverage-of-Govt ratings began on 5 Dec 2026.'),
      s.stance_rated && s.stance_rated < s.stories ? h('p', { class: 'meta' }, `Rated for ${s.stance_rated} of ${s.stories} stories.`) : null,
      a && a.government_coverage.favourable_themes.length ? [h('h4', {}, 'Favourable themes'), ul(a.government_coverage.favourable_themes)] : null,
      a && a.government_coverage.critical_themes.length ? [h('h4', {}, 'Critical themes'), ul(a.government_coverage.critical_themes)] : null,
      a && a.sensitivities?.length ? [h('h3', {}, 'Sensitivities and issues likely to escalate'), ul(a.sensitivities)] : null,
      a && a.opposition.length ? [h('h3', {}, 'Opposition'), ...a.opposition.map((o) => h('p', {}, h('b', {}, `${o.party}: `), o.summary))] : null,
      a && a.states.length ? [h('h3', {}, 'States'), ...a.states.map((o) => h('p', {}, h('b', {}, `${o.state}: `), o.summary))] : null,
      a && a.regional_press ? [h('h3', {}, 'Regional-language press'), h('p', {}, a.regional_press)] : null,
      a && a.what_to_watch.length ? [h('h3', {}, b.partial ? 'What to watch next' : 'What to watch today'), ul(a.what_to_watch)] : null,
      h('h3', {}, 'Most-reported stories'),
      ...b.top_stories.slice(0, 10).map((t) => h('div', { class: 'dev' }, h('h4', {}, ext(t.url, t.headline)),
        h('p', { class: 'meta' }, h('span', {}, t.outlet + (t.also ? ` +${t.also}` : '')), h('span', {}, `Tone: ${t.tone}`), t.stance ? h('span', {}, STANCE_LABEL[t.stance]) : null))),
    ));
  };

  // ── Trends: coverage of the Union Government and party mentions over 7/30/90 days (from trends.json) ──
  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, ...kids) => { const el = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, v); for (const c of kids.flat()) if (c) el.append(c instanceof Node ? c : document.createTextNode(String(c))); return el; };
  const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
  const DIV = { favourable: '#257de0', unfavourable: '#ec4647' };
  const shortDate = (d) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: TZ }).format(new Date(`${d}T12:00:00+05:30`));
  const niceMax = (m) => { if (m <= 5) return 5; const p = 10 ** Math.floor(Math.log10(m)); const n = m / p; return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
  function tipBox(box) { let t = box.querySelector('.tip'); if (!t) { t = h('div', { class: 'tip', role: 'status' }); box.append(t); } return t; }
  function showTip(box, x, y, lines) {
    const t = tipBox(box); t.replaceChildren(...lines.map((l, i) => h('div', { class: i ? '' : 'tt' }, ...[].concat(l)))); t.hidden = false;
    const r = box.getBoundingClientRect(); const w = t.offsetWidth;
    t.style.left = `${Math.max(0, Math.min(x + 12, r.width - w - 4))}px`; t.style.top = `${Math.max(0, y - 10)}px`;
  }
  const hideTip = (box) => { const t = box.querySelector('.tip'); if (t) t.hidden = true; };
  const legendEl = (items) => h('div', { class: 'legend' }, ...items.map(([label, color]) => h('span', {}, h('i', { style: `background:${color}` }), label)));
  const dataTable = (head, rows) => h('details', { class: 'tbl' }, h('summary', {}, 'Data table'),
    h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((x) => h('td', {}, x)))))));

  function stanceChart(days, width) {
    const W = width, H = 230, L = 34, R = 8, T = 10, B = 26, mid = T + (H - T - B) / 2;
    const m = niceMax(Math.max(1, ...days.flatMap((d) => [d.stance.favourable || 0, d.stance.unfavourable || 0])));
    const y = (v) => ((H - T - B) / 2) * (v / m);
    const band = (W - L - R) / days.length, bw = Math.max(3, Math.min(18, band * 0.62));
    const wrap = h('div', { class: 'chart' });
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Favourable and unfavourable coverage of the Union Government per day' });
    for (const v of (Number.isInteger(m / 2) ? [m, m / 2, 0, -m / 2, -m] : [m, 0, -m])) {
      svg.append(sv('line', { x1: L, x2: W - R, y1: mid - y(v), y2: mid - y(v), class: v === 0 ? 'axis' : 'grid' }),
        sv('text', { x: L - 6, y: mid - y(v) + 4, class: 'tick', 'text-anchor': 'end' }, String(Math.abs(Math.round(v)))));
    }
    const rr = (x, top, w, hgt, up) => { const r = Math.min(4, w / 2, hgt); if (hgt <= 0) return ''; return up
      ? `M${x},${top + hgt}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${top + hgt}Z`
      : `M${x},${top}V${top + hgt - r}Q${x},${top + hgt} ${x + r},${top + hgt}H${x + w - r}Q${x + w},${top + hgt} ${x + w},${top + hgt - r}V${top}Z`; };
    const every = Math.ceil(days.length / Math.max(2, Math.floor((W - L) / 70)));
    days.forEach((d, i) => {
      const x = L + i * band + (band - bw) / 2; const f = d.stance.favourable || 0, u = d.stance.unfavourable || 0;
      if (f) svg.append(sv('path', { d: rr(x, mid - y(f) - 1, bw, y(f), true), fill: DIV.favourable }));
      if (u) svg.append(sv('path', { d: rr(x, mid + 1, bw, y(u), false), fill: DIV.unfavourable }));
      if (i % every === 0 || i === days.length - 1) svg.append(sv('text', { x: L + i * band + band / 2, y: H - 8, class: 'tick', 'text-anchor': 'middle' }, shortDate(d.date)));
      const hit = sv('rect', { x: L + i * band, y: T, width: band, height: H - T - B, fill: 'transparent', tabindex: '0' });
      const show = (ev) => { const r = wrap.getBoundingClientRect(); const px = ev.clientX ? ev.clientX - r.left : L + i * band; showTip(wrap, px, ev.clientY ? ev.clientY - r.top : mid,
        [shortDate(d.date), [h('i', { class: 'sw', style: `background:${DIV.favourable}` }), `Favourable ${f}`], [h('i', { class: 'sw', style: `background:${DIV.unfavourable}` }), `Unfavourable ${u}`], `Neutral ${d.stance.neutral || 0} · Stories ${d.stories}`]); };
      hit.addEventListener('mousemove', show); hit.addEventListener('focus', show); hit.addEventListener('mouseleave', () => hideTip(wrap)); hit.addEventListener('blur', () => hideTip(wrap));
      svg.append(hit);
    });
    svg.append(sv('text', { x: L + 4, y: T + 10, class: 'ann' }, 'Favourable ↑'), sv('text', { x: L + 4, y: H - B - 6, class: 'ann' }, 'Unfavourable ↓'));
    wrap.append(svg);
    return wrap;
  }

  function partyChart(days, parties, width) {
    const W = width, H = 240, L = 34, R = 92, T = 12, B = 26;
    const m = niceMax(Math.max(1, ...days.flatMap((d) => parties.map((p) => d.parties[p] || 0))));
    const x = (i) => L + (days.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (days.length - 1));
    const y = (v) => H - B - ((H - T - B) * v) / m;
    const wrap = h('div', { class: 'chart' });
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Stories mentioning each party per day' });
    for (const v of (Number.isInteger(m / 2) ? [0, m / 2, m] : [0, m])) svg.append(sv('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis' }), sv('text', { x: L - 6, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, String(Math.round(v))));
    const every = Math.ceil(days.length / Math.max(2, Math.floor((W - L - R) / 70)));
    days.forEach((d, i) => { if (i % every === 0 || i === days.length - 1) svg.append(sv('text', { x: x(i), y: H - 8, class: 'tick', 'text-anchor': 'middle' }, shortDate(d.date))); });
    const ends = [];
    parties.forEach((p, k) => {
      const pts = days.map((d, i) => [x(i), y(d.parties[p] || 0)]);
      svg.append(sv('path', { d: pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(''), fill: 'none', stroke: SERIES[k], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      if (days.length === 1) svg.append(sv('circle', { cx: pts[0][0], cy: pts[0][1], r: 4, fill: SERIES[k] }));
      ends.push({ p, k, y: pts[pts.length - 1][1] });
    });
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    for (const e of ends) svg.append(sv('circle', { cx: W - R, cy: y(days[days.length - 1].parties[e.p] || 0), r: 3, fill: SERIES[e.k] }), sv('text', { x: W - R + 8, y: e.y + 4, class: 'dl-label' }, e.p));
    const cross = sv('line', { x1: 0, x2: 0, y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
    svg.append(cross);
    const hit = sv('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' });
    const move = (ev) => {
      const r = svg.getBoundingClientRect(); const px = ((ev.clientX - r.left) * W) / r.width;
      const i = Math.max(0, Math.min(days.length - 1, Math.round(((px - L) / (W - L - R)) * (days.length - 1))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      const wr = wrap.getBoundingClientRect();
      showTip(wrap, ev.clientX - wr.left, ev.clientY - wr.top, [shortDate(days[i].date), ...parties.map((p, k) => [h('i', { class: 'sw', style: `background:${SERIES[k]}` }), `${p} ${days[i].parties[p] || 0}`])]);
    };
    hit.addEventListener('mousemove', move); hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); hideTip(wrap); });
    svg.append(hit); wrap.append(svg);
    return wrap;
  }

  // ── Media Intelligence: one subject's press coverage against three comparators (from media/<day>.json) ──
  const MI = { days: new Map(), index: null };
  const MI_TYPES = [['all', 'All media'], ['national', 'National press'], ['regional', 'Regional & language press'], ['broadcast', 'TV & broadcast'], ['digital', 'Digital-native'], ['international', 'International outlets']];
  const MI_TONE = [['p', 'Positive', '#2f9e5b'], ['n', 'Neutral', '#e2b52b'], ['g', 'Negative', '#e5484d']];
  const MI_TIPS = { stories: 'Stories naming the subject', reports: 'Outlets that carried these stories', sov: "Subject's share of all mentions", tone: '% positive minus % negative', t1: 'Major national outlets' };
  const miInfo = (tip) => h('span', { class: 'mi-info', tabindex: '0', role: 'note', 'aria-label': tip, 'data-tip': tip }, 'i');
  const miAll = { pub: false, jour: false };
  const MI_DEFAULT = { subject: 'party:BJP', comps: ['party:INC', 'party:AAP', 'party:TMC'], range: 7, type: 'all', dark: false };
  const miPrefs = (() => { try { return { ...MI_DEFAULT, ...JSON.parse(localStorage.getItem('rw-mi') || '{}') }; } catch { return { ...MI_DEFAULT }; } })();
  const miSave = () => { try { localStorage.setItem('rw-mi', JSON.stringify(miPrefs)); } catch { /* storage unavailable */ } };
  const miName = (spec) => spec.slice(spec.indexOf(':') + 1);
  const miMatch = (r, spec) => {
    const kind = spec.slice(0, spec.indexOf(':')), name = miName(spec);
    if (kind === 'party') return r.p.includes(name);
    if (kind === 'person') return r.e.includes(name) || r.h.toLowerCase().includes(name.toLowerCase());
    return r.m.includes(name);
  };
  // Tone towards a subject comes from the AI's per-subject rating; stories without one are 'u' (not rated).
  const miTone = (r, spec) => r.tn?.[miName(spec)] || 'u';
  const dayList = (n, back = 0) => Array.from({ length: n }, (_, i) => istDate(new Date(Date.now() - (back + n - 1 - i) * 86400_000)));
  async function miLoad(dates) {
    if (!MI.index || Date.now() - MI.index.at > 120_000) {
      const r = await fetch(`media/index.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`media HTTP ${r.status}`);
      const j = await r.json(); MI.index = { at: Date.now(), days: j.days || {}, outlets: j.outlets || {} };
    }
    const today = istDate(new Date());
    const want = dates.filter((d) => MI.index.days[d] !== undefined);
    await Promise.all(want.filter((d) => !MI.days.has(d) || d >= today).map(async (d) => {
      const r = await fetch(`media/${d}.json${d >= today ? `?t=${Date.now()}` : ''}`, d >= today ? { cache: 'no-store' } : {});
      if (r.ok) MI.days.set(d, (await r.json()).stories || []);
    }));
  }
  function miExcel(X) {
    const blob = xlsxBook(X.sheets.map(([name, headers, rows, widths]) => ({ name, headers, rows, widths, linkCol: headers[headers.length - 1] === 'Link' ? headers.length - 1 : -1 })));
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${X.file}.xlsx`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  addEventListener('afterprint', () => document.body.classList.remove('mi-printing'));
  const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
  const fmtN = (n) => new Intl.NumberFormat('en-IN').format(n);
  const toneBar = (t, total) => { const r = (t.p || 0) + (t.n || 0) + (t.g || 0);
    return h('span', { class: 'mi-tb', title: `${MI_TONE.map(([k, l]) => `${l} ${t[k] || 0}`).join(' · ')}${t.u ? ` · Not rated ${t.u}` : ''}` },
      ...MI_TONE.map(([k, , c]) => (t[k] ? h('i', { style: `width:${(100 * t[k]) / (total || r || 1)}%;background:${c}` }) : null)),
      t.u && total ? h('i', { class: 'u', style: `width:${(100 * t.u) / total}%` }) : null); };

  function miDailyChart(days, width) {
    const W = width, H = 210, L = 34, R = 8, T = 24, B = 24, H2 = 92, gap = 18;
    const n = days.length, band = (W - L - R) / n, bw = Math.max(4, Math.min(26, band * 0.6));
    const m = niceMax(Math.max(1, ...days.map((d) => d.stories))), m2 = niceMax(Math.max(1, ...days.map((d) => d.reports)));
    const y = (v) => H - B - ((H - T - B) * v) / m;
    const y2 = (v) => H + gap + H2 - 18 - ((H2 - 26) * v) / m2;
    const total = H + gap + H2;
    const wrap = h('div', { class: 'chart' });
    const svg = sv('svg', { viewBox: `0 0 ${W} ${total}`, width: W, height: total, role: 'img', 'aria-label': 'Stories per day, with outlet reports per day below' });
    for (const v of [0, m / 2, m]) svg.append(sv('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis' }), sv('text', { x: L - 6, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, String(Math.round(v))));
    for (const v of [0, m2]) svg.append(sv('line', { x1: L, x2: W - R, y1: y2(v), y2: y2(v), class: v ? 'grid' : 'axis' }), sv('text', { x: L - 6, y: y2(v) + 4, class: 'tick', 'text-anchor': 'end' }, String(Math.round(v))));
    svg.append(sv('text', { x: L, y: 12, class: 'ann' }, 'Stories per day'), sv('text', { x: L, y: H + gap - 2, class: 'ann' }, 'Outlet reports per day (all outlets carrying those stories)'));
    const every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 64)));
    const pts = [];
    days.forEach((d, i) => {
      const cx = L + i * band + band / 2;
      if (d.stories) {
        const top = y(d.stories), r = Math.min(4, bw / 2, H - B - top);
        svg.append(sv('path', { d: `M${cx - bw / 2},${H - B}V${top + r}Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top}H${cx + bw / 2 - r}Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r}V${H - B}Z`, class: d.spike ? 'mi-bar spike' : 'mi-bar' }));
      }
      if (d.spike) svg.append(sv('text', { x: cx, y: y(d.stories) - 5, class: 'mi-spk', 'text-anchor': 'middle' }, '▲'));
      if (i % every === 0 || i === n - 1) svg.append(sv('text', { x: cx, y: H - 7, class: 'tick', 'text-anchor': 'middle' }, shortDate(d.date)));
      pts.push([cx, y2(d.reports)]);
    });
    svg.append(sv('path', { d: pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(''), class: 'mi-line' }));
    for (const [a, b] of pts) svg.append(sv('circle', { cx: a, cy: b, r: n > 40 ? 1.5 : 3, class: 'mi-dot' }));
    days.forEach((d, i) => {
      const hit = sv('rect', { x: L + i * band, y: 0, width: band, height: total, fill: 'transparent', tabindex: '0' });
      const show = (ev) => { const r = wrap.getBoundingClientRect(); showTip(wrap, ev.clientX ? ev.clientX - r.left : L + i * band, ev.clientY ? ev.clientY - r.top : 40,
        [shortDate(d.date), `${d.stories} stories · ${d.reports} outlet reports`, d.top ? `Top: ${d.top.length > 70 ? `${d.top.slice(0, 68)}…` : d.top}` : null].filter(Boolean)); };
      hit.addEventListener('mousemove', show); hit.addEventListener('focus', show); hit.addEventListener('mouseleave', () => hideTip(wrap)); hit.addEventListener('blur', () => hideTip(wrap));
      svg.append(hit);
    });
    wrap.append(svg);
    return wrap;
  }

  VIEW_LOADERS.media = async () => {
    const box = document.getElementById('view'); if (!box) return;
    const P = miPrefs, range = P.range;
    const cur = dayList(range), prevDays = dayList(range, range);
    if (!box.querySelector('.mi')) box.replaceChildren(analyticsSwitch(), h('p', { class: 'empty' }, 'Loading…'));
    try { await miLoad([...prevDays, ...cur]); } catch { box.replaceChildren(analyticsSwitch(), h('p', { class: 'empty' }, 'Media Intelligence is published on the live site.')); return; }
    const O = MI.index.outlets;
    const typeOf = (o) => O[o]?.type || 'national';
    const keep = (r) => { const o = P.type === 'all' ? r.o : r.o.filter((x) => typeOf(x) === P.type); return o.length ? { ...r, o } : null; };
    const recs = (dates) => dates.flatMap((d) => (MI.days.get(d) || []).map(keep).filter(Boolean).map((r) => ({ ...r, day: d })));
    const now = recs(cur), before = recs(prevDays);
    const haveDays = cur.filter((d) => MI.days.has(d)), havePrev = prevDays.filter((d) => MI.days.has(d)).length;
    const S = P.subject, sName = miName(S);
    const mine = now.filter((r) => miMatch(r, S)), minePrev = before.filter((r) => miMatch(r, S));
    const all4 = [S, ...P.comps];
    const tone = (list, spec) => { const t = { p: 0, n: 0, g: 0, u: 0 }; for (const r of list) t[miTone(r, spec)]++; return t; };
    const sov = all4.map((spec) => { const list = now.filter((r) => miMatch(r, spec)); return { spec, n: list.length, t: tone(list, spec) }; });
    const sovTotal = sov.reduce((a, x) => a + x.n, 0);
    const t = tone(mine, S), rated = t.p + t.n + t.g, net = rated ? Math.round(((t.p - t.g) / rated) * 100) : null;
    const reports = mine.reduce((a, r) => a + r.o.length, 0), t1 = mine.reduce((a, r) => a + r.o.filter((o) => O[o]?.t1).length, 0);
    const change = havePrev >= range && minePrev.length ? Math.round(((mine.length - minePrev.length) / minePrev.length) * 100) : null;
    const aiShare = pct(now.filter((r) => r.a).length, now.length);

    // Daily series with spike markers (a day well above the period's norm), each labelled with its most widely carried story.
    const byDay = new Map(haveDays.map((d) => [d, []]));
    for (const r of mine) byDay.get(r.day)?.push(r);
    const series = haveDays.map((d) => { const l = byDay.get(d) || []; const top = [...l].sort((a, b) => b.o.length - a.o.length)[0]; return { date: d, stories: l.length, reports: l.reduce((a, r) => a + r.o.length, 0), top: top?.h }; });
    const mean = series.reduce((a, d) => a + d.stories, 0) / Math.max(1, series.length);
    const sd = Math.sqrt(series.reduce((a, d) => a + (d.stories - mean) ** 2, 0) / Math.max(1, series.length));
    for (const d of series) d.spike = series.length >= 4 && d.stories >= 5 && d.stories > mean + 1.5 * sd;
    if (series.length >= 4 && !series.some((d) => d.spike)) { const mx = series.reduce((a, d) => (d.stories > a.stories ? d : a), series[0]); if (mx.stories >= 5 && mx.stories > mean * 1.6) mx.spike = true; }

    // Outlets, journalists and narratives within the subject's coverage.
    const outletCount = {}, jour = {}, typeCount = {};
    for (const r of mine) {
      for (const o of r.o) { outletCount[o] = (outletCount[o] || 0) + 1; typeCount[typeOf(o)] = (typeCount[typeOf(o)] || 0) + 1; }
      for (const [o, a] of r.j) { if (P.type !== 'all' && typeOf(o) !== P.type) continue; const k = `${a}|${o}`; (jour[k] ||= { a, o, n: 0, t: { p: 0, n: 0, g: 0, u: 0 } }).n++; jour[k].t[miTone(r, S)]++; }
    }
    const tags = (list) => { const m = new Map(); for (const r of list) for (const [kind, vals] of [['person', r.e], ['ministry', r.m], ['state', r.st]]) for (const v of new Set(vals)) { if (v === sName) continue; const k = `${kind}|${v}`; m.set(k, (m.get(k) || 0) + 1); } return m; };
    const tagNow = tags(mine), tagPrev = tags(minePrev);
    const narratives = [...tagNow].map(([k, n]) => { const [kind, v] = k.split('|'); return { kind, v, n, d: n - (tagPrev.get(k) || 0) }; })
      .filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 14);
    const topStories = [...mine].sort((a, b) => b.o.length - a.o.length || String(b.d).localeCompare(String(a.d))).slice(0, 5);

    // Choices for subject and comparators: parties, people and ministries seen in the period.
    const counts = (key) => { const m = {}; for (const r of now) for (const v of new Set(r[key])) m[v] = (m[v] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    const groups = [['Parties', 'party', counts('p').slice(0, 25)], ['People', 'person', counts('e').slice(0, 40)], ['Ministries', 'ministry', counts('m').slice(0, 30)]];
    const pick = (value, onchange, label) => h('label', { class: 'mi-pick' }, h('span', {}, label), h('select', { onchange: (e) => onchange(e.target.value) },
      ...groups.map(([g, kind, list]) => { const vals = list.map(([v]) => `${kind}:${v}`); if (value.startsWith(`${kind}:`) && !vals.includes(value)) vals.unshift(value);
        return vals.length ? h('optgroup', { label: g }, ...vals.map((v) => h('option', { value: v, selected: v === value ? '' : null }, miName(v)))) : null; })));
    const rerun = () => { miSave(); VIEW_LOADERS.media(); };
    const width = Math.max(300, Math.min(1240, box.clientWidth || 700));
    const kpi = (label, tip, value, sub, extra) => h('div', { class: 'mi-kpi' }, h('div', { class: 'tl' }, label, miInfo(tip)), h('div', { class: 'tv' }, value), sub ? h('div', { class: 'ts' }, sub) : null, extra || null);
    const panel = (title, note, ...kids) => h('section', { class: 'mi-card' }, h('h3', {}, title), note ? h('p', { class: 'mi-note' }, note) : null, ...kids);
    const nameCell = (o) => [O[o]?.n || o, O[o]?.t1 ? h('span', { class: 'mi-t1', title: MI_TIPS.t1 }, 'T1') : null];
    const maxType = Math.max(1, ...Object.values(typeCount));
    const sevenOnly = range > 7 && haveDays.length < range;
    const pubRows = Object.entries(outletCount).sort((a, b) => b[1] - a[1]);
    const jourRows = Object.values(jour).sort((a, b) => b.n - a.n);
    // "See all": the full ranked list in place, with a search box; collapsed it shows the top 8.
    const seeAll = (key, total, noun) => (total > 8 ? h('div', { class: 'mi-seeall' },
      miAll[key] ? h('input', { type: 'search', class: 'mi-q', placeholder: `Search ${noun}`, 'aria-label': `Search ${noun}`,
        oninput: (e) => { const q = e.target.value.trim().toLowerCase(); for (const tr of e.target.closest('.mi-card').querySelectorAll('tbody tr')) tr.hidden = !!q && !tr.dataset.q.includes(q); } }) : null,
      h('button', { type: 'button', class: 'mi-link', onclick: () => { miAll[key] = !miAll[key]; VIEW_LOADERS.media(); } }, miAll[key] ? 'Show top 8' : `See all (${total})`)) : null);
    const listed = (key, rows, text) => rows.slice(0, miAll[key] ? rows.length : 8).map((x, i) => [x, i, text(x).toLowerCase()]);

    const periodText = haveDays.length ? `${haveDays[0]} to ${haveDays[haveDays.length - 1]}` : '';
    const X = { sName, file: `Live-Wire_Media-Intelligence_${sName.replace(/[^\w-]+/g, '-')}_${haveDays[0] || ''}_to_${haveDays[haveDays.length - 1] || ''}`, sheets: [
      ['Summary', ['Measure', 'Value'], [['Subject', sName], ['Compared with', P.comps.map(miName).join(', ')], ['Period', periodText], ['Media type', MI_TYPES.find(([v]) => v === P.type)[1]],
        ['Stories mentioning subject', mine.length], ['Change vs previous period', change === null ? 'n/a' : `${change}%`], ['Outlet reports', reports], ['Tier-1 share of outlet reports', `${pct(t1, reports)}%`],
        ['Share of voice', `${pct(sov[0].n, sovTotal)}%`], ['Net tone (% positive minus % negative, rated stories)', net === null ? 'n/a' : net],
        ['Positive', t.p], ['Neutral', t.n], ['Negative', t.g], ['Not rated (not read by the AI)', t.u], ['Stories in period (all subjects)', now.length], ['AI-read share', `${aiShare}%`],
        ['How tone is rated', 'For each story the AI rates how the coverage reflects on each named party, person or ministry: positive (credited, praised, wins, approval), negative (criticised, accused, investigated, defeated, setback), neutral (factual, balanced, or the subject criticising others). Low-confidence ratings count as neutral.']], [34, 90]],
      ['Daily', ['Date', 'Stories', 'Outlet reports', 'Unusual spike', 'Most widely carried story'], series.map((d) => [d.date, d.stories, d.reports, d.spike ? 'Yes' : '', d.top || '']), [12, 9, 14, 12, 90]],
      ['Share of voice', ['Name', 'Mentions', 'Share', 'Positive', 'Neutral', 'Negative', 'Not rated'], sov.map((x) => [miName(x.spec), x.n, `${pct(x.n, sovTotal)}%`, x.t.p, x.t.n, x.t.g, x.t.u]), [24, 10, 9, 9, 9, 9, 10]],
      ['Media types', ['Media type', 'Outlet reports', 'Share'], MI_TYPES.slice(1).map(([k, l]) => [l, typeCount[k] || 0, `${pct(typeCount[k] || 0, reports)}%`]), [28, 14, 9]],
      ['Publications', ['Rank', 'Outlet', 'Media type', 'Tier-1', 'Stories', 'Share of subject stories'], pubRows.map(([o, n], i) => [i + 1, O[o]?.n || o, (MI_TYPES.find(([v]) => v === typeOf(o)) || [, ''])[1], O[o]?.t1 ? 'Yes' : '', n, `${pct(n, mine.length)}%`]), [6, 36, 24, 8, 9, 12]],
      ['Journalists', ['Rank', 'Journalist', 'Outlet', 'Stories', 'Positive', 'Neutral', 'Negative', 'Not rated'], jourRows.map((x, i) => [i + 1, x.a, O[x.o]?.n || x.o, x.n, x.t.p, x.t.n, x.t.g, x.t.u]), [6, 28, 34, 9, 9, 9, 9, 10]],
      ['Narratives', ['Type', 'Name', 'Stories', 'Change vs previous period'], narratives.map((x) => [x.kind, x.v, x.n, havePrev >= range ? x.d : 'n/a']), [10, 32, 9, 14]],
      ['Coverage', ['Date', 'Headline', 'Lead outlet', 'Outlets', 'Journalist', `Tone for ${sName}`, 'Reason', 'Link'],
        [...mine].sort((a, b) => b.o.length - a.o.length || String(b.d).localeCompare(String(a.d))).map((r) => [r.day, r.h, O[r.o[0]]?.n || r.o[0], r.o.length, r.j[0]?.[1] || '',
          (MI_TONE.find(([k]) => k === miTone(r, S)) || [, 'Not rated'])[1], r.tr?.[sName] || '', r.u || '']), [11, 60, 26, 8, 20, 12, 50, 8]],
    ] };
    box.replaceChildren(analyticsSwitch(), h('div', { class: `mi${P.dark ? ' mi-dark' : ''}` },
      h('div', { class: 'mi-bar-top' },
        pick(S, (v) => { P.subject = v; rerun(); }, 'Subject'),
        ...P.comps.map((c, i) => pick(c, (v) => { P.comps[i] = v; rerun(); }, `Compare ${i + 1}`)),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Period' }, ...[7, 30, 90].map((n) => h('button', { type: 'button', 'aria-pressed': String(range === n), onclick: () => { P.range = n; rerun(); } }, `${n}D`))),
        h('label', { class: 'mi-pick' }, h('span', {}, 'Media type'), h('select', { onchange: (e) => { P.type = e.target.value; rerun(); } }, ...MI_TYPES.map(([v, l]) => h('option', { value: v, selected: v === P.type ? '' : null }, l)))),
        h('div', { class: 'mi-actions' },
          h('button', { type: 'button', class: 'mi-theme', title: 'Save this dashboard as a PDF (choose "Save as PDF" in the print dialog)', onclick: () => { document.body.classList.add('mi-printing'); window.print(); } }, 'Export PDF'),
          h('button', { type: 'button', class: 'mi-theme', title: 'Download every widget\'s numbers as an Excel file', onclick: () => miExcel(X) }, 'Export Excel'),
          h('button', { type: 'button', class: 'mi-theme', 'aria-pressed': String(!!P.dark), onclick: () => { P.dark = !P.dark; rerun(); } }, P.dark ? 'Light' : 'Dark'))),
      h('div', { class: 'mi-print-head' }, h('strong', {}, `Live Wire — Media Intelligence: ${sName} vs ${P.comps.map(miName).join(', ')}`),
        h('div', {}, `${haveDays.length ? `${shortDate(haveDays[0])} – ${shortDate(haveDays[haveDays.length - 1])} ${haveDays[0].slice(0, 4)}` : ''} · ${MI_TYPES.find(([v]) => v === P.type)[1]} · generated ${new Intl.DateTimeFormat('en-IN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }).format(new Date())} IST`)),
      h('p', { class: 'mi-note' }, `${sName} · ${haveDays.length ? `${shortDate(haveDays[0])} – ${shortDate(haveDays[haveDays.length - 1])}` : 'no data'} · ${fmtN(now.length)} stories in the period, ${aiShare}% AI-read. Tone is the AI's rating of how each story reflects on that subject; stories it has not read count as not rated`,
        sevenOnly ? ` · history so far: ${haveDays.length} days` : ''),
      h('div', { class: 'mi-kpis' },
        kpi('Stories mentioning ' + sName, MI_TIPS.stories, fmtN(mine.length), change === null ? `No full previous ${range}-day period yet` : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change)}% vs previous ${range} days (${fmtN(minePrev.length)})`),
        kpi('Outlet reports', MI_TIPS.reports, fmtN(reports), `${pct(t1, reports)}% from Tier-1 outlets · ${mine.length ? (reports / mine.length).toFixed(1) : 0} outlets per story`),
        kpi('Share of voice', MI_TIPS.sov, `${pct(sov[0].n, sovTotal)}%`, `of ${fmtN(sovTotal)} mentions of ${all4.map(miName).join(', ')}`),
        kpi('Net tone', MI_TIPS.tone, net === null ? '—' : `${net > 0 ? '+' : ''}${net}`, rated ? `${pct(t.p, rated)}% positive · ${pct(t.n, rated)}% neutral · ${pct(t.g, rated)}% negative · ${fmtN(rated)} of ${fmtN(mine.length)} stories rated`
          : `None of ${fmtN(mine.length)} stories rated yet: tone towards ${sName} needs the AI`, rated ? toneBar({ p: t.p, n: t.n, g: t.g }, rated) : null)),
      panel('Coverage over time', 'Bars: stories mentioning the subject. ▲ marks an unusual spike; hover a day for its most widely carried story.',
        series.length ? miDailyChart(series, width - 34) : h('p', { class: 'empty' }, 'No coverage in this period.'),
        dataTable(['Date', 'Stories', 'Outlet reports', 'Most widely carried'], series.map((d) => [shortDate(d.date), d.stories, d.reports, d.top || '—']))),
      h('div', { class: 'mi-cols2' },
        panel('Share of voice and tone', 'Share of all mentions of the four. Bar segments: tone towards each (grey = not rated).',
          h('div', { class: 'mi-sov' }, ...sov.map((x, i) => h('div', { class: 'mi-sov-row' },
            h('span', { class: 'mi-sov-name' }, h('i', { class: 'sw', style: `background:${SERIES[i]}` }), miName(x.spec)),
            h('span', { class: 'mi-sov-bar' }, h('span', { class: 'mi-sov-fill', style: `width:${sovTotal ? (100 * x.n) / sovTotal : 0}%` }, x.n ? toneBar(x.t, x.n) : null)),
            h('span', { class: 'mi-sov-val' }, `${pct(x.n, sovTotal)}% · ${fmtN(x.n)}`)))),
          legendEl([...MI_TONE.map(([, l, c]) => [l, c]), ['Not rated', 'var(--mi-track-2)']])),
        panel('Media type mix', `Where ${sName}'s coverage ran, by outlet reports.`,
          h('div', { class: 'mi-sov' }, ...MI_TYPES.slice(1).map(([k, l]) => h('div', { class: 'mi-sov-row' },
            h('span', { class: 'mi-sov-name' }, l),
            h('span', { class: 'mi-sov-bar' }, h('span', { class: 'mi-type-fill', style: `width:${(100 * (typeCount[k] || 0)) / maxType}%` })),
            h('span', { class: 'mi-sov-val' }, `${pct(typeCount[k] || 0, reports)}% · ${fmtN(typeCount[k] || 0)}`)))))),
      h('div', { class: 'mi-cols3' },
        panel('Top publications', null, seeAll('pub', pubRows.length, 'outlets'), pubRows.length ? h('div', { class: miAll.pub ? 'mi-all' : '' }, h('table', { class: 'rank' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Outlet'), h('th', { class: 'num' }, 'Stories'), h('th', { class: 'num' }, 'Share'))),
          h('tbody', {}, ...listed('pub', pubRows, (x) => `${O[x[0]]?.n || x[0]}`).map(([[o, n], i, q]) => h('tr', { 'data-q': q }, h('td', { class: 'mi-rk' }, String(i + 1)), h('td', {}, ...nameCell(o)), h('td', { class: 'num' }, String(n)), h('td', { class: 'num' }, `${pct(n, mine.length)}%`)))))) : h('p', { class: 'meta' }, 'No coverage in this period.')),
        panel('Top journalists', 'Named bylines only (desks and agencies left out). Bar: their tone towards the subject.', seeAll('jour', jourRows.length, 'journalists'), jourRows.length ? h('div', { class: miAll.jour ? 'mi-all' : '' }, h('table', { class: 'rank' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Journalist'), h('th', { class: 'num' }, 'Stories'), h('th', {}, 'Tone'))),
          h('tbody', {}, ...listed('jour', jourRows, (x) => `${x.a} ${O[x.o]?.n || ''}`).map(([x, i, q]) => h('tr', { 'data-q': q }, h('td', { class: 'mi-rk' }, String(i + 1)), h('td', {}, x.a, h('div', { class: 'mi-sub' }, O[x.o]?.n || x.o)), h('td', { class: 'num' }, String(x.n)), h('td', {}, toneBar(x.t, x.n))))))) : h('p', { class: 'meta' }, 'No named bylines in this coverage.')),
        panel('Rising narratives', `People, ministries and states most often in this coverage${havePrev >= range ? '; ▲ shows growth vs the previous period' : ''}. Tap to see the stories.`,
          narratives.length ? h('div', { class: 'mi-pills' }, ...narratives.map((x) => h('button', { type: 'button', class: `mi-pill k-${x.kind}`, style: `--w:${Math.min(1, x.n / narratives[0].n)}`,
            onclick: () => { state.filters.from = cur[0]; delete state.filters.to; setExplore(x.kind, x.v); } }, x.v, h('span', { class: 'n' }, String(x.n)), havePrev >= range && x.d > 0 ? h('span', { class: 'up' }, `▲${x.d}`) : null))) : h('p', { class: 'meta' }, 'Not enough tagged coverage yet.'))),
      panel('Top coverage', 'The five stories about the subject carried by the most outlets.',
        h('div', { class: 'mi-feed' }, ...topStories.map((r) => { const j = r.j[0]; const ts = miTone(r, S); const tn = MI_TONE.find(([k]) => k === ts); const why = r.tr?.[sName];
          return h('article', { class: 'mi-story' },
            h('div', { class: 'mi-story-h' }, h('a', { href: `/flash/${encodeURIComponent(r.k)}` }, r.h)),
            h('div', { class: 'meta' }, h('span', {}, `${O[r.o[0]]?.n || r.o[0]}${r.o.length > 1 ? ` +${r.o.length - 1}` : ''}`), j ? h('span', {}, `By ${j[1]}`) : null, h('span', {}, shortDate(r.day)),
              h('span', {}, `${r.o.length} outlet${r.o.length > 1 ? 's' : ''}`), h('span', { class: `mi-badge t-${ts}`, title: why ? `Towards ${sName}: ${why}` : `Tone towards ${sName}` }, tn ? `${tn[1]} for ${sName}` : 'Not rated')),
            h('details', { class: 'mi-snip' }, h('summary', {}, 'View snippet'), h('p', {}, r.sm || 'No AI summary for this story yet; open it for the original report.'), why ? h('p', { class: 'mi-why' }, `Why ${tn ? tn[1].toLowerCase() : 'rated'} for ${sName}: ${why}`) : null));
        }))),
    ));
  };
  // Analytics opens on Media Intelligence; the original coverage tables are one click away.
  // ── Analytics: State map and Weekly report (built from the same per-day media files as Media Intelligence) ──
  const LDR = () => window.RW_LEADERS || null;
  const LEADER_NAMES = { modi: 'Narendra Modi', shah: 'Amit Shah', vaishnaw: 'Ashwini Vaishnaw', sitharaman: 'Nirmala Sitharaman', goyal: 'Piyush Goyal' };
  const recText = (r) => `${r.h} \n ${(r.e || []).join(' \n ')} \n ${r.sm || ''}`;
  const recLeaders = (r) => {
    if (r._ld) return r._ld;
    const L = LDR(); const s = new Set(L ? L.leadersIn(recText(r)) : []);
    if (L && !r.x && L.portfoliosIn(recText(r), r.m || []).length) s.add('vaishnaw');
    return (r._ld = s);
  };
  const recPortfolios = (r) => (LDR() ? LDR().portfoliosIn(recText(r), r.m || []) : []);
  // State tiles: [name, short, column, row]. A tile map keeps every state the same size, so small states stay readable.
  const TILES = [['Jammu and Kashmir', 'JK', 3, 0], ['Ladakh', 'LA', 4, 0], ['Chandigarh', 'CH', 2, 1], ['Punjab', 'PB', 3, 1], ['Himachal Pradesh', 'HP', 4, 1], ['Uttarakhand', 'UK', 5, 1],
    ['Rajasthan', 'RJ', 2, 2], ['Haryana', 'HR', 3, 2], ['Delhi', 'DL', 4, 2], ['Uttar Pradesh', 'UP', 5, 2], ['Bihar', 'BR', 6, 2], ['Sikkim', 'SK', 7, 2], ['Arunachal Pradesh', 'AR', 8, 2],
    ['Gujarat', 'GJ', 2, 3], ['Madhya Pradesh', 'MP', 3, 3], ['Chhattisgarh', 'CG', 4, 3], ['Jharkhand', 'JH', 5, 3], ['West Bengal', 'WB', 6, 3], ['Assam', 'AS', 7, 3], ['Nagaland', 'NL', 8, 3],
    ['Dadra and Nagar Haveli and Daman and Diu', 'DH', 1, 4], ['Maharashtra', 'MH', 2, 4], ['Telangana', 'TS', 3, 4], ['Odisha', 'OD', 4, 4], ['Meghalaya', 'ML', 7, 4], ['Manipur', 'MN', 8, 4],
    ['Goa', 'GA', 2, 5], ['Karnataka', 'KA', 3, 5], ['Andhra Pradesh', 'AP', 4, 5], ['Tripura', 'TR', 7, 5], ['Mizoram', 'MZ', 8, 5],
    ['Lakshadweep', 'LD', 1, 6], ['Kerala', 'KL', 3, 6], ['Tamil Nadu', 'TN', 4, 6], ['Puducherry', 'PY', 5, 6], ['Andaman and Nicobar Islands', 'AN', 7, 6]];
  const STATE_FOLD = { 'New Delhi': 'Delhi', 'NCT of Delhi': 'Delhi', 'Uttar_Pradesh': 'Uttar Pradesh', 'Jammu & Kashmir': 'Jammu and Kashmir', 'Orissa': 'Odisha', 'Pondicherry': 'Puducherry',
    'दिल्ली': 'Delhi', 'उत्तर प्रदेश': 'Uttar Pradesh', 'बिहार': 'Bihar', 'राजस्थान': 'Rajasthan', 'छत्तीसगढ़': 'Chhattisgarh', 'असम': 'Assam', 'आंध्र प्रदेश': 'Andhra Pradesh' };
  const recStates = (r) => [...new Set((r.st || []).map((s) => STATE_FOLD[s] || s))];
  // Colour: one blue ramp for counts; red–grey–green for change and tone.
  const mix = (a, b, t) => { const p = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)); const A = p(a), B = p(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
  const seqColor = (t) => (t <= 0 ? '#f1f3f5' : t < 0.5 ? mix('#dbe8f8', '#5b8fd1', t * 2) : mix('#5b8fd1', '#1f3a68', (t - 0.5) * 2));
  const divColor = (v) => (v === null ? '#f1f3f5' : v >= 0 ? mix('#eef0f2', '#1f8f55', Math.min(1, v)) : mix('#eef0f2', '#d6403f', Math.min(1, -v)));
  const lightText = (c) => { const n = parseInt(c.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 150; };
  const sentTally = (list) => { const t = { p: 0, n: 0, g: 0, u: 0 }; for (const r of list) t[r.s || 'u']++; return t; };
  const netOf = (t) => { const rated = t.p + t.n + t.g; return rated ? (t.p - t.g) / rated : null; };
  const signed = (v) => `${v > 0 ? '+' : ''}${v}`;
  const storyLink = (r) => h('a', { href: `/flash/${encodeURIComponent(r.k)}` }, r.h);

  function tileMap(stats, { measure, width, selected, onPick, compact = false }) {
    const cols = 10, rows = 7, gap = compact ? 3 : 5;
    const size = Math.max(compact ? 24 : 34, Math.min(compact ? 40 : 66, Math.floor((width - gap * (cols - 1)) / cols)));
    const W = cols * size + (cols - 1) * gap, H = rows * size + (rows - 1) * gap;
    const wrap = h('div', { class: 'chart smap' });
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Map of India: one square per state, coloured by coverage' });
    const max = Math.max(1, ...Object.values(stats).map((s) => s.n));
    for (const [name, ab, c, r] of TILES) {
      const s = stats[name] || { n: 0, prev: 0, t: { p: 0, n: 0, g: 0, u: 0 } };
      const v = measure === 'change' ? (s.prev || s.n ? (s.n - s.prev) / Math.max(s.prev, 3) : null) : measure === 'tone' ? netOf(s.t) : null;
      const fill = measure === 'stories' ? seqColor(s.n ? Math.sqrt(s.n / max) : 0) : divColor(v === null ? null : Math.max(-1, Math.min(1, v)));
      const x = c * (size + gap), y = r * (size + gap);
      const g = sv('g', { class: `tile${selected === name ? ' on' : ''}`, tabindex: '0', role: 'button', 'aria-label': `${name}: ${s.n} stories` });
      g.append(sv('rect', { x, y, width: size, height: size, rx: compact ? 4 : 7, fill }));
      const ink = lightText(fill) ? '#fff' : '#1b1f24';
      g.append(sv('text', { x: x + size / 2, y: y + size / 2 + (compact ? 4 : -1), 'text-anchor': 'middle', class: 'tab', fill: ink }, ab));
      if (!compact) g.append(sv('text', { x: x + size / 2, y: y + size / 2 + 15, 'text-anchor': 'middle', class: 'tval', fill: ink },
        measure === 'stories' ? (s.n ? fmtN(s.n) : '·') : v === null ? '·' : measure === 'change' ? `${signed(Math.round(v * 100))}%` : signed(Math.round(v * 100))));
      const tip = (ev) => { const b = wrap.getBoundingClientRect(); const top = s.top;
        showTip(wrap, ev.clientX ? ev.clientX - b.left : x, ev.clientY ? ev.clientY - b.top : y, [name, `${fmtN(s.n)} stories${s.prev !== undefined && s.n ? ` · ${s.prev ? `${signed(Math.round(((s.n - s.prev) / s.prev) * 100))}% vs before` : 'none before'}` : ''}`,
          s.t.p + s.t.n + s.t.g ? `Tone: ${pct(s.t.p, s.t.p + s.t.n + s.t.g)}% positive · ${pct(s.t.g, s.t.p + s.t.n + s.t.g)}% negative` : null, top ? `Top: ${top.h.length > 70 ? `${top.h.slice(0, 68)}…` : top.h}` : null].filter(Boolean)); };
      g.addEventListener('mousemove', tip); g.addEventListener('focus', tip); g.addEventListener('mouseleave', () => hideTip(wrap)); g.addEventListener('blur', () => hideTip(wrap));
      if (onPick) { g.addEventListener('click', () => onPick(name)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(name); } }); }
      svg.append(g);
    }
    wrap.append(svg);
    return wrap;
  }
  const mapLegend = (measure) => h('div', { class: 'smap-legend' },
    h('span', {}, measure === 'stories' ? 'Fewer' : measure === 'change' ? 'Falling' : 'More negative'),
    h('i', { class: `ramp ${measure === 'stories' ? 'seq' : 'div'}` }),
    h('span', {}, measure === 'stories' ? 'More stories' : measure === 'change' ? 'Rising' : 'More positive'));

  function stateStats(list, before) {
    const S = {};
    const get = (n) => (S[n] ||= { n: 0, prev: 0, t: { p: 0, n: 0, g: 0, u: 0 }, list: [] });
    for (const r of list) for (const st of recStates(r)) { const s = get(st); s.n++; s.t[r.s || 'u']++; s.list.push(r); }
    for (const r of before || []) for (const st of recStates(r)) get(st).prev++;
    for (const s of Object.values(S)) s.top = [...s.list].sort((a, b) => b.o.length - a.o.length)[0];
    return S;
  }
  const aboutFilter = (about) => (r) => (about === 'all' ? true : about === 'political' ? !r.lo : recLeaders(r).has(about));
  const ABOUT = [['all', 'All stories'], ['political', 'Political only'], ...Object.entries(LEADER_NAMES)];

  VIEW_LOADERS.map = async () => {
    const box = document.getElementById('view'); if (!box) return;
    const M = (state.mapv ||= { range: 7, measure: 'stories', about: 'all', pick: null });
    const cur = dayList(M.range), prevDays = dayList(M.range, M.range);
    if (!box.querySelector('.mi')) box.replaceChildren(analyticsSwitch(), h('p', { class: 'empty' }, 'Loading…'));
    try { await miLoad([...prevDays, ...cur]); } catch { box.replaceChildren(analyticsSwitch(), h('p', { class: 'empty' }, 'The state map is published on the live site.')); return; }
    const keep = aboutFilter(M.about);
    const recs = (dates) => dates.flatMap((d) => (MI.days.get(d) || []).filter(keep).map((r) => Object.assign(r, { day: d })));
    const now = recs(cur), before = recs(prevDays);
    const havePrev = prevDays.filter((d) => MI.days.has(d)).length >= M.range;
    const stats = stateStats(now, havePrev ? before : null);
    if (!havePrev) for (const s of Object.values(stats)) delete s.prev;
    const ranked = Object.entries(stats).filter(([n]) => TILES.some(([t]) => t === n)).sort((a, b) => b[1].n - a[1].n);
    const rerun = () => VIEW_LOADERS.map();
    const width = Math.max(300, Math.min(1240, box.clientWidth || 700));
    const mapW = width > 900 ? Math.round(width * 0.58) : width - 34;
    const panel = (title, note, ...kids) => h('section', { class: 'mi-card' }, h('h3', {}, title), note ? h('p', { class: 'mi-note' }, note) : null, ...kids);
    const seg = (label, cur2, opts, set) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...opts.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(cur2 === v), onclick: () => { set(v); rerun(); } }, l)));
    const sel = M.pick && stats[M.pick] ? M.pick : null;
    let side;
    if (sel) {
      const s = stats[sel], rated = s.t.p + s.t.n + s.t.g;
      const cnt = (key) => { const m = {}; for (const r of s.list) for (const v of new Set(r[key] || [])) m[v] = (m[v] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6); };
      const days = cur.filter((d) => MI.days.has(d)).map((d) => s.list.filter((r) => r.day === d).length);
      const dm = Math.max(1, ...days);
      side = panel(sel, null,
        h('div', { class: 'smap-kpis' },
          h('div', {}, h('b', {}, fmtN(s.n)), h('span', {}, 'stories')),
          s.prev !== undefined ? h('div', {}, h('b', { class: s.n >= s.prev ? 'up' : 'down' }, s.prev ? `${signed(Math.round(((s.n - s.prev) / s.prev) * 100))}%` : 'new'), h('span', {}, `vs previous ${M.range} days`)) : null,
          h('div', {}, h('b', {}, rated ? signed(Math.round(netOf(s.t) * 100)) : '—'), h('span', {}, 'net tone'))),
        rated ? toneBar(s.t, s.n) : null,
        h('div', { class: 'spark', 'aria-label': 'Stories per day' }, ...days.map((v) => h('i', { style: `height:${Math.max(2, (v / dm) * 36)}px`, title: String(v) }))),
        h('div', { class: 'smap-tags' }, ...cnt('p').map(([v, n]) => h('span', { class: 'mi-pill' }, v, h('span', { class: 'n' }, String(n)))),
          ...cnt('e').slice(0, 4).map(([v, n]) => h('span', { class: 'mi-pill k-person' }, v, h('span', { class: 'n' }, String(n))))),
        h('ol', { class: 'smap-top' }, ...[...s.list].sort((a, b) => b.o.length - a.o.length).slice(0, 5).map((r) => h('li', {}, storyLink(r), h('div', { class: 'mi-sub' }, `${shortDate(r.day)} · ${r.o.length} outlet${r.o.length > 1 ? 's' : ''}`)))),
        h('div', { class: 'smap-actions' },
          h('button', { type: 'button', class: 'mi-theme', onclick: () => { state.view = 'all'; state.filters.from = cur[0]; delete state.filters.to; setExplore('state', sel); } }, 'See all stories'),
          h('button', { type: 'button', class: 'mi-link', onclick: () => { M.pick = null; rerun(); } }, 'Back to ranking')));
    } else {
      const top = ranked.slice(0, 12), mx = Math.max(1, ...top.map(([, s]) => s.n));
      side = panel('Most covered states', 'Tap a state on the map or here for its stories.',
        h('div', { class: 'mi-sov' }, ...top.map(([name, s]) => h('button', { type: 'button', class: 'mi-sov-row smap-row', onclick: () => { M.pick = name; rerun(); } },
          h('span', { class: 'mi-sov-name' }, name),
          h('span', { class: 'mi-sov-bar' }, h('span', { class: 'mi-type-fill', style: `width:${(100 * s.n) / mx}%` })),
          h('span', { class: 'mi-sov-val' }, fmtN(s.n), s.prev !== undefined && s.prev ? h('span', { class: s.n >= s.prev ? 'up' : 'down' }, ` ${s.n >= s.prev ? '▲' : '▼'}${Math.abs(Math.round(((s.n - s.prev) / s.prev) * 100))}%`) : null)))));
    }
    const untagged = now.filter((r) => !recStates(r).length).length;
    box.replaceChildren(analyticsSwitch(), h('div', { class: 'mi' },
      h('div', { class: 'mi-bar-top' },
        seg('Period', M.range, [[7, '7D'], [30, '30D'], [90, '90D']], (v) => { M.range = v; }),
        seg('Colour by', M.measure, [['stories', 'Stories'], ['change', 'Change'], ['tone', 'Tone']], (v) => { M.measure = v; }),
        h('label', { class: 'mi-pick' }, h('span', {}, 'About'), h('select', { onchange: (e) => { M.about = e.target.value; rerun(); } }, ...ABOUT.map(([v, l]) => h('option', { value: v, selected: v === M.about ? '' : null }, l))))),
      h('p', { class: 'mi-note' }, `${fmtN(now.length - untagged)} of ${fmtN(now.length)} stories name a state · last ${M.range} days${M.measure === 'change' && !havePrev ? ' · change needs a full previous period, not yet available' : ''}${M.measure === 'tone' ? ' · tone is each story\'s overall tone where the AI read it' : ''}`),
      h('div', { class: 'smap-grid' },
        panel('Coverage by state', null, tileMap(stats, { measure: M.measure, width: mapW, selected: sel, onPick: (n) => { M.pick = n; rerun(); } }), mapLegend(M.measure),
          dataTable(['State', 'Stories', 'Previous period', 'Positive', 'Neutral', 'Negative'], ranked.map(([n, s]) => [n, s.n, s.prev ?? '—', s.t.p, s.t.n, s.t.g]))),
        side)));
  };

  // Railway issues: first matching group wins (keyword rules on the headline and summary).
  const RAIL_ISSUES = [['Safety & incidents', /accident|derail|collision|collide|fire|killed|dead|injur|kavach|safety|stampede|दुर्घटना|हादसा/i],
    ['Fares, tickets & catering', /fare|ticket|tatkal|refund|catering|meal|food|irctc|किराया|टिकट/i],
    ['Delays & services', /delay|late|cancel|fog|divert|reschedul|crowd|clean|toilet|complain|waiting|देरी|रद्द/i],
    ['Jobs & staff', /rrb|recruit|exam|staff|employee|union|bonus|pension|vacanc|भर्ती/i],
    ['New trains & stoppages', /new train|flag|stoppage|halt|launch|inaugurat|vande bharat|amrit bharat|introduc|नई ट्रेन/i],
    ['Projects & stations', /bullet|high-speed|project|corridor|station|line|doubling|electrif|budget|crore|bridge|tunnel/i]];
  const railIssue = (r) => (RAIL_ISSUES.find(([, re]) => re.test(`${r.h} ${r.sm || ''}`)) || ['Other'])[0];
  // Weeks run Monday to Sunday (IST).
  function weekOf(date) {
    const d = new Date(`${date}T12:00:00+05:30`); const dow = (d.getUTCDay() + 6) % 7;
    const mon = new Date(d.getTime() - dow * 86400_000);
    return Array.from({ length: 7 }, (_, i) => istDate(new Date(mon.getTime() + i * 86400_000)));
  }
  function hbars(rows, { fmt = fmtN, color = 'var(--mi-bar)', max } = {}) {
    const mx = max || Math.max(1, ...rows.map((r) => Math.abs(r[1])));
    return h('div', { class: 'mi-sov' }, ...rows.map(([label, v, sub]) => h('div', { class: 'mi-sov-row' }, h('span', { class: 'mi-sov-name' }, label),
      h('span', { class: 'mi-sov-bar' }, h('span', { class: 'mi-type-fill', style: `width:${(100 * Math.abs(v)) / mx}%;background:${typeof color === 'function' ? color(v) : color}` })),
      h('span', { class: 'mi-sov-val' }, fmt(v), sub ? h('span', { class: 'mi-sub' }, ` ${sub}`) : null))));
  }
  function weekChart(days, width) {
    const W = width, H = 180, L = 34, R = 8, T = 12, B = 24, n = days.length, band = (W - L - R) / n, bw = Math.min(44, band * 0.6);
    const m = niceMax(Math.max(1, ...days.map((d) => d.pol + d.lo)));
    const y = (v) => H - B - ((H - T - B) * v) / m;
    const wrap = h('div', { class: 'chart' });
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Stories per day this week' });
    for (const v of [0, m / 2, m]) svg.append(sv('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis' }), sv('text', { x: L - 6, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, String(Math.round(v))));
    days.forEach((d, i) => {
      const x = L + i * band + (band - bw) / 2;
      if (d.pol) svg.append(sv('rect', { x, y: y(d.pol), width: bw, height: y(0) - y(d.pol), rx: 3, class: 'mi-bar' }));
      if (d.lo) svg.append(sv('rect', { x, y: y(d.pol + d.lo), width: bw, height: Math.max(0, y(d.pol) - y(d.pol + d.lo) - 2), rx: 3, fill: '#9fbbe3' }));
      svg.append(sv('text', { x: L + i * band + band / 2, y: H - 6, class: 'tick', 'text-anchor': 'middle' }, new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: TZ }).format(new Date(`${d.date}T12:00:00+05:30`))));
      const hit = sv('rect', { x: L + i * band, y: 0, width: band, height: H, fill: 'transparent', tabindex: '0' });
      const show = (ev) => { const r = wrap.getBoundingClientRect(); showTip(wrap, ev.clientX ? ev.clientX - r.left : x, ev.clientY ? ev.clientY - r.top : 40, [shortDate(d.date), `${fmtN(d.pol)} political stories`, d.lo ? `${fmtN(d.lo)} more on the leaders (not political)` : null].filter(Boolean)); };
      hit.addEventListener('mousemove', show); hit.addEventListener('focus', show); hit.addEventListener('mouseleave', () => hideTip(wrap)); hit.addEventListener('blur', () => hideTip(wrap));
      svg.append(hit);
    });
    wrap.append(svg);
    return wrap;
  }

  VIEW_LOADERS.weekly = async () => {
    const box = document.getElementById('view'); if (!box) return;
    const today = istDate(new Date());
    const thisWeek = weekOf(today);
    const weeks = Array.from({ length: 13 }, (_, i) => weekOf(istDate(new Date(Date.parse(`${thisWeek[0]}T12:00:00+05:30`) - i * 7 * 86400_000))));
    if (!box.querySelector('.mi')) box.replaceChildren(analyticsSwitch(), h('p', { class: 'empty' }, 'Loading…'));
    try { await miLoad(weeks.flat()); } catch { box.replaceChildren(analyticsSwitch(), h('p', { class: 'empty' }, 'The weekly report is published on the live site.')); return; }
    const avail = weeks.filter((w) => w.some((d) => MI.days.has(d)));
    const W = (state.weekly ||= { start: (avail[1] || avail[0] || thisWeek)[0] });
    const wk = avail.find((w) => w[0] === W.start) || avail[0] || thisWeek;
    const prevWk = weekOf(istDate(new Date(Date.parse(`${wk[0]}T12:00:00+05:30`) - 7 * 86400_000)));
    const recs = (dates) => dates.flatMap((d) => (MI.days.get(d) || []).map((r) => Object.assign(r, { day: d })));
    const all = recs(wk), allPrev = recs(prevWk);
    const pol = all.filter((r) => !r.lo), polPrev = allPrev.filter((r) => !r.lo);
    // Compare only with a full week: collection started on 2 Dec and sources grew on 7 Dec, so a part week misleads.
    const havePrev = prevWk.every((d) => MI.days.has(d)) && Object.keys(MI.index.days).sort()[0] < prevWk[0];
    const daysIn = wk.filter((d) => MI.days.has(d));
    const partial = wk.includes(today) || daysIn.length < 7;
    const chg = (a, b) => (havePrev && b ? Math.round(((a - b) / b) * 100) : null);
    const chgText = (a, b) => { const c = chg(a, b); return c === null ? 'no full week before to compare' : `${c >= 0 ? '▲' : '▼'} ${Math.abs(c)}% on the week before (${fmtN(b)})`; };
    const width = Math.max(300, Math.min(1240, box.clientWidth || 700));
    const panel = (title, note, ...kids) => h('section', { class: 'mi-card' }, h('h3', {}, title), note ? h('p', { class: 'mi-note' }, note) : null, ...kids);
    const kpi = (label, value, sub, extra) => h('div', { class: 'mi-kpi' }, h('div', { class: 'tl' }, label), h('div', { class: 'tv' }, value), sub ? h('div', { class: 'ts' }, sub) : null, extra || null);
    const range = `${shortDate(wk[0])} – ${shortDate(wk[6])} ${wk[6].slice(0, 4)}`;

    // The five leaders.
    const leaders = Object.entries(LEADER_NAMES).map(([id, name]) => {
      const list = all.filter((r) => recLeaders(r).has(id)), prev = allPrev.filter((r) => recLeaders(r).has(id));
      const t = { p: 0, n: 0, g: 0, u: 0 }; for (const r of list) t[r.tn?.[name] || 'u']++;
      const top = [...list].sort((a, b) => b.o.length - a.o.length)[0];
      return { id, name, n: list.length, prev: prev.length, pol: list.filter((r) => !r.lo).length, t, top, days: wk.map((d) => list.filter((r) => r.day === d).length) };
    });
    const topLeader = [...leaders].sort((a, b) => b.n - a.n)[0];
    // Names rising and falling (people and parties).
    const count = (list, key) => { const m = new Map(); for (const r of list) for (const v of new Set(r[key] || [])) m.set(v, (m.get(v) || 0) + 1); return m; };
    const moves = [['e', 'person'], ['p', 'party']].flatMap(([key, kind]) => { const a = count(pol, key), b = count(polPrev, key);
      return [...new Set([...a.keys(), ...b.keys()])].map((v) => ({ v, kind, n: a.get(v) || 0, b: b.get(v) || 0, d: (a.get(v) || 0) - (b.get(v) || 0) })); }).filter((x) => x.n + x.b >= 6);
    const risers = !havePrev ? [] : [...moves].sort((a, b) => b.d - a.d).filter((x) => x.d > 0).slice(0, 6);
    const fallers = !havePrev ? [] : [...moves].sort((a, b) => a.d - b.d).filter((x) => x.d < 0).slice(0, 4);
    // Railways and Vaishnaw's other ministries.
    const pf = { railways: [], it: [], ib: [] }; for (const r of all) for (const p of recPortfolios(r)) pf[p]?.push(r);
    const issues = {}; for (const r of pf.railways) { const k = railIssue(r); issues[k] = (issues[k] || 0) + 1; }
    const issueRows = Object.entries(issues).sort((a, b) => b[1] - a[1]);
    // States.
    const sStats = stateStats(pol, havePrev ? polPrev : null);
    const stateRank = Object.entries(sStats).filter(([n]) => TILES.some(([t]) => t === n)).sort((a, b) => b[1].n - a[1].n);
    const stateRise = havePrev ? [...stateRank].filter(([, s]) => s.n >= 10).sort((a, b) => (b[1].n - b[1].prev) - (a[1].n - a[1].prev))[0] : null;
    const topStories = [...pol].sort((a, b) => b.o.length - a.o.length || String(b.d).localeCompare(String(a.d))).slice(0, 8);
    const tone = sentTally(pol.filter((r) => r.a)), rated = tone.p + tone.n + tone.g; // overall tone only where the AI read the story

    // In brief: plain sentences worked out from the numbers above.
    const brief = [
      `Live Wire tracked ${fmtN(pol.length)} political stories${partial ? ' so far' : ''}${chg(pol.length, polPrev.length) === null ? '' : `, ${Math.abs(chg(pol.length, polPrev.length))}% ${pol.length >= polPrev.length ? 'more' : 'fewer'} than the week before`}.`,
      topLeader?.n ? `${topLeader.name} was the most covered of the five leaders, in ${fmtN(topLeader.n)} stories${havePrev && topLeader.prev ? ` (${signed(topLeader.n - topLeader.prev)} on last week)` : ''}.` : null,
      topStories[0] ? [`Most widely carried: `, storyLink(topStories[0]), ` (${topStories[0].o.length} outlets).`] : null,
      risers[0] ? `Fastest-rising name: ${risers[0].v}, from ${risers[0].b} to ${risers[0].n} stories.` : null,
      pf.railways.length ? `Railways featured in ${fmtN(pf.railways.length)} stories${issueRows[0] ? `, most often on ${issueRows[0][0].toLowerCase()}` : ''}.` : null,
      stateRank[0] ? `Most covered state: ${stateRank[0][0]} (${fmtN(stateRank[0][1].n)})${stateRise && stateRise[1].n > stateRise[1].prev ? `; biggest rise: ${stateRise[0]} (${signed(stateRise[1].n - stateRise[1].prev)})` : ''}.` : null,
    ].filter(Boolean);

    const openLeader = (id) => { state.view = 'leaders'; state.leader = id; state.portfolio = ''; state.filters = { from: wk[0], to: wk[6] }; render(); window.scrollTo({ top: 0 }); };
    const leaderCard = (L) => { const r = L.t.p + L.t.n + L.t.g; const dm = Math.max(1, ...L.days);
      return h('button', { type: 'button', class: 'wk-leader', onclick: () => openLeader(L.id), title: `Open ${L.name}'s stories for this week` },
        h('div', { class: 'wk-lname' }, L.name),
        h('div', { class: 'wk-lnum' }, fmtN(L.n), h('span', { class: `wk-chg ${L.n >= L.prev ? 'up' : 'down'}` }, havePrev && L.prev ? `${L.n >= L.prev ? '▲' : '▼'}${Math.abs(Math.round(((L.n - L.prev) / L.prev) * 100))}%` : '')),
        h('div', { class: 'mi-sub' }, `stories · ${fmtN(L.pol)} political`),
        h('div', { class: 'spark' }, ...L.days.map((v) => h('i', { style: `height:${Math.max(2, (v / dm) * 26)}px` }))),
        r ? toneBar(L.t, L.n) : h('div', { class: 'mi-sub' }, 'Tone not rated yet'),
        L.top ? h('div', { class: 'wk-ltop' }, L.top.h.length > 90 ? `${L.top.h.slice(0, 88)}…` : L.top.h) : null); };

    box.replaceChildren(analyticsSwitch(), h('div', { class: 'mi wk' },
      h('div', { class: 'mi-bar-top' },
        h('label', { class: 'mi-pick' }, h('span', {}, 'Week'), h('select', { onchange: (e) => { W.start = e.target.value; VIEW_LOADERS.weekly(); } },
          ...avail.map((w) => h('option', { value: w[0], selected: w[0] === wk[0] ? '' : null }, `${shortDate(w[0])} – ${shortDate(w[6])}${w.includes(today) ? ' (this week so far)' : ''}`)))),
        h('div', { class: 'mi-actions' }, h('button', { type: 'button', class: 'mi-theme', title: 'Save as PDF (choose "Save as PDF" in the print dialog)', onclick: () => { document.body.classList.add('mi-printing'); window.print(); } }, 'Download PDF'))),
      h('header', { class: 'wk-head' }, h('div', { class: 'wk-kicker' }, 'Live Wire · Weekly report'), h('h2', {}, range),
        h('p', { class: 'mi-note' }, `${partial ? `Week in progress: ${daysIn.length} of 7 days. ` : ''}Political stories unless a section says otherwise. Generated ${new Intl.DateTimeFormat('en-IN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }).format(new Date())} IST.`)),
      panel('In brief', null, h('ul', { class: 'wk-brief' }, ...brief.map((b) => h('li', {}, ...[].concat(b))))),
      h('div', { class: 'mi-kpis' },
        kpi('Political stories', fmtN(pol.length), chgText(pol.length, polPrev.length)),
        kpi('Outlet reports', fmtN(pol.reduce((a, r) => a + r.o.length, 0)), `${pol.length ? (pol.reduce((a, r) => a + r.o.length, 0) / pol.length).toFixed(1) : 0} outlets per story`),
        kpi('Overall tone', rated ? signed(Math.round(netOf(tone) * 100)) : '—', rated ? `${pct(tone.p, rated)}% positive · ${pct(tone.g, rated)}% negative · ${fmtN(rated)} rated` : 'No stories rated', rated ? toneBar(tone, rated) : null),
        kpi('Read by the AI', `${pct(pol.filter((r) => r.a).length, pol.length)}%`, 'the rest are headline only')),
      panel('The five leaders', 'Every story naming each leader, political or not; Vaishnaw also counts stories about his ministries. Bar: tone of the coverage towards them, where the AI rated it. Tap a leader to open their stories.',
        h('div', { class: 'wk-leaders' }, ...leaders.map(leaderCard)), legendEl([...MI_TONE.map(([, l, c]) => [l, c]), ['Not rated', 'var(--mi-track-2)']])),
      h('div', { class: 'mi-cols2' },
        panel('Day by day', 'Dark: political stories. Light: other stories on the five leaders.', weekChart(wk.map((d) => ({ date: d, pol: pol.filter((r) => r.day === d).length, lo: all.filter((r) => r.lo && r.day === d).length })), Math.round(width / 2) - 40)),
        panel('Rising and falling names', havePrev ? 'People and parties in stories the AI read, this week against the week before.' : 'Needs a full week before to compare.',
          risers.length || fallers.length ? hbars([...risers, ...fallers].map((x) => [x.v, x.d, `${x.b}→${x.n}`]), { fmt: (v) => signed(v), color: (v) => (v > 0 ? '#2f9e5b' : '#c9ced5') }) : h('p', { class: 'meta' }, 'No clear movers this week.'))),
      h('div', { class: 'mi-cols2' },
        panel("Railways and Vaishnaw's ministries", 'Stories about each ministry, named or not; railway stories sorted by issue.',
          hbars([['Railways', pf.railways.length], ['Electronics & IT', pf.it.length], ['I&B', pf.ib.length]]),
          issueRows.length ? h('div', { class: 'wk-sub' }, h('h4', {}, 'Railway issues'), hbars(issueRows, { color: '#5b8fd1' })) : null),
        panel('States', 'Political stories by state. Tap the map for the State map tab.',
          h('div', { class: 'wk-map', onclick: () => { state.analytics = 'map'; (state.mapv ||= { range: 7, measure: 'stories', about: 'all', pick: null }); VIEW_LOADERS.trends(); } },
            tileMap(sStats, { measure: 'stories', width: Math.min(420, Math.round(width / 2) - 40), compact: true })),
          hbars(stateRank.slice(0, 6).map(([n, s]) => [n, s.n, havePrev && s.prev ? `${s.n >= s.prev ? '▲' : '▼'}${Math.abs(Math.round(((s.n - s.prev) / s.prev) * 100))}%` : ''])))),
      panel('Top stories of the week', 'Political stories carried by the most outlets.',
        h('ol', { class: 'wk-top' }, ...topStories.map((r) => h('li', {}, storyLink(r), h('div', { class: 'mi-sub' }, `${shortDate(r.day)} · ${r.o.length} outlets${r.s && r.s !== 'u' ? ` · ${MI_TONE.find(([k]) => k === r.s)?.[1] || ''}` : ''}`))))),
      h('p', { class: 'mi-note' }, 'How this is made: from Live Wire\'s own story records. Leaders are matched by name in English and Indian languages; railway issues by keywords in the headline. Tone comes from the AI where it read the story.')));
  };

  const analyticsSwitch = () => h('div', { class: 'seg mi-switch', role: 'group', 'aria-label': 'Analytics view' },
    ...[['media', 'Media Intelligence'], ['map', 'State map'], ['weekly', 'Weekly report'], ['tables', 'Coverage tables']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String((state.analytics || 'media') === k), onclick: () => { state.analytics = k; VIEW_LOADERS.trends(); } }, l)));
  VIEW_LOADERS.trends = async () => {
    if ((state.analytics || 'media') === 'media') return VIEW_LOADERS.media();
    if (state.analytics === 'map') return VIEW_LOADERS.map();
    if (state.analytics === 'weekly') return VIEW_LOADERS.weekly();
    await loadTables();
    const box = document.getElementById('view');
    if (box && !box.querySelector('.mi-switch')) box.prepend(analyticsSwitch());
  };
  const loadTables = async () => {
    const box = document.getElementById('view'); if (!box) return;
    box.replaceChildren(h('p', { class: 'empty' }, 'Loading…'));
    let all;
    try { const r = await fetch(`trends.json?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error(); all = (await r.json()).days || []; }
    catch { box.replaceChildren(h('p', { class: 'empty' }, 'Analytics are published on the live site.')); return; }
    const range = state.trendRange || 30;
    const cut = istDate(new Date(Date.now() - (range - 1) * 86400_000)), prevCut = istDate(new Date(Date.now() - (2 * range - 1) * 86400_000));
    const days = all.filter((d) => d.date >= cut), prev = all.filter((d) => d.date >= prevCut && d.date < cut);
    const sum = (list, f) => list.reduce((a, d) => a + f(d), 0);
    const totals = (list, key) => { const m = {}; for (const d of list) for (const [k, v] of Object.entries(d[key] || {})) m[k] = (m[k] || 0) + v; return m; };
    const width = Math.max(300, Math.min(1240, box.clientWidth || 700));
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Range' }, ...[7, 30, 90].map((n) => h('button', { type: 'button', 'aria-pressed': String(range === n), onclick: () => { state.trendRange = n; VIEW_LOADERS.trends(); } }, `${n} days`)));
    if (!days.length) { box.replaceChildren(h('div', { class: 'trend-head' }, h('h2', {}, 'Coverage trends'), seg), h('p', { class: 'empty' }, 'No data for this period yet.')); return; }
    const rated = sum(days, (d) => (d.stance.favourable || 0) + (d.stance.unfavourable || 0) + (d.stance.neutral || 0));
    const pctOf = (n, d) => (d ? Math.round((n / d) * 100) : 0);
    const fav = sum(days, (d) => d.stance.favourable || 0), unf = sum(days, (d) => d.stance.unfavourable || 0);
    const pRated = sum(prev, (d) => (d.stance.favourable || 0) + (d.stance.unfavourable || 0) + (d.stance.neutral || 0));
    const delta = (now, before) => (before === null ? '' : now === before ? ' · no change' : ` · ${now > before ? '+' : '−'}${Math.abs(now - before)} pts vs previous ${range} days`);
    const prevFav = pRated ? pctOf(sum(prev, (d) => d.stance.favourable || 0), pRated) : null, prevUnf = pRated ? pctOf(sum(prev, (d) => d.stance.unfavourable || 0), pRated) : null;
    const partyTotals = totals(days, 'parties');
    const parties = Object.entries(partyTotals).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p]) => p);
    const people = totals(days, 'people'), peoplePrev = totals(prev, 'people');
    const ministries = totals(days, 'ministries');
    // Rows open the News view filtered to that person/ministry over the same period.
    const goRow = (key, name, cells) => h('tr', { class: 'lnk', tabindex: '0', title: `See the news on ${name}`,
      onclick: () => { state.filters.from = cut; delete state.filters.to; setExplore(key, name); },
      onkeydown: (e) => { if (e.key === 'Enter') e.currentTarget.click(); } }, ...cells.map((c) => h('td', {}, String(c))), h('td', { class: 'go' }, 'View stories ›'));
    const tile = (label, value, sub) => h('div', { class: 'tile' }, h('div', { class: 'tl' }, label), h('div', { class: 'tv' }, value), sub ? h('div', { class: 'ts' }, sub) : null);
    box.replaceChildren(h('section', { class: 'trends' },
      h('div', { class: 'trend-head' }, h('h2', {}, 'Coverage trends'), seg),
      days.length < range ? h('p', { class: 'meta' }, `History so far: ${days.length} day${days.length > 1 ? 's' : ''} (the archive builds up to 90 days).`) : null,
      h('div', { class: 'tiles' },
        tile('Stories', String(sum(days, (d) => d.stories)), `${shortDate(days[0].date)} – ${shortDate(days[days.length - 1].date)}`),
        tile('Favourable to Govt', `${pctOf(fav, rated)}%`, `${fav} of ${rated} rated${delta(pctOf(fav, rated), prevFav)}`),
        tile('Unfavourable to Govt', `${pctOf(unf, rated)}%`, `${unf} of ${rated} rated${delta(pctOf(unf, rated), prevUnf)}`)),
      h('h3', {}, 'Coverage of the Union Government, per day'),
      legendEl([['Favourable', DIV.favourable], ['Unfavourable', DIV.unfavourable]]),
      stanceChart(days, width),
      dataTable(['Date', 'Favourable', 'Neutral', 'Unfavourable', 'Stories'], days.map((d) => [shortDate(d.date), d.stance.favourable || 0, d.stance.neutral || 0, d.stance.unfavourable || 0, d.stories])),
      parties.length ? [h('h3', {}, 'Stories mentioning each party, per day'), legendEl(parties.map((p, k) => [p, SERIES[k]])), partyChart(days, parties, width),
        dataTable(['Date', ...parties], days.map((d) => [shortDate(d.date), ...parties.map((p) => d.parties[p] || 0)]))] : null,
      h('div', { class: 'cols2' },
        h('div', {}, h('h3', {}, 'Most-mentioned people'), h('table', { class: 'rank' }, h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Stories'), prev.length ? h('th', {}, `Prev. ${range}d`) : null, h('th', {}, ''))),
          h('tbody', {}, ...Object.entries(people).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, v]) => goRow('person', n, [n, v, ...(prev.length ? [peoplePrev[n] || 0] : [])]))))),
        h('div', {}, h('h3', {}, 'Ministries in the news'), Object.keys(ministries).length ? h('table', { class: 'rank' }, h('thead', {}, h('tr', {}, h('th', {}, 'Ministry'), h('th', {}, 'Stories'), h('th', {}, ''))),
          h('tbody', {}, ...Object.entries(ministries).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, v]) => goRow('ministry', n, [n, v])))) : h('p', { class: 'meta' }, 'Ministry tags start from 5 Dec 2026.'))),
    ));
  };

  // ── Regional-language pulse: what each language's press is leading with on a given day ──
  const LANG_ORDER = ['hi', 'ta', 'bn', 'ml', 'te', 'kn', 'mr', 'gu', 'pa', 'or', 'ur', 'en'];
  const storyWeight = (f) => 1 + (f.related_sources?.length || 0) * 1.5 + (f.urgency === 'breaking' ? 4 : f.urgency === 'developing' ? 2 : 0);
  VIEW_LOADERS.regional = async () => {
    const box = document.getElementById('view'); if (!box) return;
    const today = istDate(new Date());
    const day = state.regionalDay || today;
    box.replaceChildren(h('p', { class: 'empty' }, 'Loading…'));
    let flashes;
    try { flashes = (await api(`/api/flashes?${new URLSearchParams({ from: day, to: day, limit: 500 })}`)).flashes; } catch (e) { box.replaceChildren(h('p', { class: 'empty error' }, `Could not load (${e.message}).`)); return; }
    const byLang = new Map();
    for (const f of flashes) { const l = f.original_language || 'en'; if (!byLang.has(l)) byLang.set(l, []); byLang.get(l).push(f); }
    const langs = [...byLang.keys()].sort((a, b) => (LANG_ORDER.indexOf(a) + 99) % 99 - (LANG_ORDER.indexOf(b) + 99) % 99);
    const regionalOnly = flashes.filter((f) => f.source_languages?.length && !f.source_languages.includes('en')).sort((a, b) => storyWeight(b) - storyWeight(a));
    const item = (f) => h('li', {}, ext(f.source?.url, f.headline_en), h('div', { class: 'meta' }, h('span', {}, f.source?.name + (f.related_sources?.length ? ` +${f.related_sources.length}` : '')), f.published_at ? h('span', {}, hm(f.published_at)) : null,
      f.govt_stance === 'favourable' || f.govt_stance === 'unfavourable' ? h('span', { class: `stance s-${f.govt_stance}` }, f.govt_stance === 'favourable' ? 'Govt +' : 'Govt −') : null));
    box.replaceChildren(h('section', { class: 'regional' },
      h('div', { class: 'trend-head' }, h('h2', {}, 'Regional-language pulse'),
        h('label', { class: 'date' }, h('input', { type: 'date', value: day, max: today, min: istDate(new Date(Date.now() - (KEEP_DAYS - 1) * 86400_000)), 'aria-label': 'Day', onchange: (e) => { state.regionalDay = e.target.value || today; VIEW_LOADERS.regional(); } }))),
      h('p', { class: 'meta' }, `${flashes.length} stories · ${langs.map((l) => `${LANG_LABEL[l] || l} ${byLang.get(l).length}`).join(' · ')}`),
      regionalOnly.length ? [h('h3', {}, 'Only in the regional-language press'), h('p', { class: 'meta' }, 'Stories no English outlet in our sources carried (from 5 Dec 2026).'), h('ol', { class: 'rlist' }, ...regionalOnly.slice(0, 8).map(item))] : null,
      h('div', { class: 'langs' }, ...langs.map((l) => h('div', { class: 'lang' }, h('h3', {}, `${LANG_LABEL[l] || l} press`, h('span', { class: 'cnt' }, ` ${byLang.get(l).length}`)),
        h('ol', { class: 'rlist' }, ...byLang.get(l).sort((a, b) => storyWeight(b) - storyWeight(a)).slice(0, 6).map(item))))),
    ));
  };

  // ── Social: official party posts (X), rendered with X's official embed ──
  let xScript = null;
  function loadXWidgets(container) {
    const go = () => { try { window.twttr?.widgets?.load(container); } catch { /* embeds stay as links */ } };
    if (window.twttr?.widgets) return go();
    if (!xScript) {
      xScript = document.createElement('script');
      xScript.src = 'https://platform.twitter.com/widgets.js';
      xScript.async = true;
      document.head.append(xScript);
    }
    xScript.addEventListener('load', go, { once: true });
  }
  async function loadSocial() {
    const box = document.getElementById('social');
    if (!box) return;
    let data;
    try { data = await api('/api/social'); } catch (e) { box.replaceChildren(h('p', { class: 'empty error' }, `Could not load social posts (${e.message}).`)); return; }
    const accounts = data.accounts || [];
    const byHandle = Object.fromEntries(accounts.map((a) => [a.handle.toLowerCase(), a]));
    const posts = (data.posts || []).filter((p) => !state.socialHandle || (p.handle || '').toLowerCase() === state.socialHandle.toLowerCase());
    const chips = h('div', { class: 'seg accounts', role: 'group', 'aria-label': 'Accounts' },
      h('button', { type: 'button', 'aria-pressed': String(!state.socialHandle), onclick: () => { state.socialHandle = ''; writeUrl(); loadSocial(); } }, 'All accounts'),
      ...accounts.map((a) => h('button', { type: 'button', 'aria-pressed': String(state.socialHandle.toLowerCase() === a.handle.toLowerCase()),
        onclick: () => { state.socialHandle = a.handle; writeUrl(); loadSocial(); } }, `@${a.handle}`)));
    const note = h('div', { class: 'view-head' },
      h('div', {}, h('h2', {}, 'Party posts on X'), h('p', { class: 'meta' }, 'Official posts from party accounts. These are party statements, not verified news.')),
      (data.posts || []).some((p) => p.handle) || !(data.posts || []).length ? chips : null);
    if (!posts.length) {
      box.replaceChildren(note, h('p', { class: 'empty' }, 'No posts yet. They appear here once the Meltwater connection is active.'),
        h('ul', { class: 'reports' }, ...accounts.map((a) => h('li', {}, ext(`https://x.com/${a.handle}`, `@${a.handle}`), h('small', {}, `${a.name} · ${a.party}`)))));
      return;
    }
    const out = [];
    let lastDay = null;
    for (const p of posts) {
      const d = dayLabel(p.posted_at);
      if (d !== lastDay) { out.push(h('h3', { class: 'day' }, d)); lastDay = d; }
      const a = byHandle[(p.handle || '').toLowerCase()];
      out.push(h('article', { class: 'post' },
        h('p', { class: 'meta' }, h('span', { class: 'urg' }, a ? a.name : 'Official party post'), p.handle ? h('span', {}, `@${p.handle}`) : null,
          h('span', {}, p.posted_at ? `${hm(p.posted_at)} · ${ago(p.posted_at)}` : 'time unknown')),
        h('blockquote', { class: 'twitter-tweet', 'data-dnt': 'true', 'data-conversation': 'none' }, ext(p.url, 'View this post on X'))));
    }
    box.replaceChildren(note, h('div', { class: 'posts' }, ...out));
    loadXWidgets(box);
  }

  // ── Detail ──
  async function renderDetail(key) {
    app.replaceChildren(h('div', { class: 'page' }, header(), stateLine(), h('main', { id: 'detail' }, h('p', { class: 'empty' }, 'Loading…')), footer()));
    const box = document.getElementById('detail');
    const back = h('p', { class: 'back' }, h('a', { href: '/' }, '← Live'));
    try {
      const d = await api(`/api/flashes/${encodeURIComponent(key)}`);
      const revs = h('ol', { class: 'revs' }, ...d.revisions.map((r) => h('li', {},
        h('span', {}, `Revision ${r.revision} · ${r.reason.replace(/_/g, ' ')}`),
        h('small', {}, `${fmt(r.created_at)} · ${r.actor}${r.model ? ` · ${r.model}` : ''}`))));
      if (d.flash.status === 'retracted') {
        box.replaceChildren(back, h('p', { class: 'empty' }, 'This flash was retracted by an editor.'), h('h3', { class: 'day' }, 'History'), revs);
        return;
      }
      const f = d.flash;
      document.title = `${f.headline_en} — Live Wire`;
      box.replaceChildren(back, flashItem(f, { detail: true }),
        h('h3', { class: 'day' }, 'Reports'),
        h('ul', { class: 'reports' }, ...[{ ...f.source, headline: f.original_headline, published_at: f.published_at, independent_group: 'primary' }, ...f.related_sources].map((s) =>
          h('li', {}, ext(s.url, s.headline), h('small', {}, `${s.name} · ${fmt(s.published_at)} · independence group: ${s.independent_group}`)))),
        h('h3', { class: 'day' }, 'History'), revs);
    } catch (e) {
      box.replaceChildren(back, h('p', { class: 'empty error' }, `Could not load this flash (${e.message}).`));
    }
  }

  // Coverage box (as shown in Fore See): main feeds, district and State feeds (media/local-status.json), Fore See's web search.
  function coverage(src, local) {
    const item = (k, big, sub, note) => h('li', {}, h('span', { class: 'cov-k' }, k), h('b', {}, big), h('span', { class: 'cov-s' }, sub), h('small', {}, note));
    const n = (x) => x.toLocaleString('en-IN'), lf = Array.isArray(local?.feeds) ? local.feeds : [];
    const natOk = src.sources.filter((s) => s.enabled && s.health === 'ok').length, lfRun = lf.filter((f) => f.health === 'ok' || f.health === 'quiet').length;
    return [h('h3', { class: 'day' }, 'Coverage'),
      h('ul', { class: 'cov' },
        item('National & Regional', `${n(src.sources.length)} feeds`, `${n(natOk)} working now`, 'The main Live Wire news feed'),
        lf.length ? item('District & State', `${n(lf.length)} feeds`, `${n(lfRun)} running now`, 'New local feeds for grievances and protests; kept off the front page') : null,
        item('Fore See web search', '12 States/UTs', 'checked separately in every scan', 'Every State and UT gets its turn twice a day'))];
  }
  // ── Sources & status (linked from footer only) ──
  async function renderSources() {
    app.replaceChildren(h('div', { class: `shell${SIDE.collapsed ? ' rail' : ''}` }, sidebar(), h('div', { class: 'page' }, header(), stateLine(), h('main', { id: 'src' }, h('p', { class: 'empty' }, 'Loading…')), footer())));
    const box = document.getElementById('src');
    try {
      const localStatus = () => fetch(`media/local-status.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const [src, st, local] = await Promise.all([api('/api/sources'), api('/api/status'), localStatus()]);
      applyStatus(st);
      box.replaceChildren(h('div', { class: 'view-head' },
          h('div', {}, h('h2', {}, 'Sources & status'), h('p', { class: 'meta' }, `${src.sources.filter((x) => x.enabled).length} active feeds · ${st.feeds.healthy} healthy`)),
          h('a', { class: 'back', href: '/' }, '← Back to news')),
        ...coverage(src, local),
        h('h3', { class: 'day' }, 'Status'),
        h('dl', { class: 'facts' },
          h('div', { class: 'row' }, h('dt', {}, 'Update service'), h('dd', {}, st.worker_ok ? 'Running' : 'Not reporting')),
          h('div', { class: 'row' }, h('dt', {}, 'Last feed update'), h('dd', {}, st.ingest?.last_successful_poll_at ? `${fmt(st.ingest.last_successful_poll_at)} (${ago(st.ingest.last_successful_poll_at)})` : 'none yet')),
          h('div', { class: 'row' }, h('dt', {}, 'Healthy feeds'), h('dd', {}, `${st.feeds.healthy} of ${st.feeds.enabled}`)),
          h('div', { class: 'row' }, h('dt', {}, 'Data'), h('dd', {}, st.stale ? 'Stale' : 'Fresh'))),
        h('h3', { class: 'day' }, 'Sources'),
        (() => { const k = (s) => !s.enabled ? 'off' : s.health === 'ok' ? 'ok' : 'warn', c = { ok: 0, warn: 0, off: 0 }; src.sources.forEach((s) => c[k(s)]++);
          return h('p', { class: 'src-sum' }, h('span', {}, h('i', { class: 'sig ok', 'aria-hidden': 'true' }), h('b', {}, String(c.ok)), ' live'),
            h('span', {}, h('i', { class: 'sig warn', 'aria-hidden': 'true' }), h('b', {}, String(c.warn)), ' retrying'),
            h('span', {}, h('i', { class: 'sig off', 'aria-hidden': 'true' }), h('b', {}, String(c.off)), ' switched off')); })(),
        h('ul', { class: 'reports src-list' }, ...[...src.sources].sort((a, b) => (!a.enabled) - (!b.enabled) || (a.enabled && a.health !== 'ok') - (b.enabled && b.health !== 'ok')).map((s, n) => h('li', {},
          h('i', { class: `sig ${!s.enabled ? 'off' : s.health === 'ok' ? 'ok' : 'warn'}`, style: `--d:${((n * 0.37) % 2.4).toFixed(2)}s`, title: !s.enabled ? 'Switched off' : s.health === 'ok' ? 'Working' : 'Retrying', 'aria-label': !s.enabled ? 'Switched off' : s.health === 'ok' ? 'Working' : 'Retrying' }),
          ext(s.url, s.name),
          h('small', {}, `${LANG_LABEL[s.language] || s.language} · ${s.tier} tier · ${s.enabled ? s.health : 'disabled'}${s.last_success_at ? ` · updated ${ago(s.last_success_at)}` : ''}`)))),
        h('p', { class: 'note' }, 'Tier is an editorial classification, not a fact check. Outlets with the same owner count as one source for verification.'));
    } catch (e) {
      box.replaceChildren(h('p', { class: 'empty error' }, `Could not load sources (${e.message}).`));
    }
  }

  // ── Realtime: SSE, polling fallback ──
  let pollTimer = null, refreshTimer = null, sseFailures = 0;
  const scheduleRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { if (document.getElementById('list')) refreshTop(); else if (document.getElementById('social')) loadSocial(); }, 1200); };
  function startPolling() {
    if (pollTimer) return;
    setMode('polling');
    const tick = async () => { try { applyStatus(await api('/api/status')); scheduleRefresh(); if (state.mode === 'offline') setMode('polling'); } catch { setMode('offline'); } };
    tick();
    pollTimer = setInterval(tick, 60_000);
  }
  function connect() {
    if (!('EventSource' in window)) return startPolling();
    const es = new EventSource('/api/stream');
    es.addEventListener('open', () => { sseFailures = 0; setMode('stream'); if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } });
    es.addEventListener('status', (e) => { try { applyStatus(JSON.parse(e.data)); } catch { /* ignore */ } });
    es.addEventListener('flash', scheduleRefresh);
    es.addEventListener('error', () => { if (++sseFailures >= 3) { es.close(); startPolling(); setTimeout(() => { sseFailures = 0; connect(); }, 5 * 60_000); } });
  }

  readUrl();
  const m = location.pathname.match(/^\/flash\/(.+)$/);
  if (m) renderDetail(decodeURIComponent(m[1]));
  else if (location.pathname === '/sources') renderSources();
  else render();
  api('/api/status').then(applyStatus).catch(() => {});
  connect();
  setInterval(renderStatus, 30_000);
  // Social view: re-read posts every 5 minutes (the worker refreshes them on the same cadence).
  setInterval(() => { if (document.getElementById('social')) loadSocial(); }, 5 * 60_000);
  setInterval(() => { if (document.getElementById('list') && window.scrollY < 300 && !document.querySelector('details[open]')) renderList(); }, 60_000);
})();
