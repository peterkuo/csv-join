'use strict';

const el = id => document.getElementById(id);
const LANG_KEY = 'csv-join.language';
const PREFS_KEY = 'csv-join.prefs';
const PREVIEW_STEP = 200;

const language = el('language');
const dialog = document.querySelector('dialog');
const toast = el('toast');
let toastTimer = 0;

function showToast(message, durationMs = 2000) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = String(message ?? '');
  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, durationMs);
}

const DEFAULT_PREFS = {
  mode: 'left',
  diffFilter: 'all',
  ignoreCase: true,
  trim: true,
  matchRule: 'all',
  includeStatus: false,
  leftHeader: true,
  rightHeader: true,
  leftDelim: 'auto',
  rightDelim: 'auto'
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULT_PREFS };
    return {
      mode: ['left', 'inner', 'right', 'diff'].includes(parsed.mode) ? parsed.mode : 'left',
      diffFilter: ['all', 'left', 'right'].includes(parsed.diffFilter) ? parsed.diffFilter : 'all',
      ignoreCase: typeof parsed.ignoreCase === 'boolean' ? parsed.ignoreCase : true,
      trim: typeof parsed.trim === 'boolean' ? parsed.trim : true,
      matchRule: parsed.matchRule === 'first' ? 'first' : 'all',
      includeStatus: typeof parsed.includeStatus === 'boolean' ? parsed.includeStatus : false,
      leftHeader: typeof parsed.leftHeader === 'boolean' ? parsed.leftHeader : true,
      rightHeader: typeof parsed.rightHeader === 'boolean' ? parsed.rightHeader : true,
      leftDelim: ['auto', ',', '\t', ';'].includes(parsed.leftDelim) ? parsed.leftDelim : 'auto',
      rightDelim: ['auto', ',', '\t', ';'].includes(parsed.rightDelim) ? parsed.rightDelim : 'auto'
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}
const prefs = loadPrefs();

const state = {
  leftName: '',
  rightName: '',
  leftEnc: '',
  rightEnc: '',
  leftTable: { headers: [], rows: [], colCount: 0, rowCount: 0 },
  rightTable: { headers: [], rows: [], colCount: 0, rowCount: 0 },
  leftDelimDetected: ',',
  rightDelimDetected: ',',
  leftKeyIdx: 0,
  rightKeyIdx: 0,
  leftCollapsed: false,
  rightCollapsed: false,
  hiddenColIds: new Set(),
  searchQuery: '',
  showLimit: PREVIEW_STEP,
  joined: { columns: [], rows: [], rowMeta: [], stats: null },
  filteredIndices: [],
  undoSnapshot: null,
  lastHeaderSig: ''
};

// Keep version.js strictly 'v001', show 'v001 · Beta' in header UI.
el('version').textContent = RELEASE + ' · Beta';

language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) {
  language.add(new Option(text.name, code));
}

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function tr(key, vars = null) {
  const code = currentLang();
  const dict = messages[code] || messages.en;
  let s = dict[key] ?? messages.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', String(v));
  }
  return s;
}

// Guard used by site.js so an installed app never reloads over active tables.
function hasUserData() {
  return Boolean(el('leftInput').value.trim() || el('rightInput').value.trim());
}

