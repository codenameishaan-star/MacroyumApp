import { browserLocalPersistence, type Persistence } from 'firebase/auth';

/** Web preview: keep the session in the browser's local storage. */
export function getAuthPersistence(): Persistence {
  return browserLocalPersistence;
}
