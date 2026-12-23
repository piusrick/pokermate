// Gives Dexie an in-memory IndexedDB in unit tests (fake-indexeddb, Apache-2.0, dev only).
import 'fake-indexeddb/auto';

// Unmount rendered screens after each test so one test's screen never leaks into the next.
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
afterEach(cleanup);

// jsdom has no modal dialogs; this is enough for tests that open and close one.
if (typeof HTMLDialogElement !== 'undefined' && !('showModal' in HTMLDialogElement.prototype)) {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    },
  });
}
