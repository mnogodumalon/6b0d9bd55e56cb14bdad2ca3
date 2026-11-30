import type { Auftraege, Fahrzeuge, Positionen, Rechnungen } from './app';

export type EnrichedFahrzeuge = Fahrzeuge & {
  halterName: string;
};

export type EnrichedAuftraege = Auftraege & {
  fahrzeugName: string;
  kundeName: string;
  mechanikerName: string;
};

export type EnrichedPositionen = Positionen & {
  auftragName: string;
  mechanikerName: string;
  teilName: string;
};

export type EnrichedRechnungen = Rechnungen & {
  auftragName: string;
  kundeName: string;
};
