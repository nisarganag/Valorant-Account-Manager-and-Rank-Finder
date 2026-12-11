import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mergeImportedAccounts, parseAccountFile, serializeAccountsToCsv } from '../src/utils/accountFiles.ts';

function parseJson(entries) {
  return parseAccountFile(JSON.stringify(entries), 'accounts.json');
}

test('imports all bundled JSON and CSV examples without an Electron bridge', () => {
  for (const name of [
    'accounts-example-minimal.json',
    'accounts-example-complete.json',
    'accounts-example-minimal.csv',
    'accounts-example-complete.csv',
  ]) {
    const content = readFileSync(new URL(`../examples/${name}`, import.meta.url), 'utf8');
    const accounts = parseAccountFile(content, name);
    assert.ok(accounts.length > 0);
    assert.ok(accounts.every(account => account.riotId && account.hashtag && account.id));
    assert.ok(accounts.every(account => account.passwordVisible === false));
    assert.equal(new Set(accounts.map(account => account.id)).size, accounts.length);
  }
});

test('imports the existing exported CSV format with combined IDs and Yes/No skins', () => {
  const content = '\uFEFFRiot ID,Username,Password,Region,Skins,Tags,Lent To,Lent Since,Notes\r\n' +
    '"Player#0001","user@example.com"," password ","AP","Yes","main, skins","Friend","2026-12-11","line one\r\nline ""two"""\r\n' +
    '"Other#EUW","","","EU","No","","","",""\r\n';
  const [first, second] = parseAccountFile(content, 'valorant-accounts-2026-12-11.CSV');
  assert.equal(first.riotId, 'Player');
  assert.equal(first.hashtag, '0001');
  assert.equal(first.region, 'ap');
  assert.equal(first.password, ' password ');
  assert.equal(first.hasSkins, true);
  assert.deepEqual(first.tags, ['main', 'skins']);
  assert.equal(first.lentTo, 'Friend');
  assert.equal(first.lentSince, '2026-12-11');
  assert.equal(first.notes, 'line one\r\nline "two"');
  assert.equal(second.hasSkins, false);
  assert.equal(second.hashtag, 'EUW');
});

test('exported accounts import again without changing credentials or metadata', () => {
  const originals = parseJson([
    {
      riotId: '玩家, "Pro"', hashtag: '0001', region: 'ap',
      username: 'user@example.com', password: '  pa,"ss\nword  ', skins: true,
      tags: ['main', 'skins'], notes: 'line one\nline "two", with comma',
      lentTo: 'Friend "A"', lentSince: '2026-12-11T10:00:00Z',
    },
    { riotId: 'Other', hashtag: 'EUW', region: 'eu', skins: false },
  ]);
  const restored = parseAccountFile(serializeAccountsToCsv(originals), 'export.csv');
  for (let index = 0; index < originals.length; index++) {
    const { id: originalId, lastRefreshed: originalDate, ...original } = originals[index];
    const { id: restoredId, lastRefreshed: restoredDate, ...result } = restored[index];
    assert.ok(originalId && restoredId && originalDate && restoredDate);
    assert.notEqual(originalId, restoredId);
    assert.deepEqual(result, original);
  }
});

test('supports legacy aliases and defaults without treating false as true', () => {
  const [account] = parseJson([{
    accountName: 'Legacy', tag: '0001', skins: false, hasSkins: true,
    currentRank: 'Gold 1',
  }]);
  assert.equal(account.riotId, 'Legacy');
  assert.equal(account.hashtag, '0001');
  assert.equal(account.region, 'na');
  assert.equal(account.hasSkins, false);
  assert.equal(account.currentRank, 'Gold 1');
  assert.equal(account.username, '');
  assert.equal(account.password, '');
  assert.deepEqual(account.tags, []);
  const [legacySkins] = parseJson([{ riotId: 'Legacy', tag: 1234, hasSkins: true }]);
  assert.equal(legacySkins.hashtag, '1234');
  assert.equal(legacySkins.hasSkins, true);
  assert.equal(parseAccountFile('\uFEFF[{"riotId":"Player#TAG"}]', 'accounts.JSON')[0].hashtag, 'TAG');
});

