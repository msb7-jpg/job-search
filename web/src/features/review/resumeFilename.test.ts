import assert from 'node:assert/strict';
import test from 'node:test';
import { buildResumeDownloadFilename } from './resumeFilename';

test('buildResumeDownloadFilename builds hyphenated <Candidate-Name>-CV-<Company>.pdf with ASCII normalization', () => {
  assert.equal(
    buildResumeDownloadFilename('Miguel Silva Barbosa', 'NTT DATA Europe & Latam', 42),
    'Miguel-Silva-Barbosa-CV-NTT-DATA-Europe-Latam.pdf',
  );
  assert.equal(buildResumeDownloadFilename('José Ávila', 'São Paulo Tech!', 7), 'Jose-Avila-CV-Sao-Paulo-Tech.pdf');
});

test('buildResumeDownloadFilename handles blank candidate name or company with deterministic fallbacks', () => {
  assert.equal(buildResumeDownloadFilename('', 'Stripe', 9), 'CV-Stripe.pdf');
  assert.equal(buildResumeDownloadFilename('Ana Silva', '', 15), 'Ana-Silva-CV-Job-15.pdf');
  assert.equal(buildResumeDownloadFilename('', '', 99), 'CV-Job-99.pdf');
});
