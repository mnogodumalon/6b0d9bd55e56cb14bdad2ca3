// Auto-generated. Per-entity form-enhancements config for "Positionen".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["bezeichnung", "auftrag", "positionstyp", {"row": ["menge", "einzelpreis"], "cols": "1fr 1fr"}, "gesamtpreis", {"row": ["mechaniker", "dauer_stunden"], "cols": "2fr 1fr"}, "teil"],
  defaults: {
    'menge': { kind: 'literal', value: 1 },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
