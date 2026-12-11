import assert from 'node:assert/strict';
import test from 'node:test';
import { COVER_LETTER_MODE } from '@/lib/constants';
import { buildCoverLetterDownloadFilename, buildResumeDownloadFilename } from './resumeFilename';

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

test('buildCoverLetterDownloadFilename builds .txt filenames for cover letters and email drafts', () => {
  assert.equal(
    buildCoverLetterDownloadFilename('Miguel Silva', 'TailorWorks', 10, COVER_LETTER_MODE.STANDARD),
    'Miguel-Silva-Cover-Letter-TailorWorks.txt',
  );
  assert.equal(
    buildCoverLetterDownloadFilename('Miguel Silva', 'TailorWorks', 10, COVER_LETTER_MODE.SHORT),
    'Miguel-Silva-Cover-Letter-TailorWorks.txt',
  );
  assert.equal(
    buildCoverLetterDownloadFilename('Miguel Silva', 'TailorWorks', 10, COVER_LETTER_MODE.EMAIL),
    'Miguel-Silva-Email-Draft-TailorWorks.txt',
  );
  assert.equal(buildCoverLetterDownloadFilename('', '', 99), 'Cover-Letter-Job-99.txt');
});
