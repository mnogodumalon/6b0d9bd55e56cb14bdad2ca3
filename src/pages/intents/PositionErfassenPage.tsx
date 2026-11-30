/**
 * Arbeit und Teile erfassen — 3-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Positionen erfassen (Arbeit mit Mechaniker und Dauer, Teile aus dem Bestand mit Menge) → 3) Prüfen & speichern.
 * Reads: auftraege, mitarbeiter, teilebestand. Writes: positionen (mehrere pro Durchlauf, über usePositionErfassenFlow).
 * Composes: IntentWizardShell, EntitySelectStep, ListEntries, Bound, Field, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { ListEntries } from '@/components/blocks/ListEntries';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldLookup, fieldNumber, fieldText } from '@/lib/journey';
import { usePositionErfassenFlow } from '@/lib/journey/flows/PositionErfassen';
import { tx } from '@/i18n';

const euro = (n: number | null) =>
  n == null ? '' : n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export default function PositionErfassenPage() {
  const [step, setStep] = useState(1);

  const flow = usePositionErfassenFlow({
    steps: { auftrag: 1, positionstyp: 2, mechaniker: 2, teil: 2, menge: 2, dauer_stunden: 2, einzelpreis: 2, bezeichnung: 2 },
    initial: { menge: 1 },
    items: {
      auftrag: (r, ctx) => ({
        id: r.id,
        title: fieldText(r, 'auftragsnummer'),
        subtitle: ctx.ref('fahrzeug'),
        status: fieldLookup(r, 'status') ?? undefined,
      }),
      mechaniker: r => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim(),
        subtitle: fieldNumber(r, 'stundensatz') != null ? tx`${euro(fieldNumber(r, 'stundensatz'))} pro Stunde` : undefined,
      }),
      teil: r => ({
        id: r.id,
        title: fieldText(r, 'bezeichnung'),
        subtitle: `${fieldText(r, 'artikelnummer')} · ${euro(fieldNumber(r, 'verkaufspreis'))}`,
        stats: [{ label: tx('Bestand'), value: fieldNumber(r, 'bestand') ?? 0 }],
      }),
    },
    where: {
      auftrag: r => ['angenommen', 'in_arbeit'].includes(fieldLookup(r, 'status')?.key ?? ''),
      mechaniker: r =>
        fieldLookup(r, 'status')?.key === 'aktiv' && fieldLookup(r, 'rolle')?.key !== 'annahme',
    },
  });

  const form = flow.forms.positionen;
  const typ = form.get('positionstyp') as string | null | undefined;
  const teilId = form.get('teil') as string | null | undefined;
  const teilRecord = teilId ? flow.picks.teil.recordOf(teilId) : undefined;
  const bestand = teilRecord ? fieldNumber(teilRecord, 'bestand') : null;
  const menge = Number(form.get('menge') ?? 0);
  const overshoot = typ === 'teil' && bestand != null && menge > bestand;

  return (
    <IntentWizardShell
      title={tx('Arbeit und Teile erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Trage Arbeitszeit und verbaute Teile auf einem offenen Auftrag ein.'),
        needs: [tx('Auftragsnummer'), tx('Dauer und Mechaniker der Arbeit'), tx('Verbaute Teile mit Menge')],
      }}
    >
      <WizardStep label={tx('Auftrag')} description={tx('Auf welchem offenen Auftrag erfasst du Positionen?')}>
        <EntitySelectStep
          {...flow.picks.auftrag.select}
          {...flow.pick('auftrag')}
          searchPlaceholder={tx('Auftragsnummer suchen …')}
          emptyText={tx('Es gibt keinen offenen Auftrag.')}
        />
      </WizardStep>

      <WizardStep
        label={tx('Positionen')}
        description={tx('Füge Arbeit und Teile hinzu — so oft du brauchst.')}
        needs={['auftrag']}
      >
        <ListEntries list={flow.lists.positionen}>
          <Bound form={form} name="positionstyp" />
          {typ === 'arbeit' && (
            <>
              <Field form={form} name="mechaniker">
                <EntitySelectStep
                  {...flow.picks.mechaniker.select}
                  {...flow.pick('mechaniker')}
                  avatar="initials"
                  columns={2}
                  searchPlaceholder={tx('Mechaniker suchen …')}
                />
              </Field>
              <Bound form={form} name="dauer_stunden" hint={tx('Dauer in Stunden, z. B. 1,5')} />
            </>
          )}
          {typ === 'teil' && (
            <>
              <Field form={form} name="teil">
                <EntitySelectStep
                  {...flow.picks.teil.select}
                  {...flow.pick('teil')}
                  columns={2}
                  searchPlaceholder={tx('Teil oder Artikelnummer suchen …')}
                />
              </Field>
              {bestand != null && (
                <p className={overshoot ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                  {overshoot
                    ? tx`Nur ${bestand} Stück auf Lager — die Menge ${menge} übersteigt den Bestand.`
                    : tx`${bestand} Stück auf Lager`}
                </p>
              )}
            </>
          )}
          {typ && (
            <>
              <Bound form={form} name="menge" />
              <Bound form={form} name="einzelpreis" hint={tx('Pflicht — bei Teilen aus dem Teil vorbelegt, du kannst ihn ändern.')} />
              <Bound form={form} name="bezeichnung" />
            </>
          )}
        </ListEntries>
        <StepNav
          onBack={() => setStep(1)}
          onNext={() => flow.validateStep(2)}
          nextStepLabel={tx('Prüfen')}
        />
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={tx('Jede Position wird am Auftrag gespeichert. Den Gesamtpreis berechnet das System.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Auftrag fertigmelden'), href: '#/intents/auftrag-fertigmelden' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
