import test from 'node:test';
import assert from 'node:assert/strict';
import { schoolDomainSuggestions, schoolRouteForSlug, validateSchoolDomainSlug } from '../src/lib/school-routing.js';

test('school route slugs require a canonical path segment', () => {
  for (const slug of ['', 'a', '-north', 'north-', 'ab--cd', 'north school']) {
    assert.equal(validateSchoolDomainSlug(slug), 'INVALID', `expected ${slug} to be rejected`);
  }
  assert.equal(validateSchoolDomainSlug('north-school'), null);
});

test('reserved platform and infrastructure routes cannot be assigned to schools', () => {
  for (const slug of ['admin', 'api', 'login', 'wavesedu', 'www']) {
    assert.equal(validateSchoolDomainSlug(slug), 'RESERVED', `expected ${slug} to be reserved`);
  }
});

test('school addresses use shared-origin paths and suggestions remain plain slugs', () => {
  assert.equal(schoolRouteForSlug('north-school'), '/school/north-school');
  assert.deepEqual(schoolDomainSuggestions('north-school'), [
    'north-school-school',
    'north-school-edu',
    'north-school-india',
    'north-school1',
    'north-school2',
  ]);
});
