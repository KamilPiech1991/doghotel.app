/**
 * Psotelgracja – automatyczna kopia bazy w Arkuszu Google.
 * Instrukcja: docs/instrukcja-arkusz-google.md
 *
 * Co godzinę pobiera dane z bazy i wpisuje je do zakładek Klienci, Psy i Pobyty.
 * Raz dziennie zapisuje na Dysku Google plik z kopią, który można wczytać w aplikacji (Ustawienia).
 * Działa tylko w jedną stronę: z bazy do arkusza. Kod dostępu pozwala wyłącznie czytać dane.
 *
 * @OnlyCurrentDoc
 */

// Adres i klucz publiczny bazy (te same, których używa aplikacja w przeglądarce – nie są tajne).
var BAZA_URL = 'https://boxxjxabrbfqngmnnhyb.supabase.co';
var KLUCZ_PUBLICZNY = 'sb_publishable_ycZo3L9APaW5fvdMrLn3nw_jdNM3C6J';

var STREFA = 'Europe/Warsaw';
var FOLDER_KOPII = 'Kopie zapasowe';
var ILE_KOPII = 60;

var WIELKOSC = { small: 'Mały', medium: 'Średni', large: 'Duży' };
var STATUS = { reserved: 'Zarezerwowany', checked_in: 'Na miejscu', checked_out: 'Odebrany', cancelled: 'Anulowany' };
var BRAK_DANYCH_PSA = 'Do uzupełnienia: wielkość psa';

// ---------- Menu w arkuszu ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Psotelgracja')
    .addItem('Włącz automatyczną kopię', 'wlacz')
    .addItem('Odśwież teraz', 'odswiezTeraz')
    .addSeparator()
    .addItem('Wyłącz automatyczną kopię', 'wylacz')
    .addToUi();
}

