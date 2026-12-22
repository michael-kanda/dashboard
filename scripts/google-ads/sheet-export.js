/* eslint-disable @typescript-eslint/no-unused-vars -- Google-Ads-Script: main() startet Google Ads, nicht das Dashboard */
// ═══════════════════════════════════════════════════════════════
// Google Ads → Google Sheet Export
// ═══════════════════════════════════════════════════════════════
//
// EINRICHTUNG:
//
// 1. Neues Google Sheet anlegen
// 2. Sheet mit dem Service-Account teilen (Lesezugriff reicht):
//    → dieselbe E-Mail-Adresse wie für GA4
// 3. Dieses Script im Google-Ads-Account einfügen:
//    → Tools & Einstellungen → Bulk-Aktionen → Scripts
// 4. SPREADSHEET_URL unten anpassen
// 5. Script autorisieren und Zeitplan einrichten (täglich, z.B. 06:00)
//
// Das Script schreibt 4 Tabs mit Tagesdaten (Zeitraum: LOOKBACK_DAYS):
//   • Kampagnen
//   • Anzeigengruppen
//   • Anzeigen
//   • Suchanfragen
//
// Das Dashboard liest die Daten über die Google Sheets API
// und aggregiert sie für den gewählten Zeitraum.
//
// Hinweise:
//   • Auch entfernte Kampagnen/Anzeigengruppen/Anzeigen werden
//     exportiert, damit Kosten in vergangenen Zeiträumen stimmen.
//   • Schlägt eine Abfrage fehl, bleibt der jeweilige Tab unverändert
//     (kein leerer Tab, keine 0-€-Werte im Dashboard).
//   • Performance Max hat keine Anzeigengruppen und keine
//     Suchanfragen – diese Tabs sind daher kleiner als „Kampagnen“.
//   • „Conversions“ zählt am Tag des Anzeigen-Klicks (wie in Google
//     Ads), „Conversions (nach Conv.-Zeit)“ am Tag der Anfrage bzw.
//     des Kaufs. Das Dashboard nimmt die zweite Spalte für den
//     Kalender „Wann kommen Ihre Besucher?“ und den Verlauf, die
//     erste für die Summen.
// ═══════════════════════════════════════════════════════════════

// ── KONFIGURATION ──────────────────────────────────────────────
var SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/HIER-SHEET-ID-EINTRAGEN/edit';
var LOOKBACK_DAYS = 730;              // 24 Monate – passend zum Dashboard DatePicker
var SEARCH_TERMS_LOOKBACK_DAYS = 730; // bei Zeitüberschreitung z.B. auf 400 senken
// ───────────────────────────────────────────────────────────────

