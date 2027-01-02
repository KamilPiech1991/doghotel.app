// Kopia do Arkusza Google: funkcja w bazie (PGlite) + skrypt arkusza uruchomiony na zaślepkach usług Google.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { demoDb, migrate } from '../../src/lib/data';
import { buildClientExport } from '../../src/lib/exportClients';
import { placeholderDogNotes, placeholderOwnerName } from '../../src/lib/incomplete';
import { DB, sizeLabel, statusLabel } from '../../src/lib/types';

const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const sheetSql = read('supabase/arkusz-google.sql');
const script = read('google-arkusz/psotelgracja.gs');

let pg: PGlite;
let code: string;
let source: DB;

const as = async <T,>(role: 'anon' | 'authenticated', email: string | null, sql: string, params: unknown[] = []) =>
  pg.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(email ? { email } : {})]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<T>(sql, params)).rows;
  });
const exportWith = async (c: string | null) => (await as<{ d: DB }>('anon', null, 'select public.sheet_export($1) as d', [c]))[0].d;
const newCode = async () => ((await pg.exec(sheetSql)).at(-1)!.rows[0] as Record<string, string>).KOD_DO_ARKUSZA;
const byId = (db: DB) => {
  const s = <T extends { id: string }>(l: T[]) => [...l].sort((a, b) => a.id.localeCompare(b.id));
  return { ...db, owners: s(db.owners), dogs: s(db.dogs), bookings: s(db.bookings) };
};

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    -- jak w Supabase: nowe tabele domyślnie dostają uprawnienia dla ról internetowych
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  await pg.exec(read('supabase/migrations/20261116000000_init.sql'));
  await pg.exec(`insert into staff (email) values ('anna@hotel.pl')`);

  source = demoDb();
  source.owners[0].phone = '+48 501 234 567';
  source.owners[0].notes = '=1+1';
  source.owners.push({ id: 'n', name: placeholderOwnerName(['Burek']), phone: '' });
  source.dogs.push({ id: 'nd', ownerId: 'n', name: 'Burek', size: 'medium', notes: placeholderDogNotes, color: 'pink' });
  source.bookings.push({ ...source.bookings[1], id: 'nb', ownerId: 'n', dogIds: ['nd'], kennel: 6, total: null, deposit: 0 });
  await as('authenticated', 'anna@hotel.pl', 'select public.replace_all($1)', [source]);
  code = await newCode();
});

describe('dostęp arkusza do bazy', () => {
  it('z kodem oddaje komplet danych, identyczny z danymi aplikacji', async () => {
    expect(code).toMatch(/^[0-9a-f]{64}$/);
    expect(byId(migrate(await exportWith(code)))).toEqual(byId(source));
  });

  it('bez właściwego kodu nie oddaje niczego', async () => {
    for (const bad of ['', null, 'x', code.slice(1), code.toUpperCase()]) await expect(exportWith(bad)).rejects.toThrow(/Nieprawidłowy kod/);
  });

  it('kod nie daje dostępu do tabel ani do zapisu, a w bazie jest tylko jego skrót', async () => {
    for (const t of ['owners', 'dogs', 'bookings']) expect(await as('anon', null, `select * from ${t}`)).toEqual([]);
    await expect(as('anon', null, `insert into owners (id, name) values ('x', 'X')`)).rejects.toThrow();
    for (const role of ['anon', 'authenticated'] as const) await expect(as(role, null, 'select * from sheet_access')).rejects.toThrow(/permission denied/);
    expect(JSON.stringify((await pg.query('select * from sheet_access')).rows)).not.toContain(code);
  });

  it('ponowne uruchomienie daje nowy kod i wyłącza stary', async () => {
    const old = code;
    code = await newCode();
    expect(code).not.toBe(old);
    await expect(exportWith(old)).rejects.toThrow(/Nieprawidłowy kod/);
    expect((await exportWith(code)).owners).toHaveLength(4);
  });

  it('plik z kopią dzienną da się przywrócić do bazy', async () => {
    const copy = await exportWith(code);
    await as('authenticated', 'anna@hotel.pl', 'select public.replace_all($1)', [migrate(JSON.parse(JSON.stringify(copy)))]);
    expect(byId(await exportWith(code))).toEqual(byId(copy));
  });
});

