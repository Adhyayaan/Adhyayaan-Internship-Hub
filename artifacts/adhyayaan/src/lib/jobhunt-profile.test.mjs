import test from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, dobError, qualificationErrors, qualificationPayload, qualificationValues, THIS_YEAR } from './jobhunt-profile.ts';

test('ageOn counts a birthday only once it has passed', () => {
  assert.equal(ageOn('2000-06-15', '2026-06-14'), 25);
  assert.equal(ageOn('2000-06-15', '2026-06-15'), 26);
});

test('date of birth must be a past date for an age of 14 to 70', () => {
  assert.equal(dobError(''), '');
  assert.match(dobError('3000-01-01'), /past/);
  assert.match(dobError(`${THIS_YEAR - 5}-01-01`), /younger than 14/);
  assert.equal(dobError(`${THIS_YEAR - 22}-01-01`), '');
});

test('qualification rules match the web schema', () => {
  const base = { ...qualificationValues(null), title: 'B.A.', expectedCompletionDate: '2027-06-30' };
  assert.deepEqual(qualificationErrors(base, []), {});
  assert.match(qualificationErrors({ ...base, title: 'B' }, []).title, /name/);
  assert.match(qualificationErrors({ ...base, status: 'completed' }, []).passingYear, /year you passed/);
  assert.match(qualificationErrors({ ...base, status: 'completed', passingYear: String(THIS_YEAR + 1) }, []).passingYear, /future/);
  assert.match(qualificationErrors({ ...base, expectedCompletionDate: '' }, []).expectedCompletionDate, /expect to finish/);
  assert.match(qualificationErrors({ ...base, marksType: 'cgpa', cgpa: '11', cgpaScale: '10' }, []).cgpa, /higher than the scale/);
  assert.match(qualificationErrors({ ...base, marksType: 'percentage', percentage: '' }, []).percentage, /Not known/);
  const existing = [{ id: 'a', level: 'undergraduate', title: 'b.a.' }];
  assert.match(qualificationErrors(base, existing).title, /already added/);
  assert.equal(qualificationErrors(base, existing, 'a').title, undefined);
});

test('payload drops fields the status does not use', () => {
  const p = qualificationPayload({ ...qualificationValues(null), title: ' B.A. ', passingYear: '2024', marksType: 'none', percentage: '70' });
  assert.equal(p.title, 'B.A.');
  assert.equal(p.passingYear, null); // pursuing has no passing year
  assert.equal(p.percentage, null);
  assert.equal(p.recognized, null);
});
