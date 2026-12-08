import test from 'node:test';
import assert from 'node:assert/strict';
import { schoolDomainSuggestions, validateSchoolDomainSlug } from '../src/lib/vercel-domains.js';

test('school domain slugs require a canonical DNS label', () => {
  for (const slug of ['', 'a', '-north', 'north-', 'ab--cd', 'north school']) {
    assert.equal(validateSchoolDomainSlug(slug), 'INVALID', `expected ${slug} to be rejected`);
  }
  assert.equal(validateSchoolDomainSlug('north-school'), null);
});

test('reserved platform and infrastructure addresses cannot be assigned to schools', () => {
  for (const slug of ['admin', 'api', 'login', 'wavesedu', 'www']) {
    assert.equal(validateSchoolDomainSlug(slug), 'RESERVED', `expected ${slug} to be reserved`);
  }
});

test('school address suggestions use valid, related Vercel hostnames', () => {
  assert.deepEqual(schoolDomainSuggestions('north-school'), [
    'north-school-school.vercel.app',
    'north-school-edu.vercel.app',
    'north-school-india.vercel.app',
    'north-school1.vercel.app',
    'north-school2.vercel.app',
  ]);
});
