import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const artifactDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = readFileSync(resolve(artifactDir, 'app/_layout.tsx'), 'utf8');
const tabs = readFileSync(resolve(artifactDir, 'app/(tabs)/_layout.tsx'), 'utf8');
const context = readFileSync(resolve(artifactDir, 'store/AppContext.tsx'), 'utf8');

function section(source, name) {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1);
  const end = source.indexOf('\n}\n\n', start);
  assert.notEqual(end, -1);
  return source.slice(start, end);
}

test('role navigators remain stable and preserve product differences', () => {
  const patient = section(tabs, 'PatientTabs');
  const staff = section(tabs, 'StaffTabs');
  assert.match(patient, /name="index"/);
  assert.match(patient, /name="messages"/);
  assert.match(patient, /Tabs\.Protected guard=\{false\}[\s\S]*name="field-visits-tab"/);
  assert.match(staff, /name="field-visits-tab" options=\{\{ title: 'Visits'/);
  assert.match(staff, /Tabs\.Protected guard=\{featureEnabled\('messages'\)\}><Tabs.Screen name="messages" options=\{\{ title: 'Messages'/);
  assert.match(tabs, /const MemoPatientTabs = memo\(PatientTabs\)/);
  assert.match(tabs, /const MemoStaffTabs = memo\(StaffTabs\)/);
  assert.match(tabs, /return role === 'staff' \?/);
  assert.doesNotMatch(tabs, /\bhref\s*:/);
});

test('route access is protected by actor and environment', () => {
  assert.match(root, /Stack\.Protected guard=\{hasSession\}/);
  assert.match(root, /Stack\.Protected guard=\{role === 'patient'\}[\s\S]*name="check-in"/);
  assert.match(root, /Stack\.Protected guard=\{hasSession && role === 'staff' && featureEnabled\('evv'\)\}[\s\S]*name="field-visits"/);
  assert.match(root, /Stack\.Protected guard=\{featureEnabled\('takehome'\)\}><Stack.Screen name="take-home"/);
  assert.match(root, /Stack\.Protected guard=\{featureEnabled\('intake'\)\}><Stack.Screen name="intake"/);
  assert.doesNotMatch(root, /guard=\{hasSession && config\.isMockMode\}/);
  assert.match(root, /Stack\.Protected guard=\{!hasSession\}[\s\S]*name="sign-in"/);
  assert.doesNotMatch(root, /Stack\.Screen name="sign-in"[^]*hasSession/);
});

test('mock role switching is retained while live role is actor-locked', () => {
  assert.match(context, /if \(!config\.isMockMode\) throw new Error\('MASE V1 role is supplied by the authenticated actor\.'/);
  assert.match(context, /AsyncStorage\.setItem\('mase-demo-role', nextRole\)/);
  assert.match(context, /setRoleState\(actor\.actorType\)/);
  assert.match(context, /const actor = await sessionStore\.getActorMetadata\(\)/);
});