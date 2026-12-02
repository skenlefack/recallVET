import { describe, it, expect, vi } from 'vitest';

vi.mock('@fullcalendar/react', () => ({ default: () => null }));
const { toCalendarEvent, schedulePayload } = await import('../../pages/clinic/AppointmentCalendar.jsx');

describe('appointment calendar', () => {
  it('places an appointment at its date and time', () => {
    const e = toCalendarEvent({ id: 7, scheduled_date: '2026-12-03T00:00:00.000Z', start_time: '09:30:00', end_time: '10:00:00',
      animal_name: 'Rex', owner_name: 'Paul', status: 'confirmed' });
    expect(e).toMatchObject({ id: '7', title: 'Rex - Paul', start: '2026-12-03T09:30:00', end: '2026-12-03T10:00:00', allDay: false });
  });

  it('shows an appointment without a time as all-day', () => {
    expect(toCalendarEvent({ id: 1, scheduled_date: '2026-12-03', start_time: null })).toMatchObject({ start: '2026-12-03', allDay: true, end: undefined });
  });

  it('saves the new date and times after a drag', () => {
    const event = { allDay: false, start: new Date(2026, 11, 4, 14, 15), end: new Date(2026, 11, 4, 14, 45) };
    expect(schedulePayload(event)).toEqual({ scheduled_date: '2026-12-04', start_time: '14:15:00', end_time: '14:45:00' });
  });

  it('keeps the stored times when moved in the month view', () => {
    expect(schedulePayload({ allDay: true, start: new Date(2026, 11, 4), end: null })).toEqual({ scheduled_date: '2026-12-04' });
  });
});
