/**
 * Zahlung erfassen — 3-Schritt-Wizard.
 * Steps: 1) Offene Rechnung auswählen → 2) Zahlungseingang eintragen → 3) Als bezahlt speichern.
 * Reads: rechnungen (offene). Writes: rechnungen (zahlungseingang, status=bezahlt) via useZahlungErfassenFlow.
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldNumber, fieldDate, fieldLookup, todayIso } from '@/lib/journey';
import { useZahlungErfassenFlow } from '@/lib/journey/flows/ZahlungErfassen';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { tx } from '@/i18n';

export default function ZahlungErfassenPage() {
  const [step, setStep] = useState(1);
  const flow = useZahlungErfassenFlow({
    steps: { rechnungen: 1, zahlungseingang: 2 },
    initial: { zahlungseingang: todayIso() },
    where: {
      rechnungen: r => fieldLookup(r, 'status')?.key === 'offen',
    },
    items: {
      rechnungen: (r, ctx) => {
        const brutto = fieldNumber(r, 'bruttobetrag');
        const faellig = fieldDate(r, 'faelligkeit');
        return {
          id: r.id,
          title: `${fieldText(r, 'rechnungsnummer')} — ${ctx.ref('kunde') ?? ''}`.replace(/ — $/, ''),
          subtitle: [
            brutto != null ? formatCurrency(brutto) : '',
            faellig ? tx`fällig ${formatDate(faellig)}` : '',
          ].filter(Boolean).join(' · '),
        };
      },
    },
  });

  return (
    <IntentWizardShell
      title={tx('Zahlung erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine offene Rechnung als bezahlt markieren.'),
        needs: [tx('Rechnung'), tx('Datum des Zahlungseingangs')],
      }}
    >
      <WizardStep label={tx('Rechnung')} description={tx('Welche offene Rechnung wurde bezahlt?')}>
        <EntitySelectStep
          {...flow.picks.rechnungen.select}
          {...flow.pick('rechnungen')}
          searchPlaceholder={tx('Rechnungsnummer suchen …')}
          emptyText={tx('Keine offene Rechnung vorhanden.')}
        />
      </WizardStep>
      <WizardStep label={tx('Zahlungseingang')} description={tx('Wann ist das Geld eingegangen?')} needs={['rechnungen']}>
        <div className="space-y-4">
          <Bound form={flow.forms.rechnungen} name="zahlungseingang" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Speichern')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'status', label: tx('Status'), value: tx('Bezahlt') }]}
            whatHappensNext={tx('Die Rechnung wird als bezahlt markiert und der Zahlungseingang gespeichert.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          title={tx('Zahlung erfasst')}
          next={[
            { label: tx('Weitere Zahlung erfassen'), onClick: () => flow.reset() },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
