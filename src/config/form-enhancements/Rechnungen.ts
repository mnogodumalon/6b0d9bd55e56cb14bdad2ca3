// Auto-generated. Per-entity form-enhancements config for "Rechnungen".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["rechnungsnummer", "auftrag", "kunde", {"row": ["rechnungsdatum", "faelligkeit"], "cols": "1fr 1fr"}, "status", {"row": ["nettobetrag", "mwst"], "cols": "1fr 1fr"}, "bruttobetrag", "zahlungseingang"],
  defaults: {
    'rechnungsdatum': { kind: 'today' },
    'faelligkeit': { kind: 'todayOffset', days: 14 },
    'status': { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
