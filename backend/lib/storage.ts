import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { loadR2Env } from "./env";

/**
 * 저장소 구현을 교체할 수 있도록 분리한 인터페이스.
 * Phase 0에서는 Vercel Blob으로 시작했지만 Expo/Hermes 호환성 문제로 R2로 교체했다
 * (docs/DECISIONS.md 참고). 다음에 또 교체하더라도 이 인터페이스만 만족하면 된다.
 */
export interface ObjectStorage {
  createUploadUrl(input: {
    pathname: string;
    contentType: string;
    contentLength: number;
    expiresInSeconds?: number;
  }): Promise<{
    uploadUrl: string;
    pathname: string;
    expiresAt: string;
  }>;

  objectExists(pathname: string): Promise<boolean>;

  getObjectMetadata(pathname: string): Promise<{
    pathname: string;
    contentType?: string;
    contentLength?: number;
  } | null>;

  downloadObject(pathname: string): Promise<Uint8Array>;

  deleteObject(pathname: string): Promise<void>;

  /** 서버가 직접 R2에 쓴다 (presigned URL 아님). 전사문 텍스트 저장 등 서버 생성 파일용. */
  putObject(pathname: string, body: Buffer | string, contentType: string): Promise<void>;
}

let client: S3Client | null = null;

function getClient(): S3Client {
  const env = loadR2Env();
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return client;
}

/** HeadObjectCommand는 실패 시 구조화된 오류 바디를 주지 않는다. 상태 코드/이름으로 404를 구분한다. */
function isNotFoundError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === "NotFound" || e.$metadata?.httpStatusCode === 404;
}

export class R2ObjectStorage implements ObjectStorage {
  async createUploadUrl(input: {
    pathname: string;
    contentType: string;
    contentLength: number;
    expiresInSeconds?: number;
  }) {
    const env = loadR2Env();
    const s3 = getClient();
    const expiresInSeconds = input.expiresInSeconds ?? env.R2_PRESIGNED_URL_EXPIRES_SECONDS;

    const command = new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: input.pathname,
      ContentType: input.contentType,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: expiresInSeconds });

    return {
      uploadUrl,
      pathname: input.pathname,
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000).toISOString(),
    };
  }

  async objectExists(pathname: string): Promise<boolean> {
    const metadata = await this.getObjectMetadata(pathname);
    return metadata !== null;
  }

  async getObjectMetadata(pathname: string): Promise<{
    pathname: string;
    contentType?: string;
    contentLength?: number;
  } | null> {
    const env = loadR2Env();
    const s3 = getClient();
    try {
      const result = await s3.send(
        new HeadObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: pathname })
      );
      return {
        pathname,
        contentType: result.ContentType,
        contentLength: result.ContentLength,
      };
    } catch (err) {
      if (isNotFoundError(err)) return null;
      throw err;
    }
  }

  async downloadObject(pathname: string): Promise<Uint8Array> {
    const env = loadR2Env();
    const s3 = getClient();
    const result = await s3.send(
      new GetObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: pathname })
    );
    if (!result.Body) {
      throw new Error(`객체 본문을 읽을 수 없습니다: ${pathname}`);
    }
    return result.Body.transformToByteArray();
  }

  async deleteObject(pathname: string): Promise<void> {
    const env = loadR2Env();
    const s3 = getClient();
    await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: pathname }));
  }

  async putObject(pathname: string, body: Buffer | string, contentType: string): Promise<void> {
    const env = loadR2Env();
    const s3 = getClient();
    await s3.send(
      new PutObjectCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: pathname,
        Body: body,
        ContentType: contentType,
      })
    );
  }
}

export const objectStorage: ObjectStorage = new R2ObjectStorage();
