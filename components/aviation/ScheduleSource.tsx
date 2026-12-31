import type { AirlineSchedule } from '@/lib/services/airline-schedule';

export default function ScheduleSource({ provider }: { provider: AirlineSchedule['provider'] }) {
  const oag = provider === 'oag';
  return (
    <a className="underline" href={oag ? 'https://www.oag.com/' : 'https://aviationstack.com/'}
      target="_blank" rel="noopener noreferrer">
      {oag ? 'OAG' : 'Aviationstack'} schedule
    </a>
  );
}
