import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyNotice, emptyPost, toNoticeInput } from './jobhunt-form.ts';

const ready = () => ({ ...emptyNotice(), title: 'Junior Clerk 2027', authority: 'WB Public Service Commission', sector: 'Government', posts: [{ ...emptyPost(), title: 'Clerk' }] });

test('a complete notice becomes the API input, with lists split and blanks as null', () => {
  const input = toNoticeInput({ ...ready(), applicationFee: '500', posts: [{ ...emptyPost(), title: 'Clerk', locations: 'Kolkata, Howrah', vacancies: '40' }] });
  assert.equal(input.applicationFee, 500);
  assert.equal(input.officialNumber, null);
  assert.deepEqual(input.posts[0].locations, ['Kolkata', 'Howrah']);
  assert.equal(input.posts[0].vacancies, 40);
  assert.equal(input.posts[0].minimumPercentage, null);
});

test('the form refuses a non-https link, a short title and a bad number', () => {
  assert.throws(() => toNoticeInput({ ...ready(), officialNoticeUrl: 'http://x.gov' }), /https/);
  assert.throws(() => toNoticeInput({ ...ready(), title: 'ab' }), /title/);
  assert.throws(() => toNoticeInput({ ...ready(), applicationFee: 'many' }), /application fee/);
});
