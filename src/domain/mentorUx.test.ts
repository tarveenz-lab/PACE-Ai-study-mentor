import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findLatestMentorMessageId,
  findMatchingTodayTaskForCommitment,
  getMentorUiCopy,
  getNextLanguageMode,
  resolveCalmMentorFoldState,
  resolveMentorPresenceStatus,
  shouldShowRisingVoiceSheet,
} from './mentorUx';
import type { StudyTask } from '../types/pace';

test('shouldShowRisingVoiceSheet opens only for active listening and transcribing', () => {
  assert.equal(shouldShowRisingVoiceSheet('listening', null), true);
  assert.equal(shouldShowRisingVoiceSheet('processing', 'transcribing'), true);
  assert.equal(shouldShowRisingVoiceSheet('processing', 'thinking'), false);
  assert.equal(shouldShowRisingVoiceSheet('processing', 'preparing_audio'), false);
  assert.equal(shouldShowRisingVoiceSheet('speaking', null), false);
  assert.equal(shouldShowRisingVoiceSheet('idle', null), false);
  assert.equal(shouldShowRisingVoiceSheet('error', null), false);
});

test('resolveCalmMentorFoldState calms speaking Fold during long explanations while preserving resting', () => {
  assert.equal(resolveCalmMentorFoldState('speaking', false), 'speaking');
  assert.equal(resolveCalmMentorFoldState('speaking', true), 'idle');
  assert.equal(resolveCalmMentorFoldState('resting', true), 'resting');
  assert.equal(resolveCalmMentorFoldState('listening', true), 'listening');
});

test('resolveMentorPresenceStatus honors resting priority and language localization', () => {
  const restingEn = resolveMentorPresenceStatus({
    language: 'english',
    foldState: 'resting',
    voiceStatus: 'listening',
    processingPhase: null,
    isSpeechPaused: false,
  });
  assert.equal(restingEn, 'Session active · quiet mode');

  const listeningHi = resolveMentorPresenceStatus({
    language: 'hindi',
    foldState: 'listening',
    voiceStatus: 'listening',
    processingPhase: null,
    isSpeechPaused: false,
  });
  assert.equal(listeningHi, 'सुन रहा हूँ…');

  const thinkingHinglish = resolveMentorPresenceStatus({
    language: 'hinglish',
    foldState: 'thinking',
    voiceStatus: 'processing',
    processingPhase: 'thinking',
    isSpeechPaused: false,
  });
  assert.equal(thinkingHinglish, 'Soch raha hoon…');
});

test('getMentorUiCopy provides non-empty localized copy and 4 quick chips for all 3 languages', () => {
  for (const lang of ['english', 'hinglish', 'hindi'] as const) {
    const copy = getMentorUiCopy(lang);
    assert.ok(copy.readyStatus.length > 0);
    assert.ok(copy.speakLabel.length > 0);
    assert.ok(copy.stopAndSendLabel.length > 0);
    assert.equal(copy.quickChips.length, 4);
  }
  assert.match(getMentorUiCopy('hindi').speakLabel, /[\u0900-\u097F]/);
});

test('findMatchingTodayTaskForCommitment matches incomplete Today task in same subject/topic without false positives', () => {
  const today = '2026-11-30';
  const tasks: StudyTask[] = [
    {
      id: 'task-1',
      date: today,
      title: 'Electrostatics: Gauss Law core concepts + 8 NCERT examples',
      subject: 'Physics',
      type: 'learn',
      priority: 'high',
      durationMin: 35,
      status: 'pending',
    },
    {
      id: 'task-2',
      date: today,
      title: 'Chemical Equilibrium NCERT solved examples',
      subject: 'Chemistry',
      type: 'practice',
      priority: 'medium',
      durationMin: 30,
      status: 'completed',
    },
    {
      id: 'task-3',
      date: '2026-11-29',
      title: 'Electrostatics backlog revision',
      subject: 'Physics',
      type: 'revision',
      priority: 'high',
      durationMin: 30,
      status: 'pending',
    },
  ];

  const matched = findMatchingTodayTaskForCommitment(
    tasks,
    {
      title: 'Electrostatics: Gauss Law first concept + 4 NCERT examples',
      subject: 'Physics',
    },
    today,
  );
  assert.equal(matched?.id, 'task-1');

  // Completed task should not be overwritten
  const completedNoMatch = findMatchingTodayTaskForCommitment(
    tasks,
    {
      title: 'Chemical Equilibrium quick revision',
      subject: 'Chemistry',
    },
    today,
  );
  assert.equal(completedNoMatch, null);

  // Different subject or topic should not match
  const differentTopic = findMatchingTodayTaskForCommitment(
    tasks,
    {
      title: 'Human Reproduction NCERT diagrams',
      subject: 'Biology',
    },
    today,
  );
  assert.equal(differentTopic, null);
});

test('getNextLanguageMode cycles Hinglish -> English -> Hindi -> Hinglish', () => {
  assert.equal(getNextLanguageMode('hinglish'), 'english');
  assert.equal(getNextLanguageMode('english'), 'hindi');
  assert.equal(getNextLanguageMode('hindi'), 'hinglish');
});

test('findLatestMentorMessageId returns the most recent mentor message even when followed by student turns', () => {
  assert.equal(findLatestMentorMessageId([]), null);
  assert.equal(
    findLatestMentorMessageId([{ id: 's1', role: 'student' }]),
    null,
  );
  assert.equal(
    findLatestMentorMessageId([
      { id: 'm1', role: 'mentor' },
      { id: 's1', role: 'student' },
      { id: 'm2', role: 'mentor' },
      { id: 's2', role: 'student' },
    ]),
    'm2',
  );
});

