import type { CitySeoEnrichment } from '@/lib/cities'

// Keep international guides separate from the US directory and NOAA station index.
export const london = {
  name: 'London',
  state: 'England',
  searchTerm: 'London, England, GB',
  title: 'London Weather & Monthly Climate Guide',
  description: 'Check the London, England forecast and compare monthly temperatures, rainy days and seasonal sunshine using Met Office averages at Heathrow.',
  content: {
    intro: 'London has a mild maritime climate. At Heathrow, the average daytime high rises from 8.4°C in January to 23.9°C in July. A July night averages 14.2°C, so a late walk along the Thames can feel quite different from an afternoon in the sun.',
    climate: 'Heathrow recorded about 615 mm of rain per year, with at least 1 mm on 112 days. November averaged 67 mm across 11 such days. July averaged 46 mm across eight. Check the hourly forecast for gaps between showers.',
    patterns: 'The chart uses Heathrow, west of central London. The live forecast above uses a central London location. Local showers and overnight temperatures can differ between the two.',
  },
}

export const londonClimate: CitySeoEnrichment = {
  climateType: 'Oceanic',
  temperatureUnit: '°C',
  monthlyHighs: [8.4, 9, 11.7, 15, 18.4, 21.6, 23.9, 23.4, 20.2, 15.8, 11.5, 8.8],
  monthlyLows: [2.7, 2.7, 4.1, 6, 9.1, 12, 14.2, 14.1, 11.6, 8.8, 5.3, 3.1],
  climateSource: {
    label: 'UK Met Office, Heathrow station averages, 1991–2020',
    url: 'https://www.metoffice.gov.uk/research/climate/maps-and-data/location-specific-long-term-averages/gcpsvg3nf',
  },
  seasons: {
    spring: 'March mornings average 4°C. By May, afternoon highs reach 18°C and the month averages over 200 hours of sunshine.',
    summer: 'July has the most sunshine, averaging 218 hours. August is almost as warm but usually brings a little more rain.',
    fall: 'September still averages 20°C by day. By November, afternoons average 11°C and nights cool to around 5°C.',
    winter: 'December averages just 55 hours of sunshine. January and February each average six to seven nights of air frost at Heathrow.',
  },
  bestTimeToVisit: 'For long walks in mild weather, compare May and September. Both average about eight days with at least 1 mm of rain. September is slightly warmer, while May averages about 50 more hours of sunshine.',
  severeRisks: [],
  uniqueFacts: [],
  faqs: [],
}