test('rejects empty, invalid, and unsupported files with useful errors', () => {
  for (const [content, name, expected] of [
    ['', 'accounts.csv', /empty/],
    [' \n ', 'accounts.json', /empty/],
    ['[]', 'accounts.json', /No accounts/],
    ['riotId,hashtag\n', 'accounts.csv', /No accounts/],
    ['{', 'accounts.json', /Invalid JSON/],
    ['{}', 'accounts.json', /array/],
    ['[null]', 'accounts.json', /Account 1 must be an object/],
    ['[{}]', 'accounts.json', /riotId and hashtag/],
    ['[{"riotId":"Player"}]', 'accounts.json', /riotId and hashtag/],
    ['riotId,hashtag\nPlayer,TAG,extra', 'accounts.csv', /CSV row 2/],
    ['riotId,hashtag\n"Player,TAG', 'accounts.csv', /not closed/],
    ['riotId,hashtag\n"Player"oops,TAG', 'accounts.csv', /closing quote/],
    ['riotId,hashtag\nPlay"er,TAG', 'accounts.csv', /quotes inside a field/],
    ['riotId,Riot ID\nPlayer,TAG', 'accounts.csv', /unique/],
    ['riotId,,hashtag\nPlayer,,TAG', 'accounts.csv', /non-empty/],
    ['riotId,hashtag\nPlayer,TAG', 'accounts.txt', /supported file format/],
  ]) {
    assert.throws(() => parseAccountFile(content, name), expected);
  }
});

test('validates every account before returning any data', () => {
  for (const [invalid, expected] of [
    [{}, /Account 2: riotId and hashtag/],
    [{ riotId: 'Other', hashtag: 'TAG', region: 'invalid' }, /Account 2: region/],
    [{ riotId: 'Other', hashtag: 'TAG', skins: 'sometimes' }, /Account 2: skins/],
    [{ riotId: 'Other', hashtag: 'TAG', tags: [1] }, /Account 2: tags/],
    [{ riotId: 'Other', hashtag: 'TAG', password: {} }, /Account 2: password/],
  ]) {
    assert.throws(() => parseJson([{ riotId: 'Valid', hashtag: 'TAG' }, invalid]), expected);
  }
});

test('handles files larger than the old base64 spread argument limit', () => {
  const notes = 'note '.repeat(60_000);
  const [account] = parseAccountFile(`riotId,hashtag,notes\nPlayer,TAG,"${notes}"`, 'large.csv');
  assert.equal(account.notes, notes);
});

test('keeps distinct accounts with empty usernames, different tags, or regions', () => {
  const accounts = parseJson([
    { riotId: 'Player', hashtag: 'ONE', region: 'na' },
    { riotId: 'Player', hashtag: 'TWO', region: 'na' },
    { riotId: 'Player', hashtag: 'ONE', region: 'eu' },
    { riotId: 'Other', hashtag: 'ONE', region: 'na' },
  ]);
  assert.equal(mergeImportedAccounts([], accounts).length, 4);
});

test('updates matching accounts while preserving their IDs and the original array', () => {
  const existing = parseJson([
    { riotId: 'Player', hashtag: 'TAG', username: 'user@example.com', password: 'old' },
    { riotId: 'Other', hashtag: 'TWO', region: 'eu' },
  ]);
  const imported = parseJson([
    { riotId: 'Renamed', hashtag: 'NEW', username: 'USER@example.com', password: 'new' },
    { riotId: 'other', hashtag: 'two', region: 'eu', notes: 'updated' },
  ]);
  const merged = mergeImportedAccounts(existing, imported);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, existing[0].id);
  assert.equal(merged[0].password, 'new');
  assert.equal(merged[1].id, existing[1].id);
  assert.equal(merged[1].notes, 'updated');
  assert.equal(existing[0].password, 'old');
  assert.equal(existing[1].notes, '');
});
