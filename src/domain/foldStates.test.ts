import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENCOURAGEMENT_DURATION_MS,
  FOLD_PALETTE,
  isValidCommitmentConfirmationForFold,
  isValidTaskCompletionForFold,
  resolveFoldState,
  shouldFoldAnimate,
} from './foldStates';

test('resolveFoldState maps all 6 behavioral states deterministically', () => {
  const base = {
    activeTab: 'mentor' as const,
    activeSession: null,
    activeBreak: null,
    appVisible: true,
    nowMs: 10_000,
  };

  assert.equal(resolveFoldState({ ...base, voiceStatus: 'idle' }), 'idle');
  assert.equal(resolveFoldState({ ...base, voiceStatus: 'listening' }), 'listening');
  assert.equal(resolveFoldState({ ...base, voiceStatus: 'processing' }), 'thinking');
  assert.equal(resolveFoldState({ ...base, voiceStatus: 'speaking', isSpeechPaused: false }), 'speaking');
  assert.equal(
    resolveFoldState({
      ...base,
      voiceStatus: 'idle',
      encouragementActiveUntilMs: 10_000 + ENCOURAGEMENT_DURATION_MS,
    }),
    'encouraging',
  );
  assert.equal(
    resolveFoldState({
      ...base,
      activeSession: { state: 'RUNNING' },
      voiceStatus: 'idle',
    }),
    'resting',
  );
});

test('active RUNNING study session always overrides voice and encouragement conflicts to RESTING', () => {
  const now = 50_000;
  for (const voiceStatus of ['idle', 'listening', 'processing', 'speaking', 'error'] as const) {
    const state = resolveFoldState({
      activeTab: 'mentor',
      activeSession: { state: 'RUNNING' },
      voiceStatus,
      isSpeechPaused: false,
      encouragementActiveUntilMs: now + 5000,
      nowMs: now,
      appVisible: true,
    });
    assert.equal(state, 'resting', `Expected resting when voiceStatus=${voiceStatus} during active session`);
  }
});

test('active RUNNING break always overrides voice, encouragement, tab, and hidden app to RESTING', () => {
  const now = 60_000;
  for (const voiceStatus of ['idle', 'listening', 'processing', 'speaking', 'error'] as const) {
    for (const activeTab of ['mentor', 'home', 'plan'] as const) {
      for (const appVisible of [true, false]) {
        const state = resolveFoldState({
          activeTab,
          activeSession: null,
          activeBreak: { state: 'RUNNING' },
          voiceStatus,
          isSpeechPaused: false,
          encouragementActiveUntilMs: now + 5000,
          nowMs: now,
          appVisible,
        });
        assert.equal(
          state,
          'resting',
          `Expected resting during RUNNING break (tab=${activeTab}, voice=${voiceStatus}, visible=${appVisible})`,
        );
      }
    }
  }

  // Non-running break (PAUSED / COMPLETED) does not lock Fold into RESTING
  assert.equal(
    resolveFoldState({
      activeTab: 'mentor',
      activeSession: null,
      activeBreak: { state: 'PAUSED' },
      voiceStatus: 'listening',
      appVisible: true,
      nowMs: now,
    }),
    'listening',
  );
  assert.equal(
    resolveFoldState({
      activeTab: 'home',
      activeSession: null,
      activeBreak: { state: 'COMPLETED' },
      encouragementActiveUntilMs: now + 2000,
      appVisible: true,
      nowMs: now,
    }),
    'encouraging',
  );
  assert.equal(
    resolveFoldState({
      activeTab: 'home',
      activeSession: null,
      activeBreak: { state: 'PAUSED' },
      appVisible: false,
      nowMs: now,
    }),
    'idle',
  );
});

test('paused study session returns to IDLE, and speaking paused returns to IDLE', () => {
  assert.equal(
    resolveFoldState({
      activeTab: 'home',
      activeSession: { state: 'PAUSED' },
      voiceStatus: 'idle',
    }),
    'idle',
  );

  assert.equal(
    resolveFoldState({
      activeTab: 'mentor',
      activeSession: null,
      voiceStatus: 'speaking',
      isSpeechPaused: true,
    }),
    'idle',
  );
});

test('exiting mentor screen or backgrounding the app returns Fold to IDLE (unless session running)', () => {
  // Voice status left stale after leaving mentor tab still resolves cleanly to idle
  assert.equal(
    resolveFoldState({
      activeTab: 'home',
      activeSession: null,
      voiceStatus: 'listening',
      appVisible: true,
    }),
    'idle',
  );

  // App backgrounded / inactive -> idle
  assert.equal(
    resolveFoldState({
      activeTab: 'mentor',
      activeSession: null,
      voiceStatus: 'speaking',
      appVisible: false,
    }),
    'idle',
  );

  // App backgrounded during active study session -> still resting
  assert.equal(
    resolveFoldState({
      activeTab: 'home',
      activeSession: { state: 'RUNNING' },
      appVisible: false,
    }),
    'resting',
  );
});

test('encouragement window expires cleanly back to IDLE and guards reject invalid triggers', () => {
  const until = 100_000 + ENCOURAGEMENT_DURATION_MS;
  assert.equal(
    resolveFoldState({
      activeTab: 'home',
      activeSession: null,
      encouragementActiveUntilMs: until,
      nowMs: until - 1,
    }),
    'encouraging',
  );
  assert.equal(
    resolveFoldState({
      activeTab: 'home',
      activeSession: null,
      encouragementActiveUntilMs: until,
      nowMs: until,
    }),
    'idle',
  );

  assert.equal(isValidTaskCompletionForFold('pending', 'completed'), true);
  assert.equal(isValidTaskCompletionForFold('in_progress', 'completed'), true);
  assert.equal(isValidTaskCompletionForFold('partial', 'completed'), true);
  assert.equal(isValidTaskCompletionForFold('completed', 'completed'), false);
  assert.equal(isValidTaskCompletionForFold('completed', 'pending'), false);
  assert.equal(isValidTaskCompletionForFold('pending', 'partial'), false);

  assert.equal(isValidCommitmentConfirmationForFold(false), true);
  assert.equal(isValidCommitmentConfirmationForFold(undefined), true);
  assert.equal(isValidCommitmentConfirmationForFold(true), false);
});

test('shouldFoldAnimate disables motion in RESTING, staticMode, animated=false, and reduced-motion', () => {
  assert.equal(shouldFoldAnimate({ state: 'idle' }), true);
  assert.equal(shouldFoldAnimate({ state: 'listening' }), true);
  assert.equal(shouldFoldAnimate({ state: 'thinking' }), true);
  assert.equal(shouldFoldAnimate({ state: 'speaking' }), true);
  assert.equal(shouldFoldAnimate({ state: 'encouraging' }), true);

  // Focus protection: RESTING never animates
  assert.equal(shouldFoldAnimate({ state: 'resting', animated: true }), false);

  // Explicit controls & accessibility
  assert.equal(shouldFoldAnimate({ state: 'idle', staticMode: true }), false);
  assert.equal(shouldFoldAnimate({ state: 'speaking', animated: false }), false);
  assert.equal(shouldFoldAnimate({ state: 'encouraging', prefersReducedMotion: true }), false);

  // Locked palette sanity check
  assert.equal(FOLD_PALETTE.cream, '#F8E5D2');
  assert.equal(FOLD_PALETTE.saffron, '#FFC94D');
  assert.equal(FOLD_PALETTE.powderBlue, '#BFD3EE');
  assert.equal(FOLD_PALETTE.lavender, '#CDB8EA');
});
