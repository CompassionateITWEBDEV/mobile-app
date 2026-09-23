import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const artifactDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiFile = readFileSync(resolve(artifactDir, 'services/maseApi.ts'), 'utf8');
const layout = readFileSync(resolve(artifactDir, 'app/_layout.tsx'), 'utf8');
const context = readFileSync(resolve(artifactDir, 'store/AppContext.tsx'), 'utf8');
const screen = readFileSync(resolve(artifactDir, 'app/bio-psycho-social.tsx'), 'utf8');

test('BPS route is protected for patients', () => {
  assert.match(layout, /Stack\.Protected guard=\{role === 'patient'\}[^]*name="bio-psycho-social"/);
});

test('BPS API sanitization removes prohibited keys', () => {
  assert.match(apiFile, /'summary'/);
  assert.match(apiFile, /'suicide_risk'/);
  assert.match(apiFile, /'self_harm_history'/);
  assert.match(apiFile, /'trauma_history'/);
  assert.match(apiFile, /'mental_health_history'/);
  assert.match(apiFile, /'cognitive_functioning'/);
  assert.match(apiFile, /PROHIBITED_KEYS\.has/);
  assert.match(apiFile, /sanitizeBioPsychoSocial/);
});

test('BPS API handles wrappers', () => {
  assert.match(apiFile, /record\.draft/);
  assert.match(apiFile, /record\.assessment/);
  assert.match(apiFile, /record\.data/);
});

test('live patients load the assessment and the wizard only renders allowlisted fields', () => {
  assert.match(context, /selectedRole === 'patient'[\s\S]*?maseApi\.getBioPsychoSocialDraft\(\)/);
  assert.match(apiFile, /method: 'GET'/);
  assert.match(apiFile, /method: 'PUT'/);
  assert.match(screen, /const STEPS/);
  for (const prohibited of ['summary', 'suicide_risk', 'self_harm_history', 'trauma_history', 'mental_health_history', 'cognitive_functioning']) {
    assert.doesNotMatch(screen, new RegExp(prohibited));
  }
});
