import type { Teilebestand, Positionen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf } from '@/lib/journey/rules';

export interface TeilebestandDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Teilebestand;
  /** 1:N „Positionen" (teil): VOLLE Liste — der Block filtert auf diesen Record. */
  positionenList: Positionen[];
  /** Zeilen-Klick → overlay.push auf das Positionen-Detail (nie der Edit-Dialog). */
  onOpenPositionen: (record: Positionen) => void;
  /** Kontextuelles „+": öffnet den Positionen-Dialog mit diesem Record vorgesetzt. */
  onAddPositionen?: () => void;
}

export function TeilebestandDetails({
  record,
  positionenList,
  onOpenPositionen,
  onAddPositionen,
}: TeilebestandDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('teilebestand', 'artikelnummer')} value={record.fields.artikelnummer} format="text" />
        <RecordField label={fieldLabel('teilebestand', 'bezeichnung')} value={record.fields.bezeichnung} format="text" />
        <RecordField label={fieldLabel('teilebestand', 'hersteller')} value={record.fields.hersteller} format="text" />
        <RecordField label={fieldLabel('teilebestand', 'einkaufspreis')} value={record.fields.einkaufspreis} format="text" />
        <RecordField label={fieldLabel('teilebestand', 'verkaufspreis')} value={record.fields.verkaufspreis} format="text" />
        <RecordField label={fieldLabel('teilebestand', 'bestand')} value={record.fields.bestand} format="text" />
        <RecordField label={fieldLabel('teilebestand', 'mindestbestand')} value={record.fields.mindestbestand} format="text" />
        <RecordField label={fieldLabel('teilebestand', 'lagerplatz')} value={record.fields.lagerplatz} format="text" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('positionen')}
        items={positionenList.filter(r => extractRecordId(r.fields.teil) === record.record_id)}
        map={r => ({ name: displayNameOf('positionen', r.fields as Record<string, unknown>) || appLabel('positionen'), meta: undefined })}
        onOpen={onOpenPositionen}
        onAdd={onAddPositionen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.TEILEBESTAND} recordId={record.record_id} readOnly={!perms.canWrite('teilebestand')} />
    </>
  );
}
