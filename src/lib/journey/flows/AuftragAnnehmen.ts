/**
 * useAuftragAnnehmenFlow — the plumbing of the flow « Auftrag annehmen », generated from the plan.
 *
 * Writes `auftraege`: asks `fahrzeug`, `fertigstellungstermin`, `kundenwunsch`, `kilometerstand_annahme`, `mechaniker`, `notizen`; sets `kunde`, `annahmedatum`, `status` itself.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 4)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useAuftragAnnehmenFlow({
 *     steps: { fahrzeug: 1, mechaniker: 2, fertigstellungstermin: 3, kundenwunsch: 3, kilometerstand_annahme: 3, notizen: 3 },
 *     items: { fahrzeug: r => ({ id: r.id, title: fieldText(r, 'kennzeichen') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.fahrzeug.select} {...flow.pick('fahrzeug')} />
 *     <EntitySelectStep {...flow.picks.mechaniker.select} {...flow.pick('mechaniker')} />
 *     <Bound form={flow.forms.auftraege} name="fertigstellungstermin" />
 *     <Bound form={flow.forms.auftraege} name="kundenwunsch" />
 *     <Bound form={flow.forms.auftraege} name="kilometerstand_annahme" />
 *     <Bound form={flow.forms.auftraege} name="notizen" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
 *   </IntentWizardShell>
 */
import { useEffect, useRef, useState } from 'react';
import { readJourneyExtra, writeJourneyExtra } from '@/lib/journey/draft';
import { DOOR_PARENTS, nounOne } from '@/config/plan';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type SummaryItem,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { readOnly } from '@/lib/journey/port';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type AuftragAnnehmenFieldKey = 'fahrzeug' | 'fertigstellungstermin' | 'kilometerstand_annahme' | 'kundenwunsch' | 'mechaniker' | 'notizen';

export interface AuftragAnnehmenForms {
  auftraege: StepForm<'auftraege'>;
}

// Alias so the option generics stay readable.
type Key = AuftragAnnehmenFieldKey;

export interface AuftragAnnehmenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    fahrzeug?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    mechaniker?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    fahrzeug?: (record: JourneyRecord) => boolean;
    mechaniker?: (record: JourneyRecord) => boolean;
  };
}

const DEFAULT_STEPS: Record<string, number> = {"fahrzeug": 1, "fertigstellungstermin": 3, "kilometerstand_annahme": 3, "kundenwunsch": 3, "mechaniker": 2, "notizen": 3};
/** The door a page of this flow reads through — one stable object, no write on it. */
const flowReadPort = readOnly(servicePort);

export const AUFTRAGANNEHMEN_REVIEW_STEP = 4;

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
// local calendar day — the ISO-string of a Date is UTC and flips the date in the evening (J-7)
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm): boolean {
  return form.keys.some(k => !isEmptyValue(form.values[k]));
}

