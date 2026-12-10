import PriceTag from '@/components/PriceTag';
import { PRICES } from '@/lib/pricing';
import { legacyLang, type Lang } from '@/lib/language';
import { t } from '@/lib/i18n';

type Cell = string | number | boolean;

function CellContent({ value }: { value: Cell }) {
  if (value === true) return <span aria-label="✓" style={{ color: 'var(--yv-ok)' }}>✓</span>;
  if (value === false) return <span className="text-zinc-700">—</span>;
  return <span className="text-zinc-300">{value}</span>;
}

export default function PricingComparisonTable({ lang }: { lang: Lang }) {
  const formatLang = legacyLang(lang);
  const month = t(lang, 'monthly');
  const unlimited = t(lang, 'unlimited');
  const rows: [string, Cell, Cell, Cell][] = [
    [t(lang, 'generate'), '10/' + month, '200/' + month, unlimited],
    [t(lang, 'contentTypes'), 5, t(lang, 'allTypes'), t(lang, 'allTypes')],
    [t(lang, 'videoSeo'), true, true, true],
    [t(lang, 'trends'), true, true, t(lang, 'countries', { count: 12 })],
    [t(lang, 'aiCoach'), false, '50/' + month, unlimited],
    [t(lang, 'keywords') + ' + ' + t(lang, 'outliers'), false, true, true],
    [t(lang, 'channelTracking'), 1, 5, 20],
    ['A/B', false, 3, 10],
    [t(lang, 'revenue'), false, true, '+ ' + t(lang, 'analytics')],
    [t(lang, 'calendar') + ' + ' + t(lang, 'thumbnail'), false, true, true],
    [t(lang, 'retention') + ' · ' + t(lang, 'predictor') + ' · ' + t(lang, 'audit'), false, true, unlimited],
    [t(lang, 'extension'), t(lang, 'daysPerMonth', { count: 6 }), unlimited, unlimited],
    [t(lang, 'team'), false, false, 5],
    [t(lang, 'bulk'), false, false, t(lang, 'bulkAmount', { count: 10 })],
    [t(lang, 'support'), false, true, true],
  ];
  const free = t(lang, 'free');

  return (
    <section style={{ background: 'var(--yv-bg-1)' }}>
      <div className="max-w-6xl mx-auto px-6 py-20">
        <h2 className="font-display font-bold text-3xl md:text-5xl text-center leading-[0.95] mb-12">
          {t(lang, 'plansCompare')}
        </h2>
        <div className="overflow-x-auto yv-glass">
          <table className="yv-table yv-table--matrix md:min-w-[640px]">
            <thead>
              <tr>
                <th scope="col" className="text-left">{t(lang, 'feature')}</th>
                <th scope="col">{free}<br /><PriceTag amount={0} lang={formatLang} /></th>
                <th scope="col" style={{ color: 'var(--yv-brand-lift)' }}>Pro<br /><PriceTag amount={PRICES.pro.monthly.eur} lang={formatLang} />/{month}</th>
                <th scope="col" style={{ color: '#00E5FF' }}>Business<br /><PriceTag amount={PRICES.business.monthly.eur} lang={formatLang} />/{month}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([feature, freeValue, proValue, businessValue]) => (
                <tr key={feature}>
                  <th scope="row" className="text-zinc-300 text-left">{feature}</th>
                  <td className="text-center" data-label={free}><CellContent value={freeValue} /></td>
                  <td className="text-center" data-label="Pro" style={{ background: 'var(--yv-brand-glass)' }}><CellContent value={proValue} /></td>
                  <td className="text-center" data-label="Business"><CellContent value={businessValue} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}