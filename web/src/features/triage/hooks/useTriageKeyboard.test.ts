import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FORM_INPUT_TAGS, JOB_STATUS, type JobStatus, KEY_NAME } from '@/lib/constants';
import { resolveTriageKeyAction } from './useTriageKeyboard';

/** Recorded invocations from triage keyboard handler spies. */
interface RecordedCalls {
  /** Selection movement deltas emitted by navigation keys. */
  moves: number[];
  /** Status transitions emitted by save/ignore keys. */
  statuses: Array<Extract<JobStatus, 'SAVED' | 'IGNORED'>>;
  /** Job IDs passed to Review Studio opener. */
  studioJobIds: number[];
  /** External URLs opened in a new tab. */
  openedUrls: string[];
}

/**
 * Builds spy handlers and call recorders for `resolveTriageKeyAction` unit tests.
 */
function createHandlerFixture() {
  const calls: RecordedCalls = {
    moves: [],
    statuses: [],
    studioJobIds: [],
    openedUrls: [],
  };

  const handlers = {
    selectedJobId: 42,
    selectedJobUrl: 'https://example.com/jobs/42',
    onMoveSelection: (delta: number) => {
      calls.moves.push(delta);
    },
    onStatusAction: (status: Extract<JobStatus, 'SAVED' | 'IGNORED'>) => {
      calls.statuses.push(status);
    },
    onOpenStudio: (jobId: number) => {
      calls.studioJobIds.push(jobId);
    },
    onOpenExternalUrl: (url: string) => {
      calls.openedUrls.push(url);
    },
  };

  return { calls, handlers };
}

describe('resolveTriageKeyAction navigation', () => {
  it('advances selection (+1) on ArrowRight and J', () => {
    const { calls, handlers } = createHandlerFixture();

    const arrowRightAction = resolveTriageKeyAction(
      { key: 'ArrowRight', targetTag: 'DIV', isReviewStudioOpen: false },
      handlers
    );
    const nextKeyAction = resolveTriageKeyAction(
      { key: KEY_NAME.NEXT, targetTag: 'DIV', isReviewStudioOpen: false },
      handlers
    );

    assert.ok(arrowRightAction);
    assert.ok(nextKeyAction);
    arrowRightAction();
    nextKeyAction();

    assert.deepEqual(calls.moves, [1, 1]);
  });

  it('retreats selection (-1) on ArrowLeft and K', () => {
    const { calls, handlers } = createHandlerFixture();

    const arrowLeftAction = resolveTriageKeyAction(
      { key: 'ArrowLeft', targetTag: 'BODY', isReviewStudioOpen: false },
      handlers
    );
    const prevKeyAction = resolveTriageKeyAction(
      { key: KEY_NAME.PREV, targetTag: 'BODY', isReviewStudioOpen: false },
      handlers
    );

    assert.ok(arrowLeftAction);
    assert.ok(prevKeyAction);
    arrowLeftAction();
    prevKeyAction();

    assert.deepEqual(calls.moves, [-1, -1]);
  });
});

describe('resolveTriageKeyAction guards and actions', () => {
  it('ignores navigation keys when focus is inside form input elements', () => {
    const { calls, handlers } = createHandlerFixture();

    for (const inputTag of FORM_INPUT_TAGS) {
      for (const pressedKey of ['ArrowRight', 'ArrowLeft', KEY_NAME.NEXT, KEY_NAME.PREV]) {
        const action = resolveTriageKeyAction(
          { key: pressedKey, targetTag: inputTag, isReviewStudioOpen: false },
          handlers
        );
        assert.equal(action, null);
      }
    }

    assert.deepEqual(calls.moves, []);
  });

  it('ignores navigation keys when Review Studio is open', () => {
    const { calls, handlers } = createHandlerFixture();

    for (const pressedKey of ['ArrowRight', 'ArrowLeft', KEY_NAME.NEXT, KEY_NAME.PREV]) {
      const action = resolveTriageKeyAction(
        { key: pressedKey, targetTag: 'DIV', isReviewStudioOpen: true },
        handlers
      );
      assert.equal(action, null);
    }

    assert.deepEqual(calls.moves, []);
  });

  it('preserves save, ignore, tailor, open shortcuts and returns null for unbound keys', () => {
    const { calls, handlers } = createHandlerFixture();

    for (const key of [KEY_NAME.SAVE, KEY_NAME.IGNORE, KEY_NAME.TAILOR, KEY_NAME.OPEN]) {
      resolveTriageKeyAction(
        { key, targetTag: 'DIV', isReviewStudioOpen: false },
        handlers
      )?.();
    }

    assert.equal(
      resolveTriageKeyAction(
        { key: 'Escape', targetTag: 'DIV', isReviewStudioOpen: false },
        handlers
      ),
      null
    );
    assert.deepEqual(calls.statuses, [JOB_STATUS.SAVED, JOB_STATUS.IGNORED]);
    assert.deepEqual(calls.studioJobIds, [42]);
    assert.deepEqual(calls.openedUrls, ['https://example.com/jobs/42']);
  });
});
