import { del, get, head, put } from "@vercel/blob";
import { loadBlobEnv } from "./env";

export type PutTestBlobResult = {
  url: string;
  pathname: string;
};

export async function putTestBlob(
  pathname: string,
  content: string
): Promise<PutTestBlobResult> {
  const env = loadBlobEnv();
  const result = await put(pathname, content, {
    access: "private",
    token: env.BLOB_READ_WRITE_TOKEN,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "text/plain",
  });
  return { url: result.url, pathname: result.pathname };
}

export async function headTestBlob(urlOrPathname: string) {
  const env = loadBlobEnv();
  return head(urlOrPathname, { token: env.BLOB_READ_WRITE_TOKEN });
}

export async function readTestBlob(urlOrPathname: string): Promise<string> {
  const env = loadBlobEnv();
  const result = await get(urlOrPathname, {
    access: "private",
    token: env.BLOB_READ_WRITE_TOKEN,
  });
  if (!result || result.statusCode !== 200) {
    throw new Error("Blob을 읽을 수 없습니다 (private 접근 확인 실패).");
  }
  const chunks: Uint8Array[] = [];
  const reader = result.stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

export async function deleteTestBlob(urlOrPathname: string): Promise<void> {
  const env = loadBlobEnv();
  await del(urlOrPathname, { token: env.BLOB_READ_WRITE_TOKEN });
}

/**
 * private blob URL을 인증 없이 직접 fetch해 접근이 실제로 차단되는지 확인한다.
 * 200이 반환되면 의도치 않게 공개 접근이 가능한 것이므로 검증 실패로 취급해야 한다.
 */
export async function assertUrlNotPubliclyAccessible(url: string): Promise<{
  blocked: boolean;
  status: number;
}> {
  const res = await fetch(url);
  return { blocked: res.status !== 200, status: res.status };
}
