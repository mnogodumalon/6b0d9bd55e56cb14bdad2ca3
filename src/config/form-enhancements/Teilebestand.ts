// Auto-generated. Per-entity form-enhancements config for "Teilebestand".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [{"row": ["artikelnummer", "bezeichnung"], "cols": "1fr 2fr"}, "hersteller", {"row": ["verkaufspreis", "einkaufspreis"], "cols": "1fr 1fr"}, {"row": ["bestand", "mindestbestand"], "cols": "1fr 1fr"}, "lagerplatz"],
  defaults: {},
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
