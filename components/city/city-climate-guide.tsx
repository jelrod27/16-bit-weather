import { BookOpen, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import type { CitySeoEnrichment } from '@/lib/cities';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface CityClimateGuideProps {
  fullLocation: string;
  cityName: string;
  content: {
    intro: string;
    climate: string;
    patterns: string;
  };
  enrichment: CitySeoEnrichment | null;
  nearbyCities: Array<{ slug: string; name: string; state: string }>;
  defaultOpen?: boolean;
  country?: string;
}

function TemperatureSummary({ climate }: { climate: CitySeoEnrichment }) {
  const { monthlyHighs, monthlyLows, temperatureUnit = '°F' } = climate;
  const warmest = Math.max(...monthlyHighs);
  const coolest = Math.min(...monthlyHighs);
  const months = (value: number) => MONTH_LABELS.filter((_, index) => monthlyHighs[index] === value).join(' and ');
  const ranges = monthlyHighs.map((high, index) => high - monthlyLows[index]);
  const widest = ranges.indexOf(Math.max(...ranges));

  return (
    <p className="mt-3 text-sm">
      Average highs peak at {warmest}{temperatureUnit} in {months(warmest)} and fall to {coolest}{temperatureUnit} in {months(coolest)}.
      {' '}The largest gap between average daytime highs and overnight lows is in {MONTH_LABELS[widest]},
      from {monthlyLows[widest]}{temperatureUnit} to {monthlyHighs[widest]}{temperatureUnit}.
    </p>
  );
}

function MonthlyRanges({ highs, lows, location, unit }: {
  unit: string;
  highs: number[];
  lows: number[];
  location: string;
}) {
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const span = max - min || 1;

  return (
    <table className="monthly-ranges">
      <caption className="sr-only">Average monthly high and low temperatures for {location} in {unit}</caption>
      <thead className="sr-only">
        <tr><th scope="col">Month</th><th scope="col">High {unit}</th><th scope="col">Low {unit}</th></tr>
      </thead>
      <tbody>
        {MONTH_LABELS.map((month, i) => (
          <tr key={month}>
            <th scope="row">
              {month}
              <span className="monthly-track" aria-hidden="true">
                <span style={{ top: ((max - highs[i]) / span) * 100 + '%', bottom: ((lows[i] - min) / span) * 100 + '%' }} />
              </span>
            </th>
            <td>{highs[i]}°</td>
            <td>{lows[i]}°</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Climate / SEO reading for curated city pages.
 */
export default function CityClimateGuide({
  fullLocation,
  cityName,
  content,
  enrichment,
  nearbyCities,
  defaultOpen = false,
  country = 'US',
}: CityClimateGuideProps) {
  const unit = enrichment?.temperatureUnit ?? '°F';
  const featuredFaq = enrichment?.faqs?.find(faq => faq.highlight);
  return (
    <details
      id="city-climate-guide"
      className="forecast-surface climate-guide"
      open={defaultOpen}
    >
      <summary>
        <h2>
          <BookOpen size={20} aria-hidden />
          <span>{fullLocation} climate guide<span className="sr-only"> and monthly averages</span></span>
          <ChevronDown size={18} aria-hidden />
        </h2>
      </summary>

      <article>
        <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-primary">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li><Link href="/weather" prefetch={false} className="hover:text-primary">City climate guides</Link></li>
            <li aria-hidden="true">/</li>
            <li className="text-primary" aria-current="page">
              {fullLocation}
            </li>
          </ol>
        </nav>

        {enrichment?.monthlyHighs?.length === MONTH_LABELS.length &&
        enrichment?.monthlyLows?.length === MONTH_LABELS.length ? (
          <section className="climate-months">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
              <h3 className="forecast-title">Monthly averages</h3>
              <p className="text-sm text-muted-foreground">Daily high and low ({unit})</p>
            </div>
            {enrichment.precipitationSummary && (
              <p className="mb-3 text-sm leading-relaxed">{enrichment.precipitationSummary}</p>
            )}
            <MonthlyRanges highs={enrichment.monthlyHighs} lows={enrichment.monthlyLows} location={fullLocation} unit={unit} />
            <TemperatureSummary climate={enrichment} />
            {enrichment.climateSource ? (
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Source: <a href={enrichment.climateSource.url} className="underline underline-offset-2">
                  {enrichment.climateSource.label}
                </a>
              </p>
            ) : null}
          </section>
        ) : null}

        <div className="climate-intro">
          <div>
            <header>
              <h3 className="forecast-title">Climate overview</h3>
              <p>{content.intro}</p>
              {featuredFaq?.highlight && (
                <p className="mt-3">
                  <a href={`#${featuredFaq.highlight.id}`} className="font-semibold text-primary underline underline-offset-2">
                    {featuredFaq.question}
                  </a>{' '}
                  {featuredFaq.highlight.preview}
                </p>
              )}
              {enrichment?.climateType && (
                <p className="mt-3"><strong>Climate type</strong> · {enrichment.climateType}</p>
              )}
            </header>
            <div className="mt-3">
              <p className="mb-3">{content.climate}</p>
              <p>{content.patterns}</p>
            </div>
          </div>
          {enrichment?.seasons && (
            <section>
              <h3 className="forecast-title">Weather by season</h3>
              {(['spring', 'summer', 'fall', 'winter'] as const).map((season) => (
                <div key={season} className="season">
                  <h4 className="font-semibold capitalize">{season}</h4>
                  <p>{enrichment.seasons[season]}</p>
                </div>
              ))}
            </section>
          )}
        </div>

        {enrichment?.bestTimeToVisit ? (
          <section className="grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="forecast-title scroll-mt-24" id="best-time-to-visit">
                Best time to visit {cityName}
              </h3>
              <p className="text-sm leading-relaxed">{enrichment.bestTimeToVisit}</p>
            </div>
            {enrichment.severeRisks?.length ? (
              <div>
                <h3 className="forecast-title">
                  Severe weather risks
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {enrichment.severeRisks.map((risk) => (
                    <li
                      key={risk}
                      className="text-sm rounded bg-muted px-2 py-1"
                    >
                      {risk}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}

        {enrichment?.uniqueFacts && enrichment.uniqueFacts.length > 0 ? (
          <section>
            <h3 className="forecast-title">
              Weather facts about {cityName}
            </h3>
            <ul className="space-y-2 text-sm leading-relaxed">
              {enrichment.uniqueFacts.map((fact, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-primary">&gt;</span>
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {enrichment?.faqs && enrichment.faqs.length > 0 ? (
          <section>
            <h3 className="forecast-title">
              {cityName} weather FAQ
            </h3>
            <div className="space-y-4">
              {enrichment.faqs.map((faq, i) => (
                <div key={i}>
                  <h4 id={faq.highlight?.id} className="font-semibold mb-1 scroll-mt-24">{faq.question}</h4>
                  <p className="text-sm leading-relaxed">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {country === 'GB' ? (
          <section>
            <h3 className="forecast-title">Plan around the London forecast</h3>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-primary">
              <Link href="/read-your-sky" className="underline">How to read cloud cover</Link>
              <a className="underline" href="https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings">UK Met Office weather warnings</a>
            </div>
          </section>
        ) : (
          <section>
            <h3 className="forecast-title">
              Track live storms around {cityName}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground mb-3">
              Climate normals show typical averages—check live precipitation and active alerts before heading out.
            </p>
            <div className="flex flex-wrap gap-x-6 text-sm font-semibold">
              <Link href="/radar" className="text-primary underline underline-offset-4">
                Live &amp; 3h Future Radar &rarr;
              </Link>
              <Link href="/warnings" className="text-primary underline underline-offset-4">
                Active NWS Warnings &rarr;
              </Link>
              <Link href="/severe" className="text-primary underline underline-offset-4">
                SPC Severe Outlook &rarr;
              </Link>
            </div>
          </section>
        )}

        {nearbyCities.length > 0 ? (
          <section className="mb-4">
            <h3 className="forecast-title">
              Explore nearby city weather
            </h3>
            <div className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-4">
              {nearbyCities.map((neighbor) => (
                <Link
                  key={neighbor.slug}
                  href={`/weather/${neighbor.slug}`}
                  className="text-primary font-semibold hover:underline"
                >
                  {neighbor.name}, {neighbor.state}
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </details>
  );
}