function translate() {
  const code = currentLang();
  const t = messages[code] || messages.en;
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = t.appTitle || messages.en.appTitle;
  language.options[0].textContent = t.auto;
  language.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', t[id]);
  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    node.textContent = t[key] ?? messages.en[key] ?? node.textContent;
  }
  el('leftInput').placeholder = tr('pastePlaceholder');
  el('rightInput').placeholder = tr('pastePlaceholder');
  el('searchInput').placeholder = tr('searchPlaceholder');
  el('leftToggle').textContent = tr(state.leftCollapsed ? 'expand' : 'collapse');
  el('rightToggle').textContent = tr(state.rightCollapsed ? 'expand' : 'collapse');
  updateModeTitles();

  const fb = el('feedback');
  if (fb) {
    const ver = typeof RELEASE === 'string' ? RELEASE : '';
    const params = new URLSearchParams({ app: 'csv-join', v: ver, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }
  renderTableMeta();
  renderEncBadges();
  recomputeJoin(false);
}

function updateModeTitles() {
  el('modeLeft').title = tr('modeLeftTip');
  el('modeInner').title = tr('modeInnerTip');
  el('modeRight').title = tr('modeRightTip');
  el('modeDiff').title = tr('modeDiffTip');
}

function syncPrefsToUi() {
  el('optIgnoreCase').checked = prefs.ignoreCase;
  el('optTrim').checked = prefs.trim;
  el('optStatus').checked = prefs.includeStatus;
  el('optRule').value = prefs.matchRule;
  el('leftHeader').checked = prefs.leftHeader;
  el('rightHeader').checked = prefs.rightHeader;
  el('leftDelim').value = prefs.leftDelim;
  el('rightDelim').value = prefs.rightDelim;

  for (const btn of document.querySelectorAll('.mode-btn')) {
    const active = btn.dataset.mode === prefs.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  el('diffPills').hidden = prefs.mode !== 'diff';
  for (const btn of document.querySelectorAll('.pill-btn')) {
    const active = btn.dataset.diff === prefs.diffFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function renderEncBadges() {
  const showEnc = (node, enc) => {
    if (enc) {
      node.textContent = tr('encodingNote', { enc });
      node.hidden = false;
    } else {
      node.hidden = true;
    }
  };
  showEnc(el('leftEnc'), state.leftEnc);
  showEnc(el('rightEnc'), state.rightEnc);
}

function renderTableMeta() {
  const fmt = (tbl, delim, name) => {
    if (!tbl.colCount) return tr('emptyTable');
    const summary = tr('rowColSummary', { rows: tbl.rowCount.toLocaleString(), cols: tbl.colCount });
    const dLabel = CsvJoinCore.delimiterLabel(delim);
    return name ? `${name} · ${summary} · ${dLabel}` : `${summary} · ${dLabel}`;
  };
  el('leftMeta').textContent = fmt(state.leftTable, state.leftDelimDetected, state.leftName);
  el('rightMeta').textContent = fmt(state.rightTable, state.rightDelimDetected, state.rightName);
}

function fillKeySelect(selectEl, headers, selectedIdx) {
  selectEl.innerHTML = '';
  if (!headers.length) {
    const opt = new Option('—', '0');
    selectEl.add(opt);
    selectEl.disabled = true;
    return 0;
  }
  selectEl.disabled = false;
  headers.forEach((h, idx) => selectEl.add(new Option(h, String(idx))));
  const clamped = Math.max(0, Math.min(selectedIdx, headers.length - 1));
  selectEl.value = String(clamped);
  return clamped;
}

function parseInputs(autoGuessKeys = false) {
  const leftText = el('leftInput').value;
  const rightText = el('rightInput').value;

  const pLeft = CsvJoinCore.parseDelimited(leftText, prefs.leftDelim);
  const pRight = CsvJoinCore.parseDelimited(rightText, prefs.rightDelim);

  const prevLeftHeaders = state.leftTable.headers;
  const prevRightHeaders = state.rightTable.headers;

  state.leftDelimDetected = pLeft.delimiter;
  state.rightDelimDetected = pRight.delimiter;
  state.leftTable = CsvJoinCore.tableFromParsed(pLeft.rows, prefs.leftHeader);
  state.rightTable = CsvJoinCore.tableFromParsed(pRight.rows, prefs.rightHeader);

  const headersChanged =
    prevLeftHeaders.join('\0') !== state.leftTable.headers.join('\0') ||
    prevRightHeaders.join('\0') !== state.rightTable.headers.join('\0');

  if (autoGuessKeys || headersChanged) {
    const guess = CsvJoinCore.guessKeyPair(state.leftTable.headers, state.rightTable.headers);
    if (autoGuessKeys || !prevLeftHeaders.length || !prevRightHeaders.length) {
      state.leftKeyIdx = guess.leftKeyIdx;
      state.rightKeyIdx = guess.rightKeyIdx;
    } else {
      // Try preserving previous column name if it still exists
      const prevL = prevLeftHeaders[state.leftKeyIdx];
      const prevR = prevRightHeaders[state.rightKeyIdx];
      const newL = state.leftTable.headers.indexOf(prevL);
      const newR = state.rightTable.headers.indexOf(prevR);
      state.leftKeyIdx = newL !== -1 ? newL : guess.leftKeyIdx;
      state.rightKeyIdx = newR !== -1 ? newR : guess.rightKeyIdx;
    }
  }

  state.leftKeyIdx = fillKeySelect(el('leftKey'), state.leftTable.headers, state.leftKeyIdx);
  state.rightKeyIdx = fillKeySelect(el('rightKey'), state.rightTable.headers, state.rightKeyIdx);
  renderTableMeta();
  recomputeJoin(true);
}

function getVisibleColumns() {
  return state.joined.columns.filter(c => !state.hiddenColIds.has(c.id));
}

function recomputeJoin(resetLimit = false) {
  if (resetLimit) state.showLimit = PREVIEW_STEP;
  const res = CsvJoinCore.joinTables(state.leftTable, state.rightTable, {
    leftKeyIdx: state.leftKeyIdx,
    rightKeyIdx: state.rightKeyIdx,
    mode: prefs.mode,
    diffFilter: prefs.diffFilter,
    ignoreCase: prefs.ignoreCase,
    trim: prefs.trim,
    matchRule: prefs.matchRule,
    includeStatus: prefs.includeStatus,
    rightSuffix: tr('rightSuffix'),
    statusLabel: tr('statusColName'),
    statusLabels: {
      matched: tr('statusMatched'),
      left: tr('statusLeftOnly'),
      right: tr('statusRightOnly')
    }
  });
  state.joined = res;

  // Reset hidden columns only when column IDs structurally change
  const sig = res.columns.map(c => c.id + ':' + c.label).join('|');
  if (sig !== state.lastHeaderSig) {
    const valid = new Set(res.columns.map(c => c.id));
    for (const id of [...state.hiddenColIds]) {
      if (!valid.has(id)) state.hiddenColIds.delete(id);
    }
    state.lastHeaderSig = sig;
    renderColPicker();
  } else {
    updateColPickerSummary();
  }

  applyFilterAndRender();
}

function renderColPicker() {
  const list = el('colList');
  list.innerHTML = '';
  for (const col of state.joined.columns) {
    const label = document.createElement('label');
    label.className = 'col-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !state.hiddenColIds.has(col.id);
    cb.onchange = () => {
      if (cb.checked) state.hiddenColIds.delete(col.id);
      else state.hiddenColIds.add(col.id);
      updateColPickerSummary();
      renderPreviewTable();
      updateActionButtons();
    };
    const dot = document.createElement('span');
    dot.className = 'col-dot src-' + col.source;
    const text = document.createElement('span');
    text.textContent = col.label;
    label.append(cb, dot, text);
    list.append(label);
  }
  updateColPickerSummary();
}

function updateColPickerSummary() {
  const total = state.joined.columns.length;
  const on = total - state.joined.columns.filter(c => state.hiddenColIds.has(c.id)).length;
  el('colPickerSummary').textContent = tr('columnsBtn', { on, total });
  el('colPicker').hidden = total === 0;
}

function updateStatsAndNotices() {
  const s = state.joined.stats || {
    leftRows: 0, rightRows: 0, resultRows: 0, matchedRows: 0,
    matchedLeftDistinct: 0, leftOnlyRows: 0, rightOnlyRows: 0,
    dupLeftKeys: 0, dupRightKeys: 0, emptyLeftKeys: 0, emptyRightKeys: 0, matchRate: 0
  };
  el('statResult').textContent = s.resultRows.toLocaleString();
  el('statMatched').textContent = s.matchedRows.toLocaleString();
  el('statLeftOnly').textContent = s.leftOnlyRows.toLocaleString();
  el('statRightOnly').textContent = s.rightOnlyRows.toLocaleString();
  el('statRate').textContent = s.matchRate.toFixed(1) + '%';

  const right = prefs.mode === 'right';
  const matched = right ? s.matchedRightDistinct : s.matchedLeftDistinct;
  const leftOnly = right ? 0 : s.leftOnlyRows;
  const totalBar = matched + leftOnly + s.rightOnlyRows;
  const retained = el('retainedB');
  retained.hidden = !right || !state.rightTable.colCount || !state.leftTable.colCount;
  retained.textContent = retained.hidden ? '' : tr('retainedB', { n: s.rightRows.toLocaleString() });
  if (totalBar > 0) {
    el('barMatched').style.width = ((matched / totalBar) * 100).toFixed(2) + '%';
    el('barLeft').style.width = ((leftOnly / totalBar) * 100).toFixed(2) + '%';
    el('barRight').style.width = ((s.rightOnlyRows / totalBar) * 100).toFixed(2) + '%';
  } else {
    el('barMatched').style.width = '0%';
    el('barLeft').style.width = '0%';
    el('barRight').style.width = '0%';
  }

  const notices = el('notices');
  notices.innerHTML = '';
  if (s.dupLeftKeys > 0 || s.dupRightKeys > 0) {
    const pill = document.createElement('span');
    pill.className = 'notice-pill';
    pill.textContent = tr('dupWarn', { a: s.dupLeftKeys, b: s.dupRightKeys });
    notices.append(pill);
  }
  if (s.emptyLeftKeys > 0 || s.emptyRightKeys > 0) {
    const pill = document.createElement('span');
    pill.className = 'notice-pill';
    pill.textContent = tr('emptyKeyWarn', { a: s.emptyLeftKeys, b: s.emptyRightKeys });
    notices.append(pill);
  }
  notices.hidden = notices.children.length === 0;
}

function applyFilterAndRender() {
  const q = state.searchQuery.trim().toLowerCase();
  const rows = state.joined.rows;
  const indices = [];
  if (!q) {
    for (let i = 0; i < rows.length; i++) indices.push(i);
  } else {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      for (let c = 0; c < r.length; c++) {
        if (String(r[c] ?? '').toLowerCase().includes(q)) {
          indices.push(i);
          break;
        }
      }
    }
  }
  state.filteredIndices = indices;
  updateStatsAndNotices();
  renderPreviewTable();
  updateActionButtons();
}

function updateActionButtons() {
  const visCols = getVisibleColumns();
  const canOutput = state.filteredIndices.length > 0 && visCols.length > 0;
  el('btnCopy').disabled = !canOutput;
  el('btnExport').disabled = !canOutput;
  el('btnSwap').disabled = !hasUserData();
  el('btnClear').disabled = !hasUserData();
  el('btnUndo').hidden = !state.undoSnapshot;
}

function renderPreviewTable() {
  const hasInputs = state.leftTable.colCount > 0 && state.rightTable.colCount > 0;
  const visCols = getVisibleColumns();
  const visIndexes = state.joined.columns
    .map((c, idx) => (state.hiddenColIds.has(c.id) ? -1 : idx))
    .filter(idx => idx !== -1);
  const total = state.filteredIndices.length;

  const emptyState = el('emptyState');
  const table = el('resultTable');
  const pager = el('pager');
  const showingLabel = el('showingLabel');

  if (!hasInputs || total === 0 || visCols.length === 0) {
    table.hidden = true;
    pager.hidden = true;
    emptyState.hidden = false;
    el('btnEmptySample').hidden = hasInputs;
    el('emptyMessage').textContent = hasInputs ? tr('noMatchRows') : tr('emptyPreviewPrompt');
    showingLabel.textContent = hasInputs ? tr('showingRows', { shown: 0, total: 0 }) : '';
    return;
  }

  emptyState.hidden = true;
  table.hidden = false;

  const shown = Math.min(total, state.showLimit);
  showingLabel.textContent = tr('showingRows', { shown: shown.toLocaleString(), total: total.toLocaleString() });

  const thead = el('resultHead');
  thead.innerHTML = '';
  const headTr = document.createElement('tr');
  const numTh = document.createElement('th');
  numTh.className = 'row-num-col';
  numTh.textContent = '#';
  headTr.append(numTh);
  for (const col of visCols) {
    const th = document.createElement('th');
    th.className = 'src-' + col.source;
    th.textContent = col.label;
    headTr.append(th);
  }
  thead.append(headTr);

  const tbody = el('resultBody');
  const frag = document.createDocumentFragment();
  const allRows = state.joined.rows;
  const allMeta = state.joined.rowMeta;

  for (let p = 0; p < shown; p++) {
    const rowIdx = state.filteredIndices[p];
    const row = allRows[rowIdx];
    const meta = allMeta[rowIdx];
    const trNode = document.createElement('tr');
    trNode.className = 'meta-' + meta;

    const numTd = document.createElement('td');
    numTd.className = 'row-num';
    numTd.textContent = String(p + 1);
    trNode.append(numTd);

    for (let k = 0; k < visIndexes.length; k++) {
      const col = visCols[k];
      const td = document.createElement('td');
      const val = row[visIndexes[k]] ?? '';
      if (col.source === 'status') {
        const tag = document.createElement('span');
        tag.className = 'status-tag ' + meta;
        tag.textContent = val;
        td.append(tag);
      } else {
        td.textContent = val;
      }
      trNode.append(td);
    }
    frag.append(trNode);
  }
  tbody.innerHTML = '';
  tbody.append(frag);

  if (total > shown) {
    pager.hidden = false;
    el('pagerInfo').textContent = tr('showingRows', { shown: shown.toLocaleString(), total: total.toLocaleString() });
  } else {
    pager.hidden = true;
  }
}

function getExportMatrix() {
  const visCols = getVisibleColumns();
  const visIndexes = state.joined.columns
    .map((c, idx) => (state.hiddenColIds.has(c.id) ? -1 : idx))
    .filter(idx => idx !== -1);
  const headers = visCols.map(c => c.label);
  const rows = state.filteredIndices.map(rowIdx => {
    const sourceRow = state.joined.rows[rowIdx];
    return visIndexes.map(colIdx => sourceRow[colIdx] ?? '');
  });
  return { headers, rows };
}

function copyTextFallback(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

async function copyText(text, successMsg, failMsg) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
      return;
    }
  } catch {}
  if (copyTextFallback(text)) showToast(successMsg);
  else showToast(failMsg);
}

function saveUndoSnapshot() {
  state.undoSnapshot = {
    leftText: el('leftInput').value,
    rightText: el('rightInput').value,
    leftName: state.leftName,
    rightName: state.rightName,
    leftEnc: state.leftEnc,
    rightEnc: state.rightEnc,
    leftKeyIdx: state.leftKeyIdx,
    rightKeyIdx: state.rightKeyIdx
  };
}

function clearUndoOnEdit() {
  if (state.undoSnapshot && hasUserData()) {
    state.undoSnapshot = null;
    updateActionButtons();
  }
}

async function handleFileSelect(side, file) {
  if (!file) return;
  const lower = (file.name || '').toLowerCase();
  const binaryExt = /\.(xlsx|xls|xlsm|xlsb|pdf|zip|png|jpe?g|webp|gif|doc|docx|ppt|pptx|sqlite|db)$/i;
  if (binaryExt.test(lower)) {
    showToast(tr('unsupportedFile'));
    return;
  }
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    const { text, encoding } = CsvJoinCore.decodeCsvBytes(buf);
    const isLeft = side === 'left';
    el(isLeft ? 'leftInput' : 'rightInput').value = text;
    if (isLeft) { state.leftName = file.name; state.leftEnc = encoding; }
    else { state.rightName = file.name; state.rightEnc = encoding; }
    state.undoSnapshot = null;
    renderEncBadges();
    parseInputs(true);
  } catch {
    showToast(tr('unsupportedFile'));
  }
}

