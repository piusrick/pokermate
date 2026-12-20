// Gives Dexie an in-memory IndexedDB in unit tests (fake-indexeddb, Apache-2.0, dev only).
import 'fake-indexeddb/auto';

// Unmount rendered screens after each test so one test's screen never leaks into the next.
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
afterEach(cleanup);