// ---------- zaślepki Google ----------

class FakeSheet {
  rows: unknown[][] = []; formats: string[][] = []; max = 7;
  constructor(public name: string) {}
  getName() { return this.name; }
  getMaxRows() { return this.max; }
  insertRowsAfter(_: number, n: number) { this.max += n; }
  getLastRow() { return this.rows.reduce((last, r, i) => (r?.some(v => v !== '' && v !== undefined) ? i + 1 : last), 0); }
  setColumnWidth() { return this; }
  setFrozenRows() {}
  protect() { const p = { setDescription: () => p, setWarningOnly: () => p }; return p; }
  getRange(r: number, c: number, h: number, w: number) {
    if (r + h - 1 > this.max || h < 1) throw new Error('Zakres poza arkuszem');
    const each = (f: (y: number, x: number) => void) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { this.rows[r - 1 + y] ??= []; this.formats[r - 1 + y] ??= []; f(y, x); } return range; };
    const same = (v: unknown[][]) => { if (v.length !== h || v.some(l => l.length !== w)) throw new Error('Zły rozmiar danych'); };
    const range = {
      setValues: (v: unknown[][]) => { same(v); return each((y, x) => { this.rows[r - 1 + y][c - 1 + x] = v[y][x]; }); },
      setNumberFormats: (v: string[][]) => { same(v); return each((y, x) => { this.formats[r - 1 + y][c - 1 + x] = v[y][x]; }); },
      setNumberFormat: () => range, setHorizontalAlignment: () => range, setWrap: () => range, setFontWeight: () => range, setBackground: () => range,
      clearContent: () => each((y, x) => { this.rows[r - 1 + y][c - 1 + x] = ''; }),
    };
    return range;
  }
}

function google(reply: () => { status: number; body: unknown } | Error, typed: string) {
  const sheets = [new FakeSheet('Arkusz1')];
  const props: Record<string, string> = {};
  const triggers: string[] = [];
  const alerts: string[] = [];
  const files: { name: string; body: string; trashed: boolean }[] = [];
  const iter = <T,>(l: T[]) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const live = () => files.filter(f => !f.trashed).map(f => ({ getName: () => f.name, setTrashed: () => { f.trashed = true; } }));
  let folders = 0;
  const folder = {
    getId: () => 'f', getUrl: () => 'https://drive/f', isTrashed: () => false,
    getFilesByName: (n: string) => iter(live().filter(f => f.getName() === n)), getFiles: () => iter(live()),
    createFile: (name: string, body: string) => { files.push({ name, body, trashed: false }); },
  };
  const ss = {
    getId: () => 'ss', getUrl: () => 'https://docs.google.com/spreadsheets/d/ss/edit', getSpreadsheetTimeZone: () => 'America/New_York', setSpreadsheetTimeZone: () => {},
    getSheetByName: (n: string) => sheets.find(s => s.name === n) ?? null, getNumSheets: () => sheets.length,
    insertSheet: (n: string) => { const s = new FakeSheet(n); sheets.push(s); return s; },
    deleteSheet: (s: FakeSheet) => { sheets.splice(sheets.indexOf(s), 1); },
  };
  const requests: { url: string; options: { headers: Record<string, string>; payload: string } }[] = [];
  const env = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      getUi: () => ({ ButtonSet: {}, Button: { OK: 'ok' }, prompt: () => ({ getSelectedButton: () => 'ok', getResponseText: () => typed }), alert: (...a: string[]) => alerts.push(a.filter(x => typeof x === 'string').join(': ')) }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t })), deleteTrigger: () => { triggers.pop(); },
      newTrigger: (f: string) => ({ timeBased: () => ({ everyHours: () => ({ create: () => triggers.push(f) }) }) }),
    },
    DriveApp: {
      getFolderById: (id: string | null) => { if (!id) throw new Error('brak'); return folder; },
      getFileById: () => ({ getParents: () => iter([{ createFolder: () => { folders++; return folder; } }]) }), getRootFolder: () => null,
    },
    Utilities: { sleep: () => {}, formatDate: (d: Date) => d.toISOString().slice(0, 10) },
    UrlFetchApp: {
      fetch: (url: string, options: (typeof requests)[0]['options']) => {
        requests.push({ url, options });
        const r = reply();
        if (r instanceof Error) throw r;
        return { getResponseCode: () => r.status, getContentText: () => JSON.stringify(r.body) };
      },
    },
  };
  const api = new Function(...Object.keys(env), `${script}\nreturn { wlacz, odswiezTeraz, odswiezAutomatycznie, wylacz, zbudujTabele, WIELKOSC, STATUS };`)(...Object.values(env));
  return { api, sheets, sheet: (n: string) => sheets.find(s => s.name === n)!, props, triggers, alerts, files, requests, folders: () => folders };
}

