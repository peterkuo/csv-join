'use strict';

// Pure zero-dependency CSV/TSV parser, encoding decoder, hash-join engine & exporter.
// Works in browsers (<script defer> / inline offline.html) and Node.js tests.

const CsvJoinCore = (() => {
  const DELIM_CANDIDATES = ['\t', ',', ';', '|'];

  function stripBom(text) {
    if (typeof text !== 'string') return '';
    return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  }

  function decodeCsvBytes(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'UTF-8 BOM' };
    }
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
      try { return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'UTF-16 LE' }; } catch {}
    }
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
      try { return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'UTF-16 BE' }; } catch {}
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return { text, encoding: 'UTF-8' };
    } catch {}
    for (const enc of ['big5', 'shift_jis', 'gb18030', 'windows-1252']) {
      try {
        const text = new TextDecoder(enc, { fatal: true }).decode(bytes);
        return { text, encoding: enc.toUpperCase() };
      } catch {}
    }
    return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'UTF-8' };
  }

  function detectDelimiter(rawText) {
    const text = stripBom(rawText || '').trimStart();
    if (!text) return ',';
    const counts = new Map();
    for (const d of DELIM_CANDIDATES) counts.set(d, []);

    let inQuotes = false;
    let lineCounts = Object.fromEntries(DELIM_CANDIDATES.map(d => [d, 0]));
    let linesSeen = 0;
    let hasContent = false;

    for (let i = 0; i < text.length && linesSeen < 20; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') i++;
          else inQuotes = false;
        }
        continue;
      }
      if (ch === '"') { inQuotes = true; hasContent = true; continue; }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        if (hasContent) {
          for (const d of DELIM_CANDIDATES) counts.get(d).push(lineCounts[d]);
          linesSeen++;
          lineCounts = Object.fromEntries(DELIM_CANDIDATES.map(d => [d, 0]));
          hasContent = false;
        }
        continue;
      }
      hasContent = true;
      if (Object.hasOwn(lineCounts, ch)) lineCounts[ch]++;
    }
    if (hasContent && linesSeen < 20) {
      for (const d of DELIM_CANDIDATES) counts.get(d).push(lineCounts[d]);
    }

    let best = ',';
    let bestScore = -1;
    for (const d of DELIM_CANDIDATES) {
      const arr = counts.get(d);
      if (!arr.length) continue;
      const sum = arr.reduce((a, b) => a + b, 0);
      if (sum === 0) continue;
      const nonZero = arr.filter(c => c > 0).length;
      const avg = sum / arr.length;
      const variance = arr.reduce((acc, c) => acc + (c - avg) ** 2, 0) / arr.length;
      const consistency = 1 / (1 + Math.sqrt(variance));
      const priority = d === '\t' ? 1.05 : d === ',' ? 1.03 : 1.0;
      const score = (nonZero / arr.length) * consistency * Math.min(avg, 12) * priority;
      if (score > bestScore) {
        bestScore = score;
        best = d;
      }
    }
    return best;
  }

  function parseDelimited(rawText, delimOption = 'auto') {
    const clean = stripBom(rawText || '');
    if (!clean.trim()) return { rows: [], delimiter: delimOption === 'auto' ? ',' : delimOption };
    const delimiter = delimOption && delimOption !== 'auto' ? delimOption : detectDelimiter(clean);
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    let i = 0;
    const len = clean.length;

    while (i < len) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          inQuotes = false;
          i++;
          continue;
        }
        field += ch;
        i++;
        continue;
      }
      if (ch === '"' && field.length === 0) {
        inQuotes = true;
        i++;
        continue;
      }
      if (ch === delimiter) {
        row.push(field);
        field = '';
        i++;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        row.push(field);
        field = '';
        rows.push(row);
        row = [];
        if (ch === '\r' && clean[i + 1] === '\n') i += 2;
        else i++;
        continue;
      }
      field += ch;
      i++;
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    // Trim completely empty trailing/standalone rows caused by trailing newlines.
    const filtered = rows.filter(r => r.some(cell => cell.trim() !== ''));
    return { rows: filtered, delimiter };
  }

  function makeUniqueHeaders(rawHeaders) {
    const seen = new Map();
    return rawHeaders.map((raw, idx) => {
      const base = String(raw ?? '').trim() || ('Col ' + (idx + 1));
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      return count === 0 ? base : `${base}_${count + 1}`;
    });
  }

  function tableFromParsed(rawRows, hasHeader = true) {
    if (!rawRows || !rawRows.length) {
      return { headers: [], rows: [], colCount: 0, rowCount: 0 };
    }
    let colCount = 0;
    for (const r of rawRows) if (r.length > colCount) colCount = r.length;

    const first = Array.from({ length: colCount }, (_, i) => rawRows[0][i] ?? '');
    const headers = hasHeader
      ? makeUniqueHeaders(first)
      : Array.from({ length: colCount }, (_, i) => 'Col ' + (i + 1));
    const dataRows = hasHeader ? rawRows.slice(1) : rawRows;
    const rows = dataRows.map(r => {
      if (r.length === colCount) return r;
      const padded = new Array(colCount);
      for (let i = 0; i < colCount; i++) padded[i] = r[i] ?? '';
      return padded;
    });
    return { headers, rows, colCount, rowCount: rows.length };
  }

  function normalizeKey(value, { ignoreCase = true, trim = true } = {}) {
    let s = String(value ?? '');
    if (trim) s = s.trim();
    if (ignoreCase) s = s.toLowerCase();
    return s;
  }

  function guessKeyPair(leftHeaders, rightHeaders, opts = {}) {
    if (!leftHeaders?.length || !rightHeaders?.length) return { leftKeyIdx: 0, rightKeyIdx: 0 };
    const normR = rightHeaders.map(h => normalizeKey(h, { ignoreCase: true, trim: true }));
    for (let i = 0; i < leftHeaders.length; i++) {
      const nl = normalizeKey(leftHeaders[i], { ignoreCase: true, trim: true });
      const j = normR.indexOf(nl);
      if (j !== -1) return { leftKeyIdx: i, rightKeyIdx: j };
    }
    // Fuzzy fallback: look for common key tokens.
    const hint = /(?:^|[_\s-])(id|key|sku|code|email|phone|uid|no)(?:$|[_\s-])|編號|代碼|信箱|手機|學號|統編/i;
    const li = leftHeaders.findIndex(h => hint.test(h));
    const ri = rightHeaders.findIndex(h => hint.test(h));
    return {
      leftKeyIdx: li !== -1 ? li : 0,
      rightKeyIdx: ri !== -1 ? ri : 0
    };
  }

  function buildJoinColumns(leftHeaders, rightHeaders, leftKeyIdx, rightKeyIdx, opts = {}) {
    const rightSuffix = opts.rightSuffix ?? ' (B)';
    const includeStatus = Boolean(opts.includeStatus);
    const leftNames = new Set(leftHeaders);
    const columns = [];

    if (includeStatus) {
      columns.push({ id: '__status', label: opts.statusLabel || '_match', source: 'status', originalName: '_match' });
    }
    for (let i = 0; i < leftHeaders.length; i++) {
      columns.push({
        id: 'L:' + i,
        label: leftHeaders[i],
        source: i === leftKeyIdx ? 'key' : 'left',
        index: i,
        originalName: leftHeaders[i]
      });
    }
    for (let j = 0; j < rightHeaders.length; j++) {
      if (j === rightKeyIdx) continue;
      let label = rightHeaders[j];
      if (leftNames.has(label) || columns.some(c => c.label === label)) {
        label = label + rightSuffix;
      }
      columns.push({
        id: 'R:' + j,
        label,
        source: 'right',
        index: j,
        originalName: rightHeaders[j]
      });
    }
    return columns;
  }

  function joinTables(left, right, options = {}) {
    const mode = options.mode || 'left';
    const diffFilter = options.diffFilter || 'all';
    const ignoreCase = options.ignoreCase !== false;
    const trim = options.trim !== false;
    const matchRule = options.matchRule === 'first' ? 'first' : 'all';
    const includeStatus = Boolean(options.includeStatus);
    const leftKeyIdx = Math.max(0, Math.min(options.leftKeyIdx ?? 0, Math.max(0, left.colCount - 1)));
    const rightKeyIdx = Math.max(0, Math.min(options.rightKeyIdx ?? 0, Math.max(0, right.colCount - 1)));
    const rightSuffix = options.rightSuffix ?? ' (B)';
    const statusLabels = options.statusLabels || { matched: 'matched', left: 'A only', right: 'B only' };

    const emptyStats = {
      leftRows: left?.rowCount || 0,
      rightRows: right?.rowCount || 0,
      resultRows: 0,
      matchedRows: 0,
      matchedLeftDistinct: 0,
      matchedRightDistinct: 0,
      leftOnlyRows: 0,
      rightOnlyRows: 0,
      dupLeftKeys: 0,
      dupRightKeys: 0,
      emptyLeftKeys: 0,
      emptyRightKeys: 0,
      matchRate: 0
    };

    if (!left?.colCount || !right?.colCount) {
      return { columns: [], rows: [], rowMeta: [], stats: emptyStats };
    }

    const normOpts = { ignoreCase, trim };
    const rightIndex = new Map();
    const rightKeyCounts = new Map();
    let emptyRightKeys = 0;

    for (let j = 0; j < right.rows.length; j++) {
      const k = normalizeKey(right.rows[j][rightKeyIdx], normOpts);
      if (!k) { emptyRightKeys++; continue; }
      rightKeyCounts.set(k, (rightKeyCounts.get(k) || 0) + 1);
      let list = rightIndex.get(k);
      if (!list) { list = []; rightIndex.set(k, list); }
      list.push(j);
    }

    const leftKeyCounts = new Map();
    let emptyLeftKeys = 0;
    const matchedRightIndices = new Set();
    let matchedLeftCount = 0;
    let leftOnlyCount = 0;

    const columns = buildJoinColumns(left.headers, right.headers, leftKeyIdx, rightKeyIdx, {
      rightSuffix,
      includeStatus,
      statusLabel: options.statusLabel || '_match'
    });

    const emptyLeftArr = new Array(left.colCount).fill('');
    const emptyRightArr = new Array(right.colCount).fill('');

    const makeRow = (lRow, rRow, meta, fallbackKey = '') => {
      const out = new Array(columns.length);
      for (let c = 0; c < columns.length; c++) {
        const col = columns[c];
        if (col.source === 'status') {
          out[c] = statusLabels[meta] || meta;
        } else if (col.source === 'key') {
          out[c] = mode === 'right' && rRow ? rRow[rightKeyIdx] : lRow ? lRow[col.index] : fallbackKey;
        } else if (col.source === 'left') {
          out[c] = lRow ? lRow[col.index] : emptyLeftArr[col.index];
        } else {
          out[c] = rRow ? rRow[col.index] : emptyRightArr[col.index];
        }
      }
      return out;
    };

    const rows = [];
    const rowMeta = [];
    let matchedOutputRows = 0;
    let rightOnlyOutputRows = 0;

    // Right joins preserve each row of B, even when only the first A match is requested.
    const leftIndex = new Map();
    // Pass 1: iterate Left rows
    for (let i = 0; i < left.rows.length; i++) {
      const lRow = left.rows[i];
      const k = normalizeKey(lRow[leftKeyIdx], normOpts);
      if (!k) {
        emptyLeftKeys++;
        leftOnlyCount++;
        if (mode === 'left' || (mode === 'diff' && (diffFilter === 'all' || diffFilter === 'left'))) {
          rows.push(makeRow(lRow, null, 'left'));
          rowMeta.push('left');
        }
        continue;
      }
      leftKeyCounts.set(k, (leftKeyCounts.get(k) || 0) + 1);
      const matches = rightIndex.get(k);
      if (matches && matches.length) {
        matchedLeftCount++;
        if (mode === 'right') {
          if (!leftIndex.has(k)) leftIndex.set(k, []);
          const bucket = leftIndex.get(k);
          if (matchRule === 'all' || !bucket.length) bucket.push(lRow);
          continue;
        }
        const selected = matchRule === 'first' ? [matches[0]] : matches;
        for (const rIdx of selected) {
          matchedRightIndices.add(rIdx);
          matchedOutputRows++;
          if (mode === 'left' || mode === 'inner') {
            rows.push(makeRow(lRow, right.rows[rIdx], 'matched'));
            rowMeta.push('matched');
          }
        }
        // In VLOOKUP first-match mode, mark remaining right rows as unmatched? No, mark key-level matched
        if (matchRule === 'first') {
          for (const rIdx of matches) matchedRightIndices.add(rIdx);
        }
      } else {
        leftOnlyCount++;
        if (mode === 'left' || (mode === 'diff' && (diffFilter === 'all' || diffFilter === 'left'))) {
          rows.push(makeRow(lRow, null, 'left'));
          rowMeta.push('left');
        }
      }
    }

    // Pass 2: iterate Right rows for unmatched (Right join / Diff)
    let rightOnlyCount = 0;
    for (let j = 0; j < right.rows.length; j++) {
      if (mode === 'right') {
        const rRow = right.rows[j];
        const matches = leftIndex.get(normalizeKey(rRow[rightKeyIdx], normOpts));
        if (matches) {
          matchedRightIndices.add(j);
          for (const hit of matches) {
            rows.push(makeRow(hit, rRow, 'matched'));
            rowMeta.push('matched');
            matchedOutputRows++;
          }
        }
      }
      if (matchedRightIndices.has(j)) continue;
      rightOnlyCount++;
      if (mode === 'right' || (mode === 'diff' && (diffFilter === 'all' || diffFilter === 'right'))) {
        const rRow = right.rows[j];
        rows.push(makeRow(null, rRow, 'right', rRow[rightKeyIdx]));
        rowMeta.push('right');
        rightOnlyOutputRows++;
      }
    }

    let dupLeftKeys = 0;
    for (const c of leftKeyCounts.values()) if (c > 1) dupLeftKeys++;
    let dupRightKeys = 0;
    for (const c of rightKeyCounts.values()) if (c > 1) dupRightKeys++;

    const baseCount = mode === 'right' ? right.rowCount : left.rowCount;
    const found = mode === 'right' ? matchedRightIndices.size : matchedLeftCount;
    const matchRate = baseCount > 0
      ? Math.round((found / baseCount) * 1000) / 10
      : 0;

    return {
      columns,
      rows,
      rowMeta,
      stats: {
        leftRows: left.rowCount,
        rightRows: right.rowCount,
        resultRows: rows.length,
        matchedRows: matchedOutputRows,
        matchedLeftDistinct: matchedLeftCount,
        matchedRightDistinct: matchedRightIndices.size,
        leftOnlyRows: leftOnlyCount,
        rightOnlyRows: rightOnlyCount,
        rightOnlyOutputRows,
        dupLeftKeys,
        dupRightKeys,
        emptyLeftKeys,
        emptyRightKeys,
        matchRate
      }
    };
  }

  function escapeCell(value, delimiter) {
    const s = String(value ?? '');
    if (s.includes('"') || s.includes(delimiter) || s.includes('\n') || s.includes('\r')) {
      return '"' + s.replaceAll('"', '""') + '"';
    }
    return s;
  }

  function formatDelimited(headers, rows, { delimiter = ',', bom = true, lineEnding = '\r\n' } = {}) {
    const lines = [headers.map(h => escapeCell(h, delimiter)).join(delimiter)];
    for (const r of rows) {
      lines.push(r.map(v => escapeCell(v, delimiter)).join(delimiter));
    }
    return (bom ? '\uFEFF' : '') + lines.join(lineEnding);
  }

  function formatTsv(headers, rows) {
    const clean = v => String(v ?? '').replace(/\r?\n/g, ' ').replace(/\t/g, ' ');
    const lines = [headers.map(clean).join('\t')];
    for (const r of rows) lines.push(r.map(clean).join('\t'));
    return lines.join('\r\n');
  }

  function delimiterLabel(d) {
    if (d === '\t') return 'TSV';
    if (d === ';') return ';';
    if (d === '|') return '|';
    return 'CSV';
  }

  const SAMPLE_DATA = {
    en: {
      leftName: 'orders.csv',
      rightName: 'members.csv',
      left: [
        'order_id,member_id,item,amount,order_date',
        'ORD-1001,M-101,Pour-over Kettle,68,2026-12-01',
        'ORD-1002, m-102 ,Ceramic Mug,22,2026-12-02',
        'ORD-1003,M-103,Coffee Scale,54,2026-12-03',
        'ORD-1004,M-101,Paper Filters (100),9,2026-12-04',
        'ORD-1005,m-104,Travel Tumbler,31,2026-12-05',
        'ORD-1006,M-999,Gift Card,50,2026-12-06',
        'ORD-1007,M-105,Hand Grinder,89,2026-12-07',
        'ORD-1008,,Walk-in Espresso,4,2026-12-08'
      ].join('\n'),
      right: [
        'member_id,name,tier,city,email',
        'M-101,Elena Park,Gold,Seattle,elena@example.org',
        'M-102,Marcus Chen,Silver,Austin,marcus@example.org',
        'M-103,Priya Nair,Standard,Boston,priya@example.org',
        'M-104,Tomasz Nowak,Gold,Chicago,tomasz@example.org',
        'M-105,Hana Sato,Standard,Portland,hana@example.org',
        'M-200,Owen Brooks,Silver,Denver,owen@example.org'
      ].join('\n')
    },
    'zh-TW': {
      leftName: '訂單明細.csv',
      rightName: '會員名單.csv',
      left: [
        '訂單編號,會員編號,商品名稱,金額,訂單日期',
        'ORD-1001,M-101,手沖細口壺,1680,2026-12-01',
        'ORD-1002, m-102 ,霧面馬克杯,420,2026-12-02',
        'ORD-1003,M-103,咖啡電子秤,1290,2026-12-03',
        'ORD-1004,M-101,V60 濾紙 100 入,165,2026-12-04',
        'ORD-1005,m-104,雙層隨行杯,780,2026-12-05',
        'ORD-1006,M-999,電子禮券,1000,2026-12-06',
        'ORD-1007,M-105,手搖磨豆機,2450,2026-12-07',
        'ORD-1008,,現場外帶美式,95,2026-12-08'
      ].join('\n'),
      right: [
        '會員編號,姓名,會員等級,城市,Email',
        'M-101,王小明,金卡,台北市,ming@example.org',
        'M-102,林怡君,銀卡,台中市,yichun@example.org',
        'M-103,陳志豪,一般,高雄市,chihao@example.org',
        'M-104,張雅婷,金卡,新竹市,yating@example.org',
        'M-105,李建宏,一般,台南市,chienhung@example.org',
        'M-200,黃品妍,銀卡,新北市,pinyen@example.org'
      ].join('\n')
    }
  };

  return {
    stripBom,
    decodeCsvBytes,
    detectDelimiter,
    parseDelimited,
    tableFromParsed,
    normalizeKey,
    guessKeyPair,
    buildJoinColumns,
    joinTables,
    escapeCell,
    formatDelimited,
    formatTsv,
    delimiterLabel,
    SAMPLE_DATA
  };
})();

if (typeof module !== 'undefined') module.exports = CsvJoinCore;
