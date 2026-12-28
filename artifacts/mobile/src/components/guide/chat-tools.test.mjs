import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCalendarMeeting, parseMeeting, parseQuestion } from './chat-tools.ts';

test('a Meet link with an India time becomes an ISO start', () => {
  assert.deepEqual(parseMeeting(' https://meet.google.com/abc-defg-hij ', '2027-03-01', '10:30', ' Plan '), {
    meetingUrl: 'https://meet.google.com/abc-defg-hij', meetingStartsAt: '2027-03-01T05:00:00.000Z', meetingAgenda: 'Plan',
  });
  assert.deepEqual(parseMeeting('https://meet.google.com/abc', '', '', ''), { meetingUrl: 'https://meet.google.com/abc' });
});

test('other links and half-filled times are refused', () => {
  assert.ok('error' in parseMeeting('https://zoom.us/j/1', '', '', ''));
  assert.ok('error' in parseMeeting('https://meet.google.com/abc', '2027-03-01', '', ''));
  assert.ok('error' in parseMeeting('https://meet.google.com/abc', '2027-03-01', '25:00', ''));
});

test('a choice question needs 2 to 6 different options', () => {
  assert.deepEqual(parseQuestion(' Why? ', 'open_response', 'ignored'), { body: 'Why?', type: 'open_response', options: [] });
  assert.ok('error' in parseQuestion('Pick', 'multiple_choice', 'A\na'));
  assert.deepEqual(parseQuestion('Pick', 'multiple_choice', 'A\n\nB '), { body: 'Pick', type: 'multiple_choice', options: ['A', 'B'] });
  assert.ok('error' in parseQuestion('  ', 'open_response', ''));
});

test('a Calendar session needs a start from now on and a listed duration', () => {
  const now = Date.parse('2027-03-01T04:00:00Z'); // 9:30 India time
  assert.deepEqual(parseCalendarMeeting('2027-03-01', '10:30', '45', ' Plan ', now), { startsAt: '2027-03-01T05:00:00.000Z', durationMinutes: 45, agenda: 'Plan' });
  assert.ok('error' in parseCalendarMeeting('2027-03-01', '09:00', '45', '', now));
  assert.ok('error' in parseCalendarMeeting('', '', '45', '', now));
  assert.ok('error' in parseCalendarMeeting('2027-03-01', '10:30', '20', '', now));
});
