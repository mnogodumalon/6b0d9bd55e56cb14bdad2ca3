/**
 * Auftrag fertigmelden — 2-Schritt-Flow.
 * Steps: 1) Eigenen offenen Auftrag auswählen → 2) Auf „Fertig“ setzen (Prüfen & bestätigen).
 * Reads: auftraege (Auftragsnummer, Fahrzeug, Mechaniker, Status). Writes: auftraege.status (updateAuftraegeEntry via Flow-Hook).
 * Composes: IntentWizardShell, EntitySelectStep, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup } from '@/lib/journey';
import { useAuftragFertigmeldenFlow } from '@/lib/journey/flows/AuftragFertigmelden';
import { tx } from '@/i18n';

export default function AuftragFertigmeldenPage() {
  const [step, setStep] = useState(1);
  const flow = useAuftragFertigmeldenFlow({
    steps: { auftraege: 1 },
    items: {
      auftraege: (r, ctx) => ({
        id: r.id,
        title: fieldText(r, 'auftragsnummer'),
        subtitle: [ctx.ref('fahrzeug'), ctx.ref('mechaniker')].filter(Boolean).join(' · '),
        status: fieldLookup(r, 'status') ?? undefined,
      }),
    },
    where: {
      auftraege: r => {
        const key = fieldLookup(r, 'status')?.key;
        return key === 'angenommen' || key === 'in_arbeit';
      },
    },
  });

  return (
    <IntentWizardShell
      title={tx('Auftrag fertigmelden')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Setze einen offenen Auftrag auf „Fertig“.'),
        needs: [tx('Auftragsnummer')],
      }}
    >
      <WizardStep label={tx('Auftrag')} description={tx('Welchen deiner offenen Aufträge hast du erledigt?')}>
        <EntitySelectStep
          {...flow.picks.auftraege.select}
          {...flow.pick('auftraege')}
          searchPlaceholder={tx('Auftragsnummer suchen …')}
          emptyText={tx('Du hast gerade keinen offenen Auftrag.')}
        />
      </WizardStep>
      <WizardStep label={tx('Prüfen')} description={tx('Stimmt alles? Dann melde den Auftrag fertig.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'neuer-status', label: tx('Neuer Status'), value: tx('Fertig') }]}
            whatHappensNext={tx('Der Auftrag steht danach für die Rechnung bereit.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          actions={{ copy: false, print: false }}
          whatHappensNext={tx('Als Nächstes kann die Rechnung gestellt werden.')}
          next={[
            { label: tx('Rechnung stellen'), href: '#/intents/rechnung-stellen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
