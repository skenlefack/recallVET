jest.mock('../../config/db', () => {
  const mockConn = { query: jest.fn(), beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn() };
  return { query: jest.fn(), getConnection: jest.fn().mockResolvedValue(mockConn), _conn: mockConn };
});
jest.mock('../../services/reminderService', () => ({
  getConfirmLink: jest.fn(),
  confirmByLink: jest.fn(),
  handleReply: jest.fn(),
  handleWhatsAppStatus: jest.fn(),
  runVaccinationReminders: jest.fn(),
  runAppointmentReminders: jest.fn()
}));

const request = require('supertest');
const app = require('../../server');
const { getConfirmLink, confirmByLink } = require('../../services/reminderService');

const reminder = { id: 7, reminder_type: 'appointment', status: 'sent', animal_name: 'Rex', clinic_name: 'Clinique <A>', default_language: 'fr' };

describe('E-mail reminder confirmation page', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opening the link shows a button and confirms nothing', async () => {
    getConfirmLink.mockResolvedValue(reminder);
    const res = await request(app).get('/api/public/reminders/7/confirm?t=abc');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Je confirme le rendez-vous');
    expect(res.text).toContain('Clinique &lt;A&gt;');
    expect(res.text).toContain('name="t" value="abc"');
    expect(getConfirmLink).toHaveBeenCalledWith('7', 'abc');
    expect(confirmByLink).not.toHaveBeenCalled();
  });

  it('rejects an invalid link', async () => {
    getConfirmLink.mockResolvedValue(null);
    const res = await request(app).get('/api/public/reminders/7/confirm?t=bad');
    expect(res.status).toBe(404);
    expect(res.text).toContain('pas valide');
  });

  it('confirms when the button is clicked', async () => {
    confirmByLink.mockResolvedValue('confirmed');
    getConfirmLink.mockResolvedValue({ ...reminder, status: 'confirmed' });
    const res = await request(app).post('/api/public/reminders/7/confirm?t=abc').type('form').send({ t: 'abc' });
    expect(res.status).toBe(200);
    expect(confirmByLink).toHaveBeenCalledWith('7', 'abc');
    expect(res.text).toContain('Clinique &lt;A&gt; a été prévenue');
  });

  it('answers in English for English clinics', async () => {
    confirmByLink.mockResolvedValue('already');
    getConfirmLink.mockResolvedValue({ ...reminder, status: 'confirmed', default_language: 'en' });
    const res = await request(app).post('/api/public/reminders/7/confirm').type('form').send({ t: 'abc' });
    expect(res.text).toContain('already been recorded');
  });
});
