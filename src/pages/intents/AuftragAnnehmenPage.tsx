/**
 * Auftrag annehmen — 4-Schritt-Wizard.
 * Steps: 1) Fahrzeug wählen (Halter wird Kunde) → 2) Kundenwunsch, Kilometerstand, Termin → 3) Mechaniker wählen → 4) Prüfen & anlegen.
 * Reads: fahrzeuge, mitarbeiter. Writes: auftraege (status „angenommen“, Annahmedatum = heute, Kunde aus dem Fahrzeughalter).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup } from '@/lib/journey';
import { useAuftragAnnehmenFlow } from '@/lib/journey/flows/AuftragAnnehmen';
import { tx } from '@/i18n';

export default function AuftragAnnehmenPage() {
  const [step, setStep] = useState(1);
  const flow = useAuftragAnnehmenFlow({
    steps: { fahrzeug: 1, kundenwunsch: 2, kilometerstand_annahme: 2, fertigstellungstermin: 2, notizen: 2, mechaniker: 3 },
    items: {
      fahrzeug: (r, ctx) => ({
        id: r.id,
        title: fieldText(r, 'kennzeichen'),
        subtitle: [`${fieldText(r, 'marke')} ${fieldText(r, 'modell')}`.trim(), ctx.ref('halter')].filter(Boolean).join(' · '),
      }),
      mechaniker: r => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim(),
        subtitle: fieldLookup(r, 'status')?.label,
      }),
    },
  });

  return (
    <IntentWizardShell
      title={tx('Auftrag annehmen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Fahrzeug wählen, Kundenwunsch festhalten und den Auftrag anlegen.'),
        needs: [tx('Kennzeichen des Fahrzeugs'), tx('Kundenwunsch'), tx('Zuständiger Mechaniker')],
      }}
    >
      <WizardStep label={tx('Fahrzeug')} description={tx('Welches Fahrzeug kommt in die Werkstatt? Der Halter wird als Kunde übernommen.')}>
        <EntitySelectStep
          {...flow.picks.fahrzeug.select}
          {...flow.pick('fahrzeug')}
          searchPlaceholder={tx('Kennzeichen, Marke oder Modell …')}
        />
      </WizardStep>
      <WizardStep label={tx('Auftragsdaten')} description={tx('Was soll gemacht werden und bis wann?')} needs={['fahrzeug']}>
        <div className="space-y-4">
          <Bound form={flow.forms.auftraege} name="kundenwunsch" rows={4} />
          <Bound form={flow.forms.auftraege} name="kilometerstand_annahme" />
          <Bound form={flow.forms.auftraege} name="fertigstellungstermin" />
          <Bound form={flow.forms.auftraege} name="notizen" rows={3} />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Mechaniker')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Mechaniker')} description={tx('Wer kümmert sich um den Auftrag?')} needs={['fahrzeug']}>
        <EntitySelectStep
          {...flow.picks.mechaniker.select}
          {...flow.pick('mechaniker')}
          searchPlaceholder={tx('Name suchen …')}
        />
        <StepNav
          onBack={() => setStep(2)}
          onNext={() => flow.validateStep(3)}
          nextStepLabel={tx('Prüfen')}
        />
      </WizardStep>
      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'status', label: tx('Status'), value: tx('Angenommen') }]}
            whatHappensNext={tx('Der Auftrag wird angelegt, die Auftragsnummer vergibt das System.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Arbeit und Teile erfassen'), href: '#/intents/position-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
