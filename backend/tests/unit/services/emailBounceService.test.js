jest.mock('../../../services/reminderService', () => ({ handleEmailBounce: jest.fn() }));

const { parseBounce, isBounceNotice } = require('../../../services/emailBounceService');

// Notification as sent by Postfix (Infomaniak) for an unknown Gmail address
const postfixBounce = [
  'Return-Path: <>',
  'From: MAILER-DAEMON@mta-gw.infomaniak.ch (Mail Delivery System)',
  'Subject: Undelivered Mail Returned to Sender',
  'Message-ID: <20261208120000.ABC123@mta-gw.infomaniak.ch>',
  'Content-Type: multipart/report; report-type=delivery-status;',
  '\tboundary="B1"',
  '',
  '--B1',
  'Content-Type: text/plain; charset=us-ascii',
  '',
  'I\'m sorry to have to inform you that your message could not be delivered.',
  '',
  '--B1',
  'Content-Type: message/delivery-status',
  '',
  'Reporting-MTA: dns; mta-gw.infomaniak.ch',
  '',
  'Final-Recipient: rfc822; nobody.here@gmail.com',
  'Original-Recipient: rfc822;nobody.here@gmail.com',
  'Action: failed',
  'Status: 5.1.1',
  'Remote-MTA: dns; gmail-smtp-in.l.google.com',
  'Diagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does',
  '    not exist.',
  '',
  '--B1',
  'Content-Type: text/rfc822-headers',
  '',
  'From: RecallVET <info@recallvet.com>',
  'To: nobody.here@gmail.com',
  'Subject: Rappel de vaccination pour Rex',
  'Message-ID: <a1b2c3d4-0000-4000-8000-123456789abc@recallvet.com>',
  '',
  '--B1--',
  ''
].join('\r\n');

describe('emailBounceService.parseBounce', () => {
  it('reads the failed recipient, the reason and the original Message-ID', () => {
    const [failure, ...others] = parseBounce(postfixBounce, '<20261208120000.ABC123@mta-gw.infomaniak.ch>');
    expect(others).toHaveLength(0);
    expect(failure.recipient).toBe('nobody.here@gmail.com');
    expect(failure.status).toBe('5.1.1');
    expect(failure.reason).toBe('5.1.1 550-5.1.1 The email account that you tried to reach does not exist.');
    expect(failure.messageIds).toEqual(['<a1b2c3d4-0000-4000-8000-123456789abc@recallvet.com>']);
  });

  it('ignores temporary failures (the server keeps trying)', () => {
    const delayed = postfixBounce.replace('Action: failed', 'Action: delayed').replace('Status: 5.1.1', 'Status: 4.4.1');
    expect(parseBounce(delayed)).toEqual([]);
  });

  it('ignores ordinary messages', () => {
    expect(parseBounce('From: client@example.com\r\nSubject: Merci\r\n\r\nBonjour')).toEqual([]);
  });

  it('lists every failed recipient of a notification', () => {
    const two = postfixBounce.replace('Diagnostic-Code:', 'Diagnostic-Code: smtp; 550 no mailbox\r\n\r\nFinal-Recipient: rfc822; other@example.com\r\nAction: failed\r\nStatus: 5.1.2\r\nX-Old-Diagnostic:');
    expect(parseBounce(two).map(f => f.recipient)).toEqual(['nobody.here@gmail.com', 'other@example.com']);
  });
});

// Infomaniak's IMAP ignores FROM / HEADER searches, so notices are picked out of the fetched envelopes
describe('emailBounceService.isBounceNotice', () => {
  it('recognizes the mailer daemon and postmaster', () => {
    expect(isBounceNotice({ envelope: { from: [{ address: 'MAILER-DAEMON@mail.infomaniak.ch' }] } })).toBe(true);
    expect(isBounceNotice({ envelope: { from: [{ address: 'postmaster@outlook.com' }] } })).toBe(true);
  });

  it('recognizes a delivery-status report from another sender', () => {
    const headers = Buffer.from('Content-Type: multipart/report;\r\n report-type=delivery-status; boundary="x"\r\n');
    expect(isBounceNotice({ envelope: { from: [{ address: 'mail@relay.example' }] }, headers })).toBe(true);
  });

  it('leaves ordinary mail alone', () => {
    expect(isBounceNotice({ envelope: { from: [{ address: 'support@postmarkapp.com' }] }, headers: Buffer.from('Content-Type: text/html\r\n') })).toBe(false);
  });
});
