import { fetchWeatherData } from '@/lib/weather/weather-current';
import { geocodeLocation, reverseGeocodeLocation } from '@/lib/weather/weather-geocoding';
import { buildWeatherDataFromOpenMeteo } from '@/lib/weather/open-meteo-adapter';

jest.mock('@/lib/weather/weather-geocoding', () => ({
  parseLocationInput: (query: string) => ({ query }), geocodeLocation: jest.fn(), reverseGeocodeLocation: jest.fn(),
}));
jest.mock('@/lib/weather/open-meteo-adapter', () => ({ buildWeatherDataFromOpenMeteo: jest.fn() }));
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(geocodeLocation).mockResolvedValue({ lat: 51.5, lon: -0.12, displayName: 'London', country: 'GB' });
  jest.mocked(reverseGeocodeLocation).mockResolvedValue({ displayName: 'London', country: 'GB' });
});
describe('Weather query routing', () => {
  it('uses a catalog point directly without changing the selected units', async () => {
    const point = { lat: 40.7128, lon: -74.006, displayName: 'New York, NY, US', country: 'US' };
    const publish = jest.fn();
    await fetchWeatherData(point, 'metric', publish);
    expect(geocodeLocation).not.toHaveBeenCalled();
    expect(reverseGeocodeLocation).not.toHaveBeenCalled();
    expect(buildWeatherDataFromOpenMeteo).toHaveBeenCalledWith(40.7128, -74.006, point.displayName, 'metric', 'US', publish);
  });
  it('geocodes city queries before loading forecast data', async () => {
    const onForecast = jest.fn();
    await fetchWeatherData('London, UK', 'metric', onForecast);
    expect(geocodeLocation).toHaveBeenCalledWith({ query: 'London, UK' });
    expect(buildWeatherDataFromOpenMeteo).toHaveBeenCalledWith(51.5, -0.12, 'London', 'metric', 'GB', onForecast);
  });
  it.each(['51.5,-0.12', '0,0'])('uses coordinate query %s without a city lookup', async (query) => {
    await fetchWeatherData(query, 'metric');
    expect(geocodeLocation).not.toHaveBeenCalled();
    expect(reverseGeocodeLocation).toHaveBeenCalledWith(...query.split(',').map(Number));
  });
  it('rejects out-of-range coordinate links before making a request', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(fetchWeatherData('91,0')).rejects.toThrow('Invalid coordinates');
    expect(geocodeLocation).not.toHaveBeenCalled();
    expect(reverseGeocodeLocation).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