function wireDropZone(side) {
  const isLeft = side === 'left';
  const wrap = el(isLeft ? 'leftDrop' : 'rightDrop');
  const fileInput = el(isLeft ? 'leftFile' : 'rightFile');
  el(isLeft ? 'leftPick' : 'rightPick').onclick = () => fileInput.click();
  fileInput.onchange = () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    handleFileSelect(side, file);
  };
  const stop = e => { e.preventDefault(); e.stopPropagation(); };
  wrap.addEventListener('dragenter', e => { stop(e); wrap.classList.add('is-dragover'); });
  wrap.addEventListener('dragover', e => { stop(e); wrap.classList.add('is-dragover'); });
  wrap.addEventListener('dragleave', e => {
    stop(e);
    if (!wrap.contains(e.relatedTarget)) wrap.classList.remove('is-dragover');
  });
  wrap.addEventListener('drop', e => {
    stop(e);
    wrap.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelect(side, file);
  });
}

function loadSample() {
  const lang = currentLang() === 'zh-TW' ? 'zh-TW' : 'en';
  const sample = CsvJoinCore.SAMPLE_DATA[lang];
  el('leftInput').value = sample.left;
  el('rightInput').value = sample.right;
  state.leftName = sample.leftName;
  state.rightName = sample.rightName;
  state.leftEnc = 'UTF-8';
  state.rightEnc = 'UTF-8';
  state.undoSnapshot = null;
  prefs.leftHeader = true;
  prefs.rightHeader = true;
  prefs.leftDelim = 'auto';
  prefs.rightDelim = 'auto';
  syncPrefsToUi();
  savePrefs();
  renderEncBadges();
  parseInputs(true);
  showToast(tr('sampleLoaded'));
}

