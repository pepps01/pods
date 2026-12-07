/**
 * Object storage port. S3 in AWS, SeaweedFS (S3 API) locally. Another store (R2, GCS) would be
 * a new adapter for the same port; services never see the SDK.
 */
export const STORAGE = Symbol('Storage');

export type Visibility = 'public' | 'private';

export interface PresignedUpload {
  url: string;
  key: string;
  expiresAt: Date;
}

export interface StoragePort {
  /** `bytes` is signed into the URL, so a different-sized upload is rejected by storage. */
  presignUpload(key: string, contentType: string, visibility: Visibility, bytes?: number): Promise<PresignedUpload>;
  /** Short-lived URL for private (paid) media. */
  presignDownload(key: string, ttlSeconds?: number): Promise<string>;
  publicUrl(key: string): string;
  exists(key: string, visibility: Visibility): Promise<boolean>;
}