describe('adres arkusza w aplikacji', () => {
  const address = async (role: 'anon' | 'authenticated', email: string | null) => (await as<{ u: string | null }>(role, email, 'select public.sheet_url() as u'))[0].u;

  it('zapisuje się przy odświeżeniu i widzi go tylko personel', async () => {
    expect(await address('authenticated', 'anna@hotel.pl')).toBeNull();
    await as('anon', null, 'select public.sheet_export($1, $2)', [code, 'https://zly-adres.pl/']);
    expect(await address('authenticated', 'anna@hotel.pl')).toBeNull();
    await as('anon', null, 'select public.sheet_export($1, $2)', [code, 'https://docs.google.com/spreadsheets/d/x/edit']);
    expect(await address('authenticated', 'anna@hotel.pl')).toBe('https://docs.google.com/spreadsheets/d/x/edit');
    expect(await address('authenticated', 'obcy@example.com')).toBeNull();
    await expect(address('anon', null)).rejects.toThrow(/permission denied/);
  });
});

describe('skrypt arkusza', () => {
  it('pierwsze włączenie: wypełnia zakładki, ustawia odświeżanie, robi kopię na Dysku', async () => {
    const data = await exportWith(code);
    const g = google(() => ({ status: 200, body: data }), `  kod: ${code}\n`);
    g.api.wlacz();
    expect(g.alerts).toEqual(['Gotowe: Arkusz będzie się odświeżał sam co godzinę.\nKlienci: 4, psy: 5, pobyty: 7.']);
    expect(g.sheets.map(s => s.name)).toEqual(['Klienci', 'Psy', 'Pobyty', 'Informacje']);
    expect(g.triggers).toEqual(['odswiezAutomatycznie']);
    expect(g.requests[0].url).toMatch(/^https:\/\/\w+\.supabase\.co\/rest\/v1\/rpc\/sheet_export$/);
    expect(JSON.parse(g.requests[0].options.payload)).toMatchObject({ p_code: code, p_url: expect.stringContaining('https://') });
    expect(byId(migrate(JSON.parse(g.files[0].body)))).toEqual(byId(source));

    g.api.wlacz(); // drugi raz: bez podwójnego harmonogramu, folderu i pliku
    expect([g.triggers.length, g.folders(), g.files.length, g.sheets.length]).toEqual([1, 1, 1, 4]);
  });

  it('zakładki Klienci i Psy zgadzają się z eksportem do Excela, a słowa z aplikacją', async () => {
    const g = google(() => new Error(), '');
    expect([g.api.WIELKOSC, g.api.STATUS]).toEqual([sizeLabel, statusLabel]);
    const tabs = g.api.zbudujTabele(await exportWith(code)) as { wiersze: unknown[][]; formaty: string[] }[];
    const norm = (v: unknown) => (v instanceof Date ? v.toLocaleDateString('pl') : String(v ?? '').trim());
    const excelStays = buildClientExport(source)[2].data.slice(1).map(r => (r as { value: unknown }[]).map(c => norm(c.value)));
    expect(tabs[2].wiersze.slice(1).map(r => r.slice(11).map(norm)).sort()).toEqual(excelStays.map(r => r.slice(12, 16)).sort());
    buildClientExport(source).slice(0, 2).forEach((sheet, i) => {
      const excel = sheet.data.map(r => (r as { value: unknown }[]).map(c => (c.value instanceof Date ? new Date(c.value.toISOString().slice(0, 10) + 'T12:00') : c.value)));
      expect(tabs[i].wiersze.map(r => r.map(norm))).toEqual(excel.map(r => r.map(norm)));
    });
    for (const t of tabs) for (const r of t.wiersze) expect(r).toHaveLength(t.formaty.length);
  });

  it('pobyty: najnowsze na górze, bez ceny gdy brakuje danych, bez formuł, telefon jako tekst', async () => {
    const data = await exportWith(code);
    const g = google(() => ({ status: 200, body: data }), code);
    g.api.wlacz();
    const rows = g.sheet('Pobyty').rows.slice(1);
    const times = rows.map(r => (r[0] as Date).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const burek = rows.find(r => r[3] === 'Burek')!;
    expect([burek[2], burek[7], burek[10]]).toEqual([6, '', '']);
    expect(rows.find(r => r[6] === 'Anulowany')![10]).toBe(0);
    const anna = g.sheet('Klienci').rows.findIndex(r => r[0] === 'Anna Kowalska');
    expect(g.sheet('Klienci').rows[anna].slice(1, 2)).toEqual(['+48 501 234 567']);
    expect(g.sheet('Klienci').formats[anna][1]).toBe('@');
    expect(g.sheet('Klienci').rows[anna][10]).toBe(' =1+1');
  });

  it('po usunięciu danych znikają stare wiersze; awaria niczego nie kasuje i zostawia informację', async () => {
    const data = await exportWith(code);
    let answer: () => { status: number; body: unknown } | Error = () => ({ status: 200, body: data });
    const g = google(() => answer(), code);
    g.api.wlacz();
    answer = () => ({ status: 200, body: { ...data, bookings: data.bookings.slice(0, 2) } });
    g.api.odswiezAutomatycznie();
    expect(g.sheet('Pobyty').getLastRow()).toBe(3);

    const before = JSON.stringify(g.sheet('Pobyty').rows);
    for (const [bad, msg] of [
      [() => new Error('DNS'), /Restore project/], [() => ({ status: 540, body: {} }), /Restore project/],
      [() => ({ status: 401, body: { hint: 'SHEET_CODE' } }), /Kod jest nieprawidłowy/], [() => ({ status: 404, body: {} }), /kroku 1/], [() => ({ status: 200, body: [] }), /bez zmian/],
    ] as const) {
      answer = bad as typeof answer;
      expect(() => g.api.odswiezAutomatycznie()).toThrow(msg);
      expect(JSON.stringify(g.sheet('Pobyty').rows)).toBe(before);
      expect(g.sheet('Informacje').rows[6][1]).toMatch(msg);
    }
    answer = () => ({ status: 200, body: data });
    g.api.odswiezAutomatycznie();
    expect(g.sheet('Informacje').rows[6][1]).toBe('');
    expect(g.sheet('Pobyty').getLastRow()).toBe(8);
  });

  it('zostawia 60 najnowszych kopii i nie rusza innych plików', async () => {
    const data = await exportWith(code);
    const g = google(() => ({ status: 200, body: data }), code);
    for (let i = 0; i < 65; i++) g.files.push({ name: `psotelgracja-kopia-${new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)}.json`, body: '', trashed: false });
    g.files.push({ name: 'umowa.pdf', body: '', trashed: false });
    g.api.wlacz();
    expect(g.files.filter(f => !f.trashed)).toHaveLength(61);
    expect(g.files.filter(f => f.trashed).map(f => f.name).sort()[5]).toBe('psotelgracja-kopia-2020-01-06.json');
    expect(g.files.find(f => f.name === 'umowa.pdf')!.trashed).toBe(false);
  });

  it('zły kod: nic nie zapisuje i mówi, co zrobić', () => {
    const g = google(() => ({ status: 200, body: {} }), 'sb_secret_abc');
    g.api.wlacz();
    expect(g.alerts[0]).toMatch(/To nie wygląda na kod/);
    expect([g.requests.length, g.triggers.length, Object.keys(g.props).length]).toEqual([0, 0, 0]);
  });
});