// Event Wiring
let inputTimer = 0;
function scheduleParse(side) {
  clearTimeout(inputTimer);
  if (side === 'left') { state.leftName = ''; state.leftEnc = ''; }
  else { state.rightName = ''; state.rightEnc = ''; }
  renderEncBadges();
  clearUndoOnEdit();
  inputTimer = setTimeout(() => parseInputs(false), 120);
}

el('leftInput').addEventListener('input', () => scheduleParse('left'));
el('rightInput').addEventListener('input', () => scheduleParse('right'));
el('leftDelim').addEventListener('change', () => { prefs.leftDelim = el('leftDelim').value; savePrefs(); parseInputs(false); });
el('rightDelim').addEventListener('change', () => { prefs.rightDelim = el('rightDelim').value; savePrefs(); parseInputs(false); });
el('leftHeader').addEventListener('change', () => { prefs.leftHeader = el('leftHeader').checked; savePrefs(); parseInputs(true); });
el('rightHeader').addEventListener('change', () => { prefs.rightHeader = el('rightHeader').checked; savePrefs(); parseInputs(true); });
el('leftKey').addEventListener('change', () => { state.leftKeyIdx = Number(el('leftKey').value) || 0; recomputeJoin(true); });
el('rightKey').addEventListener('change', () => { state.rightKeyIdx = Number(el('rightKey').value) || 0; recomputeJoin(true); });