export function useAuftragAnnehmenFlow(options: AuftragAnnehmenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const auftraege = useStepForm('auftraege', {
    fields: ["fahrzeug", "fertigstellungstermin", "kundenwunsch", "kilometerstand_annahme", "mechaniker", "notizen"],
    steps: only(steps, ["fahrzeug", "fertigstellungstermin", "kundenwunsch", "kilometerstand_annahme", "mechaniker", "notizen"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["fahrzeug", "fertigstellungstermin", "kundenwunsch", "kilometerstand_annahme", "mechaniker", "notizen"]),
    messages: only(options.messages as Record<string, string> | undefined, ["fahrzeug", "fertigstellungstermin", "kundenwunsch", "kilometerstand_annahme", "mechaniker", "notizen"]),
  });
  const forms: AuftragAnnehmenForms = { auftraege };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [auftraege];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    fahrzeug: useRecordSearch(servicePort, 'fahrzeuge', withPickPolicy('fahrzeug', {
      searchFields: ["kennzeichen", "marke", "modell"] as never,
      where: options.where?.fahrzeug,
      toItem: options.items?.fahrzeug as never,
      claim: 'auftraege.fahrzeug',
    })),
    mechaniker: useRecordSearch(servicePort, 'mitarbeiter', withPickPolicy('mechaniker', {
      searchFields: ["vorname", "nachname"] as never,
      filter: "r.v_rolle == 'mechaniker' and r.v_status == 'aktiv'",
      where: (r: JourneyRecord) => ((fieldLookup(r, "rolle")?.key ?? null) === "mechaniker" && (fieldLookup(r, "status")?.key ?? null) === "aktiv") && (options.where?.mechaniker?.(r) ?? true),
      toItem: options.items?.mechaniker as never,
      claim: 'auftraege.mechaniker',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:auftrag-annehmen:read:${entity}`);
  // a fixed value the flow sets itself, as a review row with the link that changes it
  const setting = (entity: EntityKey, field: string, value: unknown): SummaryItem => ({
    key: `setting:${entity}.${field}`, label: labelOf(entity, field),
    value: optionsOf(entity, field).find(o => o.key === String(value))?.label ?? String(value ?? ''),
    href: `#/verwaltung/anwendung?line=intent:auftrag-annehmen:write:${entity}.${field}`,
  });
  // the numbers a choice is made with: how many `positionen` point at each card, per `positionstyp`
  const [tally_mechaniker, setTally_mechaniker] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => {
    let alive = true;
    servicePort.list('positionen').then(rows => {
      const out: Record<string, Record<string, number>> = {};
      for (const r of rows) {
        const id = fieldRef(r, 'mechaniker');
        const k = fieldLookup(r, 'positionstyp')?.key;
        if (!id || !k) continue;
        (out[id] ??= {})[k] = (out[id][k] ?? 0) + 1;
      }
      if (alive) setTally_mechaniker(out);
    }).catch(() => { /* the cards stay without numbers — the pick itself still works */ });
    return () => { alive = false; };
  }, []);
  const withTally_mechaniker = <T extends { id: string; stats?: { label: string; value: string | number }[] }>(items: T[]): T[] => items.map(it => ({
    ...it,
    stats: [...optionsOf('positionen', 'positionstyp').slice(0, 3).map(o => ({ label: o.label, value: tally_mechaniker[it.id]?.[o.key] ?? 0 })), ...(it.stats ?? [])],
  }));
  const picks = {
    fahrzeug: { ...searches.fahrzeug, select: { ...searches.fahrzeug.select, create: true as boolean, hint: hintFor('fahrzeug', 'fahrzeuge', null as PickWhere | null) } },
    mechaniker: { ...searches.mechaniker, select: { ...searches.mechaniker.select, items: withTally_mechaniker(searches.mechaniker.select.items), create: false as boolean, hint: hintFor('mechaniker', 'mitarbeiter', {"conditions": [{"field": "rolle", "op": "eq", "value": "mechaniker"}, {"field": "status", "op": "eq", "value": "aktiv"}], "mode": "all"} as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'auftraege', entity: 'auftraege', form: auftraege, label: nounOne('auftraege', entityLabel('auftraege')), primary: true,
      values: (): FormValues => ({
        kunde: policyFixedValue('auftraege', 'kunde') ?? fromPick(picks.fahrzeug, forms.auftraege, "fahrzeug", r => fieldRef(r, "halter")),
        annahmedatum: policyFixedValue('auftraege', 'annahmedatum') ?? todayIso(),
        status: policyFixedValue('auftraege', 'status') ?? "angenommen",
      }),

      // the review shows what this step sets itself — changeable on „Deine Anwendung“, not here
      settings: () => [setting('auftraege', 'status', policyFixedValue('auftraege', 'status') ?? "angenommen")],

      // the planner's assumptions that first act here — shown once with „Passt“ / „ändern“
      notices: () => [{"assumed": "A-2026-001", "id": "nummer-format-auftrag", "question": "Stimmt das Muster der Auftragsnummer?"}],
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'auftrag-annehmen', onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
    void pickKey; void rec;
  };

  // Opened with `?<field>=<value>` for a field this flow asks — a dashboard
  // link that pre-picks the event, a form that hands the question on (J-2):
  // a typed field takes the value while it is empty (a draft wins), a pick
  // loads the record, takes it into the pick and selects it WITH its name.
  // `initial` with a bare record id gets its name the same way.
  const [linkedParams] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? ''));
  useEffect(() => {
    let on = true;
    const coerce = (form: StepForm, key: string, raw: string): unknown => {
      const kind = form.rules[key]?.kind;
      if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
      if (kind === 'bool') return raw === 'true' || raw === '1' || raw === 'ja';
      return raw;
    };
    { const v = linkedParams.get('fertigstellungstermin'); if (v !== null && isEmptyValue(auftraege.get('fertigstellungstermin'))) (auftraege.set as (k: string, v: unknown) => void)('fertigstellungstermin', coerce(auftraege, 'fertigstellungstermin', v)); }
    { const v = linkedParams.get('kundenwunsch'); if (v !== null && isEmptyValue(auftraege.get('kundenwunsch'))) (auftraege.set as (k: string, v: unknown) => void)('kundenwunsch', coerce(auftraege, 'kundenwunsch', v)); }
    { const v = linkedParams.get('kilometerstand_annahme'); if (v !== null && isEmptyValue(auftraege.get('kilometerstand_annahme'))) (auftraege.set as (k: string, v: unknown) => void)('kilometerstand_annahme', coerce(auftraege, 'kilometerstand_annahme', v)); }
    { const v = linkedParams.get('notizen'); if (v !== null && isEmptyValue(auftraege.get('notizen'))) (auftraege.set as (k: string, v: unknown) => void)('notizen', coerce(auftraege, 'notizen', v)); }
    {
      const cur = forms.auftraege.get('fahrzeug');
      const fromLink = linkedParams.get('fahrzeug');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.auftraege.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('fahrzeuge', id).then(rec => {
        if (!on || !rec) return;
        picks.fahrzeug.adopt(rec);
        const name = picks.fahrzeug.labelOf(rec.id) ?? rec.id;
        (forms.auftraege.set as (k: string, v: unknown, l?: string) => void)('fahrzeug', rec.id, name);
        prefillFrom('fahrzeug', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.auftraege.get('mechaniker');
      const fromLink = linkedParams.get('mechaniker');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.auftraege.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('mitarbeiter', id).then(rec => {
        if (!on || !rec) return;
        picks.mechaniker.adopt(rec);
        const name = picks.mechaniker.labelOf(rec.id) ?? rec.id;
        (forms.auftraege.set as (k: string, v: unknown, l?: string) => void)('mechaniker', rec.id, name);
        prefillFrom('mechaniker', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: AuftragAnnehmenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined; recordOf?(id: string): JourneyRecord | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => {
        (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id));
        const rec = search?.recordOf?.(id);
        if (rec) prefillFrom(field, rec);
      },
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: AuftragAnnehmenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  return {
    slug: 'auftrag-annehmen' as const,
    draftKey: 'auftrag-annehmen' as const,    entity: 'auftraege' as const,
    form: auftraege,
    forms, formList, picks, submit, steps,    reviewStep: AUFTRAGANNEHMEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    // READ ONLY (list, count, get): the hook's submit plan is the one way this flow
    // writes — `flow.port.create` / `.update` do not exist, in the type or at runtime.
    port: flowReadPort,
  };
}

export type AuftragAnnehmenFlow = ReturnType<typeof useAuftragAnnehmenFlow>;
