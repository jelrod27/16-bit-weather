export interface AirlineData {
  name: string;
  iata: string;
  icao: string;
}

// Public flight-number prefixes supported by the schedule lookup.
export const AIRLINES: Record<string, AirlineData> = {
  AA: { name: 'American Airlines', iata: 'AA', icao: 'AAL' },
  UA: { name: 'United Airlines', iata: 'UA', icao: 'UAL' },
  DL: { name: 'Delta Air Lines', iata: 'DL', icao: 'DAL' },
  WN: { name: 'Southwest Airlines', iata: 'WN', icao: 'SWA' },
  B6: { name: 'JetBlue Airways', iata: 'B6', icao: 'JBU' },
  AS: { name: 'Alaska Airlines', iata: 'AS', icao: 'ASA' },
  NK: { name: 'Spirit Airlines', iata: 'NK', icao: 'NKS' },
  F9: { name: 'Frontier Airlines', iata: 'F9', icao: 'FFT' },
  G4: { name: 'Allegiant Air', iata: 'G4', icao: 'AAY' },
  HA: { name: 'Hawaiian Airlines', iata: 'HA', icao: 'HAL' },
};

// Common ICAO designators from FAA Order JO 7340.2, chapter 3, section 3.
// Operating callsigns can differ from the carrier on a passenger's ticket.
// Keep these separate from the supported IATA schedule prefixes.
const operators = new Map<string, string>([
  ...Object.values(AIRLINES).map(({ icao, name }): [string, string] => [icao, name]),
  ['SKW', 'SkyWest Airlines'], ['RPA', 'Republic Airways'], ['EDV', 'Endeavor Air'],
  ['ENY', 'Envoy Air'], ['JIA', 'PSA Airlines'], ['QXE', 'Horizon Air'],
  ['PDT', 'Piedmont Airlines'], ['GJS', 'GoJet Airlines'], ['AWI', 'Air Wisconsin'],
  ['SCX', 'Sun Country Airlines'], ['MXY', 'Breeze Airways'], ['VXP', 'Avelo Airlines'],
  ['EJA', 'NetJets'], ['LXJ', 'Flexjet'], ['EJM', 'Executive Jet Management'],
  ['FDX', 'FedEx Express'], ['UPS', 'UPS Airlines'], ['GTI', 'Atlas Air'],
  ['ABX', 'ABX Air'], ['CLX', 'Cargolux'], ['NCA', 'Nippon Cargo Airlines'],
  ['ACA', 'Air Canada'], ['WJA', 'WestJet'], ['JZA', 'Jazz Aviation'],
  ['FLE', 'Flair Airlines'], ['POE', 'Porter Airlines'], ['ROU', 'Air Canada Rouge'], ['TSC', 'Air Transat'],
  ['AMX', 'Aeroméxico'], ['VOI', 'Volaris'], ['VIV', 'Viva Aerobus'],
  ['BAW', 'British Airways'], ['VIR', 'Virgin Atlantic'], ['EIN', 'Aer Lingus'],
  ['AFR', 'Air France'], ['KLM', 'KLM'], ['DLH', 'Lufthansa'], ['SWR', 'Swiss'],
  ['AUA', 'Austrian Airlines'], ['SAS', 'Scandinavian Airlines'], ['CFG', 'Condor'],
  ['IBE', 'Iberia'], ['TAP', 'TAP Air Portugal'], ['THY', 'Turkish Airlines'],
  ['UAE', 'Emirates'], ['QTR', 'Qatar Airways'], ['AIC', 'Air India'],
  ['ANA', 'All Nippon Airways'], ['JAL', 'Japan Airlines'], ['KAL', 'Korean Air'],
  ['SIA', 'Singapore Airlines'], ['CPA', 'Cathay Pacific'], ['EVA', 'EVA Air'],
  ['CES', 'China Eastern Airlines'], ['QFA', 'Qantas'],
]);

export function operatorName(callsign: string | null): string | undefined {
  const match = callsign?.trim().toUpperCase().match(/^([A-Z]{3})\s*\d[A-Z0-9]{0,3}$/);
  return match ? operators.get(match[1]) : undefined;
}

export function trackingCallsign(query: string): string {
  const raw = query.trim().toUpperCase();
  const match = raw.match(/^([A-Z][A-Z0-9])\s*(\d{1,4})$/);
  const airline = match && AIRLINES[match[1]];
  return airline ? airline.icao + Number(match[2]) : raw;
}
