import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, Form } from 'react-bootstrap';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import frLocale from '@fullcalendar/core/locales/fr';
import ptLocale from '@fullcalendar/core/locales/pt';
import esLocale from '@fullcalendar/core/locales/es';
import arLocale from '@fullcalendar/core/locales/ar';
import { api, getToken } from '../../services/api';

const STATUS_COLORS = {
  scheduled: '#0d6efd',
  confirmed: '#198754',
  checked_in: '#fd7e14',
  completed: '#6c757d',
  cancelled: '#dc3545',
  no_show: '#212529'
};

// Built once: FullCalendar re-applies its options whenever an array/object prop changes identity,
// and re-applying them fires datesSet again (an update loop when datesSet sets state)
const PLUGINS = [dayGridPlugin, timeGridPlugin, interactionPlugin];
const HEADER_TOOLBAR = { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' };
// Swahili has no FullCalendar locale and falls back to English
const LOCALES = [frLocale, ptLocale, esLocale, arLocale];

// rv_appointment stores scheduled_date + start_time/end_time; FullCalendar works with local Date objects
const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

export const toCalendarEvent = (apt) => {
  const day = String(apt.scheduled_date || '').slice(0, 10);
  return {
    id: String(apt.id),
    title: `${apt.animal_name || ''} - ${apt.owner_name || ''}`.trim(),
    start: apt.start_time ? `${day}T${apt.start_time}` : day,
    end: apt.start_time && apt.end_time ? `${day}T${apt.end_time}` : undefined,
    allDay: !apt.start_time,
    backgroundColor: STATUS_COLORS[apt.status] || STATUS_COLORS.scheduled,
    borderColor: STATUS_COLORS[apt.status] || STATUS_COLORS.scheduled,
    extendedProps: { status: apt.status, appointmentId: apt.id }
  };
};

// Fields to save after a drag or resize; an all-day event keeps its stored times
export const schedulePayload = (event) => {
  const payload = { scheduled_date: localDate(event.start) };
  if (!event.allDay) {
    payload.start_time = localTime(event.start);
    payload.end_time = event.end ? localTime(event.end) : null;
  }
  return payload;
};

const AppointmentCalendar = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const token = getToken();

  const [events, setEvents] = useState([]);
  const [vets, setVets] = useState([]);
  const [selectedVet, setSelectedVet] = useState('');
  const [loading, setLoading] = useState(false);
  const [dateRange, setDateRange] = useState({ start: null, end: null });
  const [toast, setToast] = useState(null);

  const fetchVets = useCallback(async () => {
    const res = await api.get('/v1/team', token);
    if (res.success) {
      const vetMembers = (res.data || []).filter(
        m => m.role === 'vet' || m.role === 'owner' || m.role === 'admin'
      );
      setVets(vetMembers);
    }
  }, [token]);

  useEffect(() => {
    fetchVets();
  }, [fetchVets]);

  const fetchAppointments = useCallback(async (start, end) => {
    if (!start || !end) return;
    setLoading(true);
    let endpoint = `/v1/clinic/appointments?date_from=${start}&date_to=${end}&limit=500`;
    if (selectedVet) endpoint += `&vet_user_id=${selectedVet}`;
    const res = await api.get(endpoint, token);
    if (res.success) {
      setEvents((res.data || []).map(toCalendarEvent));
    }
    setLoading(false);
  }, [token, selectedVet]);

  useEffect(() => {
    if (dateRange.start && dateRange.end) {
      fetchAppointments(dateRange.start, dateRange.end);
    }
  }, [dateRange, fetchAppointments]);

  const handleDatesSet = (arg) => {
    const start = arg.startStr.split('T')[0];
    const end = arg.endStr.split('T')[0];
    // Same range: keep the same object so nothing re-renders
    setDateRange(prev => (prev.start === start && prev.end === end ? prev : { start, end }));
  };

  const handleEventClick = (info) => {
    const id = info.event.extendedProps.appointmentId || info.event.id;
    navigate(`/clinic/appointments/${id}`);
  };

  const handleDateClick = (info) => {
    navigate(`/clinic/appointments/new?date=${info.dateStr}`);
  };

  const handleEventDrop = async (info) => {
    const appointmentId = info.event.extendedProps.appointmentId || info.event.id;
    const res = await api.put(`/v1/clinic/appointments/${appointmentId}`, schedulePayload(info.event), token);
    if (res.success) {
      setToast({ type: 'success', message: t('clinic.appointmentCalendar.moved') });
    } else {
      info.revert();
      setToast({ type: 'danger', message: res.message || t('clinic.appointmentCalendar.moveError') });
    }
  };

  const handleEventResize = async (info) => {
    const appointmentId = info.event.extendedProps.appointmentId || info.event.id;
    const res = await api.put(`/v1/clinic/appointments/${appointmentId}`, schedulePayload(info.event), token);
    if (!res.success) {
      info.revert();
      setToast({ type: 'danger', message: res.message || t('clinic.appointmentCalendar.updateError') });
    }
  };

  return (
    <div className="container-fluid py-4">
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <Link to="/clinic/appointments">{t('nav.clinic')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.calendar')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-calendar-alt me-2" />{t('calendar.title')}</h4>
        <Form.Select
          style={{ width: 250 }}
          value={selectedVet}
          onChange={e => setSelectedVet(e.target.value)}
        >
          <option value="">{t('calendar.allVets')}</option>
          {vets.map(v => (
            <option key={v.user_id || v.id} value={v.user_id || v.id}>
              {v.first_name} {v.last_name}
            </option>
          ))}
        </Form.Select>
      </div>


      {toast && (
        <div className={`alert alert-${toast.type} alert-dismissible fade show position-fixed`}
          style={{ top: 20, right: 20, zIndex: 9999, minWidth: 300 }}>
          {toast.message}
          <button className="btn-close" onClick={() => setToast(null)}></button>
        </div>
      )}

      <Card>
        <Card.Body>
          {loading && (
            <div className="text-center py-2">
              <div className="spinner-border spinner-border-sm text-success" />
            </div>
          )}

          <div className="mb-3 d-flex gap-3 flex-wrap">
            {Object.entries(STATUS_COLORS).map(([status, color]) => (
              <span key={status} className="d-flex align-items-center gap-1" style={{ fontSize: '0.8rem' }}>
                <span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color, display: 'inline-block' }} />
                {t(`calendar.status.${status}`)}
              </span>
            ))}
          </div>

          <FullCalendar
            plugins={PLUGINS}
            initialView="dayGridMonth"
            headerToolbar={HEADER_TOOLBAR}
            events={events}
            datesSet={handleDatesSet}
            eventClick={handleEventClick}
            dateClick={handleDateClick}
            editable={true}
            eventDrop={handleEventDrop}
            eventResize={handleEventResize}
            selectable={true}
            height="auto"
            locales={LOCALES}
            locale={i18n.language}
            direction={i18n.dir()}
          />
        </Card.Body>
      </Card>
    </div>
  );
};

export default AppointmentCalendar;
