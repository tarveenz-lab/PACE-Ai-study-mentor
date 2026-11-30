import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVoiceError,
  canAcceptMicTap,
  canStopListeningFromOrb,
  createInitialVoiceState,
  evaluateTranscriptQuality,
  MIC_TAP_DEBOUNCE_MS,
  prepareTtsSpeechText,
  reduceVoiceState,
} from './voiceStateMachine';

test('rapid repeated mic taps are debounced and never duplicate or prematurely stop listening sessions', () => {
  const s0 = createInitialVoiceState();
  const s1 = reduceVoiceState(s0, {
    type: 'START_LISTENING',
    nowMs: 1000,
    engine: 'webspeech',
  });
  assert.equal(s1.status, 'listening');
  assert.equal(s1.activeCaptureEngine, 'webspeech');

  // Accidental double-tap on orb within debounce window must NOT stop listening
  assert.equal(canStopListeningFromOrb(s1, 1050), false);
  assert.equal(canStopListeningFromOrb(s1, 1000 + MIC_TAP_DEBOUNCE_MS + 10), true);

  // Immediate duplicate tap while already listening is ignored
  const s2 = reduceVoiceState(s1, {
    type: 'START_LISTENING',
    nowMs: 1050,
    engine: 'recorder',
  });
  assert.equal(s2, s1);
  assert.equal(s2.activeCaptureEngine, 'webspeech');

  // Even after cancel, a tap within debounce window is rejected
  const sCanceled = reduceVoiceState(s1, { type: 'CANCEL_LISTENING' });
  assert.equal(sCanceled.status, 'idle');
  assert.equal(canAcceptMicTap(sCanceled, 1000 + MIC_TAP_DEBOUNCE_MS - 10), false);
  const sBlocked = reduceVoiceState(sCanceled, {
    type: 'START_LISTENING',
    nowMs: 1000 + MIC_TAP_DEBOUNCE_MS - 10,
    engine: 'webspeech',
  });
  assert.equal(sBlocked.status, 'idle');

  // After debounce window, tap succeeds cleanly
  assert.equal(canAcceptMicTap(sCanceled, 1000 + MIC_TAP_DEBOUNCE_MS + 10), true);
  const sAllowed = reduceVoiceState(sCanceled, {
    type: 'START_LISTENING',
    nowMs: 1000 + MIC_TAP_DEBOUNCE_MS + 10,
    engine: 'recorder',
  });
  assert.equal(sAllowed.status, 'listening');
  assert.equal(sAllowed.activeCaptureEngine, 'recorder');
});

test('cancelling listening clears live transcript and returns directly to idle', () => {
  let state = createInitialVoiceState();
  state = reduceVoiceState(state, {
    type: 'START_LISTENING',
    nowMs: 2000,
    engine: 'webspeech',
  });
  state = reduceVoiceState(state, {
    type: 'UPDATE_LIVE_TRANSCRIPT',
    text: 'Aaj physics mein electrostatics',
  });
  assert.equal(state.liveTranscript, 'Aaj physics mein electrostatics');

  state = reduceVoiceState(state, { type: 'CANCEL_LISTENING' });
  assert.equal(state.status, 'idle');
  assert.equal(state.liveTranscript, '');
  assert.equal(state.activeCaptureEngine, null);

  // Cancelling during transcribing phase also returns cleanly to idle
  state = reduceVoiceState(state, {
    type: 'START_LISTENING',
    nowMs: 2600,
    engine: 'recorder',
  });
  state = reduceVoiceState(state, { type: 'BEGIN_TRANSCRIBING' });
  assert.equal(state.status, 'processing');
  assert.equal(state.processingPhase, 'transcribing');

  state = reduceVoiceState(state, { type: 'CANCEL_LISTENING' });
  assert.equal(state.status, 'idle');
  assert.equal(state.processingPhase, null);
  assert.equal(state.liveTranscript, '');
});

test('uncertain transcription transitions to idle with editable review transcript instead of auto-sending', () => {
  let state = createInitialVoiceState();
  state = reduceVoiceState(state, {
    type: 'START_LISTENING',
    nowMs: 3000,
    engine: 'webspeech',
  });
  state = reduceVoiceState(state, {
    type: 'TRANSCRIPT_NEEDS_REVIEW',
    transcript: 'gaus law p y q',
    reason: 'Low confidence',
  });
  assert.equal(state.status, 'idle');
  assert.equal(state.pendingReviewTranscript, 'gaus law p y q');

  state = reduceVoiceState(state, {
    type: 'UPDATE_REVIEW_TRANSCRIPT',
    transcript: 'Gauss Law PYQs kaise solve karoon?',
  });
  assert.equal(state.pendingReviewTranscript, 'Gauss Law PYQs kaise solve karoon?');

  state = reduceVoiceState(state, { type: 'BEGIN_THINKING' });
  assert.equal(state.status, 'processing');
  assert.equal(state.processingPhase, 'thinking');
  assert.equal(state.pendingReviewTranscript, null);
});

