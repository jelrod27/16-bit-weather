/**
 * Smoke tests for the Navigation component.
 * Covers: header location formatting, mobile menu toggle, and no-location render.
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

// All mocks must be declared before the component import.
let mockPathname = '/';
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));
jest.mock('next/link', () => function TestLink({
  prefetch, ...props
}: React.ComponentProps<'a'> & { prefetch?: boolean }) {
  return <a {...props} data-prefetch={String(prefetch)} />;
});
jest.mock('@/components/auth/auth-button', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/alerts/alert-bell', () => ({ __esModule: true, default: () => null }));

import Navigation from '@/components/navigation';

afterEach(() => { mockPathname = '/'; });

describe('Navigation', () => {
  it('offers the same national destination on both layouts', () => {
    render(<Navigation />)
    const links = screen.getAllByRole('link', { name: 'US alerts' })
    expect(links).toHaveLength(2)
    links.forEach(link => expect(link).toHaveAttribute('href', '/warnings#us-activity'))
  })

  it('links both wordmarks home, even with the mobile menu closed', () => {
    mockPathname = '/hourly';
    render(<Navigation />);
    const brands = screen.getAllByRole('link', { name: '16-Bit Weather home' });
    expect(brands).toHaveLength(2);
    for (const brand of brands) expect(brand).toHaveAttribute('href', '/');
  });

  it.each(['blog', 'news'])('links to /%s without prefetching on desktop or mobile', route => {
    render(<Navigation />);
    fireEvent.click(screen.getByLabelText('Toggle navigation menu'));
    const links = screen.getAllByRole('link', { name: route.toUpperCase() });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute('href', `/${route}`);
      expect(link).toHaveAttribute('data-prefetch', 'false');
    }
  });

  it('shows formatted location and rounded temperature in the header', () => {
    render(
      <Navigation
        weatherLocation="San Ramon, California, US"
        weatherTemperature={72.6}
        weatherUnit="°F"
      />
    );

    // Desktop header renders "San Ramon, CA" as text node
    expect(screen.getAllByText(/San Ramon, CA/).length).toBeGreaterThan(0);
    // Temperature is Math.round(72.6) = 73, weatherUnit '°F' → 'F' suffix.
    // The span renders "73", "°", "F" as separate text nodes, so query for the span's text content.
    expect(screen.getAllByText(/73/).length).toBeGreaterThan(0);
  });

  it('toggles the mobile menu open and closed', () => {
    render(
      <Navigation
        weatherLocation="Seattle, WA, US"
        weatherTemperature={55}
        weatherUnit="°F"
      />
    );

    // Mobile menu is closed initially
    expect(
      screen.queryByRole('navigation', { name: /Mobile navigation/i })
    ).toBeNull();

    // Open it
    fireEvent.click(screen.getByLabelText('Toggle navigation menu'));
    const mobileMenu = screen.getByRole('navigation', { name: /Mobile navigation/i });
    expect(mobileMenu).toBeDefined();
    // The mobile menu lists all nav items; HOME appears in both desktop and mobile, so use getAllByText
    expect(screen.getAllByText('HOME').length).toBeGreaterThan(0);

    // Close it again
    fireEvent.click(screen.getByLabelText('Toggle navigation menu'));
    expect(
      screen.queryByRole('navigation', { name: /Mobile navigation/i })
    ).toBeNull();
  });

  it('renders no temperature badge when no location/temperature is provided', () => {
    render(<Navigation />);
    expect(screen.queryByText(/°F|°C/)).toBeNull();
  });

  it('renders the header for a 0° temperature (not treated as missing)', () => {
    render(<Navigation weatherLocation="Dublin, CA, US" weatherTemperature={0} weatherUnit="°F" />)
    // Before the falsy-guard fix this chip was suppressed entirely.
    expect(screen.getAllByText(/Dublin, CA/).length).toBeGreaterThan(0)
  });
});

 it.each(['/space-weather/aurora','/space-weather/solar-activity'])('keeps SPACE active on its child %s',path=>{
 mockPathname=path
 render(<Navigation/>)
 expect(screen.getByRole('button',{name:'Weather'})).toHaveClass('font-bold')
 fireEvent.click(screen.getByRole('button',{name:'Weather'}))
 expect(screen.getByRole('link',{name:'SPACE'})).toHaveClass('bg-secondary')
 })
 it('does not activate SPACE on a neighboring prefix',()=>{
 mockPathname='/space-weather-other';render(<Navigation/>)
 expect(screen.getByRole('button',{name:'Weather'})).not.toHaveClass('font-bold')
 })
