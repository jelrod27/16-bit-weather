export type SPCOutlookDay = 1 | 2 | 3;
export type SPCOutlookType = 'cat' | 'torn' | 'hail' | 'wind';

const SPC_BASE = 'https://www.spc.noaa.gov/products/outlook';

export const OUTLOOK_TYPE_LABELS: Record<SPCOutlookType, string> = {
  cat: 'Categorical',
  torn: 'Tornado',
  hail: 'Hail',
  wind: 'Wind',
};

export const RISK_ORDER: Record<string, number> = {
  TSTM: 0,
  MRGL: 1,
  SLGT: 2,
  ENH: 3,
  MDT: 4,
  HIGH: 5,
};

export const RISK_LABELS: Record<string, string> = {
  TSTM: 'General Thunderstorms',
  MRGL: 'Marginal',
  SLGT: 'Slight',
  ENH: 'Enhanced',
  MDT: 'Moderate',
  HIGH: 'High',
};

export function getSPCOutlookUrl(day: SPCOutlookDay, type: SPCOutlookType): string {
  return `${SPC_BASE}/day${day}otlk_${type}.lyr.geojson`;
}

export interface SPCOutlookFeatureProperties {
  DN: number;
  VALID: string;
  EXPIRE: string;
  ISSUE: string;
  VALID_ISO: string;
  EXPIRE_ISO: string;
  ISSUE_ISO: string;
  FORECASTER: string;
  LABEL: string;
  LABEL2: string;
  stroke: string;
  fill: string;
}

export interface SPCForecast {
  version: 1;
  provider: 'SPC';
  scope: 'CONUS';
  day: SPCOutlookDay;
  complete: true;
  issued: string;
  valid: string;
  expires: string;
  displayUntil: string;
}

export interface SPCOutlookGeoJSON {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    geometry: {
      type: 'MultiPolygon' | 'Polygon' | 'GeometryCollection';
      coordinates: number[][][][] | number[][][];
      geometries?: unknown[];
    };
    properties: SPCOutlookFeatureProperties;
  }>;
}

export async function fetchSPCOutlook(
  day: SPCOutlookDay,
  type: SPCOutlookType
): Promise<SPCOutlookGeoJSON | null> {
  const url = getSPCOutlookUrl(day, type);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      // Shared by the map and the desk, independent of the visitor's pin.
      next: { revalidate: 300 },
      headers: {
        'User-Agent': '16BitWeather/1.0',
        Accept: 'application/geo+json',
      },
    });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new Error(`SPC outlook fetch failed: ${response.status}`);
    }

    return await response.json() as SPCOutlookGeoJSON;
  } finally {
    clearTimeout(timeout);
  }
}
