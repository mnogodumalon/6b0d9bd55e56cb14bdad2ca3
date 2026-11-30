/**
 * Rechnung stellen — 3-Schritt-Wizard.
 * Steps: 1) Fertigen Auftrag auswählen → 2) Fälligkeit eintragen → 3) Prüfen & Rechnung anlegen (Auftrag wird abgerechnet).
 * Reads: auftraege (Auswahl, Kunde und Fahrzeug über Referenzen), positionen (Zähler auf den Karten, im Hook).
 * Writes: rechnungen (create), auftraege (update status → abgerechnet).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { addDays, format } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText } from '@/lib/journey';
import { useRechnungStellenFlow } from '@/lib/journey/flows/RechnungStellen';
import { tx } from '@/i18n';

export default function RechnungStellenPage() {
  const [step, setStep] = useState(1);
  const flow = useRechnungStellenFlow({
    steps: { auftraege: 1, auftrag: 1, faelligkeit: 2 },
    items: {
      auftrag: (r, ctx) => ({
        id: r.id,
        title: fieldText(r, 'auftragsnummer'),
        subtitle: [ctx.ref('kunde'), ctx.ref('fahrzeug')].filter(Boolean).join(' · '),
      }),
    },
    initial: { faelligkeit: format(addDays(new Date(), 14), 'yyyy-MM-dd') },
  });

  // ONE order is picked: it is the order of the invoice AND the record whose status changes
  const invoicePick = flow.pick('auftrag');
  const targetPick = flow.pick('auftraege');
  const pickOrder = (id: string) => {
    targetPick.onSelect(id);
    invoicePick.onSelect(id);
  };

  return (
    <IntentWizardShell
      title={tx('Rechnung stellen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Für einen fertigen Auftrag die Rechnung anlegen und den Auftrag abrechnen.'),
        needs: [tx('Ein fertiger Auftrag'), tx('Fälligkeit der Rechnung')],
      }}
    >
      <WizardStep label={tx('Auftrag')} description={tx('Welchen fertigen Auftrag möchtest du abrechnen? Der Kunde wird übernommen.')}>
        <EntitySelectStep
          {...flow.picks.auftrag.select}
          selectedId={invoicePick.selectedId}
          onSelect={pickOrder}
          searchPlaceholder={tx('Auftragsnummer suchen …')}
          emptyText={tx('Kein Auftrag ist fertig gemeldet. Melde zuerst einen Auftrag fertig.')}
        />
      </WizardStep>
      <WizardStep label={tx('Fälligkeit')} description={tx('Bis wann soll die Rechnung bezahlt sein?')} needs={['auftrag']}>
        <div className="space-y-4">
          <Bound form={flow.forms.rechnungen} name="faelligkeit" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'rechnungsdatum', label: tx('Rechnungsdatum'), value: format(new Date(), 'dd.MM.yyyy') }]}
            whatHappensNext={tx('Rechnungsnummer und Beträge ergeben sich automatisch, der Auftrag wird auf „Abgerechnet“ gesetzt.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          whatHappensNext={tx('Sobald das Geld eingegangen ist, erfasse die Zahlung.')}
          next={[
            { label: tx('Zahlung erfassen'), href: '#/intents/zahlung-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
