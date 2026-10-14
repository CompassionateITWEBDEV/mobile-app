import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState } from 'react-native';
import { subscribeToSession } from '@/services/session';
import { purgeCameraCache } from '@/services/cameraPrivacy';
import { careErrorMessage, checkDoseBottle, checkDoseFace, checkDoseLocation, loadDoseSetup, reportDoseIncident, startDoseAttempt, submitDoseConsumption } from '@/services/careApi';
import type { DoseAttempt, DoseCheck, DoseCompletion, DoseSetup, DoseStep } from '@/types/care';
import type { Feed } from '@/types/operations';

export function useDoseFlow() {
  const [setup, setSetup] = useState<Feed<DoseSetup> | null>(null);
  const [step, setStep] = useState<DoseStep>('intro');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<DoseAttempt | null>(null);
  const [completion, setCompletion] = useState<DoseCompletion | null>(null);
  const [staffAlertConfirmed, setStaffAlertConfirmed] = useState(false);
  const active = useRef(true);
  const generation = useRef(0);
  const lock = useRef(false);
  const context = useRef<{ setup: DoseSetup; attempt: DoseAttempt } | null>(null);
  const proofs = useRef({ bottle: false, face: false, location: false });
  const operationId = useRef('');
  const currentStep = useRef<DoseStep>('intro');
  const backgrounded = useRef(false);
  const move = (next: DoseStep) => { currentStep.current = next; setStep(next); };
  const clear = useCallback((preserveStopped = false) => {
    const stopped = preserveStopped && currentStep.current === 'blocked';
    generation.current += 1;
    context.current = null;
    proofs.current = { bottle: false, face: false, location: false };
    operationId.current = '';
    lock.current = false;
    currentStep.current = stopped ? 'blocked' : 'intro';
    setSetup(null); setStep(stopped ? 'blocked' : 'intro'); setAttempt(null); setCompletion(null);
    setError(stopped ? 'Verification is stopped. Choose Start over to reload eligibility before trying again.' : null);
    setBusy(false); setStaffAlertConfirmed(false);
    purgeCameraCache();
  }, []);
  const refresh = useCallback(async () => {
    if (lock.current) return;
    clear();
    const sequence = generation.current;
    lock.current = true; setBusy(true);
    const result = await loadDoseSetup();
    if (!active.current || sequence !== generation.current) return;
    lock.current = false; setBusy(false); setSetup(result);
  }, [clear]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    if (currentStep.current !== 'blocked') void refresh();
    const unsubscribe = subscribeToSession((signedIn) => { if (!signedIn) clear(); });
    const background = AppState.addEventListener('change', (state) => {
      // Native permission dialogs may briefly make iOS "inactive". Pause the
      // camera in the screen, but don't destroy the attempt being authorized.
      if (state === 'background') { backgrounded.current = true; clear(true); }
      else if (state === 'active' && backgrounded.current) {
        backgrounded.current = false;
        if (currentStep.current !== 'blocked') void refresh();
      }
    });
    return () => {
      active.current = false; clear(true); context.current = null;
      proofs.current = { bottle: false, face: false, location: false };
      unsubscribe(); background.remove(); purgeCameraCache();
    };
  }, [clear, refresh]));
  const run = async (action: (isCurrent: () => boolean) => Promise<void>) => {
    if (!active.current || lock.current) return;
    const sequence = generation.current;
    const isCurrent = () => active.current && sequence === generation.current;
    lock.current = true; setBusy(true); setError(null);
    try { await action(isCurrent); }
    catch (error) {
      if (isCurrent()) {
        setError(careErrorMessage(error)); move('blocked'); proofs.current = { bottle: false, face: false, location: false };
        setStaffAlertConfirmed(false);
      }
    } finally { if (isCurrent()) { lock.current = false; setBusy(false); } }
  };
  const start = (assignmentId: string) => run(async (isCurrent) => {
    if (setup?.status !== 'available' || !setup.data.consents.facialBiometric || !setup.data.consents.location) throw Error('Consent required.');
    const assignment = setup.data.assignments.find((a) => a.id === assignmentId);
    if (!assignment) throw Error('Assignment unavailable.');
    // Non-secret deduplication reference, never used as authorization.
    operationId.current ||= `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const next = await startDoseAttempt(setup.data, assignment, operationId.current);
    if (!isCurrent()) return;
    context.current = { setup: setup.data, attempt: next };
    setAttempt(next); move('scan');
  });
  const check = (expected: DoseStep, next: DoseStep, key: 'bottle' | 'face' | 'location', reason: string,
    action: (c: { setup: DoseSetup; attempt: DoseAttempt }) => Promise<DoseCheck>) => run(async (isCurrent) => {
    const c = context.current;
    if (!c || currentStep.current !== expected) return;
    const result = await action(c);
    if (!isCurrent()) return;
    c.attempt = result.attempt;
    setAttempt(result.attempt);
    if (!result.passed) {
      proofs.current = { bottle: false, face: false, location: false };
      move('blocked'); setError('Verification did not pass. This attempt cannot be completed. Contact your clinic and follow your existing care plan.');
      setStaffAlertConfirmed(result.staffAlertAccepted);
      if (!result.staffAlertAccepted) {
        const notice = await reportDoseIncident(c.setup, c.attempt, reason);
        if (isCurrent()) setStaffAlertConfirmed(notice.status === 'available' && notice.data === true);
      }
      return;
    }
    proofs.current[key] = true;
    move(next);
  });
  const scanQr = (qr: string) => check('scan', 'face', 'bottle', 'bottle_mismatch', (c) => checkDoseBottle(c.setup, c.attempt, qr));
  const verifyFace = (base64: string) => check('face', 'location', 'face', 'face_failed', (c) => checkDoseFace(c.setup, c.attempt, base64));
  const verifyLocation = (location: { latitude: number; longitude: number; accuracy: number | null; capturedAt: string }) =>
    check('location', 'consumption', 'location', 'outside_geofence', (c) => checkDoseLocation(c.setup, c.attempt, location));
  const block = (reason: 'camera_unavailable' | 'location_unavailable') => run(async (isCurrent) => {
    move('blocked'); proofs.current = { bottle: false, face: false, location: false };
    setError('Required device access is unavailable. Verification is blocked; contact your clinic.');
    void isCurrent; void reason;
    setStaffAlertConfirmed(false);
  });
  const confirmConsumption = (cameraReady: boolean) => run(async (isCurrent) => {
    const c = context.current;
    if (!c || currentStep.current !== 'consumption' || !cameraReady) return;
    const result = await submitDoseConsumption(c.setup, c.attempt, proofs.current, cameraReady);
    if (!isCurrent()) return;
    setCompletion(result); move('complete'); proofs.current = { bottle: false, face: false, location: false };
    purgeCameraCache();
  });
  return { setup, step, busy, error, attempt, completion, staffAlertConfirmed, refresh, start, scanQr, verifyFace, verifyLocation, confirmConsumption, block };
}
