import { AIRLINES, operatorName, trackingCallsign } from '@/lib/aviation/airlines';

describe('aircraft identity', () => {
  it.each(Object.values(AIRLINES))('matches $iata searches to $icao traffic', airline => {
    const id = trackingCallsign(` ${airline.iata.toLowerCase()} 0023 `);
    expect(id).toBe(airline.icao + '23');
    expect(operatorName(id)).toBe(airline.name);
  });

  it('reports operating callsigns independently of ticketing and schedule support', () => {
    expect(operatorName(' skw421a ')).toBe('SkyWest Airlines');
    expect(operatorName('FDX 307')).toBe('FedEx Express');
    expect(operatorName('BAW1')).toBe('British Airways');
  });

  it.each([null, '', 'UAL', 'UALASKA', 'N123UA', 'ZZZ123', 'UA2096', 'DAL12345'])(
    'does not invent an operator for %s', value => expect(operatorName(value)).toBeUndefined(),
  );

  it.each(['N123UA', 'XYZ42', 'UAL0123', 'AA12A', 'ZZ234'])('preserves raw callsign %s', value => {
    expect(trackingCallsign(value)).toBe(value);
  });
});
