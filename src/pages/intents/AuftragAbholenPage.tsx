/**
 * Fahrzeug übergeben — 2-Schritt-Wizard.
 * Steps: 1) Abgerechneten Auftrag auswählen → 2) Auf „Abgeholt“ setzen (Prüfen & bestätigen).
 * Reads: auftraege. Writes: auftraege (status = abgeholt, via useAuftragAbholenFlow).
 * Composes: IntentWizardShell, EntitySelectStep, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup } from '@/lib/journey';
import { useAuftragAbholenFlow } from '@/lib/journey/flows/AuftragAbholen';
import { tx } from '@/i18n';

export default function AuftragAbholenPage() {
  const [step, setStep] = useState(1);
  const flow = useAuftragAbholenFlow({
    steps: { auftraege: 1 },
    items: {
      auftraege: (r, ctx) => ({
        id: r.id,
        title: fieldText(r, 'auftragsnummer'),
        subtitle: [ctx.ref('fahrzeug'), ctx.ref('kunde')].filter(Boolean).join(' · '),
        status: fieldLookup(r, 'status')?.label,
      }),
    },
  });

  return (
    <IntentWizardShell
      title={tx('Fahrzeug übergeben')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Nach der Abholung den abgerechneten Auftrag auf „Abgeholt“ setzen.'),
        needs: [tx('Auftragsnummer oder Kennzeichen')],
      }}
    >
      <WizardStep label={tx('Auftrag')} description={tx('Welcher abgerechnete Auftrag wurde abgeholt?')}>
        <EntitySelectStep
          {...flow.picks.auftraege.select}
          {...flow.pick('auftraege')}
          searchPlaceholder={tx('Auftragsnummer suchen …')}
        />
      </WizardStep>
      <WizardStep label={tx('Prüfen')} description={tx('Alles richtig? Dann den Auftrag auf „Abgeholt“ setzen.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            confirmLabel={tx('Auf „Abgeholt“ setzen')}
            items={[{ key: 'neuer_status', label: tx('Neuer Status'), value: tx('Abgeholt') }]}
            whatHappensNext={tx('Der Auftrag gilt als übergeben und ist abgeschlossen.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          title={tx('Fahrzeug übergeben')}
          actions={{ copy: false, print: false }}
          next={[
            { label: tx('Zum Dashboard'), href: '#/' },
            { label: tx('Auftrag annehmen'), href: '#/intents/auftrag-annehmen' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
