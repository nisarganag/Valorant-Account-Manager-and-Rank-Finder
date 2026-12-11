import type { Account } from '../types';

const normalizeHeader = (header: string) => header.toLowerCase().replace(/[\s_-]/g, '');
const regions: Account['region'][] = ['ap', 'br', 'eu', 'kr', 'latam', 'na'];

function parseCsv(content: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;

  const finishField = () => {
    row.push(field);
    field = '';
    closedQuote = false;
  };
  const finishRow = () => {
    finishField();
    if (row.some(value => value.trim() !== '')) rows.push(row);
    row = [];
  };

  for (let index = 0; index < content.length; index++) {
    const char = content[index];
    if (quoted) {
      if (char === '"') {
        if (content[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += char;
      }
    } else if (char === ',') {
      finishField();
    } else if (char === '\n' || char === '\r') {
      finishRow();
      if (char === '\r' && content[index + 1] === '\n') index++;
    } else if (closedQuote) {
      if (char !== ' ' && char !== '\t') {
        throw new Error('Invalid CSV: unexpected text after a closing quote.');
      }
    } else if (char === '"') {
      if (field !== '') throw new Error('Invalid CSV: quotes inside a field must be doubled.');
      quoted = true;
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('Invalid CSV: a quoted field is not closed.');
  finishRow();

  const headers = (rows.shift() || []).map(normalizeHeader);
  if (headers.some(header => !header) || new Set(headers).size !== headers.length) {
    throw new Error('CSV headers must be non-empty and unique.');
  }

  return rows.map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(`CSV row ${index + 2} has ${values.length} fields; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, column) => [header, values[column]]));
  });
}

function normalizeAccount(value: unknown, index: number): Account {
  const label = `Account ${index + 1}`;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  const row: Record<string, unknown> = Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [normalizeHeader(key), entry]),
  );
  const text = (value: unknown, field: string): string => {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') throw new Error(`${label}: ${field} must be text.`);
    return value;
  };

  let riotId = text(row.riotid ?? row.accountname, 'riotId').trim();
  const tag = row.hashtag ?? row.tag;
  let hashtag = (typeof tag === 'number' ? String(tag) : text(tag, 'hashtag')).trim();
  const separator = riotId.lastIndexOf('#');
  if (separator >= 0) {
    if (!hashtag) hashtag = riotId.slice(separator + 1).trim();
    riotId = riotId.slice(0, separator).trim();
  }
  hashtag = hashtag.replace(/^#/, '');
  if (!riotId || !hashtag) throw new Error(`${label}: riotId and hashtag are required.`);

  const region = text(row.region, 'region').trim().toLowerCase() || 'na';
  if (!regions.includes(region as Account['region'])) {
    throw new Error(`${label}: region must be ap, br, eu, kr, latam, or na.`);
  }

  const skins = row.skins ?? row.hasskins ?? false;
  const skinValue = String(skins).trim().toLowerCase();
  if (!['', 'true', 'false', 'yes', 'no', '1', '0'].includes(skinValue)) {
    throw new Error(`${label}: skins must be true/false or Yes/No.`);
  }

  let tags: string[] = [];
  if (Array.isArray(row.tags) && row.tags.every(tag => typeof tag === 'string')) {
    tags = row.tags.map(tag => tag.trim()).filter(Boolean);
  } else if (typeof row.tags === 'string' || row.tags == null) {
    tags = text(row.tags, 'tags').split(',').map(tag => tag.trim()).filter(Boolean);
  } else {
    throw new Error(`${label}: tags must be text or an array of text.`);
  }

  return {
    id: crypto.randomUUID(),
    riotId,
    hashtag,
    region: region as Account['region'],
    username: text(row.username, 'username'),
    password: text(row.password, 'password'),
    hasSkins: ['true', 'yes', '1'].includes(skinValue),
    currentRank: text(row.currentrank, 'currentRank') || 'Unranked',
    lastRefreshed: new Date().toISOString(),
    passwordVisible: false,
    tags,
    notes: text(row.notes, 'notes'),
    lentTo: text(row.lentto, 'lentTo') || undefined,
    lentSince: text(row.lentsince, 'lentSince') || undefined,
  };
}

export function parseAccountFile(content: string, fileName: string): Account[] {
  content = content.replace(/^\uFEFF/, '');
  if (!content.trim()) throw new Error('The selected file is empty.');

  let entries: unknown;
  if (fileName.toLowerCase().endsWith('.json')) {
    try {
      entries = JSON.parse(content);
    } catch {
      throw new Error('Invalid JSON. The file must contain an array of account objects.');
    }
  } else if (fileName.toLowerCase().endsWith('.csv')) {
    entries = parseCsv(content);
  } else {
    throw new Error('Please select a supported file format (.json, .csv).');
  }
  if (!Array.isArray(entries)) throw new Error('The file must contain an array of account objects.');
  if (entries.length === 0) throw new Error('No accounts were found in the selected file.');
  return entries.map(normalizeAccount);
}

export function mergeImportedAccounts(existing: Account[], imported: Account[]): Account[] {
  const merged = [...existing];
  for (const account of imported) {
    const username = account.username.trim().toLowerCase();
    const existingIndex = merged.findIndex(candidate =>
      (username !== '' && candidate.username.trim().toLowerCase() === username) ||
      (candidate.riotId.toLowerCase() === account.riotId.toLowerCase() &&
        candidate.hashtag.toLowerCase() === account.hashtag.toLowerCase() &&
        candidate.region === account.region),
    );
    if (existingIndex >= 0) {
      merged[existingIndex] = { ...account, id: merged[existingIndex].id };
    } else {
      merged.push(account);
    }
  }
  return merged;
}

export function serializeAccountsToCsv(accounts: Account[]): string {
  const headers = ['Riot ID', 'Username', 'Password', 'Region', 'Skins', 'Tags', 'Lent To', 'Lent Since', 'Notes'];
  const rows = accounts.map(account => [
    `${account.riotId}#${account.hashtag}`,
    account.username,
    account.password,
    account.region.toUpperCase(),
    account.hasSkins ? 'Yes' : 'No',
    (account.tags || []).join(', '),
    account.lentTo || '',
    account.lentSince || '',
    account.notes || '',
  ].map(value => `"${value.replace(/"/g, '""')}"`).join(','));
  return [headers.join(','), ...rows].join('\n');
}