function wlacz() {
  var ui = SpreadsheetApp.getUi();
  var odp = ui.prompt('Psotelgracja', 'Wklej kod z Supabase:', ui.ButtonSet.OK_CANCEL);
  if (odp.getSelectedButton() !== ui.Button.OK) return;
  var kod = (odp.getResponseText().match(/[0-9a-f]{64}/) || [])[0];
  if (!kod) {
    ui.alert('To nie wygląda na kod', 'Kod ma 64 znaki (cyfry i litery od a do f). Skopiuj go jeszcze raz w całości.', ui.ButtonSet.OK);
    return;
  }
  try {
    var dane = pobierzDane(kod);
    PropertiesService.getScriptProperties().setProperty('KOD', kod);
    usunHarmonogram();
    ScriptApp.newTrigger('odswiezAutomatycznie').timeBased().everyHours(1).create();
    zapiszWszystko(dane);
    ui.alert('Gotowe', 'Arkusz będzie się odświeżał sam co godzinę.\n' + opis(dane), ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Nie udało się', e.message, ui.ButtonSet.OK);
  }
}

function odswiezTeraz() {
  var ui = SpreadsheetApp.getUi();
  try {
    ui.alert('Odświeżone', opis(odswiez()), ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Nie udało się', e.message, ui.ButtonSet.OK);
  }
}

function wylacz() {
  usunHarmonogram();
  SpreadsheetApp.getUi().alert('Automatyczna kopia jest wyłączona. Dane w arkuszu zostają takie, jakie są teraz.');
}

/** Uruchamiane co godzinę. Gdy się nie uda, Google sam wyśle e-mail do właściciela arkusza. */
function odswiezAutomatycznie() {
  try {
    odswiez();
  } catch (e) {
    zapiszInformacje([['Ostatnia nieudana próba', new Date()], ['Powód', e.message]], 6);
    throw e;
  }
}

// ---------- Praca ----------

function odswiez() {
  var kod = PropertiesService.getScriptProperties().getProperty('KOD');
  if (!kod) throw new Error('Najpierw wybierz: Psotelgracja → Włącz automatyczną kopię.');
  var dane = pobierzDane(kod);
  zapiszWszystko(dane);
  return dane;
}

function pobierzDane(kod) {
  var odpowiedz = null;
  for (var proba = 1; proba <= 3; proba++) {
    try {
      odpowiedz = UrlFetchApp.fetch(BAZA_URL + '/rest/v1/rpc/sheet_export', {
        method: 'post',
        contentType: 'application/json',
        headers: { apikey: KLUCZ_PUBLICZNY },
        // adres arkusza trafia do bazy, żeby przycisk „Otwórz Arkusz Google” w aplikacji wiedział, dokąd prowadzić
        payload: JSON.stringify({ p_code: kod, p_url: SpreadsheetApp.getActiveSpreadsheet().getUrl() }),
        muteHttpExceptions: true,
      });
      if (odpowiedz.getResponseCode() < 500) break;
    } catch (e) {
      odpowiedz = null; // brak odpowiedzi – próbujemy jeszcze raz
    }
    if (proba < 3) Utilities.sleep(5000);
  }
  if (!odpowiedz || odpowiedz.getResponseCode() >= 500)
    throw new Error('Baza nie odpowiada. Jeśli to się powtarza, wejdź do panelu Supabase i kliknij „Restore project”.');

  var kodHttp = odpowiedz.getResponseCode();
  var dane = null;
  try { dane = JSON.parse(odpowiedz.getContentText()); } catch (e) { /* obsłużone niżej */ }
  if (kodHttp === 404) throw new Error('W bazie brakuje funkcji dla arkusza. Uruchom w Supabase skrypt z kroku 1 instrukcji.');
  if (dane && dane.hint === 'SHEET_CODE') throw new Error('Kod jest nieprawidłowy albo został zastąpiony nowym. Wybierz „Włącz automatyczną kopię” i wklej aktualny kod.');
  // bez kompletu danych niczego nie nadpisujemy
  if (kodHttp !== 200 || !dane || !Array.isArray(dane.owners) || !Array.isArray(dane.dogs) || !Array.isArray(dane.bookings))
    throw new Error('Baza zwróciła nieoczekiwaną odpowiedź (' + kodHttp + '). Arkusz zostaje bez zmian.');
  return dane;
}

function zapiszWszystko(dane) {
  var blokada = LockService.getScriptLock();
  if (!blokada.tryLock(30000)) throw new Error('Arkusz właśnie się odświeża. Spróbuj za minutę.');
  try {
    var arkusz = SpreadsheetApp.getActiveSpreadsheet();
    if (arkusz.getSpreadsheetTimeZone() !== STREFA) arkusz.setSpreadsheetTimeZone(STREFA);
    zbudujTabele(dane).forEach(function (t) { zapiszTabele(arkusz, t); });
    var folder = zapiszKopieDnia(dane);
    zapiszInformacje([
      ['Ostatnia aktualizacja', new Date()],
      ['Zawartość', opis(dane)],
      ['Kopie dzienne na Dysku', folder.getUrl()],
      ['Ważne', 'Dane zmieniaj w aplikacji. Wszystko, co wpiszesz w zakładkach Klienci, Psy i Pobyty, zniknie przy odświeżeniu.'],
    ], 1);
    usunPustaZakladke(arkusz);
  } finally {
    blokada.releaseLock();
  }
}

function opis(dane) {
  return 'Klienci: ' + dane.owners.length + ', psy: ' + dane.dogs.length + ', pobyty: ' + dane.bookings.length + '.';
}

/** Zawartość zakładek: { nazwa, szerokosci, formaty, wiersze } – pierwszy wiersz to nagłówki. */
function zbudujTabele(dane) {
  var TEKST = '@', KWOTA = '#,##0.00', DZIEN = 'dd.mm.yyyy', CHWILA = 'dd.mm.yyyy hh:mm', LICZBA = '0';
  var poPrzyjezdzie = function (a, b) { return Date.parse(a.arrival) - Date.parse(b.arrival); };
  var poNazwie = function (a, b) { return a.name.localeCompare(b.name, 'pl'); };
  var suma = function (lista, f) { return grosze(lista.reduce(function (s, x) { return s + f(x); }, 0)); };
  var doZaplaty = function (b) { return b.status === 'cancelled' ? 0 : Math.max(0, (b.total || 0) - b.paid); };

  var wlasciciele = dane.owners.slice().sort(poNazwie);
  var wlasciciel = {}, pies = {};
  dane.owners.forEach(function (o) { wlasciciel[o.id] = o; });
  dane.dogs.forEach(function (d) { pies[d.id] = d; });
  var aktywne = dane.bookings.filter(function (b) { return b.status !== 'cancelled'; }).sort(poPrzyjezdzie);

  var klienci = wlasciciele.map(function (o) {
    var psy = dane.dogs.filter(function (d) { return d.ownerId === o.id; });
    var pobyty = aktywne.filter(function (b) { return b.ownerId === o.id; });
    return [
      tekst(o.name), tekst(o.phone), tekst(psy.map(function (d) { return d.name; }).join(', ')), psy.length, pobyty.length,
      data(pobyty[0]), data(pobyty[pobyty.length - 1]),
      suma(pobyty, function (b) { return b.total || 0; }), suma(pobyty, function (b) { return b.paid; }), suma(pobyty, doZaplaty), tekst(o.notes),
    ];
  });

  var psy = [];
  wlasciciele.forEach(function (o) {
    dane.dogs.filter(function (d) { return d.ownerId === o.id; }).sort(poNazwie).forEach(function (d) {
      var pobyty = aktywne.filter(function (b) { return b.dogIds.indexOf(d.id) >= 0; });
      var nieznana = (d.notes || '').indexOf(BRAK_DANYCH_PSA) === 0;
      psy.push([
        tekst(d.name), tekst(o.name), tekst(o.phone), nieznana ? 'nieznana' : WIELKOSC[d.size], tekst(d.weight), tekst(d.breed),
        pobyty.length, data(pobyty[pobyty.length - 1]), tekst(d.notes),
      ]);
    });
  });

  // najnowsze na górze
  var pobyty = dane.bookings.slice().sort(poPrzyjezdzie).reverse().map(function (b) {
    var o = wlasciciel[b.ownerId] || { name: '', phone: '' };
    var opieka = podzielUwagi(b.notes);
    var bezCeny = b.total === null || b.total === undefined;
    return [
      new Date(b.arrival), new Date(b.departure), b.kennel,
      tekst(b.dogIds.map(function (id) { return pies[id] ? pies[id].name : '?'; }).join(', ')), tekst(o.name), tekst(o.phone), STATUS[b.status],
      bezCeny ? '' : b.total, b.deposit, b.paid, bezCeny && b.status !== 'cancelled' ? '' : grosze(doZaplaty(b)),
      tekst(opieka.food), tekst(opieka.meds), tekst(opieka.info), tekst(b.createdBy),
    ];
  });

  return [
    {
      nazwa: 'Klienci', szerokosci: [210, 120, 180, 90, 110, 115, 115, 130, 110, 115, 260],
      formaty: [TEKST, TEKST, TEKST, LICZBA, LICZBA, DZIEN, DZIEN, KWOTA, KWOTA, KWOTA, TEKST],
      wiersze: [['Klient', 'Telefon', 'Psy', 'Liczba psów', 'Liczba pobytów', 'Pierwszy pobyt', 'Ostatni pobyt', 'Suma za pobyty (zł)', 'Wpłacono (zł)', 'Do zapłaty (zł)', 'Uwagi']].concat(klienci),
    },
    {
      nazwa: 'Psy', szerokosci: [130, 210, 120, 90, 80, 140, 110, 115, 280],
      formaty: [TEKST, TEKST, TEKST, TEKST, TEKST, TEKST, LICZBA, DZIEN, TEKST],
      wiersze: [['Pies', 'Klient', 'Telefon', 'Wielkość', 'Waga (kg)', 'Rasa', 'Liczba pobytów', 'Ostatni pobyt', 'Uwagi']].concat(psy),
    },
    {
      nazwa: 'Pobyty', szerokosci: [130, 130, 55, 160, 210, 120, 115, 90, 95, 105, 115, 220, 220, 260, 200],
      formaty: [CHWILA, CHWILA, LICZBA, TEKST, TEKST, TEKST, TEKST, KWOTA, KWOTA, KWOTA, KWOTA, TEKST, TEKST, TEKST, TEKST],
      wiersze: [['Przyjazd', 'Odbiór', 'Boks', 'Psy', 'Klient', 'Telefon', 'Status', 'Cena (zł)', 'Zaliczka (zł)', 'Wpłacono (zł)', 'Do zapłaty (zł)', 'Karmienie', 'Leki', 'Informacje od właściciela', 'Dodane przez']].concat(pobyty),
    },
  ];
}

/** Karmienie, leki i informacje od właściciela – tak samo jak w aplikacji (src/lib/care.ts). */
function podzielUwagi(uwagi) {
  var pola = { 'Karmienie:': 'food', 'Leki:': 'meds', 'Informacje od właściciela:': 'info' };
  var wynik = { food: '', meds: '', info: '' }, pole = 'info';
  (uwagi || '').replace(/^Dodano głosem: „[^”]*”\s*/, '').split('\n').forEach(function (linia) {
    Object.keys(pola).forEach(function (p) { if (linia.indexOf(p) === 0) { pole = pola[p]; linia = linia.slice(p.length); } });
    wynik[pole] += (wynik[pole] ? '\n' : '') + linia;
  });
  for (var k in wynik) wynik[k] = wynik[k].trim();
  return wynik;
}

function grosze(n) { return Math.round(n * 100) / 100; }
function data(pobyt) { return pobyt ? new Date(pobyt.arrival) : ''; }
/** Tekst zaczynający się od „=” Arkusze uznałyby za formułę – spacja z przodu temu zapobiega. */
function tekst(v) { v = v === null || v === undefined ? '' : String(v); return v.charAt(0) === '=' ? ' ' + v : v; }

function zapiszTabele(arkusz, t) {
  var zakladka = arkusz.getSheetByName(t.nazwa);
  var nowa = !zakladka;
  if (nowa) zakladka = arkusz.insertSheet(t.nazwa, arkusz.getNumSheets());
  var ile = t.wiersze.length, kolumny = t.formaty.length;
  if (zakladka.getMaxRows() < ile) zakladka.insertRowsAfter(zakladka.getMaxRows(), ile - zakladka.getMaxRows());

  // najpierw format (telefon „+48…” ma zostać tekstem), potem wartości, na końcu czyszczenie starych wierszy
  if (ile > 1) zakladka.getRange(2, 1, ile - 1, kolumny).setNumberFormats(t.wiersze.slice(1).map(function () { return t.formaty; }));
  zakladka.getRange(1, 1, ile, kolumny).setValues(t.wiersze);
  var ostatni = zakladka.getLastRow();
  if (ostatni > ile) zakladka.getRange(ile + 1, 1, ostatni - ile, kolumny).clearContent();

  if (nowa) {
    zakladka.getRange(1, 1, 1, kolumny).setFontWeight('bold').setBackground('#E9F4EC').setWrap(true);
    zakladka.setFrozenRows(1);
    t.szerokosci.forEach(function (px, i) { zakladka.setColumnWidth(i + 1, px); });
    zakladka.protect().setDescription('Dane z aplikacji – zmiany wprowadzaj w Psotelgracji').setWarningOnly(true);
  }
}

function zapiszInformacje(wiersze, odWiersza) {
  var arkusz = SpreadsheetApp.getActiveSpreadsheet();
  var zakladka = arkusz.getSheetByName('Informacje');
  if (!zakladka) {
    zakladka = arkusz.insertSheet('Informacje', arkusz.getNumSheets());
    zakladka.setColumnWidth(1, 220).setColumnWidth(2, 560);
  }
  zakladka.getRange(odWiersza, 1, wiersze.length, 2).setValues(wiersze).setNumberFormat('dd.mm.yyyy hh:mm').setHorizontalAlignment('left').setWrap(true);
  zakladka.getRange(odWiersza, 1, wiersze.length, 1).setFontWeight('bold');
  if (odWiersza === 1) zakladka.getRange(6, 1, 2, 2).clearContent(); // udało się: usuwamy informację o wcześniejszym błędzie
}

/** Jeden plik na dzień, w formacie „Przywróć kopię” z Ustawień aplikacji. */
function zapiszKopieDnia(dane) {
  var ustawienia = PropertiesService.getScriptProperties();
  var folder = null;
  try {
    folder = DriveApp.getFolderById(ustawienia.getProperty('FOLDER'));
    if (folder.isTrashed()) folder = null;
  } catch (e) { /* pierwszy raz albo folder usunięty */ }
  if (!folder) {
    // obok arkusza, w tym samym folderze na Dysku
    var nadrzedne = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
    folder = (nadrzedne.hasNext() ? nadrzedne.next() : DriveApp.getRootFolder()).createFolder(FOLDER_KOPII);
    ustawienia.setProperty('FOLDER', folder.getId());
  }

  var nazwa = 'psotelgracja-kopia-' + Utilities.formatDate(new Date(), STREFA, 'yyyy-MM-dd') + '.json';
  if (folder.getFilesByName(nazwa).hasNext()) return folder;
  folder.createFile(nazwa, JSON.stringify(dane, null, 2), 'application/json');

  // zostaje 60 najnowszych kopii; starsze trafiają do kosza (inne pliki w folderze są nietykane)
  var kopie = [], pliki = folder.getFiles();
  while (pliki.hasNext()) {
    var plik = pliki.next();
    if (/^psotelgracja-kopia-\d{4}-\d\d-\d\d\.json$/.test(plik.getName())) kopie.push(plik);
  }
  kopie.sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; }).slice(ILE_KOPII).forEach(function (p) { p.setTrashed(true); });
  return folder;
}

function usunHarmonogram() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'odswiezAutomatycznie') ScriptApp.deleteTrigger(t);
  });
}

/** Nowy plik Google ma pustą zakładkę „Arkusz1” – usuwamy ją tylko wtedy, gdy nic w niej nie ma. */
function usunPustaZakladke(arkusz) {
  ['Arkusz1', 'Sheet1'].forEach(function (nazwa) {
    var z = arkusz.getSheetByName(nazwa);
    if (z && z.getLastRow() === 0 && arkusz.getNumSheets() > 1) arkusz.deleteSheet(z);
  });
}
