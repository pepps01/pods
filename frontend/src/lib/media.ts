/** Public image (avatar or cover) through the API's cacheable redirect, proxied by Next. */
export const mediaSrc = (id: string) => `/api/v1/media/${id}`;

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

/** Checks the file before asking for an upload URL. Returns an error message, or null. */
export function imageProblem(file: File): string | null {
  if (!IMAGE_ACCEPT.split(',').includes(file.type)) return 'Use a JPEG, PNG or WebP image';
  if (file.size > 5 * 1024 * 1024) return 'Images can be up to 5 MB';
  return null;
}