el('leftToggle').onclick = () => {
  state.leftCollapsed = !state.leftCollapsed;
  el('leftBody').hidden = state.leftCollapsed;
  el('leftToggle').setAttribute('aria-expanded', String(!state.leftCollapsed));
  el('leftToggle').textContent = tr(state.leftCollapsed ? 'expand' : 'collapse');
};
el('rightToggle').onclick = () => {
  state.rightCollapsed = !state.rightCollapsed;
  el('rightBody').hidden = state.rightCollapsed;
  el('rightToggle').setAttribute('aria-expanded', String(!state.rightCollapsed));
  el('rightToggle').textContent = tr(state.rightCollapsed ? 'expand' : 'collapse');
};

for (const btn of document.querySelectorAll('.mode-btn')) {
  btn.onclick = () => {
    prefs.mode = btn.dataset.mode;
    syncPrefsToUi();
    savePrefs();
    recomputeJoin(true);
  };
}

for (const btn of document.querySelectorAll('.pill-btn')) {
  btn.onclick = () => {
    prefs.diffFilter = btn.dataset.diff;
    syncPrefsToUi();
    savePrefs();
    recomputeJoin(true);
  };
}

el('optIgnoreCase').onchange = () => { prefs.ignoreCase = el('optIgnoreCase').checked; savePrefs(); recomputeJoin(true); };
el('optTrim').onchange = () => { prefs.trim = el('optTrim').checked; savePrefs(); recomputeJoin(true); };
el('optStatus').onchange = () => { prefs.includeStatus = el('optStatus').checked; savePrefs(); recomputeJoin(false); };
el('optRule').onchange = () => { prefs.matchRule = el('optRule').value; savePrefs(); recomputeJoin(true); };