test('speaking pause, resume, stop, and typing interruption transitions work cleanly', () => {
  let state = createInitialVoiceState();
  state = reduceVoiceState(state, { type: 'BEGIN_SPEAKING', messageId: 'msg-1' });
  assert.equal(state.status, 'speaking');
  assert.equal(state.isSpeechPaused, false);
  assert.equal(state.activeSpeakingMessageId, 'msg-1');

  state = reduceVoiceState(state, { type: 'PAUSE_SPEAKING' });
  assert.equal(state.status, 'speaking');
  assert.equal(state.isSpeechPaused, true);

  state = reduceVoiceState(state, { type: 'RESUME_SPEAKING' });
  assert.equal(state.status, 'speaking');
  assert.equal(state.isSpeechPaused, false);

  // Switching to typing interrupts speaking cleanly
  state = reduceVoiceState(state, { type: 'TYPING_STARTED' });
  assert.equal(state.status, 'idle');
  assert.equal(state.activeSpeakingMessageId, null);
  assert.equal(state.isSpeechPaused, false);
});

test('error state preserves failed message and provides calm recovery options', () => {
  let state = createInitialVoiceState();
  state = reduceVoiceState(state, { type: 'BEGIN_THINKING' });
  const errInfo = buildVoiceError('network_error', 'Network unreachable');
  state = reduceVoiceState(state, {
    type: 'SET_ERROR',
    error: errInfo,
    failedMessage: 'Aaj 2 ghante hi milenge, kya karoon?',
  });
  assert.equal(state.status, 'error');
  assert.equal(state.lastFailedMessage, 'Aaj 2 ghante hi milenge, kya karoon?');
  assert.equal(state.error?.canRetry, true);
  assert.equal(state.error?.canFocusText, true);

  // Permission denied error offers text fallback
  const permErr = buildVoiceError('permission_denied');
  assert.equal(permErr.canFocusText, true);
  assert.equal(permErr.canRetry, true);

  // TTS error offers text-only continuation
  const ttsErr = buildVoiceError('tts_failed');
  assert.equal(ttsErr.canContinueTextOnly, true);
  assert.equal(ttsErr.canRetry, true);

  // Transcription failure offers switching to recorder when supported
  const transErr = buildVoiceError('transcription_failed', undefined, {
    hasRecorderFallback: true,
  });
  assert.equal(transErr.canSwitchToRecorder, true);
});

test('evaluateTranscriptQuality flags low confidence and ultra-short fragments honestly', () => {
  const empty = evaluateTranscriptQuality('   ');
  assert.equal(empty.isEmpty, true);

  const lowConf = evaluateTranscriptQuality('electro statics', 0.54);
  assert.equal(lowConf.isEmpty, false);
  assert.equal(lowConf.isUncertain, true);

  const shortFrag = evaluateTranscriptQuality('ok', 0.92);
  assert.equal(shortFrag.isUncertain, true);

  const clear = evaluateTranscriptQuality('Aaj Biology NCERT revise kar liya', 0.91);
  assert.equal(clear.isEmpty, false);
  assert.equal(clear.isUncertain, false);
  assert.equal(clear.cleaned, 'Aaj Biology NCERT revise kar liya');
});

test('prepareTtsSpeechText strips markdown and trims long replies on sentence boundaries', () => {
  const md = prepareTtsSpeechText('**Step 1:** Solve 10 `NCERT` PYQs.\n- Take a 5 min break.');
  assert.equal(md.wasTruncated, false);
  assert.equal(md.spokenText, 'Step 1: Solve 10 NCERT PYQs. Take a 5 min break.');

  const longReply =
    'Pehle ek gehri saans lo aur panic mat karo. Aaj sirf 35 minutes mein Gauss Law ke 5 solved examples dekho. ' +
    'Uske baad 8 NEET PYQs lagao bina solution dekhe. ' +
    'Kal subah baaki backlog araam se dekhenge, aaj sleep protect karna zaroori hai. ' +
    'Agar kahin concept atke toh mujhe seedha question number bata dena.';
  const trimmed = prepareTtsSpeechText(longReply, 150);
  assert.equal(trimmed.wasTruncated, true);
  assert.ok(trimmed.spokenText.length <= 150);
  assert.ok(trimmed.spokenText.endsWith('.'));
  assert.ok(!trimmed.spokenText.endsWith('s.'));
});