function main() {
  var ss = SpreadsheetApp.openByUrl(SPREADSHEET_URL);
  var tz = AdsApp.currentAccount().getTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var dateClause = buildDateClause(tz, today, LOOKBACK_DAYS);
  var searchTermDateClause = buildDateClause(tz, today, SEARCH_TERMS_LOOKBACK_DAYS);

  // ── Tab 1: Kampagnen ──────────────────────────────────────────
  // metrics.conversions_by_conversion_date: mit segments.date ist das
  // Datum der Tag der Conversion, nicht der Tag des Klicks.
  exportReport(ss, 'Kampagnen',
    'SELECT segments.date, campaign.name, campaign.status, ' +
    'metrics.impressions, metrics.clicks, metrics.cost_micros, ' +
    'metrics.average_cpc, metrics.interaction_rate, metrics.conversions, ' +
    'metrics.conversions_by_conversion_date ' +
    'FROM campaign ' +
    'WHERE ' + dateClause + ' ' +
    'ORDER BY segments.date DESC',
    ['Datum', 'Kampagne', 'Status', 'Impressionen', 'Klicks', 'Kosten', 'CPC', 'Interaktionsrate', 'Conversions',
     'Conversions (nach Conv.-Zeit)'],
    function(row) {
      return [
        row.segments.date,
        row.campaign.name,
        row.campaign.status,
        toNumber(row.metrics.impressions),
        toNumber(row.metrics.clicks),
        microsToCurrency(row.metrics.costMicros),
        microsToCurrency(row.metrics.averageCpc),
        toPercent(row.metrics.interactionRate),
        toNumber(row.metrics.conversions),
        toNumber(row.metrics.conversionsByConversionDate)
      ];
    }
  );

  // ── Tab 2: Anzeigengruppen ────────────────────────────────────
  exportReport(ss, 'Anzeigengruppen',
    'SELECT segments.date, campaign.name, ad_group.name, ad_group.status, ' +
    'metrics.impressions, metrics.clicks, metrics.cost_micros, ' +
    'metrics.average_cpc, metrics.interaction_rate, metrics.conversions ' +
    'FROM ad_group ' +
    'WHERE ' + dateClause + ' ' +
    'ORDER BY segments.date DESC',
    ['Datum', 'Kampagne', 'Anzeigengruppe', 'Status', 'Impressionen', 'Klicks', 'Kosten', 'CPC', 'Interaktionsrate', 'Conversions'],
    function(row) {
      return [
        row.segments.date,
        row.campaign.name,
        row.adGroup.name,
        row.adGroup.status,
        toNumber(row.metrics.impressions),
        toNumber(row.metrics.clicks),
        microsToCurrency(row.metrics.costMicros),
        microsToCurrency(row.metrics.averageCpc),
        toPercent(row.metrics.interactionRate),
        toNumber(row.metrics.conversions)
      ];
    }
  );

  // ── Tab 3: Anzeigen ───────────────────────────────────────────
  exportReport(ss, 'Anzeigen',
    'SELECT segments.date, campaign.name, ad_group.name, ' +
    'ad_group_ad.ad.id, ad_group_ad.ad.type, ad_group_ad.ad.name, ' +
    'ad_group_ad.ad.responsive_search_ad.headlines, ' +
    'metrics.impressions, metrics.clicks, metrics.cost_micros, ' +
    'metrics.average_cpc, metrics.interaction_rate, metrics.conversions ' +
    'FROM ad_group_ad ' +
    'WHERE ' + dateClause + ' ' +
    'ORDER BY segments.date DESC',
    ['Datum', 'Kampagne', 'Anzeigengruppe', 'AnzeigenID', 'AnzeigenTyp', 'AnzeigenName',
     'Impressionen', 'Klicks', 'Kosten', 'CPC', 'Interaktionsrate', 'Conversions'],
    function(row) {
      var ad = row.adGroupAd.ad;
      var adName = ad.name;

      // RSA: erste (bis zu zwei) Headlines als Titel verwenden
      if ((!adName || adName === '') && ad.responsiveSearchAd) {
        try {
          var headlines = ad.responsiveSearchAd.headlines;
          if (headlines && headlines.length > 0) {
            adName = headlines[0].text || '';
            if (headlines.length > 1 && headlines[1].text) {
              adName += ' | ' + headlines[1].text;
            }
          }
        } catch (e) { /* Headline-Zugriff fehlgeschlagen, Fallback unten */ }
      }

      // Fallback: Typ + ID
      if (!adName || adName === '') {
        adName = formatAdType(ad.type) + ' #' + ad.id;
      }

      return [
        row.segments.date,
        row.campaign.name,
        row.adGroup.name,
        String(ad.id),
        formatAdType(ad.type),
        adName,
        toNumber(row.metrics.impressions),
        toNumber(row.metrics.clicks),
        microsToCurrency(row.metrics.costMicros),
        microsToCurrency(row.metrics.averageCpc),
        toPercent(row.metrics.interactionRate),
        toNumber(row.metrics.conversions)
      ];
    }
  );

  // ── Tab 4: Suchanfragen ───────────────────────────────────────
  // Nach Datum sortiert: Falls je etwas abgeschnitten wird, dann
  // nur die ältesten Tage – nicht zufällig Begriffe quer durch alle Zeiträume.
  exportReport(ss, 'Suchanfragen',
    'SELECT segments.date, campaign.name, ad_group.name, ' +
    'search_term_view.search_term, ' +
    'metrics.impressions, metrics.clicks, metrics.cost_micros, ' +
    'metrics.average_cpc, metrics.interaction_rate, metrics.conversions ' +
    'FROM search_term_view ' +
    'WHERE ' + searchTermDateClause + ' AND metrics.clicks > 0 ' +
    'ORDER BY segments.date DESC',
    ['Datum', 'Kampagne', 'Anzeigengruppe', 'Suchanfrage',
     'Impressionen', 'Klicks', 'Kosten', 'CPC', 'Interaktionsrate', 'Conversions'],
    function(row) {
      return [
        row.segments.date,
        row.campaign.name,
        row.adGroup.name,
        row.searchTermView.searchTerm,
        toNumber(row.metrics.impressions),
        toNumber(row.metrics.clicks),
        microsToCurrency(row.metrics.costMicros),
        microsToCurrency(row.metrics.averageCpc),
        toPercent(row.metrics.interactionRate),
        toNumber(row.metrics.conversions)
      ];
    }
  );

  // ── Meta-Tab: Letzte Aktualisierung ───────────────────────────
  var metaSheet = ss.getSheetByName('_meta') || ss.insertSheet('_meta');
  metaSheet.clear();
  metaSheet.getRange('A:B').setNumberFormat('@');
  metaSheet.getRange(1, 1, 5, 2).setValues([
    ['Schlüssel', 'Wert'],
    ['Letzte Aktualisierung', today],
    ['Account', AdsApp.currentAccount().getName()],
    ['Account-ID', AdsApp.currentAccount().getCustomerId()],
    ['Zeitraum', LOOKBACK_DAYS + ' Tage bis ' + today]
  ]);

  Logger.log('✅ Export abgeschlossen: ' + today);
}

