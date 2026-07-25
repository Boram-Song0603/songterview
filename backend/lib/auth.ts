import { loadDeviceAccessEnv } from "./env";

/** Authorization: Bearer <DEVICE_ACCESS_TOKEN> 헤더를 검증한다. */
export function isValidDeviceRequest(request: Request): boolean {
  const env = loadDeviceAccessEnv();
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${env.DEVICE_ACCESS_TOKEN}`;
}
