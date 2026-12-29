import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import RadarShell from '@/components/radar-v2/radar-shell'
import type { useRadarController } from '@/hooks/useRadarController'

const mockUseRadarController = jest.fn<ReturnType<typeof useRadarController>, []>()

jest.mock('@/hooks/useRadarController', () => ({
  useRadarController: () => mockUseRadarController(),
}))

const retainedRadar: ReturnType<typeof useRadarController> = {
  mapRef: createRef<HTMLDivElement>(),
  showRadarArea: jest.fn(),
  isFullPage: true,
  isWidget: false,
  geography: { fallback: false, countyError: false },
  tilePreferences: { smooth: true, snow: true, coverage: false },
  metadata: {
    location: { lat: 35.47, lon: -97.52 },
    generatedAt: '2026-09-08T12:00:00.000Z',
    selectedProvider: {
      id: 'rainviewer', displayName: 'RainViewer Radar', shortName: 'RainViewer',
      coverage: 'global', protocol: 'xyz', attribution: 'RainViewer',
      refreshIntervalSeconds: 300, frameStepMinutes: 10, pastMinutes: 120,
      supportsAnimation: true, qualityTier: 'community', notes: [],
    },
    frames: [], refreshIntervalSeconds: 300, legend: [],
    selectionReason: 'Global composite selected.', coverageRegion: 'us',
    rainviewer: {
      host: 'https://tilecache.rainviewer.com', generated: 1_788_868_800,
      version: '2.0', colorScheme: 2, smooth: true, snow: true, tileSize: 512,
    },
  },
  nowcast: null,
  frames: [{ isLive: true, timestamp: 1_788_868_800_000, isoTime: '2026-09-08T12:00:00Z', epochSeconds: 1_788_868_800, offsetMinutes: 0 }],
  metadataError: null,
  tileHealth: 'healthy',
  isFrameLoading: false,
  updatedLabel: '5:00 AM',
  activeLayers: {
    precipitation: false,
    alerts: false,
    spc: false,
    stormReports: false,
  },
  layerSheetOpen: false,
  setLayerSheetOpen: jest.fn(),
  opacity: 0.92,
  setOpacity: jest.fn(),
  setTilePreferences: jest.fn(),
  warningMessage: null,
  alertsGeoJson: null,
  spcGeoJson: null,
  stormReports: [],
  inspector: null,
  setInspector: jest.fn(),
  activePreset: 'radar',
  frameIndex: 0,
  isPlaying: false,
  isLiveFrame: true,
  isForecastFrame: false,
  isLatestFrameDelayed: false,
  hasForecastFrames: false,
  observedFrameCount: 1,
  latestObservedIndex: 0,
  relativeTime: 'LATEST',
  speed: 1,
  setSpeed: jest.fn(),
  handleLayersChange: jest.fn(),
  handlePresetChange: jest.fn(),
  suspendUrlSync: jest.fn(),
  handlePlayPause: jest.fn(),
  handleSkipToStart: jest.fn(),
  handleSkipToEnd: jest.fn(),
  handleFrameChange: jest.fn(),
  handleLiveTap: jest.fn(),
}

