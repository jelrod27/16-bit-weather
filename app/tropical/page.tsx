/**
 * 16-Bit Weather Platform - Tropical Tracker Page
 *
 * NHC tropical outlooks, satellite imagery, and hurricane season info.
 * Official imagery with source-file update times and recoverable image loading.
 */
import { SectionTitle } from '@/components/section-title'
import React, { Suspense } from 'react';
import PageWrapper from '@/components/page-wrapper';
import TropicalGraphic from '@/components/tropical/tropical-graphic';
import TropicalSourceTime from '@/components/tropical/tropical-source-time';
import { TROPICAL_GRAPHICS } from '@/lib/tropical/graphics';
import { ShareButtons } from '@/components/share-buttons';

const NHC_BASE = 'https://www.nhc.noaa.gov';

export const revalidate = 300;

export default function TropicalPage(): React.JSX.Element {
  return (
    <PageWrapper>
      <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        <div className="space-y-2">
          <SectionTitle scene="coast">
            <h1>Tropical tracker</h1>
          </SectionTitle>
          <p className="text-sm font-mono text-muted-foreground tracking-wider">NHC outlooks and satellite imagery for the Atlantic basin.</p>
          <ShareButtons
            config={{
              title: 'Tropical Weather',
              text: 'Tropical weather -- NHC outlooks and satellite imagery at 16bitweather.co',
              url: 'https://www.16bitweather.co/tropical',
            }}
            className="mt-3"
          />
        </div>

        {/* NHC Graphics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {TROPICAL_GRAPHICS.map((graphic) => (
            <TropicalGraphic key={graphic.title} graphic={graphic} sourceTime={
              <Suspense fallback="Checking source update time…">
                <TropicalSourceTime src={graphic.src} />
              </Suspense>
            } />
          ))}
        </div>

        {/* Info */}
        <div className="border border-border rounded-lg p-6 bg-card/30 text-center">
          <p className="font-mono text-sm text-muted-foreground">
            Data sourced from the{' '}
            <a href={NHC_BASE} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">
              NOAA National Hurricane Center
            </a>
            . Atlantic hurricane season runs <span className="text-foreground font-bold">June 1 - November 30</span>.
            Eastern Pacific season runs <span className="text-foreground font-bold">May 15 - November 30</span>.
          </p>
        </div>
      </div>
    </PageWrapper>
  );
}
