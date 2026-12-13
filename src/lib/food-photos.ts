import { Directory, File, Paths } from 'expo-file-system';

/**
 * Food photos the user explicitly chose to keep with a log — stored only on this
 * phone (never uploaded), one file per log. Photos not kept are deleted as soon
 * as the log is saved or the photo step is left.
 */

const folder = () => new Directory(Paths.document, 'food-photos');
const fileFor = (logId: string) => new File(folder(), `${logId.replace(/[^A-Za-z0-9_-]/g, '')}.jpg`);

/** The kept photo for a log on this phone, if any. */
export function keptPhotoUri(logId: string): string | undefined {
  try {
    const file = fileFor(logId);
    return file.exists ? file.uri : undefined;
  } catch {
    return undefined;
  }
}

export async function keepPhoto(logId: string, sourceUri: string) {
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true });
  await new File(sourceUri).copy(fileFor(logId));
}

export function deleteKeptPhoto(logId: string) {
  try {
    const file = fileFor(logId);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

export function deleteAllKeptPhotos() {
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch {
    // Already gone.
  }
}

/** Deletes a photo the picker or camera left in the app's cache. Only cache files are touched. */
export function discardPickedPhoto(uri: string | undefined) {
  if (!uri || !uri.startsWith(Paths.cache.uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}
