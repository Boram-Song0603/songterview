# Vercel Blob 실험 (폐기됨, Phase 0 보관용)

이 폴더는 Phase 0에서 오디오 저장소 후보로 검증했던 Vercel Blob 클라이언트/서버 SDK 코드를
**삭제하지 않고 보관**한 것이다. 프로덕션 경로(backend/, mobile-lab/)에서는 더 이상 참조하지 않는다.

## 왜 폐기했는가

1. **`@vercel/blob/client`가 Expo/Hermes에서 번들링되지 않음.** `npx expo export --platform android`
   실행 시 `dist/client.js`가 Node 전용 모듈(`crypto`, `undici`)을 정적 import해서 Metro가
   `Unable to resolve module crypto`로 빌드를 중단시켰다. 실측 로그는 최상위
   `docs/DECISIONS.md`에 남아 있다.
2. **서버 릴레이(`/api/blob-server-relay-test`) 방식은 Vercel Function의 요청 본문 한도(~4.5MB)
   때문에 실제 회의 녹음(최대 수십 MB)에 쓸 수 없음.**

따라서 오디오 저장소는 Cloudflare R2 + Presigned PUT 방식으로 교체했다 (`backend/lib/storage.ts`).
자세한 결정 배경은 `docs/DECISIONS.md`의 "R2로 전환한 이유" 절을 참고.

## 이 폴더의 코드는 그대로 실행되지 않는다

여기 있는 파일들은 이동 당시(backend/lib, backend/app/api, backend/scripts) 상대 import 경로를
그대로 유지하고 있어 이 폴더 자체로는 컴파일되지 않는다. 참고/재사용 목적의 스냅샷이다.

- `backend/lib/blob.ts` — Vercel Blob 서버 SDK 래퍼 (put/head/get/del)
- `backend/app/api/blob-client-upload-test/route.ts` — 방법 A(`@vercel/blob/client`) 검증용 handleUpload 라우트
- `backend/app/api/blob-server-relay-test/route.ts` — 방법 B(서버 릴레이) 검증용 라우트
- `backend/scripts/verify-blob.ts` — Vercel Blob put/get/head/del 검증 스크립트
