import { render, screen } from '@testing-library/react';

jest.mock('next/dynamic', () => {
  return (_loader: () => Promise<any>) => {
    const DynamicComponent = (props: any) => (
      <div data-testid="dynamic-component" data-unavailable={props.unavailable === true ? 'true' : undefined} />
    );
    DynamicComponent.displayName = 'DynamicComponent';
    return DynamicComponent;
  };
});

const mockProps = {
  scales: null,
  alerts: [],
  alertsAvailable: true,
  kpIndex: null,
  solarWind: null,
  sunspots: null,
  xrayFlux: null,
  auroraForecast: null,
  isLoading: false,
};

describe('CommandCenterTab', () => {
  it('should display current conditions text', async () => {
    const CommandCenterTab = (await import('@/components/space-weather/tabs/CommandCenterTab')).default;
    render(<CommandCenterTab {...mockProps} />);
    expect(screen.getByText('Current Conditions')).not.toBeNull();
  });

  it('should show alert count when alerts exist', async () => {
    const CommandCenterTab = (await import('@/components/space-weather/tabs/CommandCenterTab')).default;
    const alerts = [{ id: '1', message: 'test alert', severity: 'warning', issued: '2025-01-01' }];
    render(<CommandCenterTab {...mockProps} alerts={alerts as any} />);
    expect(screen.getByText('1')).not.toBeNull();
  });

  it('shows unavailable recent messages when the alerts feed fails', async () => {
    const CommandCenterTab = (await import('@/components/space-weather/tabs/CommandCenterTab')).default;
    render(<CommandCenterTab {...mockProps} alertsAvailable={false} />);

    expect(screen.getByText('Recent messages').previousElementSibling).toHaveTextContent('—');
    expect(screen.getByText(/NOAA messages are temporarily unavailable/)).toBeInTheDocument();
  });
});

describe('SolarActivityTab', () => {
  it('should render without crashing', async () => {
    const SolarActivityTab = (await import('@/components/space-weather/tabs/SolarActivityTab')).default;
    const { container } = render(<SolarActivityTab xrayFlux={null} sunspots={null} isLoading={false} />);
    expect(container.firstChild).not.toBeNull();
  });
});

describe('GeomagneticTab', () => {
  it('should render without crashing', async () => {
    const GeomagneticTab = (await import('@/components/space-weather/tabs/GeomagneticTab')).default;
    const { container } = render(<GeomagneticTab kpIndex={null} auroraForecast={null} isLoading={false} />);
    expect(container.firstChild).not.toBeNull();
  });
});

describe('SolarWindTab', () => {
  it('should render without crashing', async () => {
    const SolarWindTab = (await import('@/components/space-weather/tabs/SolarWindTab')).default;
    const { container } = render(<SolarWindTab solarWind={null} isLoading={false} />);
    expect(container.firstChild).not.toBeNull();
  });
});

describe('AlertsForecastTab', () => {
  it('should label the feed as recent messages', async () => {
    const AlertsForecastTab = (await import('@/components/space-weather/tabs/AlertsForecastTab')).default;
    render(<AlertsForecastTab scales={null} alerts={[]} kpIndex={null} isLoading={false} />);
    expect(screen.getByText('Recent NOAA messages (0)')).not.toBeNull();
  });

  it('should show alert count in header', async () => {
    const AlertsForecastTab = (await import('@/components/space-weather/tabs/AlertsForecastTab')).default;
    const alerts = [{ id: '1', message: 'test', severity: 'warning', issued: '2025-01-01' }];
    render(<AlertsForecastTab scales={null} alerts={alerts as any} kpIndex={null} isLoading={false} />);
    expect(screen.getByText('Recent NOAA messages (1)')).not.toBeNull();
  });
});
