import type { Mitarbeiter, Auftraege, Positionen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface MitarbeiterDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Mitarbeiter;
  /** 1:N „Aufträge" (mechaniker): VOLLE Liste — der Block filtert auf diesen Record. */
  auftraegeList: Auftraege[];
  /** Zeilen-Klick → overlay.push auf das Auftraege-Detail (nie der Edit-Dialog). */
  onOpenAuftraege: (record: Auftraege) => void;
  /** Kontextuelles „+": öffnet den Auftraege-Dialog mit diesem Record vorgesetzt. */
  onAddAuftraege?: () => void;
  /** 1:N „Positionen" (mechaniker): VOLLE Liste — der Block filtert auf diesen Record. */
  positionenList: Positionen[];
  /** Zeilen-Klick → overlay.push auf das Positionen-Detail (nie der Edit-Dialog). */
  onOpenPositionen: (record: Positionen) => void;
  /** Kontextuelles „+": öffnet den Positionen-Dialog mit diesem Record vorgesetzt. */
  onAddPositionen?: () => void;
}

export function MitarbeiterDetails({
  record,
  auftraegeList,
  onOpenAuftraege,
  onAddAuftraege,
  positionenList,
  onOpenPositionen,
  onAddPositionen,
}: MitarbeiterDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('mitarbeiter', 'vorname')} value={record.fields.vorname} format="text" />
        <RecordField label={fieldLabel('mitarbeiter', 'nachname')} value={record.fields.nachname} format="text" />
        <RecordField label={fieldLabel('mitarbeiter', 'rolle')} value={record.fields.rolle} format="pill" />
        <RecordField label={fieldLabel('mitarbeiter', 'stundensatz')} value={record.fields.stundensatz} format="text" />
        <RecordField label={fieldLabel('mitarbeiter', 'status')} value={record.fields.status} format="pill" />
        <RecordField label={fieldLabel('mitarbeiter', 'email')} value={record.fields.email} format="email" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('auftraege')}
        items={auftraegeList.filter(r => extractRecordId(r.fields.mechaniker) === record.record_id)}
        map={r => ({ name: displayNameOf('auftraege', r.fields as Record<string, unknown>) || appLabel('auftraege'), meta: displayPart(r.fields.annahmedatum) })}
        onOpen={onOpenAuftraege}
        onAdd={onAddAuftraege}
        getKey={r => r.record_id}
      />

      <SatelliteSection
        title={appLabel('positionen')}
        items={positionenList.filter(r => extractRecordId(r.fields.mechaniker) === record.record_id)}
        map={r => ({ name: displayNameOf('positionen', r.fields as Record<string, unknown>) || appLabel('positionen'), meta: undefined })}
        onOpen={onOpenPositionen}
        onAdd={onAddPositionen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.MITARBEITER} recordId={record.record_id} readOnly={!perms.canWrite('mitarbeiter')} />
    </>
  );
}
