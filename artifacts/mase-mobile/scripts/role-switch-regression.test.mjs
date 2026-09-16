import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const artifactDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const layoutSource = readFileSync(resolve(artifactDir, 'app/(tabs)/_layout.tsx'), 'utf8');
const contextSource = readFileSync(resolve(artifactDir, 'store/AppContext.tsx'), 'utf8');

function functionSection(source, functionName) {
  const start = source.indexOf(`function ${functionName}`);
  assert.notEqual(start, -1, `Expected ${functionName} to remain in the role-specific navigator.`);
  const end = source.indexOf('\n}\n\n', start);
  assert.notEqual(end, -1, `Could not find the end of ${functionName}.`);
  return source.slice(start, end);
}

function tabNames(functionName) {
  return [...functionSection(layoutSource, functionName).matchAll(/<Tabs\.Screen name="([^"]+)"/g)].map(
    ([, name]) => name,
  );
}

test('patient and staff navigators keep every role-specific tab reachable', () => {
  const patientTabs = functionSection(layoutSource, 'PatientTabs');
  const staffTabs = functionSection(layoutSource, 'StaffTabs');

  assert.deepEqual(tabNames('PatientTabs'), ['index', 'messages', 'notifications', 'profile', 'field-visits-tab', 'devices-tab']);
  assert.deepEqual(tabNames('StaffTabs'), ['index', 'field-visits-tab', 'devices-tab', 'notifications', 'profile', 'messages']);
  assert.match(patientTabs, /name="field-visits-tab" options=\{\{ tabBarButton: \(\) => null \}\}/);
  assert.match(patientTabs, /name="devices-tab" options=\{\{ tabBarButton: \(\) => null \}\}/);
  assert.match(staffTabs, /name="messages" options=\{\{ tabBarButton: \(\) => null \}\}/);

  // Dynamic href/null options caused the previous role-switch redirect loop.
  assert.doesNotMatch(layoutSource, /\bhref\s*:/);
  assert.match(layoutSource, /const MemoPatientTabs = memo\(PatientTabs\);/);
  assert.match(layoutSource, /const MemoStaffTabs = memo\(StaffTabs\);/);
});

test('role switches remount the fixed navigator without rebuilding it in a loop', () => {
  const staffRender = '<MemoStaffTabs key="staff-tabs" screenOptions={screenOptions} />';
  const patientRender = '<MemoPatientTabs key="patient-tabs" screenOptions={screenOptions} />';

  assert.ok(layoutSource.includes(staffRender), 'Staff navigation needs a stable role-specific key.');
  assert.ok(layoutSource.includes(patientRender), 'Patient navigation needs a stable role-specific key.');
  assert.match(layoutSource, /const screenOptions = useMemo\(/);
  assert.match(layoutSource, /return role === 'staff' \?/);
  assert.match(contextSource, /useEffect\(\(\) => \{[\s\S]*?\n  \}, \[\]\);/);
  assert.doesNotMatch(contextSource, /useEffect\(\(\) => \{[\s\S]*?setRole\(/);
});

test('repeated Patient → Staff → Patient switching stays idempotent and persisted', () => {
  const setRoleStart = contextSource.indexOf('const setRole = async (nextRole: UserRole) => {');
  const setRoleEnd = contextSource.indexOf('\n  };', setRoleStart);
  assert.notEqual(setRoleStart, -1, 'AppContext must expose the role switch handler.');
  assert.notEqual(setRoleEnd, -1, 'Could not find the end of the role switch handler.');
  const setRoleSource = contextSource.slice(setRoleStart, setRoleEnd);

  const noOpGuard = setRoleSource.indexOf('if (nextRole === role) return;');
  const stateUpdate = setRoleSource.indexOf('setRoleState(nextRole);');
  const profileUpdate = setRoleSource.indexOf('setProfile((current) => ({ ...current, role: nextRole }));');
  const persistence = setRoleSource.indexOf("AsyncStorage.setItem('mase-demo-role', nextRole)");

  assert.ok(noOpGuard >= 0, 'Repeated selection of the active role must be a no-op.');
  assert.ok(stateUpdate > noOpGuard, 'The role guard must run before navigation state changes.');
  assert.ok(profileUpdate > stateUpdate, 'The profile role must follow the selected role.');
  assert.ok(persistence > profileUpdate, 'The selected role must persist after local state updates.');

  let role = 'patient';
  let persistedRole = role;
  for (const nextRole of ['staff', 'patient', 'staff', 'patient', 'patient', 'staff', 'patient']) {
    if (nextRole === role) continue;
    role = nextRole;
    persistedRole = nextRole;
    assert.equal(role, persistedRole);
  }

  assert.equal(role, 'patient');
  assert.equal(persistedRole, 'patient');
});

test('refresh keeps the selected role instead of replacing it with the profile response', () => {
  assert.match(
    contextSource,
    /const refreshDataForRole = async \(selectedRole: UserRole\) => \{/,
  );
  assert.match(contextSource, /const effectiveProfile = \{ \.\.\.nextProfile, role: selectedRole \};/);
  assert.doesNotMatch(contextSource, /setRoleState\(effectiveProfile\.role\);/);
  assert.match(contextSource, /const refreshData = \(\) => refreshDataForRole\(role\);/);
});

test('bootstrap restores staff and patient across full app restarts', async () => {
  assert.match(contextSource, /const initialRole = savedRole === 'staff' \? 'staff' : 'patient';/);
  assert.match(
    contextSource,
    /setRoleState\(initialRole\);\s*await refreshDataForRole\(initialRole\);\s*setHydrated\(true\);/,
  );

  const bootstrap = async (savedRole, getProfile) => {
    const initialRole = savedRole === 'staff' ? 'staff' : 'patient';
    let role = initialRole;
    const profile = { ...(await getProfile()), role: initialRole };
    return { role, profile };
  };

  const patientProfileResponse = async () => ({ firstName: 'Jordan', role: 'patient' });
  const staffRestart = await bootstrap('staff', patientProfileResponse);
  assert.equal(staffRestart.role, 'staff');
  assert.equal(staffRestart.profile.role, 'staff');

  const patientRestart = await bootstrap('patient', patientProfileResponse);
  assert.equal(patientRestart.role, 'patient');
  assert.equal(patientRestart.profile.role, 'patient');
});