el('searchInput').addEventListener('input', () => {
  state.searchQuery = el('searchInput').value;
  state.showLimit = PREVIEW_STEP;
  applyFilterAndRender();
});

el('colAll').onclick = () => {
  state.hiddenColIds.clear();
  renderColPicker();
  renderPreviewTable();
  updateActionButtons();
};
el('colNone').onclick = () => {
  state.hiddenColIds = new Set(state.joined.columns.map(c => c.id));
  renderColPicker();
  renderPreviewTable();
  updateActionButtons();
};

el('btnSample').onclick = loadSample;
el('btnEmptySample').onclick = loadSample;

el('btnSwap').onclick = () => {
  const tmpText = el('leftInput').value;
  el('leftInput').value = el('rightInput').value;
  el('rightInput').value = tmpText;

  [state.leftName, state.rightName] = [state.rightName, state.leftName];
  [state.leftEnc, state.rightEnc] = [state.rightEnc, state.leftEnc];
  [state.leftKeyIdx, state.rightKeyIdx] = [state.rightKeyIdx, state.leftKeyIdx];
  [prefs.leftHeader, prefs.rightHeader] = [prefs.rightHeader, prefs.leftHeader];
  [prefs.leftDelim, prefs.rightDelim] = [prefs.rightDelim, prefs.leftDelim];

  syncPrefsToUi();
  savePrefs();
  renderEncBadges();
  parseInputs(false);
  showToast(tr('swappedToast'));
};

