import { test } from 'node:test';
import assert from 'node:assert/strict';
import core from '../join-core.js';

const table = text => core.tableFromParsed(core.parseDelimited(text).rows, true);
const a = table('id,a\n1,主甲\n2,主乙');
const b = table('id,b\n1,X\n1,Y\n1,Z\n3,P');
for (const matchRule of ['first', 'all']) {
  test('CSV-JOIN-P0-001 right preserves B rows, order, export and key coverage / ' + matchRule, () => {
    const got = core.joinTables(a, b, { mode: 'right', matchRule });
    const expected = [['1','主甲','X'],['1','主甲','Y'],['1','主甲','Z'],['3','','P']];
    assert.deepEqual(got.rows, expected);
    assert.deepEqual(got.columns.map(c => c.label), ['id','a','b']);
    assert.deepEqual(got.rowMeta, ['matched','matched','matched','right']);
    assert.equal(got.stats.matchedRightDistinct, 3);
    assert.equal(got.stats.matchRate, 75);
    assert.equal(got.stats.rightOnlyRows, 1);
    assert.equal(got.stats.leftOnlyRows, 1);
    const swapped = core.joinTables(b, a, { mode: 'left', matchRule });
    assert.deepEqual(swapped.rows.map(([key,b,a]) => [key,a,b]), expected);
    assert.deepEqual(core.parseDelimited(core.formatDelimited(['id','a','b'], got.rows)).rows.slice(1), expected);
  });
}

test('interleaved duplicates on both sides keep each B key spelling and never join blanks', () => {
  const left = table('v,id\nA,k\nB,K\nC,\nD,x');
  const right = table('id,n\n K ,1\n,2\nx,3\nk,4\nz,5');
  const run = matchRule => core.joinTables(left, right, { mode: 'right', leftKeyIdx: 1, matchRule, trim: true, ignoreCase: true });
  const first = run('first');
  assert.deepEqual(first.rows, [['A',' K ','1'],['','','2'],['D','x','3'],['A','k','4'],['','z','5']]);
  assert.equal(first.stats.matchRate, 60);
  const all = run('all');
  assert.deepEqual(all.rows.map(r => r[0]+r[2]), ['A1','B1','2','D3','A4','B4','5']);
  assert.equal(all.stats.matchRate, 60);
  assert.equal(all.stats.matchedRows, 5);
  assert.equal(all.stats.matchedRightDistinct, 3);
});

test('right rows survive header-only left and zero denominators are defined', () => {
  const empty = table('id,a');
  const right = core.joinTables(empty, b, { mode:'right', matchRule:'first' });
  assert.equal(right.rows.length,4);
  assert.equal(right.stats.matchRate,0);
  assert.equal(core.joinTables(a,empty,{mode:'right'}).stats.matchRate,0);
});