describe('RadarShell retained-data status UI', () => {
  it('keeps severe feature details available when radar frames are unavailable', () => {
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      frames: [],
      inspector: { title: 'Severe Thunderstorm Warning', body: 'Follow local safety guidance.', link: 'https://www.weather.gov/' },
    })
    render(<RadarShell displayMode="full-page" />)
    expect(screen.getByText('Severe Thunderstorm Warning')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View on weather.gov' })).toBeInTheDocument()
    expect(screen.queryByTestId('radar-player-dock')).not.toBeInTheDocument()
  })

  it('shows the selected frame clock in the viewed location timezone', () => {
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      frames: [{
        timestamp: Date.parse('2026-09-26T14:10:00Z'),
        isoTime: '2026-09-26T14:10:00Z',
        epochSeconds: Date.parse('2026-09-26T14:10:00Z') / 1000,
        offsetMinutes: 0,
        isLive: true,
      }],
    })
    render(<RadarShell displayMode="full-page" timeZone="America/Los_Angeles" />)
    expect(screen.getByText('7:10 AM PDT')).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Radar timeline' })).toHaveAttribute('aria-valuetext', '7:10 AM PDT · LATEST')
  })

  it('does not force UTC when no location timezone is passed', () => {
    const isoTime = '2026-09-26T14:10:00Z'
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      frames: [{
        timestamp: Date.parse(isoTime),
        isoTime,
        epochSeconds: Date.parse(isoTime) / 1000,
        offsetMinutes: 0,
        isLive: true,
      }],
    })
    render(<RadarShell displayMode="full-page" />)
    const timeEl = screen.getByRole('slider', { name: 'Radar timeline' })
    expect(timeEl.getAttribute('aria-valuetext')).not.toContain('UTC')
  })

  it('announces a failed refresh only after a successful radar load', () => {
    mockUseRadarController.mockReturnValue(retainedRadar)
    const { rerender } = render(<RadarShell displayMode="full-page" />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      metadataError: 'Radar is temporarily unavailable. Try again shortly.',
    })
    rerender(<RadarShell displayMode="full-page" />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Updates delayed · showing last available frame',
    )
  })

  it('marks a delayed newest frame as delayed rather than live and surfaces loading state', () => {
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      isLiveFrame: true,
      isLatestFrameDelayed: true,
      isFrameLoading: true,
      relativeTime: '45m ago',
    })
    render(<RadarShell displayMode="full-page" timeZone="America/New_York" />)

    expect(screen.getByTestId('radar-frame-status')).toHaveTextContent('Loading · Delayed · 45m ago')
    expect(screen.getByText('Latest (delayed)')).toBeInTheDocument()
    expect(screen.getByTestId('radar-live-announcement')).toHaveTextContent(/delayed, 45m ago/i)

    // Finishing load announces completion in the polite live region without adding role="status".
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      isLiveFrame: true,
      isLatestFrameDelayed: false,
      isFrameLoading: false,
      relativeTime: '10m ago',
    })
    const { rerender } = render(<RadarShell displayMode="full-page" timeZone="America/New_York" />)
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      isLiveFrame: true,
      isLatestFrameDelayed: false,
      isFrameLoading: true,
      relativeTime: '10m ago',
    })
    rerender(<RadarShell displayMode="full-page" timeZone="America/New_York" />)
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      isLiveFrame: true,
      isLatestFrameDelayed: false,
      isFrameLoading: false,
      relativeTime: '10m ago',
    })
    rerender(<RadarShell displayMode="full-page" timeZone="America/New_York" />)
    expect(screen.getAllByTestId('radar-live-announcement').at(-1)).toHaveTextContent('Radar frame loaded.')
  })

  it('offers a return to the latest observation when playback waits for imagery', () => {
    jest.useFakeTimers()
    try {
      const playing = {
        ...retainedRadar, isPlaying: true, isLiveFrame: false, isForecastFrame: true,
        isFrameLoading: true, relativeTime: '+20m', handleLiveTap: jest.fn(),
      }
      mockUseRadarController.mockReturnValue(playing)
      const view = render(<RadarShell displayMode="full-page" />)
      const status = screen.getByTestId('radar-frame-status')
      expect(status).toHaveTextContent('Loading')
      act(() => { jest.advanceTimersByTime(1500) })
      expect(status).toHaveTextContent('Buffering · +20m')
      fireEvent.click(screen.getByRole('button', { name: /back to latest/i }))
      expect(playing.handleLiveTap).toHaveBeenCalledTimes(1)
      mockUseRadarController.mockReturnValue({ ...playing, isFrameLoading: false })
      view.rerender(<RadarShell displayMode="full-page" />)
      expect(status).toHaveTextContent('Forecast · +20m')
      expect(screen.queryByText(/buffering/i)).not.toBeInTheDocument()
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps the live region quiet across quick autoplay frames', () => {
    const playing = { ...retainedRadar, isPlaying: true, isLiveFrame: false }
    mockUseRadarController.mockReturnValue({ ...playing, isFrameLoading: true })
    const view = render(<RadarShell displayMode="full-page" />)
    const announcement = screen.getByTestId('radar-live-announcement')
    const update = (frameIndex: number, isFrameLoading: boolean) => {
      mockUseRadarController.mockReturnValue({ ...playing, frameIndex, isFrameLoading })
      view.rerender(<RadarShell displayMode="full-page" />)
    }
    update(0, false)
    const observer = new MutationObserver(() => {})
    observer.observe(announcement, { childList: true, characterData: true, subtree: true })
    for (const index of [1, 2]) {
      update(index, true)
      update(index, false)
    }
    const changes = observer.takeRecords()
    observer.disconnect()
    expect(changes).toHaveLength(0)
  })

  it('does not announce a skipped frame as loaded when the tile source resets', () => {
    jest.useFakeTimers()
    try {
      const playing = {
        ...retainedRadar, isPlaying: true, isFrameLoading: true, isLiveFrame: false,
        frames: [...retainedRadar.frames, ...retainedRadar.frames],
      }
      mockUseRadarController.mockReturnValue(playing)
      const { rerender } = render(<RadarShell displayMode="full-page" />)
      const announcement = screen.getByTestId('radar-live-announcement')
      act(() => { jest.advanceTimersByTime(1500) })
      expect(announcement).toHaveTextContent('Waiting for imagery for frame 1.')

      const nextFrame = (isFrameLoading: boolean, skippedFrame?: number) => {
        mockUseRadarController.mockReturnValue({ ...playing, frameIndex: 1, isFrameLoading, skippedFrame })
        rerender(<RadarShell displayMode="full-page" />)
      }
      // The new index renders before OpenLayers clears the old source's pending tiles.
      nextFrame(true, 1)
      nextFrame(false, 1)
      expect(screen.getByText('Skipped frame 1 · Imagery delayed')).toBeVisible()
      expect(announcement).toBeEmptyDOMElement()

      nextFrame(true)
      nextFrame(false)
      expect(announcement).toHaveTextContent('Radar frame loaded.')
    } finally {
      jest.useRealTimers()
    }
  })

  it('does not announce an earlier load when playback pauses during buffering', () => {
    jest.useFakeTimers()
    try {
      const loading = { ...retainedRadar, isPlaying: true, isFrameLoading: true }
      mockUseRadarController.mockReturnValue(loading)
      const view = render(<RadarShell displayMode="full-page" />)
      const announcement = screen.getByTestId('radar-live-announcement')
      const update = (isPlaying: boolean, isFrameLoading: boolean) => {
        mockUseRadarController.mockReturnValue({ ...loading, isPlaying, isFrameLoading })
        view.rerender(<RadarShell displayMode="full-page" />)
      }
      update(true, false)
      expect(announcement).toHaveTextContent('Radar frame loaded.')
      update(true, true)
      act(() => { jest.advanceTimersByTime(1500) })
      expect(announcement).toHaveTextContent('Waiting for imagery')
      update(false, true)
      expect(screen.getByTestId('radar-frame-status')).toHaveTextContent('Loading')
      expect(announcement).not.toHaveTextContent('Radar frame loaded.')
      update(false, false)
      expect(announcement).toHaveTextContent('Radar frame loaded.')
    } finally {
      jest.useRealTimers()
    }
  })

  it('distinguishes forecast frames from observed frames when present', () => {
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      metadata: {
        ...retainedRadar.metadata!,
        forecastProvider: {
          id: 'iem-hrrr',
          displayName: 'NOAA HRRR Future Radar',
          attribution: 'NOAA HRRR via IEM',
          modelInitUtc: '2026-12-08T20:00:00.000Z',
        },
      },
      frames: [
        ...Array.from({ length: 13 }, (_, idx) => ({
          isLive: idx === 12,
          timestamp: 1_788_868_800_000 + idx * 600_000,
          isoTime: '2026-09-08T12:00:00Z',
          epochSeconds: 1_788_868_800 + idx * 600,
          offsetMinutes: (idx - 12) * 10,
        })),
        {
          isLive: false,
          isForecast: true,
          timestamp: 1_788_877_200_000,
          isoTime: '2026-09-08T14:20:00Z',
          epochSeconds: 1_788_877_200,
          offsetMinutes: 20,
        },
      ],
      frameIndex: 13,
      observedFrameCount: 13,
      latestObservedIndex: 12,
      isLiveFrame: false,
      isForecastFrame: true,
      hasForecastFrames: true,
      relativeTime: '+20m',
    })
    render(<RadarShell displayMode="full-page" timeZone="America/New_York" />)

    expect(screen.getByTestId('radar-frame-status')).toHaveTextContent('Forecast · +20m')
    expect(screen.getByTestId('radar-now-marker')).toBeInTheDocument()
    expect(screen.queryByTestId('radar-precip-legend')).not.toBeInTheDocument()
    expect(screen.getByText('-2h')).toBeInTheDocument()
    expect(screen.getByText(/Future: NOAA HRRR via IEM/)).toBeInTheDocument()
    expect(screen.getByText(/Past observations and forecast/)).toBeInTheDocument()
  })

  it('renders the 15-minute precipitation nowcast strip with accessible per-slot details and inherits its location timezone', () => {
    const isoTime = '2026-09-26T14:10:00Z'
    mockUseRadarController.mockReturnValue({
      ...retainedRadar,
      nowcast: {
        location: { lat: 37.77, lon: -122.42 },
        timezone: 'America/Los_Angeles',
        generatedAt: isoTime,
        summary: 'Dry now · Light rain likely in ~30m',
        isPrecipitatingNow: false,
        currentKind: 'none',
        currentIntensity: 'none',
        slots: [
          { timestamp: 1, isoTime, offsetMinutes: 0, precipitationMm: 0, rainMm: 0, snowfallCm: 0, intensity: 'none', kind: 'none' },
          { timestamp: 2, isoTime, offsetMinutes: 15, precipitationMm: 0, rainMm: 0, snowfallCm: 0, intensity: 'none', kind: 'none' },
          { timestamp: 3, isoTime, offsetMinutes: 30, precipitationMm: 0.3, rainMm: 0.3, snowfallCm: 0, intensity: 'light', kind: 'rain' },
        ],
      },
      frames: [{
        timestamp: Date.parse(isoTime),
        isoTime,
        epochSeconds: Date.parse(isoTime) / 1000,
        offsetMinutes: 0,
        isLive: true,
      }],
    })
    render(<RadarShell displayMode="full-page" />)

    expect(screen.getByTestId('radar-nowcast-strip')).toHaveTextContent('Dry now · Light rain likely in ~30m')
    expect(screen.getByText('Now: dry')).toBeInTheDocument()
    expect(screen.getByText('+30m: light rain')).toBeInTheDocument()
    expect(screen.getByText('7:10 AM PDT')).toBeInTheDocument()
  })
})