el('btnClear').onclick = () => {
  if (!hasUserData()) return;
  saveUndoSnapshot();
  el('leftInput').value = '';
  el('rightInput').value = '';
  state.leftName = '';
  state.rightName = '';
  state.leftEnc = '';
  state.rightEnc = '';
  state.searchQuery = '';
  el('searchInput').value = '';
  state.hiddenColIds.clear();
  renderEncBadges();
  parseInputs(true);
  showToast(tr('clearedToast'), 2600);
};

el('btnUndo').onclick = () => {
  const snap = state.undoSnapshot;
  if (!snap) return;
  el('leftInput').value = snap.leftText;
  el('rightInput').value = snap.rightText;
  state.leftName = snap.leftName;
  state.rightName = snap.rightName;
  state.leftEnc = snap.leftEnc;
  state.rightEnc = snap.rightEnc;
  state.leftKeyIdx = snap.leftKeyIdx;
  state.rightKeyIdx = snap.rightKeyIdx;
  state.undoSnapshot = null;
  renderEncBadges();
  parseInputs(false);
  showToast(tr('restoredToast'));
};

el('btnCopy').onclick = () => {
  const { headers, rows } = getExportMatrix();
  if (!headers.length || !rows.length) return;
  const tsv = CsvJoinCore.formatTsv(headers, rows);
  copyText(tsv, tr('copiedTsv', { n: rows.length.toLocaleString() }), tr('copyFailed'));
};

el('btnExport').onclick = () => {
  const { headers, rows } = getExportMatrix();
  if (!headers.length || !rows.length) return;
  const csv = CsvJoinCore.formatDelimited(headers, rows, { delimiter: ',', bom: true, lineEnding: '\r\n' });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.setAttribute('href', url);
  a.download = `csv-join-${prefs.mode}-${stamp}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(tr('exportedToast', { n: rows.length.toLocaleString() }));
};

el('btnMore').onclick = () => {
  state.showLimit += PREVIEW_STEP;
  renderPreviewTable();
};
el('btnAll').onclick = () => {
  state.showLimit = state.filteredIndices.length;
  renderPreviewTable();
};

// Close column picker when clicking outside
document.addEventListener('click', e => {
  const picker = el('colPicker');
  if (picker && picker.open && !picker.contains(e.target)) {
    picker.open = false;
  }
});

// Share clean tool URL only (R053: inside Help dialog for personal data tools)
el('btnShareTool').onclick = async () => {
  const shareUrl = location.protocol === 'file:'
    ? 'https://peterkuo.github.io/csv-join/'
    : location.origin + location.pathname;
  await copyText(shareUrl, tr('shareCopied'), tr('copyFailed'));
};

language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};

window.addEventListener('languagechange', () => { if (!choice) translate(); });
el('help').onclick = () => dialog.showModal();

wireDropZone('left');
wireDropZone('right');
syncPrefsToUi();
translate();
parseInputs(true);
