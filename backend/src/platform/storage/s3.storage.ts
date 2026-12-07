import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Env } from '../config/env';
import type { PresignedUpload, StoragePort, Visibility } from './storage.port';

export class S3Storage implements StoragePort {
  private readonly s3: S3Client;

  constructor(private readonly env: Env) {
    this.s3 = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      // Presigned PUTs are signed before the file exists. The SDK default would sign a CRC32 of an
      // empty body into the URL and storage would reject every real upload, so only add checksums
      // when an operation requires them.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      // In AWS the ECS task role provides credentials, so keys are only set locally.
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
          : undefined,
    });
  }

  private bucket(v: Visibility) {
    return v === 'public' ? this.env.S3_PUBLIC_BUCKET : this.env.S3_PRIVATE_BUCKET;
  }

  async presignUpload(key: string, contentType: string, visibility: Visibility, bytes?: number): Promise<PresignedUpload> {
    const ttl = 300;
    const url = await getSignedUrl(
      this.s3,
      new PutObjectCommand({ Bucket: this.bucket(visibility), Key: key, ContentType: contentType, ContentLength: bytes }),
      { expiresIn: ttl, signableHeaders: new Set(['content-type', 'content-length']) },
    );
    return { url, key, expiresAt: new Date(Date.now() + ttl * 1000) };
  }

  presignDownload(key: string, ttlSeconds = 300): Promise<string> {
    return getSignedUrl(
      this.s3,
      new GetObjectCommand({ Bucket: this.bucket('private'), Key: key }),
      { expiresIn: ttlSeconds },
    );
  }

  publicUrl(key: string): string {
    if (this.env.MEDIA_CDN_URL) return `${this.env.MEDIA_CDN_URL}/${key}`;
    if (this.env.S3_ENDPOINT) return `${this.env.S3_ENDPOINT}/${this.env.S3_PUBLIC_BUCKET}/${key}`;
    return `https://${this.env.S3_PUBLIC_BUCKET}.s3.${this.env.S3_REGION}.amazonaws.com/${key}`;
  }

  async exists(key: string, visibility: Visibility): Promise<boolean> {
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket(visibility), Key: key }));
      return true;
    } catch {
      return false;
    }
  }
}
