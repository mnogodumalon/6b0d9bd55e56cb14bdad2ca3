import type { EnrichedAuftraege, EnrichedFahrzeuge, EnrichedPositionen, EnrichedRechnungen } from '@/types/enriched';
import type { Auftraege, Fahrzeuge, Kunden, Mitarbeiter, Positionen, Rechnungen, Teilebestand } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { displayPart } from '@/lib/journey/rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveDisplay(url: unknown, map: Map<string, any>, ...fields: string[]): string {
  if (!url) return '';
  const id = extractRecordId(url);
  if (!id) return '';
  const r = map.get(id);
  if (!r) return '';
  return fields.map(f => displayPart(r.fields[f])).filter(Boolean).join(' ').trim();
}

interface FahrzeugeMaps {
  kundenMap: Map<string, Kunden>;
}

export function enrichFahrzeuge(
  fahrzeuge: Fahrzeuge[],
  maps: FahrzeugeMaps
): EnrichedFahrzeuge[] {
  return fahrzeuge.map(r => ({
    ...r,
    halterName: resolveDisplay(r.fields.halter, maps.kundenMap, 'vorname', 'nachname'),
  }));
}

interface AuftraegeMaps {
  fahrzeugeMap: Map<string, Fahrzeuge>;
  kundenMap: Map<string, Kunden>;
  mitarbeiterMap: Map<string, Mitarbeiter>;
}

export function enrichAuftraege(
  auftraege: Auftraege[],
  maps: AuftraegeMaps
): EnrichedAuftraege[] {
  return auftraege.map(r => ({
    ...r,
    fahrzeugName: resolveDisplay(r.fields.fahrzeug, maps.fahrzeugeMap, 'kennzeichen'),
    kundeName: resolveDisplay(r.fields.kunde, maps.kundenMap, 'vorname', 'nachname'),
    mechanikerName: resolveDisplay(r.fields.mechaniker, maps.mitarbeiterMap, 'vorname', 'nachname'),
  }));
}

interface PositionenMaps {
  auftraegeMap: Map<string, Auftraege>;
  mitarbeiterMap: Map<string, Mitarbeiter>;
  teilebestandMap: Map<string, Teilebestand>;
}

export function enrichPositionen(
  positionen: Positionen[],
  maps: PositionenMaps
): EnrichedPositionen[] {
  return positionen.map(r => ({
    ...r,
    auftragName: resolveDisplay(r.fields.auftrag, maps.auftraegeMap, 'auftragsnummer'),
    mechanikerName: resolveDisplay(r.fields.mechaniker, maps.mitarbeiterMap, 'vorname', 'nachname'),
    teilName: resolveDisplay(r.fields.teil, maps.teilebestandMap, 'bezeichnung'),
  }));
}

interface RechnungenMaps {
  auftraegeMap: Map<string, Auftraege>;
  kundenMap: Map<string, Kunden>;
}

export function enrichRechnungen(
  rechnungen: Rechnungen[],
  maps: RechnungenMaps
): EnrichedRechnungen[] {
  return rechnungen.map(r => ({
    ...r,
    auftragName: resolveDisplay(r.fields.auftrag, maps.auftraegeMap, 'auftragsnummer'),
    kundeName: resolveDisplay(r.fields.kunde, maps.kundenMap, 'vorname', 'nachname'),
  }));
}
