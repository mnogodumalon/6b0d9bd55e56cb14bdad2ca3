import type { Auftraege, Fahrzeuge, Kunden, Mitarbeiter, Positionen, Rechnungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface AuftraegeDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Auftraege;
  /** N:1-Ziel „Fahrzeuge": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  fahrzeugeList: Fahrzeuge[];
  /** Klick auf die Fahrzeuge-Relation → overlay.push auf dessen Detail. */
  onOpenFahrzeuge?: (record: Fahrzeuge) => void;
  /** N:1-Ziel „Kunden": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  kundenList: Kunden[];
  /** Klick auf die Kunden-Relation → overlay.push auf dessen Detail. */
  onOpenKunden?: (record: Kunden) => void;
  /** N:1-Ziel „Mitarbeiter": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  mitarbeiterList: Mitarbeiter[];
  /** Klick auf die Mitarbeiter-Relation → overlay.push auf dessen Detail. */
  onOpenMitarbeiter?: (record: Mitarbeiter) => void;
  /** 1:N „Positionen" (auftrag): VOLLE Liste — der Block filtert auf diesen Record. */
  positionenList: Positionen[];
  /** Zeilen-Klick → overlay.push auf das Positionen-Detail (nie der Edit-Dialog). */
  onOpenPositionen: (record: Positionen) => void;
  /** Kontextuelles „+": öffnet den Positionen-Dialog mit diesem Record vorgesetzt. */
  onAddPositionen?: () => void;
  /** 1:N „Rechnungen" (auftrag): VOLLE Liste — der Block filtert auf diesen Record. */
  rechnungenList: Rechnungen[];
  /** Zeilen-Klick → overlay.push auf das Rechnungen-Detail (nie der Edit-Dialog). */
  onOpenRechnungen: (record: Rechnungen) => void;
  /** Kontextuelles „+": öffnet den Rechnungen-Dialog mit diesem Record vorgesetzt. */
  onAddRechnungen?: () => void;
}

export function AuftraegeDetails({
  record,
  fahrzeugeList,
  onOpenFahrzeuge,
  kundenList,
  onOpenKunden,
  mitarbeiterList,
  onOpenMitarbeiter,
  positionenList,
  onOpenPositionen,
  onAddPositionen,
  rechnungenList,
  onOpenRechnungen,
  onAddRechnungen,
}: AuftraegeDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const fahrzeugTarget = fahrzeugeList.find(r => r.record_id === extractRecordId(record.fields.fahrzeug));
  const kundeTarget = kundenList.find(r => r.record_id === extractRecordId(record.fields.kunde));
  const mechanikerTarget = mitarbeiterList.find(r => r.record_id === extractRecordId(record.fields.mechaniker));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('auftraege', 'auftragsnummer')} value={record.fields.auftragsnummer} format="text" />
        <RecordField label={fieldLabel('auftraege', 'annahmedatum')} value={record.fields.annahmedatum} format="date" />
        <RecordField label={fieldLabel('auftraege', 'fertigstellungstermin')} value={record.fields.fertigstellungstermin} format="date" />
        <RecordField label={fieldLabel('auftraege', 'kundenwunsch')} value={record.fields.kundenwunsch} format="longtext" className="md:col-span-2" />
        <RecordField label={fieldLabel('auftraege', 'status')} value={record.fields.status} format="pill" />
        <RecordField label={fieldLabel('auftraege', 'kilometerstand_annahme')} value={record.fields.kilometerstand_annahme} format="text" />
        <RecordField label={fieldLabel('auftraege', 'notizen')} value={record.fields.notizen} format="longtext" className="md:col-span-2" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={2}>
        <RecordRelation
          label={fieldLabel('auftraege', 'fahrzeug')}
          name={fahrzeugTarget ? (displayNameOf('fahrzeuge', fahrzeugTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[fahrzeugTarget?.fields.marke, fahrzeugTarget?.fields.modell].filter(Boolean).join(' · ') || undefined}
          onClick={fahrzeugTarget && onOpenFahrzeuge ? () => onOpenFahrzeuge!(fahrzeugTarget!) : undefined}
        />
        <RecordRelation
          label={fieldLabel('auftraege', 'kunde')}
          name={kundeTarget ? (displayNameOf('kunden', kundeTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[kundeTarget?.fields.telefon, kundeTarget?.fields.email].filter(Boolean).join(' · ') || undefined}
          onClick={kundeTarget && onOpenKunden ? () => onOpenKunden!(kundeTarget!) : undefined}
        />
        <RecordRelation
          label={fieldLabel('auftraege', 'mechaniker')}
          name={mechanikerTarget ? (displayNameOf('mitarbeiter', mechanikerTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[mechanikerTarget?.fields.email].filter(Boolean).join(' · ') || undefined}
          onClick={mechanikerTarget && onOpenMitarbeiter ? () => onOpenMitarbeiter!(mechanikerTarget!) : undefined}
        />
      </RecordSection>

      <SatelliteSection
        title={appLabel('positionen')}
        items={positionenList.filter(r => extractRecordId(r.fields.auftrag) === record.record_id)}
        map={r => ({ name: displayNameOf('positionen', r.fields as Record<string, unknown>) || appLabel('positionen'), meta: undefined })}
        onOpen={onOpenPositionen}
        onAdd={onAddPositionen}
        getKey={r => r.record_id}
      />

      <SatelliteSection
        title={appLabel('rechnungen')}
        items={rechnungenList.filter(r => extractRecordId(r.fields.auftrag) === record.record_id)}
        map={r => ({ name: displayNameOf('rechnungen', r.fields as Record<string, unknown>) || appLabel('rechnungen'), meta: displayPart(r.fields.rechnungsdatum) })}
        onOpen={onOpenRechnungen}
        onAdd={onAddRechnungen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.AUFTRAEGE} recordId={record.record_id} readOnly={!perms.canWrite('auftraege')} />
    </>
  );
}
