/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'mitarbeiter'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.mitarbeiter.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.mitarbeiter.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.mitarbeiter.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.mitarbeiter              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   mitarbeiter: vorname, nachname, rolle, stundensatz, status, email  ·  ← auftraege (list + contextual +) · ← positionen (list + contextual +)
 *   kunden: vorname, nachname, firmenname, kundentyp, telefon, email, strasse, hausnummer, …  ·  ← fahrzeuge (list + contextual +) · ← auftraege (list + contextual +) · ← rechnungen (list + contextual +)
 *   teilebestand: artikelnummer, bezeichnung, hersteller, einkaufspreis, verkaufspreis, bestand, mindestbestand, lagerplatz  ·  ← positionen (list + contextual +)
 *   fahrzeuge: kennzeichen, marke, modell, erstzulassung, kilometerstand, fahrgestellnummer, hu_faellig, halter  ·  → kunden · ← auftraege (list + contextual +)
 *   auftraege: auftragsnummer, fahrzeug, kunde, annahmedatum, fertigstellungstermin, kundenwunsch, status, mechaniker, …  ·  → fahrzeuge · → kunden · → mitarbeiter · ← positionen (list + contextual +) · ← rechnungen (list + contextual +)
 *   positionen: auftrag, positionstyp, bezeichnung, menge, einzelpreis, gesamtpreis, mechaniker, dauer_stunden, …  ·  → auftraege · → mitarbeiter · → teilebestand
 *   rechnungen: rechnungsnummer, auftrag, kunde, rechnungsdatum, faelligkeit, nettobetrag, mwst, bruttobetrag, …  ·  → auftraege · → kunden
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { Mitarbeiter, Kunden, Teilebestand, Fahrzeuge, Auftraege, Positionen, Rechnungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichFahrzeuge, enrichAuftraege, enrichPositionen, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedFahrzeuge, EnrichedAuftraege, EnrichedPositionen, EnrichedRechnungen } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { MitarbeiterDialog, type MitarbeiterDialogDefaults } from '@/components/dialogs/MitarbeiterDialog';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { KundenDialog, type KundenDialogDefaults } from '@/components/dialogs/KundenDialog';
import { KundenDetails } from '@/components/details/KundenDetails';
import { TeilebestandDialog, type TeilebestandDialogDefaults } from '@/components/dialogs/TeilebestandDialog';
import { TeilebestandDetails } from '@/components/details/TeilebestandDetails';
import { FahrzeugeDialog, type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { PositionenDialog, type PositionenDialogDefaults } from '@/components/dialogs/PositionenDialog';
import { PositionenDetails } from '@/components/details/PositionenDetails';
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'mitarbeiter'; record: Mitarbeiter }
  | { type: 'kunden'; record: Kunden }
  | { type: 'teilebestand'; record: Teilebestand }
  | { type: 'fahrzeuge'; record: EnrichedFahrzeuge }
  | { type: 'auftraege'; record: EnrichedAuftraege }
  | { type: 'positionen'; record: EnrichedPositionen }
  | { type: 'rechnungen'; record: EnrichedRechnungen };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  mitarbeiter: EntityCrudApi<Mitarbeiter, MitarbeiterDialogDefaults>;
  kunden: EntityCrudApi<Kunden, KundenDialogDefaults>;
  teilebestand: EntityCrudApi<Teilebestand, TeilebestandDialogDefaults>;
  fahrzeuge: EntityCrudApi<Fahrzeuge, FahrzeugeDialogDefaults>;
  auftraege: EntityCrudApi<Auftraege, AuftraegeDialogDefaults>;
  positionen: EntityCrudApi<Positionen, PositionenDialogDefaults>;
  rechnungen: EntityCrudApi<Rechnungen, RechnungenDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { mitarbeiter: Mitarbeiter[]; kunden: Kunden[]; teilebestand: Teilebestand[]; fahrzeuge: EnrichedFahrzeuge[]; auftraege: EnrichedAuftraege[]; positionen: EnrichedPositionen[]; rechnungen: EnrichedRechnungen[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [mitarbeiterDialog, setMitarbeiterDialog] = useState<{ defaults?: MitarbeiterDialogDefaults; editing?: Mitarbeiter } | null>(null);
  const [kundenDialog, setKundenDialog] = useState<{ defaults?: KundenDialogDefaults; editing?: Kunden } | null>(null);
  const [teilebestandDialog, setTeilebestandDialog] = useState<{ defaults?: TeilebestandDialogDefaults; editing?: Teilebestand } | null>(null);
  const [fahrzeugeDialog, setFahrzeugeDialog] = useState<{ defaults?: FahrzeugeDialogDefaults; editing?: Fahrzeuge } | null>(null);
  const [auftraegeDialog, setAuftraegeDialog] = useState<{ defaults?: AuftraegeDialogDefaults; editing?: Auftraege } | null>(null);
  const [positionenDialog, setPositionenDialog] = useState<{ defaults?: PositionenDialogDefaults; editing?: Positionen } | null>(null);
  const [rechnungenDialog, setRechnungenDialog] = useState<{ defaults?: RechnungenDialogDefaults; editing?: Rechnungen } | null>(null);
  const enrichedFahrzeuge = useMemo(() => enrichFahrzeuge(data.fahrzeuge, { kundenMap: data.kundenMap }), [data.fahrzeuge, data.kundenMap]);
  const enrichedAuftraege = useMemo(() => enrichAuftraege(data.auftraege, { fahrzeugeMap: data.fahrzeugeMap, kundenMap: data.kundenMap, mitarbeiterMap: data.mitarbeiterMap }), [data.auftraege, data.fahrzeugeMap, data.kundenMap, data.mitarbeiterMap]);
  const enrichedPositionen = useMemo(() => enrichPositionen(data.positionen, { auftraegeMap: data.auftraegeMap, mitarbeiterMap: data.mitarbeiterMap, teilebestandMap: data.teilebestandMap }), [data.positionen, data.auftraegeMap, data.mitarbeiterMap, data.teilebestandMap]);
  const enrichedRechnungen = useMemo(() => enrichRechnungen(data.rechnungen, { auftraegeMap: data.auftraegeMap, kundenMap: data.kundenMap }), [data.rechnungen, data.auftraegeMap, data.kundenMap]);

  function detailMitarbeiter(record: Mitarbeiter, push = false) {
    const item: OverlayItem = { type: 'mitarbeiter', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitMitarbeiter(fields: Mitarbeiter['fields']) {
    const editing = mitarbeiterDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setMitarbeiter(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateMitarbeiterEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('mitarbeiter')} — ${t('crud_updated')}`, async () => {
        data.setMitarbeiter(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateMitarbeiterEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('mitarbeiter', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createMitarbeiterEntry(fields);
      undoToast(`${appLabel('mitarbeiter')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('mitarbeiter', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailKunden(record: Kunden, push = false) {
    const item: OverlayItem = { type: 'kunden', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitKunden(fields: Kunden['fields']) {
    const editing = kundenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setKunden(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateKundenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('kunden')} — ${t('crud_updated')}`, async () => {
        data.setKunden(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateKundenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('kunden', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createKundenEntry(fields);
      undoToast(`${appLabel('kunden')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('kunden', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailTeilebestand(record: Teilebestand, push = false) {
    const item: OverlayItem = { type: 'teilebestand', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitTeilebestand(fields: Teilebestand['fields']) {
    const editing = teilebestandDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setTeilebestand(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateTeilebestandEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('teilebestand')} — ${t('crud_updated')}`, async () => {
        data.setTeilebestand(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateTeilebestandEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('teilebestand', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createTeilebestandEntry(fields);
      undoToast(`${appLabel('teilebestand')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('teilebestand', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailFahrzeuge(record: Fahrzeuge, push = false) {
    const rec = enrichedFahrzeuge.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'fahrzeuge', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitFahrzeuge(fields: Fahrzeuge['fields']) {
    const editing = fahrzeugeDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setFahrzeuge(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateFahrzeugeEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('fahrzeuge')} — ${t('crud_updated')}`, async () => {
        data.setFahrzeuge(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateFahrzeugeEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('fahrzeuge', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createFahrzeugeEntry(fields);
      undoToast(`${appLabel('fahrzeuge')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('fahrzeuge', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailAuftraege(record: Auftraege, push = false) {
    const rec = enrichedAuftraege.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'auftraege', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitAuftraege(fields: Auftraege['fields']) {
    const editing = auftraegeDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setAuftraege(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateAuftraegeEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('auftraege')} — ${t('crud_updated')}`, async () => {
        data.setAuftraege(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateAuftraegeEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('auftraege', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createAuftraegeEntry(fields);
      undoToast(`${appLabel('auftraege')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('auftraege', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailPositionen(record: Positionen, push = false) {
    const rec = enrichedPositionen.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'positionen', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitPositionen(fields: Positionen['fields']) {
    const editing = positionenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setPositionen(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updatePositionenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('positionen')} — ${t('crud_updated')}`, async () => {
        data.setPositionen(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updatePositionenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('positionen', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createPositionenEntry(fields);
      undoToast(`${appLabel('positionen')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('positionen', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailRechnungen(record: Rechnungen, push = false) {
    const rec = enrichedRechnungen.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'rechnungen', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitRechnungen(fields: Rechnungen['fields']) {
    const editing = rechnungenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setRechnungen(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateRechnungenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('rechnungen')} — ${t('crud_updated')}`, async () => {
        data.setRechnungen(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateRechnungenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('rechnungen', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createRechnungenEntry(fields);
      undoToast(`${appLabel('rechnungen')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('rechnungen', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <MitarbeiterDialog
        open={mitarbeiterDialog !== null}
        onClose={() => setMitarbeiterDialog(null)}
        onSubmit={submitMitarbeiter}
        defaultValues={mitarbeiterDialog?.defaults}
        recordId={mitarbeiterDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Mitarbeiter']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Mitarbeiter']}
      />
      <KundenDialog
        open={kundenDialog !== null}
        onClose={() => setKundenDialog(null)}
        onSubmit={submitKunden}
        defaultValues={kundenDialog?.defaults}
        recordId={kundenDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />
      <TeilebestandDialog
        open={teilebestandDialog !== null}
        onClose={() => setTeilebestandDialog(null)}
        onSubmit={submitTeilebestand}
        defaultValues={teilebestandDialog?.defaults}
        recordId={teilebestandDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Teilebestand']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Teilebestand']}
      />
      <FahrzeugeDialog
        open={fahrzeugeDialog !== null}
        onClose={() => setFahrzeugeDialog(null)}
        onSubmit={submitFahrzeuge}
        defaultValues={fahrzeugeDialog?.defaults}
        recordId={fahrzeugeDialog?.editing?.record_id}
        kundenList={data.kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
      <AuftraegeDialog
        open={auftraegeDialog !== null}
        onClose={() => setAuftraegeDialog(null)}
        onSubmit={submitAuftraege}
        defaultValues={auftraegeDialog?.defaults}
        recordId={auftraegeDialog?.editing?.record_id}
        fahrzeugeList={data.fahrzeuge}
        kundenList={data.kunden}
        mitarbeiterList={data.mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />
      <PositionenDialog
        open={positionenDialog !== null}
        onClose={() => setPositionenDialog(null)}
        onSubmit={submitPositionen}
        defaultValues={positionenDialog?.defaults}
        recordId={positionenDialog?.editing?.record_id}
        auftraegeList={data.auftraege}
        mitarbeiterList={data.mitarbeiter}
        teilebestandList={data.teilebestand}
        enablePhotoScan={AI_PHOTO_SCAN['Positionen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Positionen']}
      />
      <RechnungenDialog
        open={rechnungenDialog !== null}
        onClose={() => setRechnungenDialog(null)}
        onSubmit={submitRechnungen}
        defaultValues={rechnungenDialog?.defaults}
        recordId={rechnungenDialog?.editing?.record_id}
        auftraegeList={data.auftraege}
        kundenList={data.kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'mitarbeiter') {
            return (
              <>
                <RecordHeader title={displayNameOf('mitarbeiter', top.record.fields as Record<string, unknown>) || appLabel('mitarbeiter')} subtitle={undefined} />
                <MitarbeiterDetails
                  record={top.record}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  onAddAuftraege={perms.canWrite('auftraege') ? () => setAuftraegeDialog({ defaults: { mechaniker: createRecordUrl(APP_IDS.MITARBEITER, top.record.record_id) } }) : undefined}
                  positionenList={data.positionen}
                  onOpenPositionen={(r) => detailPositionen(r, true)}
                  onAddPositionen={perms.canWrite('positionen') ? () => setPositionenDialog({ defaults: { mechaniker: createRecordUrl(APP_IDS.MITARBEITER, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'kunden') {
            return (
              <>
                <RecordHeader title={displayNameOf('kunden', top.record.fields as Record<string, unknown>) || appLabel('kunden')} subtitle={undefined} />
                <KundenDetails
                  record={top.record}
                  fahrzeugeList={data.fahrzeuge}
                  onOpenFahrzeuge={(r) => detailFahrzeuge(r, true)}
                  onAddFahrzeuge={perms.canWrite('fahrzeuge') ? () => setFahrzeugeDialog({ defaults: { halter: createRecordUrl(APP_IDS.KUNDEN, top.record.record_id) } }) : undefined}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  onAddAuftraege={perms.canWrite('auftraege') ? () => setAuftraegeDialog({ defaults: { kunde: createRecordUrl(APP_IDS.KUNDEN, top.record.record_id) } }) : undefined}
                  rechnungenList={data.rechnungen}
                  onOpenRechnungen={(r) => detailRechnungen(r, true)}
                  onAddRechnungen={perms.canWrite('rechnungen') ? () => setRechnungenDialog({ defaults: { kunde: createRecordUrl(APP_IDS.KUNDEN, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'teilebestand') {
            return (
              <>
                <RecordHeader title={displayNameOf('teilebestand', top.record.fields as Record<string, unknown>) || appLabel('teilebestand')} subtitle={undefined} />
                <TeilebestandDetails
                  record={top.record}
                  positionenList={data.positionen}
                  onOpenPositionen={(r) => detailPositionen(r, true)}
                  onAddPositionen={perms.canWrite('positionen') ? () => setPositionenDialog({ defaults: { teil: createRecordUrl(APP_IDS.TEILEBESTAND, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'fahrzeuge') {
            return (
              <>
                <RecordHeader title={displayNameOf('fahrzeuge', top.record.fields as Record<string, unknown>) || appLabel('fahrzeuge')} subtitle={top.record.fields.erstzulassung ? formatDate(top.record.fields.erstzulassung) : undefined} />
                <FahrzeugeDetails
                  record={top.record}
                  kundenList={data.kunden}
                  onOpenKunden={(r) => detailKunden(r, true)}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  onAddAuftraege={perms.canWrite('auftraege') ? () => setAuftraegeDialog({ defaults: { fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'auftraege') {
            return (
              <>
                <RecordHeader title={displayNameOf('auftraege', top.record.fields as Record<string, unknown>) || appLabel('auftraege')} subtitle={top.record.fields.annahmedatum ? formatDate(top.record.fields.annahmedatum) : undefined} />
                <AuftraegeDetails
                  record={top.record}
                  fahrzeugeList={data.fahrzeuge}
                  onOpenFahrzeuge={(r) => detailFahrzeuge(r, true)}
                  kundenList={data.kunden}
                  onOpenKunden={(r) => detailKunden(r, true)}
                  mitarbeiterList={data.mitarbeiter}
                  onOpenMitarbeiter={(r) => detailMitarbeiter(r, true)}
                  positionenList={data.positionen}
                  onOpenPositionen={(r) => detailPositionen(r, true)}
                  onAddPositionen={perms.canWrite('positionen') ? () => setPositionenDialog({ defaults: { auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, top.record.record_id) } }) : undefined}
                  rechnungenList={data.rechnungen}
                  onOpenRechnungen={(r) => detailRechnungen(r, true)}
                  onAddRechnungen={perms.canWrite('rechnungen') ? () => setRechnungenDialog({ defaults: { auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'positionen') {
            return (
              <>
                <RecordHeader title={displayNameOf('positionen', top.record.fields as Record<string, unknown>) || appLabel('positionen')} subtitle={undefined} />
                <PositionenDetails
                  record={top.record}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  mitarbeiterList={data.mitarbeiter}
                  onOpenMitarbeiter={(r) => detailMitarbeiter(r, true)}
                  teilebestandList={data.teilebestand}
                  onOpenTeilebestand={(r) => detailTeilebestand(r, true)}
                />
              </>
            );
          }
          if (top.type === 'rechnungen') {
            return (
              <>
                <RecordHeader title={displayNameOf('rechnungen', top.record.fields as Record<string, unknown>) || appLabel('rechnungen')} subtitle={top.record.fields.rechnungsdatum ? formatDate(top.record.fields.rechnungsdatum) : undefined} />
                <RechnungenDetails
                  record={top.record}
                  auftraegeList={data.auftraege}
                  onOpenAuftraege={(r) => detailAuftraege(r, true)}
                  kundenList={data.kunden}
                  onOpenKunden={(r) => detailKunden(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'mitarbeiter') return perms.canWrite('mitarbeiter');
          if (top.type === 'kunden') return perms.canWrite('kunden');
          if (top.type === 'teilebestand') return perms.canWrite('teilebestand');
          if (top.type === 'fahrzeuge') return perms.canWrite('fahrzeuge');
          if (top.type === 'auftraege') return perms.canWrite('auftraege');
          if (top.type === 'positionen') return perms.canWrite('positionen');
          if (top.type === 'rechnungen') return perms.canWrite('rechnungen');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'mitarbeiter') setMitarbeiterDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'kunden') setKundenDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'teilebestand') setTeilebestandDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'fahrzeuge') setFahrzeugeDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'auftraege') setAuftraegeDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'positionen') setPositionenDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'rechnungen') setRechnungenDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    mitarbeiter: {
      openCreate: (defaults?: MitarbeiterDialogDefaults) => (perms.canWrite('mitarbeiter') ? setMitarbeiterDialog({ defaults }) : refuse()),
      openEdit: (record: Mitarbeiter) => (perms.canWrite('mitarbeiter') ? setMitarbeiterDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Mitarbeiter) => detailMitarbeiter(record, false),
      canWrite: perms.canWrite('mitarbeiter'),
    },
    kunden: {
      openCreate: (defaults?: KundenDialogDefaults) => (perms.canWrite('kunden') ? setKundenDialog({ defaults }) : refuse()),
      openEdit: (record: Kunden) => (perms.canWrite('kunden') ? setKundenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Kunden) => detailKunden(record, false),
      canWrite: perms.canWrite('kunden'),
    },
    teilebestand: {
      openCreate: (defaults?: TeilebestandDialogDefaults) => (perms.canWrite('teilebestand') ? setTeilebestandDialog({ defaults }) : refuse()),
      openEdit: (record: Teilebestand) => (perms.canWrite('teilebestand') ? setTeilebestandDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Teilebestand) => detailTeilebestand(record, false),
      canWrite: perms.canWrite('teilebestand'),
    },
    fahrzeuge: {
      openCreate: (defaults?: FahrzeugeDialogDefaults) => (perms.canWrite('fahrzeuge') ? setFahrzeugeDialog({ defaults }) : refuse()),
      openEdit: (record: Fahrzeuge) => (perms.canWrite('fahrzeuge') ? setFahrzeugeDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Fahrzeuge) => detailFahrzeuge(record, false),
      canWrite: perms.canWrite('fahrzeuge'),
    },
    auftraege: {
      openCreate: (defaults?: AuftraegeDialogDefaults) => (perms.canWrite('auftraege') ? setAuftraegeDialog({ defaults }) : refuse()),
      openEdit: (record: Auftraege) => (perms.canWrite('auftraege') ? setAuftraegeDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Auftraege) => detailAuftraege(record, false),
      canWrite: perms.canWrite('auftraege'),
    },
    positionen: {
      openCreate: (defaults?: PositionenDialogDefaults) => (perms.canWrite('positionen') ? setPositionenDialog({ defaults }) : refuse()),
      openEdit: (record: Positionen) => (perms.canWrite('positionen') ? setPositionenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Positionen) => detailPositionen(record, false),
      canWrite: perms.canWrite('positionen'),
    },
    rechnungen: {
      openCreate: (defaults?: RechnungenDialogDefaults) => (perms.canWrite('rechnungen') ? setRechnungenDialog({ defaults }) : refuse()),
      openEdit: (record: Rechnungen) => (perms.canWrite('rechnungen') ? setRechnungenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Rechnungen) => detailRechnungen(record, false),
      canWrite: perms.canWrite('rechnungen'),
    },
    enriched: { mitarbeiter: data.mitarbeiter, kunden: data.kunden, teilebestand: data.teilebestand, fahrzeuge: enrichedFahrzeuge, auftraege: enrichedAuftraege, positionen: enrichedPositionen, rechnungen: enrichedRechnungen },
  };
}