// ── Hilfsfunktionen ─────────────────────────────────────────────

/**
 * Erzeugt die Datumsbedingung für die letzten `days` Tage bis heute.
 */
function buildDateClause(tz, today, days) {
  var start = Utilities.formatDate(
    new Date(new Date().getTime() - days * 86400000), tz, 'yyyy-MM-dd'
  );
  return 'segments.date BETWEEN "' + start + '" AND "' + today + '"';
}

/**
 * Fragt zuerst alle Daten ab und überschreibt den Tab nur bei Erfolg.
 * So bleibt bei einem Fehler der letzte gültige Stand erhalten.
 */
function exportReport(ss, tabName, query, headers, rowMapper) {
  var rows = [];
  try {
    var results = AdsApp.search(query);
    while (results.hasNext()) {
      var row = results.next();
      try {
        rows.push(rowMapper(row));
      } catch (e) {
        Logger.log('⚠️ Zeile übersprungen in ' + tabName + ': ' + e.message);
      }
    }
  } catch (e) {
    Logger.log('❌ Fehler bei ' + tabName + ': ' + e.message + ' – Tab bleibt unverändert');
    return;
  }

  var sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
  sheet.clear();
  sheet.getRange('A:A').setNumberFormat('@'); // Datum als Text (yyyy-MM-dd)
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }

  Logger.log('  ' + tabName + ': ' + rows.length + ' Zeilen');
}

/**
 * Wandelt API-Werte (teils als Text geliefert) in Zahlen um.
 */
function toNumber(value) {
  var n = Number(value);
  return isFinite(n) ? n : 0;
}

/**
 * Konvertiert Micros (z.B. 1230000) in Euro (1.23).
 */
function microsToCurrency(micros) {
  var n = toNumber(micros);
  if (!n) return 0;
  return Math.round(n / 10000) / 100; // 2 Dezimalstellen
}

/**
 * Konvertiert Fraction (z.B. 0.1052) in Prozent (10.52).
 */
function toPercent(fraction) {
  var n = toNumber(fraction);
  if (!n) return 0;
  return Math.round(n * 10000) / 100; // 2 Dezimalstellen
}

/**
 * Gibt einen lesbaren Anzeigentyp zurück.
 */
function formatAdType(type) {
  var types = {
    'RESPONSIVE_SEARCH_AD': 'RSA',
    'EXPANDED_TEXT_AD': 'ETA',
    'RESPONSIVE_DISPLAY_AD': 'RDA',
    'CALL_AD': 'Call',
    'IMAGE_AD': 'Image',
    'VIDEO_AD': 'Video',
    'SHOPPING_PRODUCT_AD': 'Shopping',
    'APP_AD': 'App',
    'SMART_CAMPAIGN_AD': 'Smart'
  };
  return types[type] || type || 'Unbekannt';
}
