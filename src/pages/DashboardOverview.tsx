import { useState } from 'react';
import { format, addDays, differenceInCalendarDays, parseISO } from 'date-fns';
import { IconAlertTriangle, IconPlus, IconReceipt, IconPackage, IconCertificate, IconClock } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import { LOOKUP_OPTIONS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { tx, appLabel } from '@/i18n';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { Button } from '@/components/ui/button';
import { KanbanWidget, type KanbanCard } from '@/components/widgets/KanbanWidget';
import type { EnrichedAuftraege } from '@/types/enriched';

// Nächster Arbeitsschritt eines Auftrags — jeder Schritt gehört einem Ablauf (flowActionFor).
const day = (s?: string) => (s ? s.slice(0, 10) : '');

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const NEXT_STATUS: Record<string, { to: string; label: string }> = {
  in_arbeit: { to: 'fertig', label: tx('Fertigmelden') },
  fertig: { to: 'abgerechnet', label: tx('Rechnung stellen') },
  abgerechnet: { to: 'abgeholt', label: tx('Übergeben') },
};

  const { mitarbeiter } = data;
  const clock = useClock();
  const today = format(clock, 'yyyy-MM-dd');
  const [mech, setMech] = useState<string>('all');
  const [focus, setFocus] = useState<'all' | 'heute' | 'ueberfaellig'>('all');

  const nextStepFor = (a: EnrichedAuftraege) => {
    const step = NEXT_STATUS[lookupKey(a.fields.status) ?? ''];
    if (!step) return undefined;
    const go = flowActionFor('auftraege', 'status', a.record_id, step.to);
    return go ? { label: step.label, onClick: go } : undefined;
  };

  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'auftraege') return undefined;
      const step = nextStepFor(top.record as EnrichedAuftraege);
      return step ? { label: tx(step.label), onClick: step.onClick } : undefined;
    },
  });
  const auftraege = crud.enriched.auftraege;
  const rechnungen = crud.enriched.rechnungen;
  const fahrzeuge = crud.enriched.fahrzeuge;
  const teile = crud.enriched.teilebestand;

  const isOpen = (a: EnrichedAuftraege) => ['angenommen', 'in_arbeit', 'fertig'].includes(lookupKey(a.fields.status) ?? '');
  const isOverdue = (a: EnrichedAuftraege) =>
    ['angenommen', 'in_arbeit'].includes(lookupKey(a.fields.status) ?? '') &&
    !!a.fields.fertigstellungstermin && day(a.fields.fertigstellungstermin) < today;

  const overdue = auftraege.filter(isOverdue).sort((a, b) => day(a.fields.fertigstellungstermin).localeCompare(day(b.fields.fertigstellungstermin)));
  const dueToday = auftraege.filter(a => isOpen(a) && day(a.fields.fertigstellungstermin) === today);

  const mechanics = mitarbeiter.filter(m => lookupKey(m.fields.rolle) === 'mechaniker');
  const mechName = (m: { fields: { vorname?: string; nachname?: string } }) => `${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim();

  const boardAuftraege = auftraege.filter(a => {
    if (mech !== 'all' && extractRecordId(a.fields.mechaniker) !== mech) return false;
    if (focus === 'heute') return dueToday.some(d => d.record_id === a.record_id);
    if (focus === 'ueberfaellig') return isOverdue(a);
    return true;
  });

  const columns = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({ key: o.key, label: o.label }));
  const cards: KanbanCard[] = boardAuftraege
    .slice()
    .sort((a, b) => day(a.fields.fertigstellungstermin).localeCompare(day(b.fields.fertigstellungstermin)) || 0)
    .map(a => ({
      id: a.record_id,
      column: lookupKey(a.fields.status) ?? '',
      title: `${a.fields.auftragsnummer ?? ''} · ${a.fahrzeugName}`,
      subtitle: `${a.kundeName}${a.mechanikerName ? ' · ' + a.mechanikerName : ''}${a.fields.fertigstellungstermin ? ' · ' + formatDate(a.fields.fertigstellungstermin) : ''}`,
      tone: isOverdue(a) ? 'warning' : 'default',
    }));

  const moveCard = (id: string, col: string): string | undefined => {
    const a = auftraege.find(x => x.record_id === id);
    if (!a || lookupKey(a.fields.status) === col) return undefined;
    if (col === 'fertig' || col === 'abgerechnet' || col === 'abgeholt') {
      const go = flowActionFor('auftraege', 'status', id, col);
      if (go) { go(); undoToast(tx`${a.fields.auftragsnummer ?? ''} — Status wird aktualisiert`); return undefined; }
    }
    crud.auftraege.openEdit(a);
    return tx('Status im Datensatz ändern');
  };

  // Rechnungen
  const offeneRechnungen = rechnungen
    .filter(r => lookupKey(r.fields.status) === 'offen')
    .sort((a, b) => day(a.fields.faelligkeit).localeCompare(day(b.fields.faelligkeit)) || 0);
  const offenSumme = offeneRechnungen.reduce((s, r) => s + (r.fields.bruttobetrag ?? 0), 0);
  const ueberfaelligeRechnungen = offeneRechnungen.filter(r => r.fields.faelligkeit && day(r.fields.faelligkeit) < today);

  // Teile unter Mindestbestand
  const knappeTeile = teile
    .filter(t => (t.fields.bestand ?? 0) < (t.fields.mindestbestand ?? 0))
    .sort((a, b) => ((a.fields.bestand ?? 0) - (a.fields.mindestbestand ?? 0)) - ((b.fields.bestand ?? 0) - (b.fields.mindestbestand ?? 0)));

  // HU in den nächsten 60 Tagen
  const huLimit = format(addDays(clock, 60), 'yyyy-MM-dd');
  const huFaellig = fahrzeuge
    .filter(f => f.fields.hu_faellig && day(f.fields.hu_faellig) <= huLimit)
    .sort((a, b) => day(a.fields.hu_faellig).localeCompare(day(b.fields.hu_faellig)));

  const openCount = auftraege.filter(isOpen).length;

  // Kontextzeile
  const contextLine = (() => {
    if (overdue.length > 0) return tx`${namen(overdue.map(a => a.fahrzeugName))} ist überfällig — der Fertigstellungstermin ist verstrichen.`;
    if (dueToday.length > 0) return tx`Heute fertig zu machen: ${namen(dueToday.map(a => a.fahrzeugName))}.`;
    if (openCount > 0) return tx`In der Werkstatt: ${namen(auftraege.filter(isOpen).map(a => a.fahrzeugName))} — alles im Zeitplan.`;
    return tx`Die Werkstatt ist leer — Zeit für den nächsten Auftrag.`;
  })();

  const daysLeft = (s?: string) => (s ? differenceInCalendarDays(parseISO(day(s)), clock) : 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <Button asChild className="shrink-0">
          <a href="#/intents/auftrag-annehmen">
            <IconPlus size={16} className="shrink-0" />
            <span>{tx('Auftrag annehmen')}</span>
          </a>
        </Button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          overdue.length > 0 ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={(() => {
                const go = nextStepFor(overdue[0]);
                return go ?? { label: tx('Überfällige zeigen'), onClick: () => setFocus('ueberfaellig') };
              })()}
            >
              <b>{countOf('auftraege', overdue.length, appLabel('auftraege'))}</b>{' '}
              {tx`überfällig: ${namen(overdue.map(a => a.fahrzeugName))} — zuerst fällig war ${formatDate(overdue[0].fields.fertigstellungstermin)}.`}
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Heute fällig')}
              value={dueToday.length}
              icon={<IconClock size={16} className="text-muted-foreground" />}
              onClick={() => setFocus(f => (f === 'heute' ? 'all' : 'heute'))}
              active={focus === 'heute'}
            />
            <StatStripItem
              title={tx('Offene Rechnungen')}
              value={formatCurrency(offenSumme)}
              icon={<IconReceipt size={16} className="text-muted-foreground" />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title={tx('Teile unter Mindestbestand')}
              value={knappeTeile.length}
              icon={<IconPackage size={16} className="text-muted-foreground" />}
              tone={knappeTeile.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title={tx('HU bald fällig')}
              value={huFaellig.length}
              icon={<IconCertificate size={16} className="text-muted-foreground" />}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={cards}
            columns={columns}
            defaultCollapsed={['abgerechnet', 'abgeholt']}
            onCardClick={c => {
              const a = auftraege.find(x => x.record_id === c.id);
              if (a) crud.auftraege.openDetail(a);
            }}
            onCardMove={moveCard}
            onAddCard={crud.auftraege.canWrite ? () => { window.location.hash = '/intents/auftrag-annehmen'; } : undefined}
          >
            <div className="flex flex-wrap items-center gap-2 px-1 pb-3">
              <span className="text-xs font-medium text-muted-foreground">{tx('Mechaniker')}</span>
              <Button size="sm" variant={mech === 'all' ? 'default' : 'outline'} onClick={() => setMech('all')}>
                {tx('Alle')}
              </Button>
              {mechanics.map(m => (
                <Button
                  key={m.record_id}
                  size="sm"
                  variant={mech === m.record_id ? 'default' : 'outline'}
                  onClick={() => setMech(v => (v === m.record_id ? 'all' : m.record_id))}
                >
                  {mechName(m)}
                </Button>
              ))}
              {focus !== 'all' && (
                <Button size="sm" variant="ghost" onClick={() => setFocus('all')}>
                  {tx('Filter zurücksetzen')}
                </Button>
              )}
            </div>
          </KanbanWidget>
        }
        aside={
          <>
            <WorkList
              title={tx('Offene Rechnungen nach Fälligkeit')}
              icon={<IconReceipt size={14} />}
              items={offeneRechnungen.map(r => {
                const late = !!r.fields.faelligkeit && day(r.fields.faelligkeit) < today;
                const go = flowActionFor('rechnungen', 'status', r.record_id, 'bezahlt');
                return {
                  id: r.record_id,
                  title: `${r.fields.rechnungsnummer ?? ''} · ${r.kundeName}`,
                  secondLine: (
                    <>
                      <span className={late ? 'font-medium text-destructive' : 'font-medium text-foreground'}>
                        {late ? tx('Überfällig') : tx('Offen')}
                      </span>
                      <span className="text-muted-foreground"> · {formatDate(r.fields.faelligkeit)} · {formatCurrency(r.fields.bruttobetrag ?? 0)}</span>
                    </>
                  ),
                  action: go ? { label: tx('Zahlung erfassen'), onClick: go } : undefined,
                };
              })}
              onItemClick={id => { const r = rechnungen.find(x => x.record_id === id); if (r) crud.rechnungen.openDetail(r); }}
              empty={{ text: tx('Keine offenen Rechnungen — alles bezahlt.') }}
            />
            <WorkList
              title={tx('Teile unter Mindestbestand')}
              icon={<IconPackage size={14} />}
              items={knappeTeile.map(t => ({
                id: t.record_id,
                title: `${t.fields.bezeichnung ?? ''}${t.fields.artikelnummer ? ' · ' + t.fields.artikelnummer : ''}`,
                secondLine: (
                  <>
                    <span className="font-medium text-destructive">{tx`Bestand ${t.fields.bestand ?? 0}`}</span>
                    <span className="text-muted-foreground"> · {tx`Minimum ${t.fields.mindestbestand ?? 0}`}{t.fields.lagerplatz ? ` · ${t.fields.lagerplatz}` : ''}</span>
                  </>
                ),
                action: crud.teilebestand.canWrite ? { label: tx('Bestand pflegen'), onClick: () => crud.teilebestand.openEdit(t) } : undefined,
              }))}
              onItemClick={id => { const t = teile.find(x => x.record_id === id); if (t) crud.teilebestand.openDetail(t); }}
              empty={{ text: tx('Alle Teile sind ausreichend vorrätig.') }}
            />
            <WorkList
              title={tx('HU in den nächsten 60 Tagen')}
              icon={<IconCertificate size={14} />}
              items={huFaellig.map(f => {
                const d = daysLeft(f.fields.hu_faellig);
                return {
                  id: f.record_id,
                  title: `${f.fields.kennzeichen ?? ''} · ${f.fields.marke ?? ''} ${f.fields.modell ?? ''}`.trim(),
                  secondLine: (
                    <>
                      <span className={d < 0 ? 'font-medium text-destructive' : 'font-medium text-amber-600'}>
                        {d < 0 ? tx('HU abgelaufen') : d === 0 ? tx('HU heute') : tx`HU in ${d} Tagen`}
                      </span>
                      <span className="text-muted-foreground"> · {f.halterName} · {formatDate(f.fields.hu_faellig)}</span>
                    </>
                  ),
                };
              })}
              onItemClick={id => { const f = fahrzeuge.find(x => x.record_id === id); if (f) crud.fahrzeuge.openDetail(f); }}
              empty={{ text: tx('Keine HU in den nächsten 60 Tagen fällig.') }}
            />
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
