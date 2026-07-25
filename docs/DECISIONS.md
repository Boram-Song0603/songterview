# 결정 사항 기록 (Phase 0 / Phase 0.5 / Version 0.1 / Phase 1 / Phase 2)

이 문서는 Phase 0, Phase 0.5, Version 0.1 아키텍처 단순화, Phase 1 백엔드 파이프라인, Phase 2
작업 중 실제로 확정한 패키지 버전, 설계 결정, 그리고 PROJECT_SPEC.md 작성 시점 가정과 실측 결과가
달랐던 부분을 기록한다. 1~7번은 Phase 0, 8번은 Phase 0.5, 9~11번은 Version 0.1/전사 버그 수정,
12번은 Phase 1(백엔드 최소 파이프라인), 13번은 Phase 2 1단계(배포·보안 아키텍처 설계)에서
추가했다. 모든 수치는 2026-07-25 npm 레지스트리 실측 기준이다.

## 1. 확정한 패키지와 버전

### backend

| 패키지 | 버전 | 선택 이유 |
|---|---|---|
| next | 15.5.21 | `@workflow/next`가 요구하는 `next>13`을 만족하면서, Next 16(이미 npm `latest`)으로 동시에 메이저를 올리는 위험을 피함 |
| react / react-dom | 19.2.8 | next 15.5.21의 peerDependency(`^19.0.0`) 충족 |
| typescript | 5.9.3 | TypeScript 7(Go 네이티브 컴파일러, npm `latest`)이 아직 drizzle-kit/eslint 생태계에서 충분히 검증되지 않아 5.x 유지 |
| eslint / eslint-config-next | 9.39.5 / 15.5.21 | eslint-config-next 15.5.21의 peerDependency(`eslint: ^9.0.0`) 충족, eslint 10 회피 |
| zod | 4.4.3 | npm `latest`. `@workflow/core`도 내부적으로 `zod ~4.3.6`을 사용해 동일 메이저로 충돌 없음 |
| @anthropic-ai/sdk | 0.115.0 | npm `latest` |
| openai | 6.49.0 | npm `latest` |
| @notionhq/client | 5.23.2 | npm `latest`. 타입 정의 확인 결과 `data_sources`/`databases` 네임스페이스가 이미 분리되어 있고 `Client.defaultNotionVersion = "2025-09-03"` |
| @vercel/blob | 2.6.1 | npm `latest`. `access` 필드가 타입 레벨에서 필수로 강제됨 (public 암묵 기본값 없음) |
| drizzle-orm / drizzle-kit | 0.45.2 / 0.31.10 | npm `latest` |
| @neondatabase/serverless | 1.1.0 | drizzle-orm peerDependency(`>=0.10.0`) 충족 |
| workflow | 4.6.2 | Vercel Workflow SDK. `@workflow/next`를 별도로 package.json에 추가하지 않음 — `workflow` 패키지가 `workflow/next`, `workflow/api` 서브패스로 재노출하므로 중복 의존성이 된다 (아래 4번 참고) |
| dotenv, tsx | 17.4.2, 4.23.1 | 스크립트 단독 실행용 |

### mobile-lab

| 패키지 | 버전 |
|---|---|
| expo | ~57.0.8 (create-expo-app 4.0.0의 blank-typescript 템플릿 기본값) |
| react / react-native | 19.2.3 / 0.86.0 |
| expo-file-system | ~57.0.1 |
| @vercel/blob | 2.6.1 (호환성 실험용으로 설치했으나 실제 import는 제거함 — 3번 참고) |

## 2. Postgres = Neon, ORM = Drizzle (사용자 지정 결정 적용)

CLAUDE.md/사용자 지시대로 Postgres는 Neon 기준, ORM은 Drizzle ORM으로 처음부터 구성했다.
`db/client.ts`는 `@neondatabase/serverless`의 `neon()` HTTP 클라이언트 + `drizzle-orm/neon-http`를 사용한다
(서버리스 환경에 적합, 커넥션 풀 관리가 필요 없음). `DATABASE_URL`이 없으면 `getDb()` 호출 시점에만 에러를
던지므로, DB를 쓰지 않는 다른 verify 스크립트는 영향을 받지 않는다.

`notes` 테이블은 사용자가 지정한 최소 컬럼만 정의했다 (`id, status, title, summary, audio_pathname,
transcript_pathname, notion_page_id, notion_url, error_stage, error_code, error_message, created_at,
updated_at`). `status`는 PROJECT_SPEC 4장의 워크플로 단계와 동일한 값의 Postgres enum(`note_status`)으로 만들어
잘못된 상태값이 DB 레벨에서 걸러지게 했다.

## 3. Vercel Blob 클라이언트 업로드 — Expo/Hermes 호환성 (핵심 발견)

**방법 A(`@vercel/blob/client`)는 이 프로젝트의 Expo/Metro 설정에서 번들링 자체가 실패한다.**

`npx expo export --platform android`를 mobile-lab에서 실제로 실행해 확인했다 (2026-07-25, `@vercel/blob@2.6.1`, Expo SDK 57):

```
Android Bundling failed 11274ms index.ts (582 modules)
Error: Unable to resolve module crypto from .../@vercel/blob/dist/client.js:
...
> 15 | import * as crypto from "crypto";
     |                          ^
  16 | import { fetch } from "undici";
```

`@vercel/blob/client`의 실제 번들(`dist/client.js`)이 Node 전용 모듈(`crypto`, `undici`)을 정적으로 import하고
있어 Metro가 해석하지 못하고 빌드 자체가 죽는다. 이는 GitHub `vercel/storage#505`("Unable to resolve
"@vercel/blob/client"" in Expo)에서 보고된 것과 동일한 문제이며, Phase 0 조사 단계에서 예상했던 "알려진 위험"이
실제로 재현되었다.

**결론: 방법 A는 폐기하고 방법 B(서버 릴레이)를 채택한다.**

- `mobile-lab/App.tsx`에서 `@vercel/blob/client`의 `import` 문을 제거했다 (남겨두면 앱 전체 번들링이 깨져서
  방법 B조차 테스트할 수 없기 때문). 실패 사실은 로그와 이 문서에 증거로 남긴다.
- 대신 `expo-file-system/legacy`의 `uploadAsync` (`FileSystemUploadType.BINARY_CONTENT`)로 원본 바이트를
  새로 추가한 백엔드 라우트 `backend/app/api/blob-server-relay-test`로 보내고, 서버가 `put()`으로 대신
  Vercel Blob에 업로드하는 방식을 검증했다. `npx expo export --platform android`가 이 구성에서는 정상적으로
  번들(584 modules, 1.5MB) 되는 것을 확인했다.
- **한계**: 이 릴레이 방식은 Vercel 표준 함수의 요청 본문 한도(약 4.5MB)를 넘는 파일에는 쓸 수 없다.
  PROJECT_SPEC 6장이 요구하는 "90분 녹음(최대 24MB) 직접 업로드"를 만족하려면 Phase 1에서 다음 중 하나를
  추가로 검증해야 한다.
  1. `@vercel/blob`의 REST 업로드 프로토콜(클라이언트 토큰 발급 후 Blob API에 직접 `PUT`)을 SDK 없이
     `fetch`/`expo-file-system`으로 직접 구현
  2. React Native 전용 Node polyfill(예: `crypto` → `react-native-get-random-values` 등)로 `@vercel/blob/client`를
     강제로 동작시키는 방법의 타당성 검토 (권장하지 않음 — 유지보수 부담)
  3. 파일을 15~20분 단위로 미리 분할해 각 조각을 4.5MB 릴레이 한도 안에 맞추는 방법 (7장 분할 전사 설계와
     자연스럽게 맞물림)

  이 조사는 Phase 0 범위를 벗어나므로 Phase 1 착수 전 별도 확인 항목으로 남긴다.

## 4. Vercel Workflow SDK 실제 사용법 (PROJECT_SPEC 가정과 다른 부분)

PROJECT_SPEC 4장은 `/workflows`, `/steps` 폴더에 단계별 파일을 두는 구조를 가정했다. 실제 SDK는 파일 분리가
아니라 **디렉티브 기반**이다.

- 설치 패키지는 `workflow` 하나뿐이며, `workflow/next`(→ `withWorkflow()`), `workflow/api`(→ `start()`,
  `getRun()`)로 서브패스 import한다. `@workflow/next`를 package.json에 직접 추가하지 않았다 — `workflow`가
  이미 내부 의존성으로 가지고 있어 중복이 된다.
- 워크플로 함수는 `"use workflow"`, 스텝 함수는 `"use step"` 디렉티브로 표시하며 `next.config.ts`를
  `withWorkflow()`로 감싸야만 SWC 플러그인이 이 디렉티브를 컴파일한다. **일반 tsx 스크립트로
  `workflows/verify-workflow.ts`를 직접 import해서 실행할 수 없다** — 이 컴파일은 Next 빌드/개발 서버
  파이프라인 안에서만 일어난다. 그래서 `scripts/verify-workflow.ts`는 워크플로를 직접 실행하지 않고,
  실행 중인 Next 서버의 `/api/verify-workflow` 라우트를 호출하는 HTTP 클라이언트로 재설계했다
  (PROJECT_SPEC의 파일 목록에 없던 `app/api/verify-workflow/route.ts`를 추가한 이유).
- 빌드 시 `app/.well-known/workflow/v1/*` 아래에 실제 라우트 파일이 생성된다 (자체 `.gitignore` 포함,
  6 steps / 1 workflow로 컴파일 로그 출력됨). 루트 `.gitignore`에서 별도로 손댈 필요는 없었다.
- **로컬에서 검증 가능한 범위**: `npm run dev` 실행 후 트리거 → 상태 폴링 → 완료까지 전 과정을 로컬 world로
  실제로 실행해 확인했다 (아래 결과 참고). Vercel 계정/배포 없이도 동작한다.
- **Vercel 배포 후에만 확인 가능한 범위**: 프로덕션 환경에서의 suspend/resume 비용·지연(Fluid compute 활성화
  여부에 따라 각 재개마다 콜드 스타트가 생길 수 있음), 관찰용 웹 UI(`npx workflow web`)의 배포 환경 연동,
  Hobby 플랜에서의 동시 실행/과금 한도.
- **Hobby 플랜 관련 필요 설정**: 공식 문서는 프로덕션 배포 시 **Fluid compute를 반드시 활성화**하라고
  명시한다. 활성화하지 않으면 워크플로가 재개될 때마다 함수 콜드 스타트가 발생해 비용이 크게 늘 수 있다.
  Vercel 프로젝트 설정에서 수동으로 켜야 하는 항목이므로 Phase 1 착수 전 사용자 확인 필요 항목으로 남긴다.
- 사용한 SDK 버전: `workflow@4.6.2` (내부적으로 `@workflow/core@4.6.2`, `@workflow/next@4.1.2`,
  `@workflow/world@4.2.1` 등을 사용).

### 로컬 실행 실측 결과

`npm run dev` 실행 후 `npm run verify:workflow`로 실제 트리거해 확인했다 (계정/배포 없이 완전히 로컬):

```
[verify-workflow] 워크플로 시작됨. runId=wrun_01KYBG204VQ11BKGGR6PWVY2NY
[verify-workflow] (1/30) status=running
...
[verify-workflow] (5/30) status=completed

{
  "label": "phase-0-manual-check",
  "startedAt": "2026-07-25T02:01:08.242Z",
  "pingedAt": "2026-07-25T02:01:10.664Z",
  "finishedAt": "2026-07-25T02:01:10.665Z"
}
```

`sleep("2s")`로 워크플로를 중단시킨 뒤 재개되는 것까지 확인했다 (`startedAt`과 `pingedAt` 사이 약 2.4초 간격).

### ProcessingEngine 인터페이스 방향

사용자가 요청한 인터페이스를 그대로 채택 방향으로 기록한다. Phase 1에서 `workflows/process-meeting.ts`를
구현할 때 아래 형태로 `workflow/api`의 `start`/`getRun`/`Run.cancel()`을 감싸면 된다.

```ts
interface ProcessingEngine {
  start(noteId: string): Promise<string>; // -> start(processMeeting, [noteId]) 후 run.runId 반환
  retry(noteId: string, fromStage: string): Promise<string>;
  cancel(runId: string): Promise<void>; // -> getRun(runId).cancel()
}
```

Workflow SDK 자체에는 "특정 단계부터 재시작"하는 내장 기능이 없다 (전체 워크플로를 처음부터 다시 `start()`하되,
각 스텝 내부에서 Postgres의 `completedStages`/`error.stage`를 보고 이미 끝난 단계는 건너뛰는 방식으로 구현해야
한다). 이는 Phase 1 설계 시 반영할 사항이다.

## 5. Notion API 버전 — PROJECT_SPEC과 SDK 기본값이 다름

`@notionhq/client@5.23.2`의 `Client.defaultNotionVersion`은 `"2025-09-03"`이다. 반면 같은 SDK의 타입 주석에는
`archived` 필드가 "2026-03-11 이전 API 버전과의 하위 호환을 위해 존재"한다고 명시되어 있어, `2026-03-11`도
실재하는 버전임을 확인했다. PROJECT_SPEC.md가 지정한 `NOTION_VERSION=2026-03-11`을 그대로 채택하고,
`lib/env.ts`의 zod 기본값도 `2026-03-11`로 맞췄다 (환경변수를 비워두면 이 값이 쓰인다).

`resolveDataSourceId()`는 `NOTION_DATA_SOURCE_ID`가 있으면 그대로 쓰고, 없으면 `databases.retrieve()`로 조회해
`data_sources[0].id`를 사용한다 (data source가 여러 개면 경고를 출력하고 첫 번째를 쓴다). 페이지 생성 시
title 속성 키를 하드코딩하지 않고 `dataSources.retrieve()`로 속성 스키마를 조회해 `type === "title"`인
속성을 찾아 사용하도록 했다 — 사용자의 실제 데이터베이스 속성명이 "Name"이 아닐 수도 있기 때문이다.

## 6. 파일 구조 조정 (사용자가 조정 허용한 부분)

PROJECT_SPEC/CLAUDE.md가 지정한 파일 목록에 다음을 추가했다. 모두 "필요하면 조정 가능, 이유는
DECISIONS.md에 기록" 조건에 따른 것이다.

| 추가한 파일 | 이유 |
|---|---|
| `backend/app/api/verify-workflow/route.ts` | Workflow SDK는 Next 요청 컨텍스트 안에서만 `start()`/`getRun()`이 동작한다 (4번 참고). 트리거·상태조회용 라우트가 없으면 워크플로 자체를 검증할 방법이 없다. |
| `backend/app/api/blob-client-upload-test/route.ts` | 방법 A(`@vercel/blob/client`)의 실제 업로드 왕복을 시도하려면 `handleUpload()`를 구현하는 서버 라우트가 필요하다. (결과적으로 방법 A는 실패했지만, 실패를 실측하기 위해 필요했다.) |
| `backend/app/api/blob-server-relay-test/route.ts` | 방법 A 실패로 채택한 방법 B(서버 릴레이)의 대상 라우트. |
| `backend/test-fixtures/.gitkeep` | `verify-openai.ts`가 참조하는 테스트 오디오 위치를 git에 유지하되 실제 오디오 파일은 커밋하지 않기 위함. |

이 라우트들은 모두 "Phase 0 검증 전용"이며 PROJECT_SPEC 3장의 최종 `/api/upload`, `/api/process` 등을
대체하지 않는다. Phase 1에서 실제 파이프라인을 설계할 때 재검토/교체 대상이다.

## 7. 기타

- `npm audit`에서 backend 25건(4 moderate, 21 high), mobile-lab 10건(moderate)의 취약점이 보고되었다.
  모두 개발용 하위 의존성(빌드 도구 체인) 쪽이며 지금 당장 손대면 위에서 고정한 버전 조합이 깨질 수 있어
  Phase 0에서는 손대지 않았다. Phase 1 시작 전에 `npm audit`로 재확인을 권장한다.
- Node.js 로컬 버전은 v24.14.0이며, `@types/node`도 24.x대로 맞췄다.

## 8. Phase 0.5 — 오디오 저장소를 Cloudflare R2로 교체

### 8.1 Expo에서 Vercel Blob SDK를 폐기한 이유

3번에 기록한 대로, `npx expo export --platform android`가 `@vercel/blob/client`를 import한 상태에서
`Unable to resolve module crypto`로 실패하는 것을 실측으로 확인했다. `dist/client.js`가 Node 전용
모듈(`crypto`, `undici`)을 정적으로 import하기 때문이며, Metro는 이를 폴리필 없이 해석하지 못한다.
GitHub `vercel/storage#505`에서 동일 증상이 보고되어 있어 이 프로젝트만의 설정 문제가 아니라 패키지
자체의 구조적 한계로 판단했다.

### 8.2 서버 릴레이를 폐기한 이유

3번에서 채택했던 "방법 B"(expo-file-system → 서버 릴레이 → 서버가 Blob에 `put()`)는 Metro 번들링은
성공했지만, Vercel Function의 표준 요청 본문 한도(약 4.5MB)를 넘는 파일을 보낼 수 없다는 근본적 한계가
있었다. PROJECT_SPEC이 요구하는 90분 녹음(최대 약 24MB)은 이 한도를 훨씬 초과하므로, 분할 업로드를
도입하지 않는 한 릴레이 방식으로는 실사용이 불가능하다고 판단했다. 분할 업로드까지 릴레이 방식으로
구현하는 것보다, 애초에 대용량 파일을 위해 설계된 presigned URL 직접 업로드 방식으로 전환하는 것이
PROJECT_SPEC 2.1(실사용 안정성 우선), 7장(장시간 녹음 분할)의 방향과도 더 잘 맞는다.

### 8.3 R2를 선택한 이유

- **S3 호환 API**: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`라는 성숙하고 Node.js 환경에서
  안정적으로 검증된 SDK를 그대로 쓸 수 있다. 이 SDK는 **서버에서만** 실행되므로 (presigned URL을
  발급하는 역할), Expo/Hermes 번들링 문제 자체가 발생할 수 없는 구조다 — 모바일 앱은 발급받은 URL에
  순수 `fetch`/`expo-file-system` PUT만 수행한다.
- **더 저렴한 대역폭 비용**: Cloudflare R2는 이그레스(egress) 비용이 없다. 전사·다운로드 등으로
  오디오를 반복 조회하는 이 앱의 사용 패턴에 유리하다 (다만 이번 Phase에서 비용을 정량 비교하지는
  않았다 — 참고 사항으로만 기록).
- **PROJECT_SPEC의 저장 경로 규칙을 그대로 재사용 가능**: `audio/{noteId}/original.m4a`,
  `transcripts/{noteId}/full.txt` 같은 pathname 패턴은 스토리지가 무엇이든 동일하게 쓸 수 있어
  전환 비용이 pathname 로직이 아니라 SDK 호출부에만 국한됐다.

### 8.4 Presigned PUT 보안 구조

- R2 Access Key/Secret은 `backend/.env.local`에만 있고 모바일 앱에는 전달되지 않는다.
- `POST /api/r2/upload-url`은 `Authorization: Bearer <DEVICE_ACCESS_TOKEN>`을 요구한다
  (`lib/auth.ts`의 `isValidDeviceRequest`).
- pathname은 서버가 `noteId`로부터 고정 규칙(`audio/{noteId}/original.m4a`)으로 생성한다. 클라이언트는
  `noteId`, `contentType`, `contentLength`만 보낼 수 있고 임의의 pathname을 지정할 수 없다.
- `contentType`은 화이트리스트(`audio/mp4`, `audio/m4a`, `audio/x-m4a`, `application/octet-stream`)로
  제한한다.
- `contentLength`는 `R2_MAX_UPLOAD_BYTES`(기본 30MB)를 넘으면 요청 자체를 거절한다(413).
- Presigned URL 만료시간은 기본 5분(`R2_PRESIGNED_URL_EXPIRES_SECONDS`)이며, `PutObjectCommand`에는
  `ContentType`만 서명 대상으로 포함했다. `ContentLength`는 의도적으로 서명에 포함하지 않았다 — S3
  presigned PUT에서 `ContentLength`를 서명에 포함하면 실제 업로드 요청의 `Content-Length` 헤더가
  정확히 일치해야 서명 검증을 통과하는데, 모바일 클라이언트 업로드 라이브러리마다 이 헤더를 정확히
  제어하기 어려운 경우가 있어 서명 실패로 인한 불필요한 업로드 실패를 피하기 위함이다. 대신 크기
  검증은 업로드 URL 발급 시점(요청 값 기준)과 `/api/r2/confirm-upload`의 HeadObject(실제 값 기준)
  양쪽에서 이뤄진다 — "클라이언트 응답을 신뢰하지 않는다"는 원칙과 맞다.
- `/api/r2/upload-url`, `/api/r2/confirm-upload` 모두 presigned URL 전체 문자열이나 R2 자격증명을
  로그에 남기지 않는다 (호스트명 또는 pathname만 로그로 남김).

### 8.5 Storage 인터페이스

사용자가 제시한 `ObjectStorage` 인터페이스를 그대로 채택했다 (`backend/lib/storage.ts`).

```ts
interface ObjectStorage {
  createUploadUrl(input: {
    pathname: string;
    contentType: string;
    contentLength: number;
    expiresInSeconds?: number;
  }): Promise<{ uploadUrl: string; pathname: string; expiresAt: string }>;
  objectExists(pathname: string): Promise<boolean>;
  getObjectMetadata(pathname: string): Promise<{
    pathname: string;
    contentType?: string;
    contentLength?: number;
  } | null>;
  downloadObject(pathname: string): Promise<Uint8Array>;
  deleteObject(pathname: string): Promise<void>;
}
```

`R2ObjectStorage`가 이 인터페이스의 유일한 구현체이며, `backend/lib/storage.ts`가
`export const objectStorage: ObjectStorage = new R2ObjectStorage();` 형태의 싱글턴을 내보내
API 라우트/스크립트에서는 구체 클래스가 아니라 인터페이스 타입으로 사용한다.

### 8.6 향후 저장소 교체 가능성

이 인터페이스 덕분에 향후 다른 스토리지(예: Backblaze B2, S3 자체, 다시 Vercel Blob이 Hermes 이슈를
고치는 경우 등)로 교체하더라도 다음만 새로 구현하면 된다.

- `ObjectStorage`를 구현하는 새 클래스 (예: `B2ObjectStorage`)
- `lib/storage.ts`의 `objectStorage` 싱글턴이 가리키는 구현체 교체

API 라우트(`/api/r2/upload-url`, `/api/r2/confirm-upload`)나 모바일 앱의 업로드 흐름(presigned PUT
발급 → 클라이언트가 직접 PUT → 서버가 확인)은 스토리지가 S3 호환 presigned URL을 지원하는 한 그대로
유지된다. 다만 라우트 경로(`/api/r2/*`)에는 현재 스토리지 이름이 박혀 있으므로, 실제로 교체하게 되면
`/api/storage/*`처럼 스토리지 중립적인 이름으로 바꾸는 것을 고려해야 한다 — Phase 0.5에서는 사용자가
명시한 `/api/r2/upload-url`, `/api/r2/confirm-upload` 경로를 그대로 사용했다.

### 8.7 추가 패키지 버전

| 패키지 | 버전 |
|---|---|
| @aws-sdk/client-s3 | 3.1095.0 |
| @aws-sdk/s3-request-presigner | 3.1095.0 |

두 패키지는 AWS SDK v3 관례대로 버전이 항상 동일하게 유지되므로 같은 버전으로 고정했다.

## 9. Version 0.1 — OpenAI 단일화 (Anthropic 제거)

### 9.1 왜 뺐는가

Anthropic strict tool-use 자체는 Phase 0에서 실제로 검증에 성공했었다 — 기술적 결함 때문에 뺀 것이
아니라, API 공급자를 하나로 줄여 환경변수·계정 준비·과금 창구를 단순화하기 위한 사용자의 아키텍처
결정이다. `experiments/anthropic/`에 코드를 그대로 보관해 두었으니, 나중에 "OpenAI 결과물의 품질이
부족하다"처럼 구체적인 이유가 생기면 언제든 되돌릴 수 있다 (README.md에 복원 절차 기록).

### 9.2 OpenAI Structured Outputs로 대체한 방법

`@anthropic-ai/sdk`의 strict tool-use(`tools` + `tool_choice`) 대신 `openai` SDK의 Responses API를
사용한다. 실제 사용 방식은 OpenAI 공식 문서(`developers.openai.com/api/docs/guides/structured-outputs`,
2026-07-25 확인)의 권장 패턴을 그대로 따랐다.

```ts
import { zodTextFormat } from "openai/helpers/zod";

const response = await openai.responses.parse({
  model: env.OPENAI_SUMMARY_MODEL,
  instructions: systemPrompt,
  input: transcript,
  text: { format: zodTextFormat(meetingNotesResultSchema, "meeting_notes") },
});

const parsed = response.output_parsed; // meetingNotesResultSchema와 동일한 타입, null 가능
```

- `zodTextFormat`은 `openai/helpers/zod` 서브패스로 제공되며 별도 패키지 설치가 필요 없다(설치된
  `openai@6.49.0`에 포함). Zod 스키마를 JSON Schema로 변환하면서 `strict: true`,
  `additionalProperties: false`를 자동으로 설정해 Anthropic strict tool-use와 동등한 보장을 준다.
  Zod v4(`_zod.output`) 스키마도 타입 레벨에서 지원되는 것을 SDK 타입 정의로 확인했다.
  (`_zod`/`_output` 두 형태를 모두 인식하는 `ZodTypeLike` 유니온 타입 존재.)
- `response.output`에서 `type: "refusal"` 파트가 있는지 먼저 확인한다 — 모델이 거부하면
  `output_parsed`가 없을 수 있으므로, 원인을 구분해 에러 메시지에 남긴다.
- `structureMeetingNotes()`가 반환하기 전에 `meetingNotesResultSchema.parse()`로 한 번 더 검증한다
  (Structured Outputs가 스키마를 강제하긴 하지만, 방어적으로 동일 원칙 유지).
- 스키마(`meetingNotesResultSchema`, `actionItemSchema`)와 요약 원칙(`SUMMARY_PRINCIPLES`) 텍스트는
  Anthropic 버전에서 그대로 가져왔다 — 프롬프트 품질에 대한 이전 검증을 재사용하기 위함이다.

### 9.3 모델명 기본값

> **Superseded Decision (Phase 0.5 후속 수정):** 아래에서 기본값으로 넣었던 `gpt-5.6-terra`는
> 이 API 키로 실제 호출 가능한지 검증하지 않은 상태로 코드에 박아 넣은 값이었다 — 웹 문서에서
> 모델명이 존재하는 것을 확인한 것과, 그 계정에서 실제로 쓸 수 있는지는 다른 문제다. 사용자 지적에
> 따라 **기본값을 완전히 제거**했다. `OPENAI_TRANSCRIBE_MODEL`, `OPENAI_SUMMARY_MODEL` 모두 값이
> 없으면 `lib/env.ts`의 zod 스키마가 명확한 설정 오류로 실패한다(`loadOpenAIEnv()` 호출 시
> `EnvValidationError`). 대신 `backend/scripts/list-openai-models.ts`(`npm run verify:openai-models`)로
> 계정에서 실제 사용 가능한 모델을 조회한 뒤, 사용자가 `.env.local`에 직접 골라 넣는다. 9.6~9.9번에
> 자세한 내용을 기록했다.

`OPENAI_SUMMARY_MODEL` 기본값은 `gpt-5.6-terra`로 설정했다 (2026-07-25 OpenAI 공식 모델 목록 확인
기준). OpenAI가 신규 프로젝트에 권장하는 프론티어 모델은 `gpt-5.6-sol`이지만, 회의록 구조화는 복잡한
추론이 필요한 작업이 아니라고 판단해 비용/성능 균형 모델인 `-terra` 등급을 기본값으로 선택했다. 필요시
`.env.local`의 `OPENAI_SUMMARY_MODEL`만 바꾸면 되므로 이 선택 자체가 아키텍처에 영향을 주지 않는다.
전사 모델(`OPENAI_TRANSCRIBE_MODEL` 기본값 `whisper-1`)은 Phase 0 결정을 그대로 유지했다.

### 9.4 verify-anthropic을 선택 사항으로 전환

`backend/package.json`의 `verify:anthropic` npm 스크립트를 제거했다 (파일 자체가
`experiments/anthropic/backend/scripts/verify-anthropic.ts`로 이동해 `backend/scripts/`에 더 이상
없음). 대신 같은 검증 목적의 `verify:openai-summarize`를 추가했다 — 동일한 한국어 회의 전사문 샘플로
구조화 결과를 Zod로 재검증한다. Anthropic 검증을 다시 하고 싶다면 `experiments/anthropic/README.md`의
복원 절차를 따르면 되며, Version 0.1 완료 조건에는 포함되지 않는다.

### 9.5 제거한 패키지

`@anthropic-ai/sdk`(0.115.0)를 `backend/package.json`의 의존성에서 제거했다. `experiments/anthropic/`
코드는 이 패키지가 없어도 되도록 손대지 않았다 — 다시 쓰려면 README.md 안내대로 재설치가 필요하다.

### 9.6 모델 기본값 제거와 `list-openai-models.ts`

`lib/env.ts`의 `openaiEnvSchema`에서 `OPENAI_TRANSCRIBE_MODEL`, `OPENAI_SUMMARY_MODEL` 모두
`.default(...)`를 제거했다. 값이 없으면 `loadOpenAIEnv()`가 "값이 비어 있습니다. `npm run
verify:openai-models`으로 사용 가능한 모델을 확인한 뒤 지정하세요."라는 메시지로 즉시 실패한다.
모델명은 `lib/openai.ts`(전사/구조화 호출부)와 `lib/env.ts`(스키마) 외에는 등장하지 않는다 —
`scripts/verify-openai.ts`, `scripts/verify-openai-summarize.ts` 모두 `env.OPENAI_*_MODEL`을 통해서만
모델명을 참조하고 직접 문자열로 쓰지 않는다.

`backend/scripts/list-openai-models.ts`(`npm run verify:openai-models`)를 추가했다. `openai.models.list()`로
현재 API 키가 접근 가능한 전체 모델을 가져온 뒤, 아래 두 그룹으로만 걸러서 보여준다 (실제 계정마다
결과가 다르므로 전체 목록을 무분별하게 찍지 않는다).

- GPT 계열 (`/^(gpt-|chatgpt-|o[0-9])/i`, transcribe 계열은 제외) — `OPENAI_SUMMARY_MODEL` 후보
- Whisper/Transcribe 계열 (`/whisper|transcribe/i`) — `OPENAI_TRANSCRIBE_MODEL` 후보

API 키는 어떤 로그에도 출력하지 않는다 (`OpenAI` 클라이언트 생성 시에만 내부적으로 사용).

### 9.7 Responses API `store: false`

`lib/openai.ts`의 `structureMeetingNotes()`에서 `openai.responses.parse()` 호출에 `store: false`를
추가했다 (SDK 타입 정의로 `ResponseCreateParamsBase.store?: boolean | null` 확인). 회의/강의
전사문에는 개인정보가 포함될 수 있어 OpenAI 쪽에 응답을 저장하지 않는 것을 기본으로 한다.

### 9.8 Zod ↔ OpenAI SDK 호환성 — 실제 확인 결과

옵션 1(호환 버전 고정)로 결론 냈다. 이유: 현재 고정된 조합(아래 표)에서 `zodTextFormat`이 생성하는
JSON Schema를 **네트워크 호출 없이 로컬에서 직접 출력해 확인**했고, strict Structured Outputs가
요구하는 조건을 모두 만족했다 — 버전을 바꿀 필요가 없었다.

| 패키지 | 버전 |
|---|---|
| openai | 6.49.0 |
| zod | 4.4.3 |
| typescript | 5.9.3 |
| Node.js | v24.14.0 |

`meetingNotesResultSchema`(`title`, `summary`, `keyPoints`, `actionItems[{task, owner, dueDate}]`,
`contentType`)를 `zodTextFormat(schema, "meeting_notes")`에 넣어 로컬에서 생성한 실제 결과:

```json
{
  "type": "json_schema",
  "name": "meeting_notes",
  "strict": true,
  "schema": {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "type": "object",
    "properties": { "...": "..." },
    "required": ["title", "summary", "keyPoints", "actionItems", "contentType"],
    "additionalProperties": false
  }
}
```

확인한 항목:

- 최상위 `schema.type === "object"` — 통과
- `schema.required`가 `properties`의 모든 키와 정확히 일치 — 통과 (strict 모드는 옵셔널 필드를
  허용하지 않으므로 nullable도 `required`에는 포함되고 값 자체가 `null`일 수 있는 형태로 표현된다)
- `schema.additionalProperties === false` — 최상위와 `actionItems`의 배열 원소(object) 양쪽 모두 통과
- nullable 필드(`owner`, `dueDate`) 표현 방식 — `{"type": ["string","null"]}`가 아니라
  `{"anyOf": [{"type": "string"}, {"type": "null"}]}` 형태로 생성된다. 이는 zod v4의
  `toJSONSchema()`가 `.nullable()`을 표현하는 방식이며, `zodTextFormat`은 OpenAI가 직접 배포하는
  공식 헬퍼이므로 이 표현이 Structured Outputs에서 지원되는 형태라고 판단했다(별도 API 호출 없이도
  SDK 자체의 목적이 "OpenAI가 받아들이는 스키마 생성"이기 때문). 9.9번에서 실제 API 호출로 최종
  확인했다.
- `$schema` draft-07 어노테이션이 최상위에 남아있는데, OpenAI Structured Outputs 스펙 문서에는 이
  필드에 대한 언급이 없다 — SDK가 부가 정보로 남기는 필드로 보이며 API가 무시하는 것으로 보인다
  (9.9번 실제 호출이 성공하면서 오류 없이 통과했다).

이 로컬 점검은 `scripts/verify-openai-summarize.ts`의 0단계로 코드에 남겨 두었다 — API 키가 없어도
`npm run verify:openai-summarize`를 실행하면 이 5가지 체크가 항상 먼저 실행된다.

### 9.9 Structured Outputs 실제 API 호출 검증

> **Superseded (10번에서 실제로 성공함):** 아래는 이 절을 처음 쓴 시점(그 세션의 `.env.local`이 비어
> 있던 상태)의 기록이다. 이후 사용자가 npm 스크립트의 환경변수 로딩 문제(10번)를 지적하고 값을 채운
> 뒤 실제 호출이 성공했다 — 10번 참고.

이번 세션에서 `backend/.env.local` 파일은 생성되어 있었지만 모든 값이 빈 문자열이었다
(`OPENAI_API_KEY` 포함). 따라서 `npm run verify:openai-summarize`, `npm run verify:openai-models`
모두 `blocked_by_user_setup`으로 종료됐고, 실제 OpenAI API 왕복 호출(네트워크 호출)은 아직 검증하지
못했다. 9.8번의 로컬 스키마 점검은 정상 통과했지만, 이것만으로는 "API가 실제로 이 스키마를 받아들여
`output_parsed`를 채워 반환하는지"까지는 보장하지 않는다 — 그래서 docs/PHASE_STATUS.md에 이 항목을
Phase 1 진입 조건으로 명시했다. 사용자가 `OPENAI_API_KEY`, `OPENAI_TRANSCRIBE_MODEL`,
`OPENAI_SUMMARY_MODEL`을 채운 뒤 `npm run verify:openai-models`로 사용 가능한 모델을 고르고
`npm run verify:openai-summarize`를 실행해 성공을 확인해야 한다.

## 10. npm 검증 스크립트의 환경변수 로딩 수정 + 실제 API 호출 성공

### 10.1 문제: npm 스크립트에서 `.env.local`이 로드되지 않음

각 `scripts/*.ts` 파일 상단에는 `import "dotenv/config"`가 있어 `backend/.env.local`을 읽도록 되어
있었다. 그런데 사용자가 직접 다음과 같이 실행했을 때는 정상 동작한 반면,

```bash
node --env-file=.env.local --import tsx scripts/list-openai-models.ts
```

`npm run verify:openai-models`(`tsx scripts/list-openai-models.ts`)로 실행하면 `.env.local`이 로드되지
않아 `OPENAI_API_KEY`가 항상 비어 있는 것으로 처리됐다. 원인은 npm이 스크립트를 실행하는 작업
디렉터리/프로세스 환경과 `dotenv/config`가 `.env.local`을 찾는 시점·경로 조합에서 값이 실제로
채워지기 전에 `loadOpenAIEnv()`가 먼저 평가되는 경우가 있었기 때문으로 보인다 (정확한 근본 원인을
더 파고들기보다, 사용자가 이미 검증한 `node --env-file` 방식을 그대로 채택하는 쪽을 택했다).

### 10.2 해결: `package.json` 스크립트를 `node --env-file=.env.local --import tsx`로 변경

`backend/package.json`의 로컬 검증 스크립트 7개를 다음 패턴으로 바꿨다.

```json
"verify:env": "node --env-file=.env.local --import tsx scripts/verify-env.ts",
"verify:openai": "node --env-file=.env.local --import tsx scripts/verify-openai.ts",
"verify:openai-models": "node --env-file=.env.local --import tsx scripts/list-openai-models.ts",
"verify:openai-summarize": "node --env-file=.env.local --import tsx scripts/verify-openai-summarize.ts",
"verify:notion": "node --env-file=.env.local --import tsx scripts/verify-notion.ts",
"verify:r2": "node --env-file=.env.local --import tsx scripts/verify-r2.ts",
"verify:db": "node --env-file=.env.local --import tsx scripts/verify-db.ts"
```

- `--env-file=.env.local`은 Node.js 내장 기능(Node 20.6+, 이 프로젝트는 Node v24.14.0이라 안정
  버전으로 지원됨)이라 별도 패키지가 필요 없다.
- `--import tsx`는 tsx 4.x가 지원하는 ESM 로더 등록 방식이다 (`node --loader`의 후속). `scripts/*.ts`를
  트랜스파일 없이 바로 실행할 수 있다.
- `verify:workflow`는 그대로 두었다 — 이 스크립트는 `.env.local`의 서비스 자격증명이 아니라
  `BACKEND_URL`(선택, 기본 `http://localhost:3000`)만 쓰고 실행 중인 dev 서버에 HTTP로 접속하는
  방식이라 이번 문제와 무관하다.
- Next.js 앱 자체(`next dev`/`next build`)는 손대지 않았다 — Next.js가 `.env.local`을 자동으로
  로드하는 것은 원래부터 정상 동작했다 (`next build` 로그에 `- Environments: .env.local`이 항상
  찍혔다). Vercel 배포 코드에도 `--env-file` 관련 변경이 없다.
- 각 스크립트 파일의 `import "dotenv/config"`는 그대로 남겨뒀다 — dotenv는 기본적으로 이미 설정된
  `process.env` 값을 덮어쓰지 않으므로(`override` 옵션 미사용), `--env-file`로 먼저 채워진 값과
  충돌하지 않는다. 이렇게 두면 `tsx scripts/x.ts`로 직접 실행하는 경우에도(예: 디버깅) 여전히
  `.env.local`이 로드되는 이중 안전장치가 된다.

### 10.3 실제 검증 결과

수정 후 `npm run verify:env`를 실행하자 OpenAI 그룹이 정상적으로 ✅로 표시됐다 (그 전에는 값이
채워져 있어도 안 보였음 — 로딩 자체가 안 됐다는 증거). 이어서 `npm run verify:openai-models`가
성공해 이 계정에서 총 123개 모델(GPT 계열 102개, Whisper/Transcribe 계열 7개)을 확인했고, 사용자가
`OPENAI_TRANSCRIBE_MODEL=whisper-1`, `OPENAI_SUMMARY_MODEL=gpt-5-mini`로 결정해 `.env.local`에
반영했다.

이어서 `npm run verify:openai-summarize`를 실제로 실행해 다음을 모두 확인했다.

- Responses API 실제 호출 성공 (`store: false` 적용된 상태)
- `response.output_parsed`가 null이 아니고 스키마와 일치하는 객체로 반환됨
- refusal 없음
- `title`, `summary`, `keyPoints`, `actionItems`(각 `task`/`owner`/`dueDate` 포함), `contentType`
  모두 정상 반환 — 샘플 전사문(3분기 마케팅 캠페인 회의)의 내용을 정확히 반영
- `meetingNotesResultSchema.parse()` 재검증 통과 (예외 없이 통과)
- 스크립트가 마지막에 `[verify-openai-summarize] 성공.`을 출력

실제 실행 로그(요약, 전문은 `docs/PHASE_STATUS.md` 참고):

```
[verify-openai-summarize] 0) zodTextFormat이 생성한 JSON Schema 로컬 점검 중...
  OK  최상위 type이 object
  OK  required가 모든 최상위 필드를 포함
  OK  최상위 additionalProperties가 false
  OK  actionItems.owner가 nullable(anyOf/type에 null 포함)로 표현됨
  OK  actionItems 하위 객체의 additionalProperties도 false
[verify-openai-summarize] 로컬 스키마 점검 통과.

[verify-openai-summarize] 1) 테스트 전사문으로 Responses API 구조화 요청 중 (store: false)...
[verify-openai-summarize] 2) 구조화 결과 (Zod 재검증 통과):
  title: 3분기 마케팅 캠페인 일정 조율
  ...
[verify-openai-summarize] 성공.
```

이로써 Version 0.1의 두 축(전사, 구조화) 중 구조화 쪽은 실계정으로 완전히 검증됐다. 전사(`verify:openai`)는
여전히 테스트 오디오 파일(`backend/test-fixtures/sample.m4a`)이 없어 `blocked_by_user_setup`이다
(11번 참고).

### 10.4 `verify-openai.ts` 보강 (음성 전사)

사용자 요청에 따라 `scripts/verify-openai.ts`에 다음을 추가했다.

- 성공 시 마지막 줄에 `[verify-openai] 성공.`을 명시적으로 출력
- API 오류를 `err.status`/`err.code` 기준으로 분류하는 `classifyApiError()` 추가:
  - 401 → 인증 오류
  - 429 + `code === "insufficient_quota"` → 결제 오류
  - 429 (그 외) → 일시적 오류(rate limit)
  - 403 → 결제/권한 오류
  - 404 또는 `code === "model_not_found"` → 모델 오류 (`OPENAI_TRANSCRIBE_MODEL` 확인 안내)
  - 400 → 요청 오류(파일 형식/모델 조합)
  - 파일 관련 문제(`UnsupportedAudioFileError`)는 API 오류와 별도로 "파일 오류"로 표시
- 파일 인자가 없을 때의 안내 메시지를 "휴대폰/Windows 녹음기로 10~30초 한국어 음성 녹음 → sample.m4a로
  이름 변경 → backend/test-fixtures/sample.m4a에 복사" 절차로 구체화

## 11. "400 Invalid file format" 진단과 수정

사용자가 준비한 `backend/test-fixtures/sample.m4a`로 `npm run verify:openai`를 처음 실행했을 때
`400 Invalid file format`이 발생했다. m4a가 OpenAI 공식 지원 형식에 포함되는데도 거부된 원인을
아래 순서로 실측 진단했다.

### 11.1 파일 자체 진단

- 파일 크기: 172,650바이트 — 25MB 한도 내, 정상 범위
- magic bytes: `00 00 00 18 66 74 79 70 33 67 70 34 ...` → `ftyp` 박스 존재 확인
- ftyp major_brand: `"3gp4"` (compatible_brands: `isom`, `3gp4`)
- Node로 MP4 박스 트리를 직접 파싱해 `moov`/`trak`/`mdia`/`stbl` 전체가 크기 오버런이나 구조
  손상 없이 정상임을 확인. `stsd` 안의 코덱은 `mp4a`(AAC-LC), 48kHz 모노, `esds`
  디코더 설정도 표준적인 값이었다. 즉 **오디오 데이터 자체와 컨테이너 구조는 완전히 정상**이었다.

### 11.2 업로드 코드 진단

기존 코드(`file: fs.createReadStream(filePath)`)는 openai SDK의 `internal/uploads.ts`를 직접
읽어 확인한 결과, Node `fs.ReadStream`을 스트리밍 multipart 경로로 보낼 때
`getStreamingFileType()`이 `StreamingFile`/`NamedBlob`/`Response`가 아니면 무조건
`"application/octet-stream"`을 반환하는 것을 확인했다 — 즉 **Content-Type이 항상 일반 바이너리로
전송되고 있었다.** 이를 `toFile(buffer, filename, { type })`로 감싸 파일명과 MIME 타입을 명시적으로
지정하도록 고쳤지만, **이 수정만으로는 오류가 재현됐다** (동일한 400 오류).

### 11.3 근본 원인 — ftyp major_brand 불일치 (실측으로 확정)

Content-Type 수정으로도 해결되지 않아, 원본 파일의 major_brand(`3gp4`) 4바이트만 `"M4A "`로
바꾼 사본을 만들어 실제로 API를 다시 호출하는 실험을 했다(오디오 데이터는 1바이트도 건드리지
않음). **이 사본은 전사에 성공했다.** 이것으로 원인이 확정됐다 — OpenAI 전사 API는 파일 확장자나
클라이언트가 보낸 Content-Type이 아니라 **파일 내부의 ftyp major_brand로 형식을 판별**하며,
`3gp4`(3GPP 계열)는 지원 목록(`flac, m4a, mp3, mp4, mpeg, mpga, oga, ogg, wav, webm`)에 없어
거부한다. 이 샘플 파일을 만든 Android 녹음 앱(`android.app.voicenote...` 패키지로 추정, moov의
`udta` 박스에 자체 진폭 데이터를 포함시키는 것으로 보아 회의 녹음 특화 앱)은 실제로는 표준 M4A
오디오를 기록하면서도 컨테이너 브랜드만 3GPP 계열로 잘못 표기하는 것으로 보인다.

### 11.4 적용한 수정

`lib/openai.ts`에 `fixM4aContainerBrandIfNeeded()`를 추가했다.

- 확장자가 `.m4a`이고, ftyp 박스가 존재하고, major_brand가 `3gp`/`3g2`로 시작할 때만 동작
- 파일을 스트리밍 대신 `fs.promises.readFile()`로 전체를 버퍼로 읽은 뒤, major_brand 4바이트만
  `"M4A "`로 패치한 사본을 만든다 (원본 파일은 수정하지 않음, 오디오 데이터는 100% 동일)
- 패치된 버퍼를 `toFile(buffer, filename, { type: "audio/mp4" })`로 감싸 업로드
- 조건에 해당하지 않으면 원본 버퍼를 그대로 사용 — 다른 확장자/정상 브랜드 파일에는 영향 없음
- `transcribeAudioFile()`의 반환값에 `containerBrandFixed: boolean`을 추가해 보정이 실제로
  적용됐는지 호출자가 알 수 있게 했다. `scripts/verify-openai.ts`는 보정이 적용되면 그 사실을
  로그로 남긴다 (오디오 내용은 여전히 출력하지 않음).

### 11.5 실제 검증 결과

`npm run verify:openai -- ./test-fixtures/sample.m4a`가 실제로 성공했다.

```
[verify-openai] 파일 크기: 168.6 KB
[verify-openai] 모델: whisper-1
[verify-openai] 컨테이너 브랜드 보정 적용됨 (ftyp major_brand가 3gp 계열이라 M4A로 고쳐서 전송).
[verify-openai] 전사 결과:

해봤어요. 그 다음에 이제 전형적인 예측모드로 돌려. 아직 결과물은 아직 안나왔지만 넣고 그냥 바꿔서
이렇게 성적 힙합에이킹 있으니까

[verify-openai] 성공.
```

`npm run verify:openai-summarize`도 재실행해 회귀가 없음을 확인했다 (구조화 로직은 이번 변경과
무관).

### 11.6 알아둘 한계

- 이 보정은 `.m4a` + `3gp*` major_brand 조합에만 적용된다. 다른 원인(진짜 손상된 파일, 지원하지
  않는 코덱 등)으로 인한 "Invalid file format"은 여전히 그대로 오류로 보고된다.
- Phase 1에서 모바일 앱이 실제 삼성 녹음을 업로드하게 되면, 그 기기/앱이 만드는 m4a 파일도 동일한
  3gp 브랜드 문제를 가질 가능성이 있다 — Phase 1 파이프라인에서도 이 보정 로직(또는 동등한 처리)을
  재사용해야 한다는 점을 남겨둔다.

## 12. Phase 1 — 백엔드 최소 파이프라인

### 12.1 아키텍처 개요

`POST /api/uploads/presign`(R2 presigned PUT 발급) → 모바일 앱이 R2에 직접 업로드 → `POST
/api/process`(noteId 생성/멱등성 확인 후 파이프라인 시작) → `validating`(R2 HeadObject 확인) →
`transcribing`(R2 다운로드 → OpenAI 전사 → 전사문 R2 저장) → `summarizing`(R2에서 전사문 재다운로드 →
OpenAI Structured Outputs) → `publishing`(Notion 페이지 생성) → `done`. 각 요청은
`Authorization: Bearer DEVICE_ACCESS_TOKEN`으로 인증한다(`GET /api/health`만 예외).

코드는 API 라우트(`app/api/**`) / 서비스(`services/**`, 단계별 로직) / 저장소(`repositories/**`,
DB 접근) 3계층으로 나눴다. 사용자가 제시한 예시 구조(`lib/r2.ts` 등)와 완전히 같은 파일명을 쓰지는
않았다 — Phase 0.5부터 있던 `lib/storage.ts`(ObjectStorage 인터페이스 + R2 구현체)를 그대로 확장하는
쪽이 새 파일을 또 만드는 것보다 일관성이 있다고 판단했다.

### 12.2 DB 스키마 결정

`notes` 테이블을 사용자가 지정한 필수 컬럼대로 재설계했다 (`db/schema.ts`). 몇 가지 추가/변경 사항:

- **`id`에 `.defaultRandom()`을 주지 않았다.** PROJECT_SPEC 11장대로 noteId는 모바일 앱(또는 이번
  Phase에서는 `POST /api/process` 호출자)이 만들어서 서버에 넘긴다 — DB가 대신 생성하면 R2
  pathname(`audio/{noteId}/...`)과 노트 id가 어긋난다.
- **`recorded_at` 컬럼을 추가했다.** 사용자의 "필수 컬럼" 목록에는 없었지만, `POST /api/process`
  요청 본문에 `recordedAt`이 있고 Notion "Recorded At" 속성에도 필요해서 저장할 곳이 있어야 했다.
- `status`는 사용자가 지정한 8개 값(splitting 제외, 이번 Phase는 오디오 분할을 구현하지 않음)의
  Postgres enum으로, `error_stage`는 4개 값(validating/transcribing/summarizing/publishing)의 별도
  enum으로 만들었다 — 상태값과 처리 단계는 `lib/processing-status.ts`에서 TypeScript 상수/타입으로
  한 번만 정의하고 스키마·서비스·API가 모두 이걸 참조한다(사용자 지침 4장 "TypeScript union 또는
  enum으로 공통 관리").
- `drizzle.config.ts`가 `DATABASE_URL` 없으면 강제로 에러를 던지던 부분을 없앴다 — `generate`는
  실제 DB 연결 없이 스키마 파일만으로 SQL을 만들 수 있는데, 이전 코드는 이것까지 막고 있었다.
  `migrate`/`studio`처럼 실제 연결이 필요한 명령은 URL이 비어 있으면 연결 오류로 자연스럽게
  실패한다.
- 마이그레이션은 `npm run db:generate`로 실제 생성했다 (`drizzle/0000_wooden_wolfsbane.sql`).
  `DATABASE_URL`이 없어 `npm run db:migrate`(실제 적용)와 CRUD 검증은 `blocked_by_user_setup`이다.

### 12.3 R2 pathname 구조

- 오디오: `audio/{noteId}/original.{ext}` — `lib/pathnames.ts`의 `buildAudioPathname()`이 유일한
  생성 지점이다. 확장자는 `m4a/mp4/mp3/wav/webm/ogg/flac` 7종(OpenAI 전사 API가 실제로 지원하는
  포맷, `verify-openai.ts`의 400 에러 메시지로 확인한 목록과 동일).
- 전사문: `transcripts/{noteId}/full.txt` — `buildTranscriptPathname()`.
- `POST /api/process`는 클라이언트가 보낸 `audioPathname`을 그대로 믿지 않고
  `isValidAudioPathname(noteId, audioPathname)`으로 정규식 매칭 검증한다 — noteId와 확장자가
  정확히 서버 규칙과 일치해야 통과한다 (CLAUDE.md 7번, SSRF/경로 주입 방지).

### 12.4 ProcessingEngine 구현 방식 — LocalDirectProcessingEngine만 구현

Phase 0에서 Vercel Workflow SDK는 **로컬 dev 서버로만** 검증했다 (`npm run dev` + 로컬 world,
`docs/DECISIONS.md` 4번). 실제 `vercel deploy`는 이 프로젝트에서 아직 한 번도 실행하지 않았으므로
"Vercel Workflow가 실제 배포로 검증됐다"는 조건을 만족하지 못한다. 그래서 이번 Phase는 사용자 지침대로
`VercelWorkflowEngine`을 만들지 않고 `LocalDirectProcessingEngine`만 구현했다 (`lib/processing-engine.ts`).

- `start()`/`retry()` 모두 `services/process-meeting.ts`의 `runProcessMeetingPipeline()`을
  **동기적으로 await**한 뒤 반환한다 — 즉 `POST /api/process`/`POST /api/notes/:id/retry`는 파이프라인이
  끝날 때까지(성공이든 실패든) 응답하지 않는다.
- 이는 `npm run dev`(타임아웃 없음)와 벡터스트/통합 테스트에는 문제가 없지만, **Vercel 프로덕션 배포에서는
  함수 타임아웃(Hobby 플랜 기준 300초)에 걸릴 수 있어 최종 구조가 아니다** — 클래스 주석과 이 문서에
  명시했다. 90분 강의 같은 장시간 처리는 실제 배포 전에 반드시 Workflow SDK(또는 동등한 durable
  execution)로 교체해야 한다.
- `retry(noteId, fromStage)`는 인터페이스 계약상 `fromStage`를 받지만, 실제로 어떤 단계를 건너뛸지는
  파이프라인이 `notes.completed_stages`(DB에 저장된 신뢰 가능한 소스)를 보고 스스로 판단한다 —
  클라이언트나 라우트가 잘못된 `fromStage`를 전달해도 이미 끝난 단계를 실수로 재실행하지 않는다.

### 12.5 3gp4 컨테이너 보정의 프로덕션 적용

Phase 0.5(11번)에서 CLI 검증 스크립트 전용으로 있던 `transcribeAudioFile(filePath)`를
버퍼 기반 `transcribeAudioBuffer(buffer, fileName)`으로 리팩터링했다 (`lib/openai.ts`). 파이프라인은
R2에서 내려받은 바이트를 **임시 파일 없이** 바로 이 함수에 넘긴다 — 그래서 사용자가 요구한 "처리
완료 후 임시 파일 삭제"가 애초에 필요 없다(만들지 않으므로 지울 것도 없다). `fixM4aContainerBrandIfNeeded()`는
여전히 `.m4a` + `3gp*` 계열 브랜드에만 적용되고, 원본 R2 객체나 원본 버퍼는 건드리지 않는다(항상 새
Buffer 사본을 반환).

`transcribeAudioBuffer()`가 반환하는 `originalContainerBrand`/`containerBrandFixed`를
`services/transcribe-audio.ts`가 그대로 `notes.original_container_brand`/`notes.container_brand_fixed`에
저장한다 — 일반 M4A/WAV/MP3는 `containerBrandFixed=false`, `originalContainerBrand`는 ftyp이 없는
WAV/MP3는 `null`, 정상 M4A는 실제 브랜드 문자열(`"M4A "`, `"isom"` 등)이 그대로 기록된다.

### 12.6 Notion 블록 구성

`lib/notion.ts`의 `createMeetingNotePage()`:

- **속성**: title은 데이터 소스에서 `type === "title"`인 속성을 동적으로 찾아 채운다 (이름이
  "Name"이 아니어도 동작). Recorded At/Type/Duration/Status/App Note ID는 **이름과 타입이 정확히
  일치할 때만** 채우고, 없으면 그 속성만 조용히 건너뛴다 — 사용자의 실제 Notion 데이터베이스가
  PROJECT_SPEC 9.2 권장 스키마와 다를 수 있기 때문이다 (완료 조건은 title만 필수).
- **본문**: 요약 → 핵심 포인트(불릿) → 액션아이템(to_do, "task (담당: X, 기한: Y)" 형식으로 담당자/
  기한을 한 줄에 합침 — Notion to_do 블록에는 별도 메타 필드가 없어서) → 전체 전사문(토글).
  keyPoints/actionItems가 비어 있으면 "없음" 문구로 대체한다(빈 배열도 정상 케이스로 처리).
- **전사문 청킹**: `chunkText()`가 1,800자 단위로 자른다 (Notion rich text 필드 2,000자 한도 대비
  여유). 토글 블록을 페이지 생성과 별도로 `blocks.children.append()`로 붙이고, 응답에서 토글의 실제
  block id를 받아 그 id에 나머지 문단을 90개씩(Notion 100개 한도 대비 여유) 배치로 추가 append한다.
- **429/529 재시도**: 별도 재시도 로직을 만들지 않았다 — `@notionhq/client`의 `Client`가 기본으로
  `maxRetries: 2`와 Retry-After 반영 재시도를 내장하고 있다 (Phase 0에서 SDK 타입 정의로 이미 확인한
  내용). 서비스 계층은 그 이후에도 실패하면 상태 코드로 `NOTION_RATE_LIMITED`(429/529)와
  `NOTION_PERMISSION_DENIED`(403/404, Integration 미연결 안내 포함)를 구분해 저장한다.

### 12.7 멱등성 방식

- **동시 처리 방지**: `repositories/notes-repository.ts`의 `claimForStart()`/`claimForRetry()`가
  각각 `UPDATE notes SET status='queued' WHERE id=$1 AND status='uploaded'`(또는 `'error'`) 형태의
  단일 조건부 UPDATE를 쓴다. 동일 noteId로 동시에 여러 요청이 들어와도 이 WHERE 조건을 통과하는
  요청은 정확히 하나뿐이다 — 프로세스 메모리의 boolean 락을 쓰지 않았다(사용자 지침 14장 그대로).
- **단계별 재시도**: `completedStages`(jsonb 배열)에 `validated/transcribed/structured/published`가
  쌓인다. `runProcessMeetingPipeline()`은 각 단계 실행 전에 이 배열을 확인해 이미 끝난 단계는
  건너뛴다. `completedStages` 자체의 append는 원자적 배열 연산이 아니라 read-modify-write이지만,
  `claimForStart`/`claimForRetry`가 이미 해당 noteId에 대해 "지금 이 요청만 처리 중"이라는 배타적
  구간을 만들어주므로 실질적인 경쟁 상태는 발생하지 않는다 — 이 한계는 알고 있고, 여러 서버
  인스턴스가 같은 noteId를 동시에 재시도하는 극단적인 경우(예: 두 개의 `/retry` 요청이 정확히 같은
  밀리초에 `claimForRetry`를 호출)에는 여전히 이론적으로 취약할 수 있다. Postgres의
  `SELECT ... FOR UPDATE`나 `jsonb_set`을 이용한 완전 원자적 배열 갱신은 이번 Phase 범위에서는
  들어가지 않았다 — 다음 개선 후보로 남긴다.
- **`POST /api/process`의 noteId 재사용**: 이미 존재하는 noteId면 상태와 무관하게(done/처리중/error
  전부) 새로 만들지 않고 현재 상태를 그대로 반환한다. error 상태는 `POST /api/notes/:id/retry`를
  써야만 재시도된다 — `/process`가 자동으로 재시도하지 않는다.

### 12.8 남은 기술 위험

- **동기 파이프라인의 실제 배포 검증 부재** (12.4번). 실제 Vercel 배포에서 90분 분량 처리를 시도한
  적이 없다.
- **R2/Notion/Neon 실계정 연동 미검증**. 아래 blocked_by_user_setup 목록 참고 — 코드는 작성했지만
  실제 서비스 왕복은 아직 한 번도 성공하지 못했다.
- **`completedStages` 배열 갱신의 완전한 원자성 부재** (12.7번).
- **장시간 오디오 미지원**: 25MB(OpenAI 업로드 한도)를 넘으면 `AUDIO_TOO_LARGE`로 명확히 실패하고
  분할하지 않는다(이번 Phase 범위 제외, 사용자 지침 7장/20장).
- **Notion 속성 이름 불일치 시 일부 정보 손실**: title 외 속성이 사용자 데이터베이스와 이름이
  다르면 조용히 건너뛴다 — 오류로 처리하지 않으므로 사용자가 눈치채기 어려울 수 있다. 로그에는
  남지 않는다(Phase 2 이후 개선 후보).

## 13. Phase 2 1단계 — 배포·보안 아키텍처 설계

이번 단계는 **설계·분석 문서화만** 진행했다. 아래 결정 사항 중 실제 코드 변경이 필요한 항목은
13.7번 실행 계획의 별도 단계로 미루고, 이번에는 기능 코드를 수정하지 않았다.

### 13.1 동기 처리(17.4초)의 Vercel 배포 안전성 — 짧은 녹음은 안전, 긴 녹음은 안전하지 않음

**분석 결과: 지금의 `LocalDirectProcessingEngine` 동기 실행은 프로덕션의 최종 구조가 될 수
없다.** 이유는 Phase 0에서 이미 예상했던 것과 같지만(`docs/DECISIONS.md` 4번), 이번에 실측치로
다시 확인됐다.

- 11초짜리 테스트 클립(168.6KB) 기준 `POST /api/process`가 응답하는 데 **17.4초**가 걸렸다. 이
  안에 R2 다운로드, OpenAI 전사, OpenAI 구조화, Notion 페이지 생성(속성 채우기 + 블록 append)이
  전부 들어 있다.
- Vercel Function의 실행시간 한도는 플랜에 따라 다르다 — Hobby는 300초가 고정 상한이고 늘릴 수
  없다(Phase 0에서 확인). Pro 이상은 기본값을 올릴 수 있고 Fluid Compute를 쓰면 더 늘어나지만,
  어느 쪽이든 **유한한 상한**이 있다는 사실은 바뀌지 않는다.
- 11초 클립의 17.4초는 R2/OpenAI/Notion 각각의 고정 네트워크 왕복 지연이 상당 부분을 차지한다.
  PROJECT_SPEC이 목표로 하는 90분(최대 21.6~24MB) 녹음은 (a) 전사 대상 오디오 자체가 훨씬 길어서
  OpenAI 처리 시간이 늘어나고, (b) 전사문이 훨씬 길어져 Notion 블록 append가 여러 번(90개 배치
  단위)의 추가 API 왕복으로 늘어난다. 정확한 배율을 지금 가진 데이터로 안전하게 추정할 근거는
  없지만("11초→17.4초"라는 한 점의 표본으로 90분을 선형 외삽하는 것은 신뢰할 수 없다), **고정
  지연들이 누적된다는 방향성 자체는 명확하다** — 즉 90분 녹음에서 총 처리 시간이 Hobby의 300초
  상한에 근접하거나 넘을 가능성을 배제할 수 없다.
- 함수 자체의 실행시간 한도와는 별개로, 모바일 클라이언트가 하나의 HTTP 요청을 몇 분씩 열어둔
  채로 응답을 기다리는 구조는 이동통신망 환경(터널, 셀 전환, 화면 꺼짐 시 네트워크 정책 등)에서
  중간에 끊길 위험이 Wi-Fi보다 훨씬 크다 — 이 경우 서버는 계속 처리하다가 결과를 아무도 받지
  못하는 상태가 될 수 있다(다만 `completedStages` 덕분에 처리 자체는 DB에 남으므로, 재시도로
  복구는 가능하다).

**결론**: 지금의 동기 구조는 이번에 실제로 검증한 짧은 테스트 클립 수준(수십 초~수 분)에서는
안전하게 동작하지만, PROJECT_SPEC이 목표로 하는 최대 90분 녹음에 대해 "안전하다"고 말할 근거가
없다. 실제 배포 전에 반드시 비동기 구조로 바꿔야 한다.

### 13.2 비동기 처리 필요 여부 — 필요함, VercelWorkflowEngine으로 전환

13.1의 분석에 따라 **비동기 처리가 필요하다**고 결정한다. Phase 1에서 이미
`ProcessingEngine`(`lib/processing-engine.ts`) 인터페이스를 엔진 교체가 가능하도록 분리해뒀으므로,
API 라우트나 서비스 계층을 바꾸지 않고 `processingEngine` 싱글턴이 가리키는 구현체만 교체하면
된다.

권장 전환 방식(Phase 2 실행 단계로 미룸, 이번에는 구현하지 않음):

1. `POST /api/process`가 `VercelWorkflowEngine.start(noteId)`를 호출하면, 이 메서드는
   `workflow/api`의 `start()`로 durable 워크플로 실행을 트리거하고 **즉시** `runId`를 반환한다 —
   전체 파이프라인이 끝날 때까지 기다리지 않는다. 이러면 라우트는 `queued` 상태를 바로 응답할 수
   있다.
2. 실제 단계별 로직(`services/{validate-audio,transcribe-audio,structure-notes,publish-notion}.ts`)은
   그대로 재사용한다 — 각 단계 함수를 `"use step"`으로 감싸는 워크플로 정의 파일만 새로 추가하면
   된다(Phase 0에서 로컬로 검증한 `workflows/verify-workflow.ts` 패턴 재사용).
3. Vercel 프로젝트에서 **Fluid Compute를 활성화**해야 한다 — 활성화하지 않으면 워크플로가 재개될
   때마다 콜드 스타트가 발생해 비용이 크게 늘 수 있다(Phase 0.5에서 이미 확인한 내용).
4. 이 전환은 **실제 Vercel 배포가 있어야 진짜로 검증된다** — 지금까지는 Workflow SDK를 로컬
   world로만 확인했다(Phase 0 4번). Phase 2 실행 계획(13.7번) 1순위 항목이 바로 실제 배포다.

### 13.3 인증 — DEVICE_ACCESS_TOKEN은 유지하되 프로덕션 하드닝을 별도로 설계

`DEVICE_ACCESS_TOKEN` 자체(32바이트 이상 랜덤 문자열, `Authorization: Bearer` 헤더, 앱 코드에
하드코딩하지 않고 최초 설정 화면에서 입력해 Expo SecureStore에 저장)는 PROJECT_SPEC 12.1이 이미
개인용 1인 앱에 적합한 수준으로 설계해뒀다. 이번 분석에서는 이 모델 자체를 바꾸지 않고(별도 로그인
시스템이나 OAuth를 도입하는 것은 이 프로젝트 규모에 비해 과한 설계라고 판단), 실제 코드
(`lib/auth.ts`)에 아직 없는 프로덕션 수준의 보강 3가지를 설계했다 — **이번 단계에서는 아직
구현하지 않았다.**

1. **타이밍 안전 비교.** 현재 `isValidDeviceRequest()`는 `authHeader === \`Bearer ${token}\`` 형태의
   일반 문자열 비교를 쓴다. 이론적으로 타이밍 공격에 취약하다(실제 위험도는 HTTPS +
   개인용 앱이라는 조건에서 낮지만, 프로덕션에서는 `crypto.timingSafeEqual()`로 바꾸는 것이 표준
   관행이다). 두 문자열의 길이가 다르면 `timingSafeEqual`이 예외를 던지므로, 먼저 길이를
   확인하거나 고정 길이로 패딩한 뒤 비교해야 한다.
2. **토큰 로테이션.** 지금은 `DEVICE_ACCESS_TOKEN` 하나만 유효하다 — 값을 바꾸는 순간 기존 앱은
   즉시 인증이 끊긴다. 프로덕션에서는 `DEVICE_ACCESS_TOKEN`과
   `DEVICE_ACCESS_TOKEN_PREVIOUS`(선택) 두 값을 동시에 허용하는 유예 기간을 두고, 앱 설정
   화면에서 새 토큰으로 갱신한 뒤 서버에서 이전 값을 제거하는 절차를 문서화한다.
3. **인증 실패에 대한 요청 속도 제한.** 13.4번의 rate limiting 설계와 같은 메커니즘을 재사용해,
   짧은 시간 내 인증 실패가 반복되면 해당 IP를 일시 차단한다(토큰 무차별 대입 방어).

### 13.4 업로드 보안 — Presigned URL 만료, 파일 크기, MIME 검증은 이미 있음. Rate limiting은 없음

현재 구현을 다시 점검한 결과:

| 항목 | 현재 상태 |
|---|---|
| Presigned URL 만료시간 | 있음 — `R2_PRESIGNED_URL_EXPIRES_SECONDS`(기본 300초), `POST /api/uploads/presign` 응답에 `expiresIn`으로 노출 |
| 파일 크기 제한 | 있음 — `R2_MAX_UPLOAD_BYTES`를 넘으면 presign 단계에서 `AUDIO_TOO_LARGE`로 거절 |
| MIME(Content-Type) 검증 | 있음 — 확장자별 허용 목록(`CONTENT_TYPE_ALLOWLIST`, `app/api/uploads/presign/route.ts`) + `application/octet-stream` 예외 허용 |
| 요청 속도 제한(rate limiting) | **없음** — 어떤 API 라우트에도 구현되어 있지 않다 |

> **정정 (Phase 2 2단계에서 발견).** 이 문서는 처음에 `R2_MAX_UPLOAD_BYTES`를 "기본 30MB"로만
> 설명했는데, 이는 `lib/env.ts`의 **코드 기본값**(`31_457_280` = 30MB, `.env.local`에 값이 없을 때만
> 적용)일 뿐이고 **실제 `.env.local`에는 `R2_MAX_UPLOAD_BYTES=209715200`(200MiB)이 명시적으로
> 설정되어 있다.** 즉 지금 실제로 동작 중인 업로드 한도는 30MB가 아니라 200MiB다. 아래 불일치
> 설명은 이 실측값 기준으로 다시 쓴 것이다.

**R2와 OpenAI의 크기 제한 불일치 (실제 설정 기준으로 재정리).** 실제 R2 업로드 한도는 200MiB인데
OpenAI 전사 API(`whisper-1`)의 단일 요청 업로드 한도(`lib/openai.ts`의 `MAX_UPLOAD_BYTES`)는
25MiB로 하드코딩되어 있다. 즉 **25MiB를 넘고 200MiB 이하인 모든 파일**이 presign/R2 업로드 단계는
통과하지만 `transcribing` 단계에서 반드시 `AUDIO_TOO_LARGE`로 실패한다 — 사용자 입장에서는
업로드까지 다 됐는데 뒤늦게 실패하는 것처럼 보인다. PROJECT_SPEC의 목표(최대 90분 녹음, 32kbps
기준 약 21.6MB)를 안정적으로 지원하려면 이 불일치를 없애야 하지만, **업로드 한도를 25MiB로 낮추는
것은 해법이 아니다** — 그러면 90분 목표 자체를 포기하는 것이 된다. 근본 해법은 25MiB를 넘는
원본은 R2에 그대로(200MiB까지) 저장해두고, 전사 단계에서 25MiB 이하 조각으로 분할해 각각
전사한 뒤 이어 붙이는 **오디오 분할 전사(chunked transcription)**다. 이번 Phase 2 1단계
(VercelWorkflowEngine 구현) 작업 범위에는 포함하지 않았고, `R2_MAX_UPLOAD_BYTES`도 낮추지
않았다(200MiB 그대로 유지) — **분할 전사는 명시적인 후속 과제로 남긴다**(13.7번 실행 계획,
13.9번 참고). 그때까지는 25MiB 초과 90분 미만 분량의 녹음도 여전히 늦은 `AUDIO_TOO_LARGE`
실패를 겪을 수 있다는 것이 현재의 실제 한계다.

**Rate limiting 설계(구현은 Phase 2 실행 단계로 미룸).** Vercel Function은 인스턴스 간 메모리를
공유하지 않으므로 프로세스 메모리 기반 rate limiter는 신뢰할 수 없다 — 반드시 외부 저장소가
필요하다. 이 프로젝트 규모(개인 1인 사용자)에는 다음을 권장한다.

- Vercel KV(Upstash Redis 기반) 또는 Upstash Redis를 직접 붙여 고정 윈도우/슬라이딩 윈도우
  카운터를 둔다.
- 대상은 인증이 필요한 모든 라우트(`/api/uploads/presign`, `/api/process`, `/api/notes*`) — IP
  기준과 실패한 인증 시도 횟수 기준 두 종류를 둔다. 개인용 앱이므로 정상 사용 패턴에서는 거의
  걸릴 일이 없을 만큼 넉넉한 한도(예: 분당 30회)로 시작해도 충분하다.
- Notion/OpenAI 쪽 자체 rate limit(429)은 이미 SDK가 재시도하므로(9.4번, 12.6번), 이 항목은
  "우리 API를 외부에서 두드리는 것"을 막는 용도에 한정한다.

### 13.5 중복 process 요청 방지 / idempotency — 이미 구현된 방식이 프로덕션에도 충분한지 재검토

Phase 1에서 구현한 방식(`repositories/notes-repository.ts`의 `claimForStart`/`claimForRetry`,
12.7번)을 다시 검토했다. 결론: **이 방식은 Vercel의 서버리스/수평 확장 환경에서도 그대로
유효하다.**

- 락이 프로세스 메모리가 아니라 Neon Postgres의 단일 조건부 UPDATE(`WHERE status='uploaded'`)에
  있으므로, 같은 요청이 서로 다른 Vercel Function 인스턴스에서 동시에 처리되더라도(서버리스
  환경에서는 흔한 상황) DB가 유일한 진실 공급원 역할을 한다 — 인스턴스가 여러 개여도 문제가
  되지 않는다.
- 다만 13.2번의 비동기 전환(VercelWorkflowEngine) 이후에는 `claimForStart`가 성공한 뒤
  `processingEngine.start()` 호출 자체가 실패하는 경우(예: Workflow 트리거 API 자체 장애)를 별도로
  처리해야 한다 — 지금 동기 엔진은 `runProcessMeetingPipeline()` 안에서 실패를 잡아 바로
  `markError`를 호출하지만, 비동기 엔진은 "트리거는 성공했는데 워크플로가 시작 전에 죽는" 경우를
  추가로 고려해야 한다(예: 일정 시간 내 첫 단계 진입이 없으면 타임아웃 처리).
- 12.7번에 기록한 한계(`completedStages` 배열 갱신이 완전히 원자적이지 않음)는 그대로 유효하다.
  다만 이 역시 `claimForStart`/`claimForRetry`가 "지금 이 noteId를 처리할 수 있는 실행 흐름은
  하나뿐"이라는 배타적 구간을 만들어주므로, Vercel Workflow로 전환해도(워크플로 자체가 재시도되는
  경우를 포함해) 실질적 위험은 낮게 유지된다.
- **실제 조건 미검증 항목**(위 PHASE_STATUS.md 참고): 동일 noteId로 `POST /api/process`를 실제로
  두 번 호출해 Notion 페이지가 정말 하나만 생기는지, 실패 유도 후 `/retry`가 완료된 단계를 정말
  건너뛰는지는 아직 실서비스로 확인하지 않았다. Phase 2 실행 계획 2순위 항목으로 넣었다.

### 13.6 실패 재시도 및 처리 상태 조회 구조 — 폴링 유지, 비동기 전환 시 필요한 조정만 정리

현재 구조(`GET /api/notes/:id` 폴링 + `POST /api/notes/:id/retry`)는 그대로 유지하는 것을
권장한다 — PROJECT_SPEC 16장이 이미 이 방식(단계적 폴링 간격)을 채택했고, 모바일 앱이 아직
없으므로 이번 단계에서 바꿀 이유가 없다. 13.2번의 비동기 전환과 맞물려 조정이 필요한 부분만 정리:

- `POST /api/process`의 응답이 지금처럼 최종 상태(`done`/`error`)가 아니라 `queued`로 즉시
  돌아오게 되므로, 모바일 앱(Phase 2 이후)은 응답을 최종 결과로 오해하면 안 되고 반드시
  `GET /api/notes/:id`로 폴링해야 한다는 점을 API 계약에 명시해야 한다.
- `POST /api/notes/:id/retry`도 동일하게 즉시 `queued`를 반환하도록 바뀐다.
- 에러 메시지/재시도 가능 여부(`retryable`)를 노출하는 `lib/note-view.ts`의 `PublicNote.error`
  구조는 엔진이 바뀌어도 그대로 재사용 가능 — 변경 불필요.

### 13.7 Phase 2 세부 실행 순서

우선순위와 함께 정리한다. 1~2번은 "백엔드가 실사용 가능한 수준"이 되기 위한 선행 조건이고,
3번부터가 사용자가 지정한 이번 단계(배포·보안)의 실제 구현이며, 6번 이후가 모바일 UI다.

1. **VercelWorkflowEngine 구현 + 실제 Vercel 배포로 검증** (13.1, 13.2) — 우선순위 최상. 지금
   구조로는 장시간 녹음을 프로덕션에서 안전하게 처리할 수 없다.
2. **실제 조건에서 중복 방지·재시도 검증** (13.5) — 동일 noteId 중복 `POST /api/process`, 의도적
   실패 후 `/retry`를 실제 배포 환경에서 최소 1회씩 확인.
3. **인증 하드닝 구현** (13.3) — 타이밍 안전 비교, 토큰 로테이션 절차 문서화, rate limit 연동.
4. **Rate limiting 구현** (13.4) — Vercel KV/Upstash 연동, presign/process/notes 라우트 적용.
5. **R2/OpenAI 크기 제한 정합성 수정** (13.4) — 낮은 위험도, 짧게 끝나는 작업.
6. **Vercel 프로젝트 실제 생성 + 환경변수 등록** — Production/Preview 환경 분리, 시크릿은
   Vercel 환경변수로만 등록(모바일 앱에는 어떤 시크릿도 넣지 않는다는 원칙 재확인, 13.2 아래
   "비밀 관리" 참고).
7. **정식 Expo 모바일 앱 착수** — 위 1~6번이 실제 배포 환경에서 확인된 뒤 시작한다.

#### 비밀 관리 (질문 3, 4에 대한 답 — 이미 지켜지고 있음, 이번에 공식화)

- `OPENAI_API_KEY`, `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`, `DATABASE_URL`, `NOTION_API_KEY`는
  지금도 `backend/.env.local`(로컬)과 Vercel 프로젝트 환경변수(배포)에만 존재하고,
  `mobile-lab`이나 향후 모바일 앱 코드베이스에는 어떤 형태로도 들어간 적이 없다 — 이는 Phase
  0.5부터 유지된 CLAUDE.md 9번 원칙 그대로다.
- Vercel은 환경변수를 Production/Preview/Development 세 스코프로 분리해서 관리한다. 실제 배포
  시(13.7 6번) 프로덕션 시크릿과 개발용 시크릿(예: 별도 Neon 브랜치, 별도 R2 버킷)을 분리하는
  것을 권장한다 — 이번 단계에서는 설계 권고로만 남기고 실제 Vercel 프로젝트가 아직 없으므로
  적용하지 않았다.
- 모바일 앱에는 계속 Backend URL + Device Access Token 두 가지만 저장한다(PROJECT_SPEC 14장,
  CLAUDE.md 10번) — 이번 분석으로 바뀌는 것은 없다.

### 13.8 남은 기술 위험 (Phase 2 관점에서 갱신, 2단계 반영 후 최신화)

> 아래 목록은 13번을 처음 작성했을 때(설계 단계) 기준이다. `VercelWorkflowEngine` 구현과 실제
> 검증 결과는 14번을 따로 추가했다 — 완료된 항목은 취소선 대신 14번을 가리키는 방식으로 남긴다.

- ~~VercelWorkflowEngine 미구현·미배포~~ → **Phase 2 2단계에서 구현 완료, 로컬 dev 서버에서 실제
  end-to-end로 검증했다** (14번). 다만 **실제 Vercel 배포로는 아직 검증하지 않았다** — 로컬
  world와 실제 Vercel world의 suspend/resume 동작 차이, Fluid Compute 콜드 스타트 영향은 여전히
  실제 배포 전까지 미확인이다(14.6번).
- **Rate limiting 부재** — 인증이 뚫리면(또는 토큰이 유출되면) API 호출량을 제한할 방법이 없다.
  (여전히 미구현, 이번 작업 범위 밖으로 명시적으로 제외됨.)
- **R2/OpenAI 업로드 한도 불일치** — 25MiB 초과 200MiB 이하 파일이 늦게(전사 단계에서) 실패한다.
  근본 해법(오디오 분할 전사)은 아직 없다(13.4, 14.7 참고).
- **`DEVICE_ACCESS_TOKEN` 타이밍 세이프 비교 미적용, 로테이션 절차 미문서화**(코드/운영 절차 둘 다
  아직 없음, 여전히 미구현).
- ~~중복 방지·재시도의 실서비스 미검증~~ → **중복 `POST /api/process` 방지는 VercelWorkflowEngine
  기준으로 실제 조건에서 검증 완료**(14.5번). **재시도가 실패 단계부터 재개되는 것은 여전히 단위
  테스트로만 검증됐고, 실제로 한 단계를 강제 실패시킨 뒤 재시도하는 실서비스 검증은 아직 하지
  않았다**(14.7번 후속 과제).
- 12.8번에 기록한 기존 위험(`completedStages` 배열의 완전한 원자성 부재, Notion 속성 이름 불일치
  시 조용한 건너뜀)은 그대로 유효하다.

## 14. Phase 2 2단계 — VercelWorkflowEngine 구현 및 실제 검증

13번(설계) 다음 단계로, `workflow@4.6.2`("use workflow"/"use step") 기반 비동기 처리 엔진을
실제로 구현하고 로컬 dev 서버에서 real end-to-end로 검증했다. 새 패키지 설치는 없었다 —
`workflow`는 Phase 0부터 이미 `package.json`에 있었다.

### 14.1 파일 변경 목록

**신규**

- `backend/workflows/process-meeting-workflow.ts` — 워크플로 본체. `processMeetingWorkflow()`
  (`"use workflow"`)와 5개의 `"use step"` 함수(`runValidateStep`/`runTranscribeStep`/
  `runStructureStep`/`runPublishStep`/`runMarkDoneStep`).
- `backend/tests/unit/processing-engine.test.ts` — `resolveProcessingEngine()` 선택 로직 테스트.
- `backend/tests/unit/process-meeting-workflow.test.ts` — 스텝의 skip/재시도/실패 기록 로직 테스트.
- `backend/tests/unit/publish-notion-idempotency.test.ts` — Notion 페이지 중복 생성 방지 가드 테스트.
- `backend/tests/unit/retry-route.test.ts` — `/retry` 라우트의 새 202 응답 형태 테스트(기존에 이
  라우트 전용 단위 테스트가 없었다).

**수정**

- `backend/lib/processing-engine.ts` — `VercelWorkflowEngine` 클래스, `resolveProcessingEngine()`,
  `ProcessingEngineKind` 타입 추가. `LocalDirectProcessingEngine`은 손대지 않았다.
- `backend/services/publish-notion.ts` — `publishNoteToNotion()` 맨 앞에 `note.notionPageId &&
  note.notionUrl`이 이미 있으면 Notion을 다시 호출하지 않고 그대로 반환하는 가드 추가 (아래
  14.4번). 로컬 엔진/Workflow 엔진 양쪽에서 공유되는 서비스 함수라 두 엔진 모두 이 개선을
  받는다.
- `backend/lib/note-view.ts` — `ProcessAcceptedResponse` 타입과 `toProcessResult()` 헬퍼 추가
  (엔진 호출 직후 종료 상태면 200+전체 노트, 아직 진행 중이면 202+`{noteId,status:"running",
  workflowRunId}`를 판단).
- `backend/app/api/process/route.ts`, `backend/app/api/notes/[id]/retry/route.ts` — 엔진 호출부를
  `toProcessResult()`로 교체하고, 엔진 호출 자체가 실패(큐잉 실패 등)하면 라우트가 직접
  `markError`를 기록하도록 변경(아래 14.6번).
- `backend/tests/unit/process-route.test.ts` — 202 응답 케이스, 엔진 시작 실패 시 markError
  케이스 추가. 기존 테스트는 전부 그대로 통과한다(변경 없음) — LocalDirectProcessingEngine은
  엔진 호출이 끝나면 항상 종료 상태이므로 `toProcessResult()`가 기존과 동일하게 200+전체 노트를
  반환하기 때문이다.
- `docs/DECISIONS.md`(이 파일), `docs/PHASE_STATUS.md` — 이번 절 및 R2 크기 정정.

**변경하지 않음**: `services/{validate-audio,transcribe-audio,structure-notes}.ts`,
`repositories/notes-repository.ts`, `db/schema.ts`, `next.config.ts`(Phase 0부터 이미
`withWorkflow()`로 감싸져 있었음), `LocalDirectProcessingEngine`, `app/api/notes/route.ts`,
`app/api/notes/[id]/route.ts`(GET), `app/api/uploads/presign/route.ts`.

### 14.2 Local과 Vercel 엔진 선택 방식

`lib/processing-engine.ts`의 `resolveProcessingEngine()`이 모듈 로드 시 한 번 평가되어
`processingEngine` 싱글턴을 결정한다.

1. `PROCESSING_ENGINE` 환경변수가 `"local"` 또는 `"vercel-workflow"`로 명시되어 있으면 그 값을
   그대로 따른다. 둘 다 아닌 값이면 즉시 에러를 던진다(조용히 잘못된 엔진으로 동작하는 것을
   막기 위함 — CLAUDE.md의 "설정 오류는 loud하게 실패" 원칙과 동일).
2. 명시가 없으면(빈 문자열도 명시 없음으로 취급) Vercel이 자동으로 심어주는 `VERCEL` 환경변수
   유무로 자동 선택한다 — `npm run dev`/`npm run test`는 항상 `LocalDirectProcessingEngine`,
   실제 Vercel 배포는 항상 `VercelWorkflowEngine`.

`PROCESSING_ENGINE`을 둔 이유는 두 가지다. (a) 실제 Vercel 배포 전에 로컬에서 Workflow 엔진을
강제로 켜서 검증할 수 있어야 했다(14.3번 검증에 실제로 이렇게 썼다:
`PROCESSING_ENGINE=vercel-workflow npm run dev`). (b) 배포 후 문제가 생기면 임시로 Local로
되돌릴 탈출구가 있어야 한다고 판단했다. 프로덕션 `.env`에는 아직 아무 값도 넣지 않았다 — Vercel
배포 자체가 없으므로 자동 선택(2번)에 맡기면 된다(실제 배포 시 `VERCEL`은 Vercel이 자동으로
설정하므로 사용자가 따로 값을 넣을 필요가 없다. 다만 `PROCESSING_ENGINE`을 프로젝트 환경변수로
등록하지 않도록 주의해야 한다 — 실수로 `local`을 넣으면 배포 환경에서도 동기 엔진이 강제된다).

### 14.3 각 워크플로 스텝과 재시도 정책

`processMeetingWorkflow(noteId)`는 5개 스텝을 순서대로 `await`한다 — 워크플로 함수 자체는
샌드박스 VM에서 실행되며 DB/외부 API를 직접 호출할 수 없으므로(Vercel Workflow SDK 제약,
context7 문서로 확인), 실제 작업은 전부 스텝 함수 안에서 한다.

| 스텝 | 하는 일 | 재사용한 서비스 함수 | `maxRetries` |
|---|---|---|---|
| `runValidateStep` | R2 HeadObject로 오디오 존재 확인 | `validateNoteAudio` | 2 |
| `runTranscribeStep` | R2 다운로드 → OpenAI 전사(3gp4 보정 포함) → R2에 전사문 저장 | `transcribeNoteAudio` | 3 |
| `runStructureStep` | 전사문 다운로드 → OpenAI Structured Outputs 구조화 | `structureNoteTranscript` | 3 |
| `runPublishStep` | Notion 페이지 생성(이미 있으면 스킵, 14.4번) | `publishNoteToNotion` | 3 |
| `runMarkDoneStep` | `notes.status`를 `done`으로 확정 | (`notesRepo.markDone` 직접 호출) | 3 |

각 스텝은 시작할 때 `notes.completed_stages`를 다시 읽어 이미 끝난 단계면 서비스 함수를 호출하지
않고 즉시 반환한다 — Workflow SDK에는 "특정 단계부터 재개"하는 내장 기능이 없어서(13.4번에 이미
기록했던 결론), 실패한 노트에 대해 워크플로를 처음부터 다시 `start()`해도 이 skip 로직 덕분에
완료된 단계가 반복되지 않는다.

**실패 처리 정책** (`handleStepFailure()`, 모든 스텝이 공유):

- 스텝이 던진 예외를 `toAppError()`로 정규화해 `code`/`stage`/`retryable`을 얻는다.
- `AppError.retryable === false`(예: `AUDIO_INVALID_FORMAT`, `OPENAI_REFUSAL`,
  `NOTION_PERMISSION_DENIED`)이거나, `getStepMetadata().attempt`가 그 스텝의 `maxRetries`에
  도달한 마지막 시도이면: **Neon에 `markError`로 최종 실패를 기록하고 `FatalError`를 던져 즉시
  중단**한다(더 재시도하지 않음).
- 그 외(예: `TRANSCRIPTION_FAILED`, `NOTION_RATE_LIMITED`, `R2_UPLOAD_FAILED`, `DATABASE_ERROR`처럼
  `retryable: true`이고 재시도 여지가 남음): **Neon 상태를 건드리지 않고 `RetryableError`만
  던져** Workflow SDK가 자동으로 재시도하게 한다. 재시도 중에는 `notes.status`가 `error`로
  잠깐 바뀌었다가 되돌아오는 깜빡임이 생기지 않는다 — 최종적으로 정말 실패했을 때만 `error`
  상태가 된다.
- Workflow SDK가 제공하는 재시도 조절 수단은 `stepFn.maxRetries`(시도 횟수)와
  `RetryableError`(즉시 재시도 여부/지연)뿐이다(context7 공식 문서 확인) — 그 이상의 백오프
  전략(예: 지수 백오프 지연 시간 지정)은 `RetryableError`의 `retryAfter` 옵션으로 필요할 때
  추가할 수 있으나, 이번 구현에서는 기본 재시도 간격을 그대로 썼다(SDK 기본값에 위임).

### 14.4 Notion 페이지 중복 생성 방지 방식

`publishNoteToNotion()`(`services/publish-notion.ts`) 맨 앞에 가드를 추가했다: `note.notionPageId`와
`note.notionUrl`이 이미 있으면 Notion API를 다시 호출하지 않고 노트를 그대로 반환한다. 이 가드가
필요한 이유는, Notion 페이지 생성 자체는 성공했지만 그 직후 `notes.completed_stages`에
`"published"`를 기록하기 전에 프로세스가 중단되는 좁은 시간 창이 이론상 존재하기 때문이다 —
그 상태에서 스텝이 재시도되면(또는 실패한 노트를 나중에 `/retry`하면) `completedStages`만으로는
"published"가 아직 없으므로 다시 Notion을 호출해 페이지가 중복 생성될 수 있었다. 이 가드는
`LocalDirectProcessingEngine`과 `VercelWorkflowEngine` 양쪽 모두에 적용된다(공유 서비스 함수를
수정했기 때문).

### 14.5 중복 실행 방지 방식 — 실제 조건에서 검증 완료

설계(13.5번)에서 이미 기록했던 대로, 중복 실행 방지는 Neon의 원자적 조건부 UPDATE
(`claimForStart`, `WHERE status='uploaded'`)가 유일한 진실 공급원이다 — Workflow 엔진으로
바뀌어도 이 메커니즘은 그대로 재사용된다. 이번에 **실제로 검증**했다: `PROCESSING_ENGINE=
vercel-workflow`로 띄운 로컬 서버에 동일 noteId로 두 개의 `POST /api/process` 요청을 거의
동시에(백그라운드 curl 2개) 보낸 결과,

- 하나는 claim에 성공해 워크플로를 시작하고 `202 {status:"running", workflowRunId:"wrun_..."}`를
  받았다.
- 다른 하나는 `createUploaded()`가 경합에서 져 기존 레코드(`status:"uploaded"`)를 그대로
  `200`으로 반환했고, `processingEngine.start()`는 호출되지 않았다.
- 완료까지 폴링한 결과 `completedStages`가 전부 채워지고 `notionPageId`가 정확히 하나만
  생성됐다 — Notion 페이지 중복 생성이 실제로 일어나지 않음을 확인했다.

이로써 PHASE_STATUS.md가 "실제 조건 미검증"으로 남겨뒀던 두 항목 중 **중복 `POST /api/process`
방지**는 실제 검증 완료로 갱신한다. **재시도가 실패 단계부터 재개되는 것**은 여전히 단위 테스트
(`tests/unit/process-meeting-workflow.test.ts`)로만 검증됐다 — 실제 자격증명을 일부러 깨서 특정
단계만 실패시키는 실서비스 검증은 이번 작업에서는 하지 않았다(자격증명을 실제로 훼손하는 것은
운영 중인 계정에 부담이 큰 조작이라 판단했다). 14.7번 후속 과제로 남긴다.

### 14.6 엔진 자체 실패 처리 — 이번에 발견하고 고친 정합성 문제

라우트를 바꾸면서 기존에 없던 결함을 하나 발견해 함께 고쳤다. `LocalDirectProcessingEngine`은
`runProcessMeetingPipeline()` 내부에서 실패 시 이미 `markError`를 호출한 뒤 예외를 다시 던지므로,
`route.ts`의 바깥 `catch`가 별다른 일을 하지 않아도 최종 상태는 항상 Neon에 남는다. 그런데
`VercelWorkflowEngine.start()`가 **큐잉 자체**(워크플로를 시작하는 첫 API 호출)에서 실패하면
(예: Workflow 백엔드 일시 장애) 스텝이 단 하나도 실행되지 못하므로, 이전 코드 그대로였다면
`notes.status`가 `queued`에 멈춘 채 아무도 오류를 기록하지 않았을 것이다 — 폴링해도 영원히
`queued`로 보이고, `/retry`도 `status='error'`인 노트만 받아주므로 복구할 방법이 없었다.

수정: `route.ts`/`retry/route.ts`가 엔진 호출을 `try/catch`로 감싸고, 실패하면 그 자리에서 직접
`notesRepo.markError()`를 호출하도록 바꿨다. `LocalDirectProcessingEngine`에서는 이미 기록된
값을 한 번 더 같은 값으로 덮어쓰는 것뿐이라 안전하다.

### 14.7 실제 Vercel 배포 전에 필요한 것 / 남은 후속 과제

- **실제 Vercel 배포 + Fluid Compute 활성화.** 지금까지의 검증은 전부 로컬 world 기준이다(14번
  전체). Vercel 프로젝트를 만들고 실제로 배포한 뒤 `VERCEL` 환경변수가 자동 인식되는지, suspend/
  resume 콜드 스타트 비용이 실제로 어느 정도인지, `npx workflow web` 관찰 UI가 배포 환경과 잘
  연동되는지는 아직 확인 못 했다(13.1번에 이미 기록된 한계, 아직 유효).
- **오디오 분할 전사(chunked transcription).** 13.4번 정정에서 다시 정리한 대로, 25MiB~200MiB
  파일은 여전히 늦게 실패한다. 90분 목표를 실제로 지원하려면 이 작업이 필요하다 — 이번 범위에는
  포함하지 않았다.
- **재시도의 실제 조건 검증.** 14.5번에서 설명한 대로, 실패 단계부터 정확히 재개되는지는 아직
  단위 테스트로만 확인했다. 다음 작업에서 실제로 한 단계(예: Notion 자격증명을 임시 프로젝트로
  분리한 뒤 그쪽만 깨는 방법 등, 운영 계정에 영향 없는 방식)를 강제로 실패시켜 확인하는 것을
  권장한다.
- **Rate limiting, 인증 하드닝(타이밍 세이프 비교/로테이션), 모바일 UI, Firebase App Check** —
  이번 작업 범위에서 명시적으로 제외했다(사용자 지침 15번). 13.3~13.4번에 이미 설계는 기록되어
  있으므로 다음 작업에서 그대로 구현하면 된다.
- **`getStepMetadata().attempt`가 정확히 "몇 번째 실행"을 의미하는지에 대한 실제 관찰.** 이번
  구현은 context7 공식 문서(마이그레이션 가이드) 설명을 근거로 `attempt >= maxRetries`를 "마지막
  허용 시도"로 판단했는데, 이 판단은 단위 테스트(모킹된 `getStepMetadata`)로만 검증했고 실제
  Workflow 런타임이 재시도를 여러 번 실제로 발생시키는 시나리오(예: 일시적으로 OpenAI 키를
  틀리게 설정해 첫 시도만 실패시키는 등)로는 아직 관찰하지 못했다.

## 15. Phase 2 3단계 — Notion 중복 생성 방지 2단계 보강, Wiki 아키텍처 설계, 실제 Vercel 배포는 보류

사용자가 이번에 세 가지를 요청했다: (A) 실제 Vercel 배포로 14번의 모든 검증을 다시 하는 것,
(B) Notion 중복 생성 방지를 한 단계 더 보강하는 것, (C) 개인 Wiki의 미래 구조를 문서화하는 것.
이번 작업에서 **B와 C는 완료**했고, **A는 사용자 요청으로 이번 턴에서 보류**했다(15.3번).

### 15.1 Notion 중복 생성 방지 — App Note ID로 기존 페이지 검색하는 2단계 추가

14.4번에서 구현한 가드(`note.notionPageId`가 이미 있으면 재게시하지 않음)는 "Notion 페이지 생성
성공 → `notesRepo.update()`까지 성공"한 경우만 막아준다. 그런데 `notesRepo.update()` 자체가
실패하는(또는 그 직전에 프로세스가 죽는) 더 좁은 창은 여전히 막지 못했다 — 이 경우
`note.notionPageId`가 Neon에 끝내 기록되지 않으므로, 재시도 시 14.4번 가드를 통과하지 못하고
Notion 페이지가 또 생성될 수 있었다. 사용자가 정확히 이 시나리오를 지적했다.

**보강 방식** (`lib/notion.ts`의 `findExistingPageByNoteId()`, `services/publish-notion.ts`):

1. `note.notionPageId && note.notionUrl`이 있으면 기존처럼 즉시 반환(14.4번, 변경 없음).
2. 없으면, `resolveDataSourceId()`로 데이터 소스를 구한 뒤 **Notion 쪽에서** "App Note ID"
   (`rich_text` 속성, `createMeetingNotePage()`가 페이지 생성 시 이미 채워온 값,
   `lib/notion.ts:242`)가 이 `noteId`와 정확히 일치하는 페이지를 `notion.dataSources.query()`로
   먼저 검색한다(`filter: { property: appNoteIdKey, rich_text: { equals: noteId } }`).
3. 찾으면 그 `pageId`/`url`을 Neon에 저장하고 반환한다 — **Notion API 호출도, R2에서 전사문을
   다시 내려받는 것도 하지 않는다**(전사문 다운로드를 검색 이후로 옮겨서, 이미 페이지가 있는
   경우 불필요한 R2 다운로드 자체가 일어나지 않게 했다).
4. 못 찾으면 기존과 동일하게 전사문을 내려받아 `createMeetingNotePage()`로 새로 만든다.

"App Note ID" 속성이 사용자의 실제 Notion 데이터베이스에 없는 경우(권장 속성명을 안 쓰는 경우)는
`findExistingPageByNoteId()`가 조용히 `null`을 반환하고 검색 자체를 건너뛴다 — 다른 optional
속성들(`Recorded At`/`Type`/`Duration`/`Status`)과 동일한 기존 방침을 그대로 따른 것이다. 이
경우 중복 생성 위험이 완전히 사라지지는 않는다는 점은 남은 한계로 기록한다.

`LocalDirectProcessingEngine`과 `VercelWorkflowEngine` 둘 다 같은 `publishNoteToNotion()`을
재사용하므로 이 보강은 양쪽 엔진 모두에 적용된다.

**테스트**: `tests/unit/publish-notion-idempotency.test.ts`에 두 케이스를 추가했다 — (a)
`findExistingPageByNoteId`가 `null`을 반환하면 정상적으로 새 페이지를 만드는지, (b) 기존 페이지를
찾으면 `createMeetingNotePage`/`objectStorage.downloadObject`를 호출하지 않고 그 페이지를
재사용하는지. `npm run test` 85/85 통과(기존 84개 + 신규 1개 net 증가 — 기존 1개 테스트를
2개로 분리했다).

### 15.2 개인 Wiki 아키텍처 문서화

`docs/WIKI_ARCHITECTURE.md`를 신설했다. 요약:

- R2(원본 저장소)/Neon(canonical source)/Notion(presentation layer)/개인 Wiki(Claude Code가
  읽는 장기 지식 저장소) 4개 계층의 역할을 분리하고, 데이터가 항상 R2 → Neon → (Notion, Wiki)
  방향으로만 흐른다는 불변식을 명시했다.
- 핵심 파이프라인(`processMeetingWorkflow`)과 미래의 Wiki Export Workflow를 별도 워크플로로
  분리하도록 설계했다 — Wiki 쪽 실패가 `notes.status`(처리 파이프라인 자체의 성공/실패 판정)를
  절대 건드리지 않는다는 원칙을 코드 구조 수준에서 강제하도록 문서화했다(별도 파일, `notesRepo`
  쓰기 함수를 import하지 않음).
  회의별 Markdown 파일은 불변 기록으로 취급하고(같은 파일을 덮어쓰지 않고 새 커밋을 쌓음),
  topics/people/actions 같은 여러 회의를 가로지르는 집계 문서 갱신은 완전히 별도의 synthesis
  작업으로 분리했다.
- `KnowledgeArtifactV1`(직렬화 가능한 중간 표현, `schemaVersion` 포함)과 `knowledge_exports`
  테이블(상태 추적용, `notes` 테이블과 완전히 분리) 스키마를 정의했다. idempotency는
  `noteId`+`contentHash` 비교로 같은 내용은 다시 커밋하지 않는 규칙으로 정했다.
- 최종 저장소로 private Git 저장소를 1순위 후보로 남기되, 실제 Wiki 경로/자격증명 관리 방식이
  확인되기 전까지는 **어떤 Git 연동 코드도 작성하지 않았다** — `knowledge_exports` 테이블
  마이그레이션, Wiki Export Workflow 파일, `KnowledgeArtifactV1` 변환 함수 전부 이번 범위에서
  제외했다(문서 11번에 명시).

### 15.3 실제 Vercel 배포 — 이번 턴에서는 보류

사용자 요청 A(실제 Vercel 배포로 14번의 모든 항목을 재검증)를 시도하기 전에 환경을 점검한 결과,
Vercel CLI가 설치되어 있지 않고 로그인된 세션도 전혀 없었다(`vercel whoami` 실행 불가,
`.vercel/` 디렉터리 없음, `VERCEL_TOKEN` 환경변수 없음). `vercel login`은 브라우저/이메일 인증이
필요한 대화형 절차라 에이전트가 대신 완료할 수 없다 — Access Token 발급(비대화형 경로) 또는
사용자의 직접 로그인 중 하나가 필요하다고 판단해 사용자에게 진행 방식을 물었고, 사용자가 "나머진
이따가 할게"라고 답해 **이번 턴에서는 실제 배포를 진행하지 않기로 했다.**

그 결과 사용자 요청 A의 11개 세부 항목(Vercel 설정 점검, 환경변수 등록 목록 정리, Fluid Compute
확인, 실제 배포 URL E2E, 202 응답 확인, polling, Workflow 실행 내역 확인, R2/Neon/OpenAI/Notion
재검증, 실제 환경 중복 요청 검증, 실제 실패 주입 재시도 검증)는 **전부 다음 작업으로 미뤘다.**
다만 환경변수 등록 목록만은 코드 변경 없이 바로 준비할 수 있어 미리 정리해뒀다 — `.env.local`에
실제로 존재하는 14개 변수(`OPENAI_API_KEY`, `OPENAI_TRANSCRIBE_MODEL`, `OPENAI_SUMMARY_MODEL`,
`NOTION_API_KEY`, `NOTION_DATABASE_ID`, `NOTION_DATA_SOURCE_ID`, `NOTION_VERSION`,
`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`,
`R2_MAX_UPLOAD_BYTES`, `R2_PRESIGNED_URL_EXPIRES_SECONDS`, `DATABASE_URL`,
`DEVICE_ACCESS_TOKEN`)을 그대로 Vercel Production/Preview 환경변수로 등록하면 된다.
`PROCESSING_ENGINE`은 사용자 지침 3번대로 **등록하지 않는다** — 등록하지 않아야 `VERCEL`
환경변수 자동 감지로 `VercelWorkflowEngine`이 선택된다(14.2번).

실제 배포 시 다음 작업에서 진행할 것: Vercel CLI 인증(Access Token 또는 직접 로그인) → 프로젝트
생성/연결(`vercel link`, `backend/`를 루트로 지정) → 위 14개 환경변수 등록 → Fluid Compute
활성화 확인 → `vercel deploy`(Preview) → 14번에서 로컬로 했던 모든 검증(real e2e, 202 응답,
polling, workflow 실행 내역, 중복 요청, 강제 실패 재시도)을 배포된 URL 기준으로 재실행 → 문제
없으면 Production 배포.

## 16. Phase 2 — 모바일 UI 프로토타입 (mock 데이터, 백엔드 연결 없음)

`meeting-notes/mobile/`에 Expo + Expo Router + TypeScript 기반 Android 우선 모바일 앱 "송터뷰
(Songterview)"의 UI/UX 프로토타입을 새로 만들었다. `backend/`는 전혀 건드리지 않았고, 실제 API도
호출하지 않는다 — 전 화면이 mock repository/service로만 동작한다.

### 16.1 패키지 버전 (npm 레지스트리 실측, package-lock.json 고정값 기준)

`npx create-expo-app@latest mobile --template blank-typescript` + `npx expo install expo-router
react-native-safe-area-context react-native-screens expo-linking expo-constants`로 설치했다 —
`expo install`이 SDK 57과 서로 호환되는 조합을 자동으로 골라준다(이 프로젝트의 "정확한 버전 고정"
원칙을 Expo 생태계에서 지키는 방법은 임의로 최신 버전을 박는 것이 아니라 이 공식 리졸버를 쓰는
것이라고 판단했다). `eslint`/`eslint-config-expo`는 `expo lint`가 내부적으로 쓰는 `npm install`이
`expo-router`가 끌어오는 웹 전용 부속 패키지(`vaul`, `@radix-ui/*`)와 peer dependency 충돌을
일으켜 `--legacy-peer-deps`로 직접 설치했다(Android 네이티브 앱 실행에는 영향 없는 웹 전용
의존성 간 충돌이었다).

| 패키지 | 설치된 정확한 버전 |
|---|---|
| expo | 57.0.8 |
| expo-router | 57.0.8 |
| expo-constants | 57.0.7 |
| expo-linking | 57.0.4 |
| expo-status-bar | 57.0.1 |
| react | 19.2.3 |
| react-native | 0.86.0 |
| react-native-safe-area-context | 5.7.0 |
| react-native-screens | 4.26.2 |
| typescript(dev) | 6.0.3 |
| eslint(dev) | 9.39.5 |
| eslint-config-expo(dev) | 57.0.0 |
| @types/react(dev) | 19.2.17 |

Phase 0의 `mobile-lab`(Vercel Blob 검증용, 이미 폐기된 저장소 실험)이 같은 시점에 동일하게 Expo
SDK 57(`expo ~57.0.8`, `react-native 0.86.0`)을 받았던 것과 일치한다 — 이 환경에서 "현재 안정
버전"이 SDK 57이라는 것을 한 번 더 확인했다.

### 16.2 브랜딩

`app.json`에 `name: "송터뷰"`, `slug: "songterview"`, `scheme: "songterview"`,
`android.package: "com.songterview.app"`을 지정했다 — 임시 이름("Meeting Notes", "회의록 앱" 등)을
어디에도 쓰지 않았다. 앱 아이콘/스플래시는 `create-expo-app`이 생성한 기본 Expo 아이콘을 그대로
쓴다(사용자 지침대로 이번 단계에서 실제 브랜드 아이콘 이미지를 만들지 않았다) — `app.json`의
`icon`/`android.adaptiveIcon` 필드 구조는 이미 갖춰져 있으므로, 나중에 `assets/icon.png` 등
이미지 파일만 교체하면 된다.

### 16.3 scaffold 정리

`create-expo-app`이 기본으로 만든 `.git`(중첩 git 저장소), `.claude/settings.json`(Expo 공식
Claude 플러그인 자동 활성화), `CLAUDE.md`/`AGENTS.md`(Expo 문서 참고 안내), `LICENSE`(MIT)는
모두 삭제했다 — 프로젝트 루트가 아직 git 저장소가 아닌 상태에서 하위 폴더에만 별도 git 저장소가
생기면 나중에 실제로 `git init`할 때 혼란을 줄 수 있고, 나머지는 사용자가 요청하지 않은 파일이라
정리했다.

### 16.4 화면 구조 (Expo Router)

```
app/_layout.tsx                루트 Stack (다크모드 대응 배경색 전달)
app/(tabs)/_layout.tsx         하단 탭: 홈 / 회의록 / 설정
app/(tabs)/index.tsx           홈 — 큰 녹음 버튼 + 최근 회의록 2개 미리보기
app/(tabs)/notes.tsx           회의록 목록 — loading/empty/error/offline 쿼리 파라미터로 상태 강제 가능
app/(tabs)/settings.tsx        설정 — API 서버 주소 자리 표시 + 개발자 도구(화면 상태 바로가기)
app/record/type.tsx            녹음 유형 선택(회의/강의/기타)
app/record/active.tsx          녹음 중 → 종료 확인(Alert) → 업로드 확인(같은 화면 내 phase 전환)
app/upload/[noteId].tsx        업로드/처리 상태 — mock 파이프라인 타임라인 + 테스트용 컨트롤
app/notes/[id].tsx             회의록 상세 — 요약/핵심포인트/결정사항/액션아이템/전사문/Wiki 상태
```

### 16.5 mock 상태 제어 방식

- `src/services/{audio-recorder,notes-repository}.ts` — 인터페이스만 정의. `src/mocks/`에 각각의
  mock 구현체가 있고, 실제 연동 시 이 인터페이스를 구현하는 새 클래스로 교체하면 화면 코드는
  손대지 않아도 된다.
- `src/hooks/useMockProcessingRun.ts` — backend의 `processMeetingWorkflow`(완료된 단계는 재시도
  시 건너뜀, `docs/DECISIONS.md` 14.3번)와 같은 정신을 목업으로 재현했다. 시나리오
  (`success`/`error-transcribe`/`error-notion`/`error-network`)에 따라 자동으로 단계를
  진행시키고, 재시도는 실패한 단계부터 이어간다.
- 화면에서 직접 상태를 체험하는 두 가지 경로를 만들었다: (1) `upload/[noteId].tsx`의 "테스트용
  컨트롤" 영역 — 자동 진행을 기다리지 않고 버튼으로 다음 단계로 즉시 넘어갈 수 있다. (2) 설정
  화면의 "개발자 도구" — 회의록 목록의 빈/오류/오프라인 상태, 처리 흐름의 성공/전사 실패/Notion
  실패/오프라인 시나리오로 바로 진입하는 링크를 모아뒀다(스크린샷 확인용).
- 녹음이 끝나 업로드 처리가 "완료"에 도달하면(`upload/[noteId].tsx`의 `handleViewNote`)
  `src/mocks/mock-notes-data.ts`의 `addMockNote()`로 그 노트를 mock 목록에 실제로 추가한다 —
  그래서 방금 녹음한 노트가 회의록 목록/상세 화면에도 나타나는, 끝까지 이어지는 흐름을 확인할 수
  있다.

### 16.6 Wiki 관련 데이터 모델만 준비

`src/types/note.ts`의 `WikiExportStatus`(`not_planned`/`pending`/`exported`/`failed`)를
`NoteDetail`에 독립 필드로 뒀다 — `docs/WIKI_ARCHITECTURE.md` 6번 원칙(Wiki 실패가 회의록 처리
완료 상태에 영향을 주지 않음)을 화면에서도 그대로 지킨다. 상세 화면은 `wikiExportStatus`가
`failed`일 때 "Wiki 반영에는 실패했지만 이 회의록 처리 자체는 정상적으로 완료됐어요"라는 문구를
보여준다 — 이 원칙을 코드 주석뿐 아니라 사용자에게 보이는 문구로도 재확인시킨다. Wiki 발행 기능
자체(실제 Git 커밋 등)는 이번에도 전혀 구현하지 않았다.

### 16.7 보안 원칙 준수

- OpenAI/R2/Neon/Notion 키, `DATABASE_URL` 등은 `mobile/` 어디에도 없다(코드베이스 전체
  grep으로 재확인).
- `src/config/env.ts`가 `EXPO_PUBLIC_API_BASE_URL` 자리만 읽어서 노출한다 — 값은 비어있고,
  설정 화면에 "설정되지 않음"으로 표시한다. `.env.example`에 이 변수 하나만 두고, `EXPO_PUBLIC_`
  접두사가 빌드 시 번들에 그대로 포함되는 공개 값이라는 것과 그래서 비밀값을 여기 두면 안 된다는
  이유를 주석으로 남겼다.
- `DEVICE_ACCESS_TOKEN`은 어떤 파일에도 없다. 실제 연동 단계에서 앱 내 입력 → `expo-secure-store`
  저장으로 구현할 예정이라는 것만 주석/README로 남겼다(CLAUDE.md 10, 11번) — 이번 단계에는
  `expo-secure-store` 패키지 자체를 설치하지 않았다.

### 16.8 검증

- `npm run typecheck`(`tsc --noEmit`), `npm run lint`(`eslint .`) 모두 통과.
- `npx expo export --platform android`로 실제 Android용 프로덕션 번들(Hermes bytecode 포함)이
  에러 없이 만들어지는 것을 확인했다 — 라우트 등록, import 경로, 네이티브 모듈 링크가 전부
  정상이라는 뜻이다.
- `npx expo start`로 개발 서버를 실제로 띄우고, Expo Go가 요청하는 것과 같은 형식으로 매니페스트
  (`/`)와 JS 번들(`/node_modules/expo-router/entry.bundle?...`)을 직접 HTTP로 요청해 둘 다
  200으로 정상 응답하는 것을 확인했다 — 매니페스트에 `name: "송터뷰"`, `slug: "songterview"`가
  정확히 반영된 것도 확인했다. 실제 Android 물리 기기로 Expo Go를 통해 접속해보는 것은 이 환경에
  Android 기기가 연결되어 있지 않아 직접 수행하지 못했다 — `mobile/README.md`에 QR 스캔 절차를
  문서화해 사용자가 직접 확인할 수 있게 했다.

### 16.9 남은 위험 / 다음 단계에서 연결할 지점

- 실제 Android 기기에서의 최종 확인은 사용자가 직접 해야 한다(위 16.8번).
- 녹음은 여전히 mock 타이머다 — 실제 마이크 녹음(`expo-audio` 등)으로 교체하는 작업이 필요하다.
  `src/services/audio-recorder.ts` 인터페이스가 이미 이 교체를 위해 분리되어 있다.
- `src/services/notes-repository.ts`를 구현하는 `ApiNotesRepository`, `upload/[noteId].tsx`의
  실제 `POST /api/process` + 폴링 연동, Device Access Token 입력/SecureStore 저장 UI는 전부
  다음 단계 과제로 남는다(`mobile/README.md`에 목록화).

### 16.10 실제 갤럭시 기기 피드백 반영

사용자가 실제 Android(갤럭시) 기기에서 Expo Go로 확인한 뒤 발견한 문제들을 수정했다.

- **탭 아이콘 깨짐의 원인**: `TabIcon`이 `"\u{1F3E0}"` 같은 이모지 유니코드 코드포인트 이스케이프
  문자열을 `<Text>`로 렌더링했는데, 실제 갤럭시 기기(Hermes)에서 이 escape가 깨진 문자로
  표시됐다. `@expo/vector-icons`(15.1.1, `MaterialIcons`)의 번들 내장 폰트(`MaterialIcons.ttf`,
  `npx expo export` 출력에서 실제로 번들에 포함된 것을 확인)로 교체해 폰트 렌더링에 의존하지
  않는 이모지 문자열 방식 자체를 없앴다. 홈=`home`, 회의록=`description`, 설정=`settings`.
- **홈/설정 화면 제목 중복**: `(tabs)/_layout.tsx`의 `Tabs.Screen options.title`(헤더)과 본문
  안의 큰 제목(`<Text>송터뷰</Text>`, `<Text>설정</Text>`)이 같은 문구를 두 번 보여주고 있었다.
  본문 제목을 제거하고 헤더 타이틀만 남겼다 — 헤더는 `(tabs)/_layout.tsx`가 이미 갖고 있던
  `title: "송터뷰"`/`title: "설정"`을 그대로 쓴다.
- **오른쪽 위 톱니바퀴 버튼**: 코드 전체(`app/`, `src/`)를 grep으로 다시 확인한 결과
  `headerRight`나 별도 설정 버튼 코드가 어디에도 없었다. 실제로 보였던 것은 위 탭 아이콘 깨짐과
  같은 원인(설정 탭의 "⚙"(`\u{2699}`) 문자가 깨져 보인 것)이었을 가능성이 높다 — 탭 아이콘을
  벡터 아이콘으로 교체하면서 함께 해결됐다. 추가로 제거할 코드는 없었다.
- **녹음 버튼 아이콘 의미 오해**: `RecordButton`의 흰색 사각형이 "새 녹음 시작" 버튼(홈 화면)
  안에 있어서 종료 버튼처럼 보였다. `RecordButton`에 `variant: "start" | "stop"`을 추가해
  "start"는 마이크 아이콘(`MaterialIcons name="mic"`), "stop"은 흰 사각형만 쓰도록 분리했다.
  `record/active.tsx`의 "녹음 종료" 버튼도 텍스트 버튼 대신 같은 `RecordButton`의 `variant="stop"`
  으로 바꿔, "누르는 원형 버튼" 자체가 시작/종료 상태에 따라 아이콘만 바뀌는 일관된 패턴이 됐다.
- **인증 관련 문구/보안 원칙**: 설정 화면의 인증 토큰 문구를 "개발 모드 — 실제 배포 시 보안 인증
  연결 예정"으로 바꿨다. DEVICE_ACCESS_TOKEN을 앱에서 입력/저장하는 UI는 이번에도 만들지
  않았다 — 대신 정식 배포 시 Firebase App Check/Play Integrity 같은 서버 검증 방식으로 대체할
  계획이라는 것을 `src/config/env.ts` 주석과 설정 화면 문구로 남겼다(아직 관련 패키지는 설치하지
  않았다 — 계획만 기록).
- **개발자 도구 노출 범위**: 설정 화면의 "개발자 도구" 섹션과 업로드 화면의 "테스트용 컨트롤"
  패널을 모두 `{__DEV__ ? (...) : null}`로 감쌌다 — 정식 빌드(`__DEV__ === false`)에서는
  렌더링되지 않는다.
- **한국어 통일 재점검**: `app/`, `src/` 전체에서 사용자에게 보일 수 있는 문자열을 다시
  grep했다. 실제 UI 텍스트(버튼 라벨, 상태 문구, Alert, 접근성 라벨)는 이미 전부 한국어였고,
  영문으로 남아있던 것은 `accessibilityRole`(`"button"`/`"alert"` 등, 스크린리더용 API 값이지
  화면에 보이는 문구가 아님)과 내부 enum/변수명뿐이었다 — 지침의 예외 조항(API 필드명/enum
  값/변수명은 영문 유지)에 해당해 그대로 뒀다. 설정 화면의 개발자 도구 안내 문구에 남아있던
  영문 상태 이름(loading/success/error/empty/offline)만 "불러오는 중/완료/오류/표시할 내용
  없음/오프라인"으로 바꿨다. Expo Router 기본 404 화면이 영문("This screen doesn't exist")인
  것을 발견해 `app/+not-found.tsx`를 새로 만들어 한국어로 대체했다 — Expo Go 자체의 개발자 메뉴
  (Reload/Go home/Fast Refresh 등)는 앱 코드가 아닌 Expo Go 시스템 UI라 번역 대상에서 제외했다.
- **날짜/시간 로케일**: `src/utils/format.ts`(`Intl.DateTimeFormat`)와
  `app/upload/[noteId].tsx`(`toLocaleDateString`) 둘 다 이미 `"ko-KR"`을 명시하고 있었다(Phase 2
  1단계부터). 이 프로토타입은 시스템 로케일을 따라가는 다국어 전환 없이 항상 한국어만 보여주는
  구조라, 별도의 `expo-localization` 같은 라이브러리 없이도 "한국어 우선" 요구를 만족한다고
  판단해 새로 추가하지 않았다.
- **검증**: `npm run typecheck`/`npm run lint` 통과. `npx expo export --platform android`로
  다시 번들을 만들어 `@expo/vector-icons`의 `MaterialIcons.ttf`가 실제로 번들 자산에 포함되는
  것을 확인했다(이전에는 폰트 자산이 전혀 없었다 — 이모지 문자열 방식이었기 때문). `npx expo
  start`로 개발 서버를 다시 띄워 매니페스트와 JS 번들이 정상 응답하는 것도 재확인했다. **실제
  갤럭시 기기로 Fast Refresh 확인은 사용자가 직접 해야 한다** — 이 환경에는 Android 기기가
  연결되어 있지 않다.

### 16.11 Expo Go → Android Development Build 전환 (EAS 빌드 준비까지만)

16.10번 수정 이후에도 실제 갤럭시에서 Expo Go 앱 실행 1~2초 후 반복 종료가 발생했다. Metro
번들링 로그에는 JS 오류가 없고 "Android Bundled" 완료까지 정상이었다는 점에서, 이는 앱 JS
코드의 문제가 아니라 **Expo Go 자체의 네이티브 크래시**로 판단했다(Expo Go는 여러 앱이 공유하는
범용 컨테이너라, 이 갤럭시 기기/OS 버전과 Expo Go 빌드 사이의 호환성 문제일 가능성이 높다 —
근본 원인은 Expo Go 바이너리 내부라 이 프로젝트 코드로는 진단·수정할 수 없다). 그래서 Expo Go
대신 **이 프로젝트 전용 네이티브 바이너리(Development Build)** 로 전환하기로 했다 — 이러면
Expo Go의 공유 컨테이너 문제와 무관하게 이 앱만의 네이티브 런타임에서 실행된다.

**패키지**: `expo-dev-client 57.0.9`(SDK 57 호환, `npx expo install`로 확인). 다른 SDK 57
패키지들처럼 `~` 레인지로 `package.json`에 남겼다(이 프로젝트의 expo-* 패키지들은 전부 `expo
install`이 쓰는 레인지 표기를 그대로 따르는 것이 기존 관례였다 — `@expo/vector-icons`/`eslint`
처럼 수동으로 강제 설치한 패키지만 예외적으로 정확한 버전을 고정했다). `npx expo install
expo-dev-client`가 웹 전용 부속 패키지(`@radix-ui/*`, `vaul`, expo-router가 끌어옴) 간의 기존
peer dependency 충돌(16.1번에서 이미 겪은 것과 동일한 원인)로 npm install 단계에서 실패해,
`npm install --legacy-peer-deps`로 마무리했다 — Android 네이티브 빌드와는 무관한 웹 전용
의존성 충돌이다.

**app.json**: `android.package`는 이미 `com.songterview.app`으로 설정되어 있어 추가 변경이
필요 없었다(16.2번에서 이미 지정함). `plugins` 배열에 `"expo-dev-client"`를 추가했다 — 원래
`expo install`이 성공했다면 자동으로 추가됐을 항목이라(Expo 공식 문서: config plugin이 포함된
모듈을 `expo install`로 설치하면 정적 app config에 자동으로 반영된다), npm 설치가
`--legacy-peer-deps`로 우회되면서 건너뛴 자동화 단계를 수동으로 맞춰줬다. `npx expo config
--json`으로 최종 설정이 정상적으로 resolve되는 것도 확인했다.

**eas.json 신설** (기존에 없었음). 공식 문서의 기본 템플릿(`eas build:configure`가 생성하는
`development`/`preview`/`production` 3-프로필 구조)을 따르되, `development` 프로필에
사용자가 요청한 `android.buildType: "apk"`를 추가했다 — 기본 템플릿은 `developmentClient:
true`/`distribution: "internal"`만 있고 `buildType`이 없어서 결과물이 AAB로 나올 수 있는데,
지금 목표는 갤럭시에 바로 설치 가능한 APK이므로 명시적으로 지정했다.

```json
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "android": { "buildType": "apk" }
    },
    "preview": { "distribution": "internal" },
    "production": { "autoIncrement": true }
  },
  "submit": { "production": {} }
}
```

**바꾸지 않은 것**: `app/`, `src/` 안의 화면·컴포넌트·mock 코드는 전혀 건드리지 않았다(사용자
지침 5번) — 이번 변경은 순수하게 네이티브 빌드/배포 설정(`package.json`, `app.json`의 plugins
배열, `eas.json`)에 한정된다. 기존 `npm start`(Expo Go/웹 미리보기용) 동작도 그대로다 —
`expo-dev-client`는 Expo Go로 접속했을 때는 아무 영향이 없고, **development build APK로
접속했을 때만** 관련 네이티브 코드가 활성화된다.

**EAS 로그인·빌드는 하지 않았다**(사용자 지침 7번) — `eas-cli`가 이 환경에 설치되어 있지 않고,
`eas login`은 브라우저/계정 인증이 필요해 대신 완료할 수 없다(13.6번/15.3번의 Vercel CLI와
동일한 이유). `npx expo config --json`으로 설정이 정상 resolve되는 것까지만 이 환경에서
확인했다.

**검증**: `npm run typecheck`/`npm run lint`/`npx expo export --platform android` 전부 통과.

**다음 사용자 단계**: `npx eas-cli login`(또는 `npx eas login`) → `npx eas build:configure`
(프로젝트-EAS 연결, `eas.json`은 이미 있으므로 필요 시 확인만) → `npx eas build --profile
development --platform android`로 실제 개발용 APK 빌드 → 빌드 완료 후 안내되는 링크/QR로
갤럭시에 APK 설치 → 설치된 개발 빌드 앱을 열고 `npm start`로 띄운 Metro에 연결(Expo Go 없이
이 앱 자체가 dev client 역할을 한다).

### 16.12 EAS Build "Install dependencies" 단계 실패 수정

사용자가 실제로 `eas build --profile development --platform android`를 실행했더니 "Install
dependencies" 단계에서 실패했다. 원인: `package-lock.json`은 16.11번에서 로컬에서
`npm install --legacy-peer-deps`로 생성했지만, EAS Build 워커는 기본적으로 `npm ci
--include=dev`를 실행한다 — 이때 `--legacy-peer-deps` 플래그가 없으면 npm이 peer dependency
충돌(expo-router가 끌어오는 웹 전용 `vaul`/`@radix-ui/*` 패키지 vs `react-dom`, 16.1/16.11번에
이미 기록된 것과 같은 원인)을 엄격하게 검사해 설치 자체를 거부한다.

**수정**: `mobile/.npmrc`를 새로 만들고 `legacy-peer-deps=true` 한 줄만 넣었다. npm은 `.npmrc`가
프로젝트 루트에 있으면 `npm ci`를 포함한 모든 npm 명령에 이 설정을 자동 적용한다 — 그래서 EAS
워커가 실행하는 `npm ci --include=dev`도 이제 로컬에서 수동으로 플래그를 준 것과 동일하게
동작한다. **명령줄 플래그(`--legacy-peer-deps`)는 그 명령을 실행할 때만 유효하고 EAS Build
워커의 `npm ci` 호출에는 전달되지 않으므로, 재현 가능한 설치를 보장하려면 반드시 `.npmrc`
같은 프로젝트 설정 파일로 남겨야 한다** — 이번 실패의 근본 원인이자 교훈이다.

**로컬 재검증 (EAS와 동일 조건)**:

1. `npm install` — `.npmrc` 추가 후 재실행. `up to date`로 끝나고 `package-lock.json`은
   변경되지 않았다(SHA-256 해시로 전후 대조 확인) — 기존 lockfile이 이미 유효했다는 뜻이다.
2. `node_modules`를 완전히 삭제한 뒤 **EAS Build가 실제로 실행하는 것과 동일한 명령**
   `npm ci --include=dev`를 실행 — 782개 패키지 설치 성공, ERESOLVE 오류 없음.
   `package-lock.json`은 이번에도 변경되지 않았다(`npm ci`는 설계상 lockfile을 절대 수정하지
   않는다 — 불일치가 있으면 그냥 실패한다).

이 결과로 "`package-lock.json`이 실제로 깨졌던 것"이 아니라 "`npm ci`가 `.npmrc` 없이는 lockfile
생성 때 쓴 것과 다른 peer dependency 해석 규칙을 적용해서 실패했던 것"임을 확인했다 — 그래서
lockfile 자체를 다시 만들 필요는 없었고 `.npmrc` 추가만으로 해결됐다.

**검증**: `npm run typecheck`/`npm run lint`/`npx expo export --platform android` 전부
재통과. `app/`, `src/`는 이번에도 전혀 건드리지 않았다(순수 npm 설정 파일 변경).

### 16.13 실제 갤럭시 Development Build로 확인한 UI/UX 개선 일괄 반영

사용자가 EAS Development Build APK를 실제 갤럭시에 설치해 확인한 뒤 발견한 UI/UX 문제들을
한 번에 반영했다. `backend/`는 건드리지 않았고, 실제 API 연결/실제 녹음 기능도 이번에는 추가하지
않았다 — `AudioRecorderHandle`/`NotesRepository` 인터페이스와 화면 이동 구조(라우트 경로)는
그대로 유지한 채 mock UI와 데이터만 다듬었다.

- **녹음 유형 선택 카드**: 선택된 카드에 파란 테두리 + `colors.primarySurface`(신규 테마 토큰,
  옅은 파란 배경) + `MaterialIcons name="check-circle"` 체크 아이콘을 추가했다. 접근성 라벨에
  "선택됨"/"선택 안 됨"을 포함시켰다(`accessibilityState`는 이미 있었음).
- **녹음 길이 공통 포맷터**: `src/utils/format.ts`에 `formatDurationLabel()`을 새로 만들고, 항상
  분 단위로 반올림하던 기존 `formatDurationMinutes()`를 완전히 제거했다("강의 · 0분" 같은 어색한
  표현의 근본 원인이었다). 홈/목록/상세/녹음 완료/처리 화면 5곳 전부 이 함수 하나로 통일했다
  (13번 항목 참고).
- **녹음 완료 화면**: "다시 녹음"을 누르면 `Alert.alert`로 파괴적 동작 확인("다시 녹음할까요?" /
  "현재 녹음은 삭제되고 새 녹음이 시작됩니다.")을 거치도록 바꿨다. 확인 버튼은 `style:
  "destructive"`로 지정했다(Android에서 빨간색으로 강조 표시됨).
- **처리 진행 화면**: 단계별 상태를 대기(회색 원)/진행 중(`ActivityIndicator` + 강조색)/완료
  (`check-circle`, 초록)/실패(`cancel`, 빨강) 4단계로 명확히 구분했다.
  `types/processing.ts`에 단계별 "~완료"/"~실패" 문구 맵을 추가했다(기존에는 "~하는 중" 문구만
  있었다). 화면 제목도 상태에 따라 "회의록 준비 중" → "회의록 준비 완료"/"처리 중 문제가
  발생했어요"로 바뀐다. 이미 완료된 단계는 `completedStages`에 먼저 들어간 뒤 다음 단계로
  넘어가는 기존 훅(`useMockProcessingRun`) 구조 덕분에, 전체 완료 후에는 어떤 단계도 "~하는
  중"으로 남지 않는다(로직 변경 없이 이미 보장되어 있었음 — 렌더링 우선순위만 done을 먼저
  검사하도록 정리).
- **회의록 상세 화면**: "Wiki" 표기를 전부 "위키"로 바꿨다. 방금 녹음을 마친 노트의 안내 문구
  (`buildPlaceholderNote()`, `app/upload/[noteId].tsx`)는 `__DEV__`일 때만 프로토타입임을
  설명하고, 정식 빌드에서는 일반적인 빈 상태 문구("핵심 포인트가 없어요" 등)가 대신 보이도록
  `keyPoints`를 빈 배열로 둔다 — 전사문도 항상 빈 문자열로 두고 화면의 새 "전사문 없음" 상태
  (아래 항목)가 처리하게 했다. "Notion에서 열기" 버튼은 조건부로 숨기지 않고 항상 렌더링하되
  `notionUrl`이 없을 때만 비활성화하도록 바꿨고, `PrimaryButton`에 `icon` prop과 `outline`
  variant(투명 배경 + 강조색 테두리)를 새로 추가해 비활성 버튼처럼 보이지 않게 했다
  (`icon="open-in-new"`). 방금 녹음한 노트의 mock 제목도 `"강의 녹음 (2026. 7. 25.)"` 같은
  기계적인 표현 대신 `pickPlaceholderTitle()`로 "생성형 AI 활용 전략 강의" 같은 자연스러운
  제목 후보 중 하나를 고르도록 바꿨다 — `title` 필드 자체는 원래도 평범한 문자열이라 데이터
  모델 구조 변경은 없었다.
- **전사문 펼침/접힘**: 글자 수 220자를 기준으로 "짧은 전사문"(처음부터 전체 표시, 버튼 없음)과
  "긴 전사문"(4줄만 보여주고 버튼으로 펼침/접힘)을 구분했다. 전사문이 아예 없으면("") 안내
  문구만 보이고 버튼 자체를 숨긴다. 버튼 문구를 펼친 상태에서 "전사문 간략히 보기"로 바꿨다(기존
  "간략히 보기"는 무엇을 간략히 하는지 불분명했다). mock 데이터 중 `note-2`(머신러닝 강의)의
  전사문을 여러 문단으로 크게 늘려(약 950자) 실제로 펼침/접힘이 발생하는 예시를 추가했고,
  `note-3`/`note-4`는 짧은 전사문(100~140자) 예시로 남겨 두 경우를 다 검증할 수 있게 했다. 상태
  변경은 `useState` 토글뿐이라 별도 스크롤 이동 로직이 없고, 확인 결과 펼침/접힘으로 화면이 맨
  위로 튀지 않았다.
- **설정 화면 문구**: "API 서버 주소"→"서버 주소", "인증 토큰"→"앱 인증", "송터뷰
  (Songterview)"→"송터뷰"로 바꿨다. `app.json`의 영문 브랜드명(`slug`, iOS
  `bundleIdentifier` 등)은 그대로 뒀다 — 사용자 화면에만 적용되는 변경이다.
- **아이콘**: 새로 추가한 아이콘은 전부 `@expo/vector-icons`의 `MaterialIcons`
  (`check-circle`, `cancel`, `open-in-new`)만 사용했다 — 16.10번에서 이미 폰트 렌더링 문제를
  겪었던 이모지 유니코드 문자열 방식은 다시 쓰지 않았다.
- **검증**: `npm run typecheck`/`npm run lint`/`npx expo export --platform android` 전부
  통과. `backend/`와 `src/services/*.ts`(인터페이스), 라우트 파일 경로는 전혀 건드리지
  않았다(grep/mtime으로 재확인).

## 17. 모바일 — 실제 Production API 조회 연결 (backend 무수정)

`mobile/`에 실제 백엔드(`GET /api/notes`, `GET /api/notes/:id`, `GET /api/health`) 조회 연결을
추가했다. `backend/`는 이번 작업에서 전혀 수정하지 않았고, 실제 녹음/R2 업로드/`POST
/api/process`/retry는 이번 범위에 포함하지 않았다(사용자 지시).

### 17.1 작업 착수 전 확인한 차이 (사용자에게 먼저 보고하고 진행)

1. **Production 배포 상태가 문서에 반영되지 않음.** `docs/PHASE_STATUS.md`의 기존 기록은 "실제
   Vercel 배포는 이번 턴에 진행하지 않음 — 사용자가 보류를 선택"으로 되어 있었지만, 사용자는 이번
   요청에서 고정 URL(`https://songterview-backend.vercel.app`)과 환경변수 15개 등록, 실제 E2E
   성공, `/api/verify-workflow` 삭제+404 확인까지 완료된 상태라고 설명했다. 로컬 저장소에는 git
   커밋이 하나도 없어(`git log` 확인 결과 "no commits yet") 배포 이력을 코드로 교차 검증할 방법이
   없었다. 코드 레벨에서는 모순되는 근거가 없었으므로(`app/api/verify-workflow` 라우트가 실제로
   존재하지 않음 — 삭제 사실과 일치) 사용자 설명을 그대로 받아들이고, 이 문서와
   `docs/PHASE_STATUS.md`만 최신 상태로 갱신했다.
2. **DEVICE_ACCESS_TOKEN 모바일 저장 방식이 CLAUDE.md와 충돌.** §16.7과
   `mobile/src/config/env.ts`의 기존 주석에 "모바일에 토큰 입력/저장 UI를 만들지 않는다 — 정식
   배포 시 Firebase App Check/Play Integrity로 교체 예정"이라는 이전 결정이 명시적으로 남아있었다.
   이는 CLAUDE.md 10~11번(모바일에 Backend URL과 Device Access Token 저장, SecureStore 사용)과
   직접 충돌하고, 이번 요구사항(Production 선택 시 개발용 인증값 필요)과도 맞지 않았다. 사용자에게
   확인한 결과 **"메모리에만 보관(영구 저장 안 함)"** 방식으로 결정했다 — 아래 17.2번.

### 17.2 개발용 인증값(Device Access Token) — 메모리 전용 저장

`src/state/dev-auth-store.ts`에 데이터 소스(`mode: "mock" | "production"`)와 토큰을 모듈 스코프
변수로만 보관하는 스토어를 만들었다. `useSyncExternalStore`로 구독해 값이 바뀌면 화면이 다시
렌더링된다.

- 파일, `.env`, AsyncStorage, 어떤 설정 파일에도 쓰지 않는다 — 순수 JS 메모리 변수 하나뿐이다.
- 앱을 재시작하거나 Metro/개발 서버가 재연결되면 값이 사라진다(의도된 동작).
- 입력 UI(`app/(tabs)/settings.tsx`)는 `__DEV__`일 때만 렌더링되고, `TextInput`에
  `secureTextEntry`를 줘서 비밀번호처럼 마스킹된다.
- Production 모드인데 토큰이 비어 있으면 설정 화면에 경고 문구를 보여주고, `api-client.ts`의
  `apiGet()`은 `fetch()` 자체를 호출하기 전에 `AUTH_MISSING` 오류를 던진다 — "토큰이 없으면
  요청하지 않는다"는 요구사항을 코드로 강제했다.
- 이 값을 다루는 어떤 파일에도 `console.*` 호출이 없다(직접 grep으로 재확인) — Authorization
  헤더나 토큰 문자열은 어떤 상황에서도 로그로 나가지 않는다.
- **CLAUDE.md/docs 정리**: 개발 조회 검증(이번 단계)은 이 메모리 토큰 방식을 쓰고, 정식 배포
  전에는 이 방식 자체를 버리고 Firebase App Check / Play Integrity 같은 서버 검증 방식으로
  교체한다. CLAUDE.md의 "SecureStore에 저장" 항목은 실제 녹음/업로드가 앱에 들어가는 다음 단계에
  가서, 그때도 여전히 Device Access Token 방식을 쓰기로 확정되면 다시 논의한다(현재는 두 개의
  경로 — 메모리 개발 토큰 vs 정식 App Check/Play Integrity — 가 공존할 수 있다는 전제).

### 17.3 공통 API 클라이언트

`src/services/api-client.ts`:

- `API_BASE_URL`은 `src/config/env.ts`의 `DEFAULT_API_BASE_URL =
  "https://songterview-backend.vercel.app"` 상수를 기본값으로 쓰고,
  `EXPO_PUBLIC_API_BASE_URL`이 있으면 그 값이 우선한다(URL은 비밀값이 아니므로 코드 기본값으로
  둬도 CLAUDE.md와 충돌하지 않는다).
- `apiGet<T>(path, parse)`: 토큰이 없으면 즉시 `ApiClientError("AUTH_MISSING")`을 던지고 fetch를
  호출하지 않는다. `AbortController`로 10초 타임아웃을 건다. 응답 상태 코드를 401/404/5xx/기타로
  분류해 `ApiClientError`(code/status/retryable)로 통일한다. 응답 JSON은 호출부가 넘긴 `parse`
  함수(zod `.parse()`)로 검증하고, 실패하면 `INVALID_RESPONSE`로 던진다.
- `src/services/health-check.ts`: `GET /api/health`는 인증이 필요 없는 유일한 라우트라는 backend
  설계를 그대로 반영해 Authorization 헤더 없이 호출한다. 응답의 `configured.*` 상세는 화면에
  전달하지 않고 `{ ok: true }` / `{ ok: false, reason }` 형태로만 반환한다 — 설정 화면은 "연결됨/
  연결 실패"만 보여준다(요구사항 6번).

### 17.4 노트 응답 검증과 매핑 — 알려진 데이터 한계

`src/services/note-mapping.ts`에 backend `PublicNote`(`backend/lib/note-view.ts`) 응답 형태를
독립적으로 복사한 zod 스키마(`apiPublicNoteSchema`, `apiNotesListResponseSchema`)를 두고, 응답을
그 스키마로 검증한 뒤 기존 모바일 `NoteSummary`/`NoteDetail` 타입으로 매핑한다(CLAUDE.md "외부 API
응답은 Zod로 검증" 반영, mobile이 backend 코드를 직접 import하지 않고 형태만 복사해 독립적으로
관리하는 이 프로젝트의 기존 원칙도 유지).

상태값 매핑(`backend/lib/processing-status.ts`의 `NOTE_STATUSES` → mobile `ProcessingStage`):

| backend `status` | mobile `ProcessingStage` |
|---|---|
| `uploaded`, `queued` | `uploading` (mobile에는 별도 "대기 중" 단계가 없어 업로드 완료 전 상태를 통합) |
| `validating` | `validating` |
| `transcribing` | `transcribing` |
| `summarizing` | `structuring` (mobile 쪽 명칭 — "정리 중") |
| `publishing` | `publishing` |
| `done` | `done` |
| `error` | `error` |

**backend는 수정하지 않는다는 제약 때문에 남는 실제 데이터 한계** (`toPublicNote()`가 이 필드들을
반환하지 않음 — `backend/lib/note-view.ts` 확인):

- `recordedAt`: API가 반환하지 않아 `createdAt`으로 근사한다(녹음 시각이 아니라 레코드 생성
  시각 — 대부분 비슷하지만 정확한 값은 아니다).
- `durationSeconds`: API가 반환하지 않아 `0`으로 채운다. 화면에 "0초"로 표시될 수 있다는 뜻이다.
- `transcript`: API가 전사문 원문을 반환하지 않아 빈 문자열로 채운다. 상세 화면이 원래 빈 문자열을
  "아직 전사문이 없어요"로 자연스럽게 표시하도록 되어 있어 UI가 깨지지는 않지만, 실제로는 전사문이
  있는 완료된 노트도 "없음"으로 보인다.
- `decisions`: backend 구조화 결과에 애초에 이 필드가 없어(설계상 title/summary/keyPoints/
  actionItems/contentType만 생성) 항상 빈 배열이다.
- `wikiExportStatus`: backend에 Wiki 발행 기능 자체가 없어 항상 `"not_planned"`다.

**이 한계를 해소하려면 backend `PublicNote`에 `recordedAt`/`durationSeconds`/전사문(또는 전사문
요약)을 추가하는 별도 작업이 필요하다 — 이번 작업 범위 밖이며, backend를 건드리지 않기로 한
사용자 지시에 따라 의도적으로 남겨뒀다.**

### 17.5 저장소 선택 — Mock 기본, Production은 명시적 전환

- `src/services/api-notes-repository.ts`: 기존 `NotesRepository` 인터페이스를 그대로 구현한다
  (`mockNotesRepository`는 손대지 않았다).
- `src/services/active-notes-repository.ts`: `getActiveNotesRepository()`/
  `useActiveNotesRepository()`가 `dev-auth-store`의 `mode`를 보고 `mockNotesRepository` 또는
  `apiNotesRepository`를 반환한다. 기본값은 항상 `"mock"`.
- 화면(`app/(tabs)/index.tsx`, `app/(tabs)/notes.tsx`, `app/notes/[id].tsx`)은 더 이상
  `mockNotesRepository`를 직접 import하지 않고 `useActiveNotesRepository()`를 쓴다 — 설정
  화면에서 데이터 소스를 바꾸면 다음 조회부터 바로 반영된다.
- `src/services/api-errors.ts`의 `describeRepositoryError()`가 `ApiClientError`를 화면
  문구(title/description/재시도 버튼 노출 여부)로 변환한다. 인증 없음(`AUTH_MISSING`)·인증
  실패(`AUTH_INVALID`)·404는 재시도 버튼을 보여주지 않고(재시도로 해결되지 않는 오류이므로),
  네트워크/서버/타임아웃 오류만 재시도 버튼을 보여준다.

### 17.6 화면별 상태 처리

- 홈(`index.tsx`): 로딩/완료/오류(재시도 가능 여부에 따라 버튼 노출) 상태를 추가하고, 당겨서
  새로고침을 붙였다(`ScreenContainer`에 `refreshing`/`onRefresh` prop을 새로 추가해 내부
  `ScrollView`의 `RefreshControl`로 연결 — 기존 화면 구조는 그대로 두고 선택적 prop만 더했다).
- 목록(`notes.tsx`): 기존 `?empty=1`/`?error=1`/`?offline=1` 개발자 미리보기 쿼리 파라미터
  분기는 그대로 유지하면서, 실제 데이터 경로에 `describeRepositoryError()` 기반 오류 문구와
  `FlatList`의 `refreshControl`(당겨서 새로고침)을 추가했다.
- 상세(`notes/[id].tsx`): `loading`/`loaded`/`not-found`/`error` 네 가지 상태로 분리했다.
  `error` 상태는 기존 `ErrorState` 컴포넌트를 그대로 재사용해 재시도 버튼을 제공한다("상세 조회
  실패 후 재시도" 요구사항).

### 17.7 새로 추가한 의존성

- **zod 4.4.3** (mobile) — CLAUDE.md의 "외부 API 응답은 Zod로 검증" 원칙을 지키기 위해 추가했다.
  backend가 이미 쓰는 버전과 동일하게 고정했다. **순수 JS 패키지라 네이티브 코드가 없고, 새
  Development Build 없이 `npx expo export --platform android`가 그대로 통과하는 것으로 확인했다**
  (사용자가 "새 네이티브 패키지는 설치하지 않음"이라고 지시한 것과 충돌하지 않는다 — 네이티브
  모듈이 필요했다면 먼저 보고했을 것이다).
- 그 외 새 패키지는 없다. `expo-secure-store`/AsyncStorage 등 영구 저장용 네이티브 패키지는
  설치하지 않았다(17.2번 — 메모리 전용 결정에 따라 애초에 필요 없었다).

### 17.8 검증 결과

| 항목 | 결과 |
|---|---|
| `npm run typecheck` | 통과 |
| `npm run lint` | 통과 (한 차례 `react-hooks/set-state-in-effect` 오류 발생 → `notes.tsx`의 `load()` 전체를 기존 패턴대로 `setTimeout(..., 0)`으로 감싸 수정 후 재통과) |
| `npx expo export --platform android` | 성공 (1361 modules, `_expo/static/js/android/entry-*.hbc` 3.5MB) — zod 포함해도 네이티브 모듈 해석 오류 없음 |
| `console.*` 호출로 토큰/헤더 노출 여부 | grep으로 재확인, 없음 |
| `mockNotesRepository` 직접 import 잔존 여부 | `app/` 전체 grep, 없음(전부 `useActiveNotesRepository()` 경유) |

**Fast Refresh만으로 충분** — 새 네이티브 패키지가 없으므로 실 기기의 기존 Development Build를
다시 만들 필요 없이 Fast Refresh로 바로 반영된다.

## 18. 실기기 버그 수정 — Production 목록 조회가 항상 "네트워크 오류"로 표시되던 문제

### 18.1 증상과 근본 원인

실기기에서 Production 모드 + 토큰 입력 후에도 `/api/health`는 "연결됨"이 뜨지만 회의록 탭은
항상 "네트워크 연결을 확인해주세요"만 표시됐다(PC PowerShell에서는 같은 토큰으로 `GET
/api/notes`가 정상 동작한 이력이 있었음).

원인: `dev-auth-store.ts`의 `setDevAccessToken()`과 `api-client.ts`의 토큰 사용 지점 어디에도
trim 처리가 없었다. 실기기에서 클립보드로 붙여넣은 토큰 끝에 공백/개행이 섞여 `Authorization:
Bearer <token>` 헤더 값이 깨지면, React Native의 fetch(Android XHR 기반)는 요청을 서버에 보내기도
전에 reject되며 통상 `TypeError: Network request failed`를 던진다. `apiGet()`의 `catch (err) {
...; throw ApiClientError("NETWORK", ...) }`가 이 reject를 전부 뭉뚱그려 실제 원인(401/스키마
불일치/5xx)과 무관하게 항상 NETWORK로 보고했다. `/api/health`는 이 헤더를 안 쓰므로 영향이 없었고,
JS `catch`로 처리되는 예외라 Metro에는 아무것도 안 찍혔다 — 증상과 정확히 일치.

### 18.2 수정

- `dev-auth-store.ts`: `setDevAccessToken()`에 `sanitizeToken()`(모든 공백 문자 제거, hex 토큰은
  원래 공백을 포함하지 않으므로 안전) 추가 — 저장 시점에 정규화.
- `api-client.ts`: `requireDevToken()`에서 한 번 더 방어적으로 `.trim()`(경계에서 이중 방어).
- `api-errors.ts`: `NETWORK`/`TIMEOUT`을 "서버에 연결할 수 없습니다."로 통일하고,
  `INVALID_RESPONSE`(zod 검증 실패) 케이스를 새로 분기("서버 응답 형식이 예상과 다릅니다.",
  재시도 버튼 없음 — 같은 요청을 반복해도 서버 응답 형태 자체가 안 바뀌면 결과가 같으므로).
  401/5xx/토큰 없음 문구도 사용자가 지정한 정확한 문장으로 맞췄다.
- `settings.tsx`: "서버 연결 확인"을 2단계로 바꿨다 — ① `GET /api/health`(무인증), ② Production
  모드+토큰 존재 시에만 `GET /api/notes?limit=1`까지 호출해 인증과 zod 매핑을 실제로 확인한다.
  결과는 "서버 연결 정상"/"서버 및 인증 연결 정상" 또는 위 고정 오류 문구 중 하나로만 표시하고,
  토큰/Authorization 헤더/응답 원문은 어디에도 출력하지 않는다.

### 18.3 검증

`npm run typecheck`/`npm run lint`/`npx expo export --platform android` 전부 재통과.
`console.*`로 토큰/헤더를 출력하는 코드가 없음을 grep으로 재확인. `backend/`는 건드리지
않았고, 새 네이티브 패키지도 추가하지 않았다 — Fast Refresh만으로 반영된다.

## 19. 개발용 인증값 저장 방식 전환 — 메모리 전용 → expo-secure-store 영구 저장

### 19.1 폐기된 결정

§17.2에서 확정했던 "개발용 인증값은 메모리에만 보관(영구 저장 안 함)" 결정을 **폐기**한다.
매번 앱을 재시작할 때마다 32자리 토큰을 다시 입력해야 하는 불편이 커서, 사용자가 기기에
안전하게 영구 저장하는 방식으로 전환하기로 결정했다. 이 저장은 여전히 **개발용**이고,
정식 출시 인증 방식(Firebase App Check / Play Integrity로 교체 예정)과는 다르다 — 이 원칙
자체는 바뀌지 않았다.

### 19.2 새로 설치한 패키지

`expo-secure-store@~57.0.1`(`npx expo install expo-secure-store`로 Expo SDK 57과 호환되는
버전을 자동 선택). 설치 시 Expo CLI가 `app.json`의 `plugins` 배열에 `expo-secure-store`를
**자동으로 추가**했다(config plugin). `requireAuthentication`을 쓰지 않는 기본 설정이라
iOS `NSFaceIDUsageDescription` 같은 추가 Info.plist 설정은 필요 없었다.

**이 패키지는 네이티브 코드를 포함한다 — zod(순수 JS)와 달리 새 EAS Development Build가
필요하다.** 기존 실기기에 설치된 Development Build 바이너리에는 이 네이티브 모듈이
링크되어 있지 않으므로, Fast Refresh만으로는 반영되지 않는다. 사용자가 아래 빌드를 새로
만들어 재설치해야 한다.

```bash
cd mobile
npx eas build --profile development --platform android
```

### 19.3 SecureStore 키와 저장 값

- `songterview.devAccessToken` — Device Access Token 원문(공백 제거 후).
- `songterview.dataSource` — `"mock"` 또는 `"production"`만 허용(그 외 값이 읽히면 `"mock"`으로
  안전하게 되돌린다).
- 둘 다 `{ requireAuthentication: false }` 옵션으로 저장/조회한다(앱을 열 때마다 생체 인증을
  요구하지 않기 위함 — 사용자 지시).
- 서버 주소(`API_BASE_URL`)는 비밀값이 아니므로 기존처럼 코드 상수를 그대로 쓴다(SecureStore에
  넣지 않음).

### 19.4 `dev-auth-store.ts` — 동기 메모리 스토어 → 비동기 hydration 스토어

`mobile/src/state/dev-auth-store.ts`를 다시 작성했다. 상태에 `hydrated: boolean`과
`persistError: string | null`을 추가했다.

- `hydrateDevAuthState()`: `SecureStore.getItemAsync()`로 두 키를 병렬로 읽어 상태를 채우고
  `hydrated: true`로 바꾼다. 실패해도 예외를 던지지 않고 `hydrated: true` + `persistError`
  문구만 남긴다("저장 실패/복원 실패로 앱이 죽지 않는다"). 중복 호출 방지 플래그가 있어 여러
  곳에서 불러도 실제 SecureStore 접근은 한 번만 일어난다.
- `mobile/app/_layout.tsx`가 모듈 최상단에서 `void hydrateDevAuthState();`를 호출해 앱이
  시작되자마자(첫 화면이 마운트되기도 전에) 복원을 시작한다.
- `setDevAccessToken(token)`: 공백을 제거한 뒤 **먼저 메모리 상태를 낙관적으로 갱신**하고
  (즉시 화면에 반영), SecureStore 쓰기(빈 문자열이면 `deleteItemAsync`, 값이 있으면
  `setItemAsync`)는 백그라운드로 진행한다. 쓰기가 실패해도 이번 세션에서는 방금 입력한 값을
  계속 쓸 수 있고, `persistError`에 실패 사실만 남긴다.
- `clearDevAccessToken()`은 `setDevAccessToken("")`의 별칭 — 설정 화면의 "삭제" 버튼 전용
  이름을 위해 분리했다.
- `setDataSourceMode(mode)`도 동일한 낙관적 갱신 + 백그라운드 저장 패턴을 따른다.
- 토큰/Authorization 헤더/SecureStore 원문을 출력하는 `console.*` 호출은 이 파일 어디에도
  없다(grep 재확인).

### 19.5 API 클라이언트 — hydration 게이트

`api-client.ts`의 `requireDevToken()`이 토큰 유무를 확인하기 전에 `hydrated` 여부부터
확인하도록 바꿨다. hydration이 끝나지 않았으면 새 오류 코드 `TOKEN_NOT_READY`를 던지고(토큰이
없다는 뜻의 `AUTH_MISSING`과는 다른, "아직 판단할 수 없다"는 뜻), fetch를 시도하지 않는다.
`api-errors.ts`에 대응하는 문구("잠시만 기다려주세요 / 저장된 설정을 불러오는 중이에요.")를
추가했다 — 화면들이 `hydrated`를 먼저 확인하고 나서 조회를 시작하도록 만들어뒀기 때문에
실제로 사용자에게 보일 일은 거의 없지만, 방어적으로 남겨뒀다.

이 작업에서 §18.2의 요구사항 4번 문구(401/네트워크·타임아웃/스키마 검증 실패/5xx/토큰 없음)는
그대로 유지했다.

### 19.6 화면 — hydration 게이트 + 저장된 값 비표시

- `app/(tabs)/index.tsx`, `app/(tabs)/notes.tsx`, `app/notes/[id].tsx`: `useDevAuthState()`의
  `hydrated`를 각 화면의 `load()` 콜백 의존성에 추가하고, `!hydrated`면 조회 자체를 건너뛴다
  (초기 상태가 이미 `loading`이므로 별도 UI 분기 없이 자연스럽게 "불러오는 중"으로 보인다).
  `hydrated`가 나중에 `true`로 바뀌면 콜백 identity가 바뀌어 `useFocusEffect`/`useEffect`가
  다시 실행되어 자동으로 조회가 시작된다 — 앱을 재실행했을 때 저장된 Production 설정이 있으면
  별도 조작 없이 바로 실제 데이터를 불러오는 것이 이 메커니즘 덕분이다(요구사항 6번).
- `app/(tabs)/settings.tsx`: 데이터 소스 섹션 전체를 `hydrated`가 될 때까지
  `ActivityIndicator` + "저장된 설정을 불러오는 중…"으로 대체한다.
- **저장된 토큰 값은 다시 보여주지 않는다.** `TokenSection` 컴포넌트가 `hasToken`에 따라 두
  모드로 렌더링한다 — 이미 저장된 값이 있으면 "인증값 저장됨" 텍스트 + "변경"/"삭제" 버튼만
  보여주고, "변경"을 눌러야 새 입력 필드(`secureTextEntry`, 항상 빈 문자열에서 시작)가
  열린다. "저장" 버튼을 눌러야 `setDevAccessToken()`이 호출된다(기존처럼 매 키 입력마다
  저장하지 않음 — SecureStore 비동기 쓰기가 겹치는 경쟁 상태를 피하기 위함).
- 저장/복원 실패(`persistError`)는 화면에 짧은 문구로만 보여주고 토큰 값은 포함하지 않는다.

### 19.7 검증

| 항목 | 결과 |
|---|---|
| `npx expo install expo-secure-store` | 성공, `expo-secure-store@~57.0.1` 설치, `app.json` plugins에 자동 추가 확인 |
| `npm run typecheck` | 통과 |
| `npm run lint` | 통과 |
| `npx expo export --platform android` | 성공(JS 번들 레벨 검증 — 네이티브 모듈 실제 동작은 새 Development Build에서만 확인 가능) |
| `console.*`로 토큰/헤더/SecureStore 값 노출 여부 | grep 재확인, 없음 |

**새 EAS Development Build 필요.** `expo-secure-store`는 네이티브 모듈이라 기존 실기기의
Development Build 바이너리에는 포함되어 있지 않다. `npx eas build --profile development
--platform android`로 새 APK를 만들어 재설치해야 SecureStore 저장/복원이 실제로 동작한다
(그 전까지는 JS 레벨 오류 없이 번들되더라도, 실행 시점에 네이티브 모듈을 찾지 못해 예외가
날 수 있다). Fast Refresh만으로는 반영되지 않는다.

## 20. 모바일 — 실제 녹음·업로드·처리 흐름 연결 (backend 무수정)

`mobile/`에 실제 마이크 녹음 → R2 업로드 → `POST /api/process` → 상태 폴링 → 완료 후 실제 상세
이동까지 전체 흐름을 연결했다. `backend/`는 전혀 수정하지 않았다. 장시간 녹음 분할 전사, 화자
분리, 녹음 재생 UI, Firebase App Check/Play Integrity, 앱스토어 배포, private Git Wiki export는
이번 범위에 포함하지 않았다(사용자가 명시적으로 제외).

### 20.1 새로 설치한 네이티브 패키지

| 패키지 | 버전 | 용도 |
|---|---|---|
| `expo-audio` | `~57.0.3` | 실제 마이크 녹음(`AudioRecorder`), 마이크 권한 |
| `expo-crypto` | `~57.0.1` | `randomUUID()` — noteId 생성 |
| `expo-file-system` | `~57.0.1` | 녹음 파일 존재/크기 확인, 바이너리 업로드(`File.upload()`) |

`npx expo install`로 SDK 57 호환 버전을 자동 선택했다. `expo-audio` 설치 시 `app.json`
`plugins`에 `expo-audio`가 자동 추가됐고, 사용자가 지정한 옵션(마이크 권한 문구,
`recordAudioAndroid: true`, `enableBackgroundRecording: true`)을 직접 채워 넣었다:

```json
["expo-audio", {
  "microphonePermission": "송터뷰가 회의와 강의를 녹음할 수 있도록 마이크 사용을 허용해주세요.",
  "recordAudioAndroid": true,
  "enableBackgroundRecording": true
}]
```

`node_modules/expo-audio/plugin/src/withAudio.ts`를 직접 읽어 확인했다 —
`enableBackgroundRecording: true`면 Android 매니페스트에 `POST_NOTIFICATIONS`,
`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE` 권한과
`expo.modules.audio.service.AudioRecordingService`(foreground service, 알림 표시)를 자동으로
등록한다 — "백그라운드 녹음은 foreground service 알림이 나타나는 정상 동작"이라는 요구사항을
플러그인이 그대로 구현해준다. 이 세 패키지 외에 새 네이티브 패키지는 추가하지 않았다.

### 20.2 실제 AudioRecorder 구현 — RecordingOptions는 SDK 타입 정의를 직접 확인해서 채움

`node_modules/expo-audio/build/Audio.types.d.ts`, `RecordingConstants.d.ts`,
`AudioModule.types.d.ts`를 직접 읽어 실제 지원 필드만 썼다(추측/억지 값 금지 — 요구사항).

- `mobile/src/services/audio-recorder.ts`(인터페이스): 기존 `AudioRecorderHandle`을 최소
  확장했다 — `AudioRecorderStatus`에 `"error"` 추가, `getLastError(): string | null` 메서드
  추가(녹음 중 오류를 화면에 전달하기 위함).
- `mobile/src/services/real-audio-recorder.ts`(신규): `AudioModule.AudioRecorder` 클래스를
  직접 생성(`useAudioRecorder` 훅이 아니라 클래스 API — 기존 이 코드베이스의 "인터페이스 +
  팩토리" 패턴과 맞추기 위해). `MEETING_RECORDING_OPTIONS`는 PROJECT_SPEC 5.1의 목표(mono,
  16kHz, 32kbps AAC, `.m4a`, Android `outputFormat: 'mpeg4'`/`audioEncoder: 'aac'`)를 그대로
  따랐다. `directory: 'document'`로 지정해 처리 완료 전까지 시스템이 임의로 지울 수 있는
  cache가 아니라 안전한 위치에 저장한다(요구사항 4번).
  - `AudioModule.AudioRecorder` 생성자 패턴은 `expo-audio` 자체 소스
    (`build/ExpoAudio.js` 228행, `useAudioRecorder` 훅 내부)와 동일하다 — ESLint
    `import/namespace` 규칙이 이를 오탐해서 해당 줄만 `eslint-disable-next-line`으로
    처리했다(타입체크는 통과).
  - 일시정지 중에는 tick 타이머를 멈춰 경과 시간이 늘지 않는다. `start()`/`stop()` 모두
    진행 중 재호출을 무시하는 가드가 있다(중복 start/stop 방지).
- `mobile/src/services/audio-permissions.ts`(신규): `getRecordingPermissionsAsync()` /
  `requestRecordingPermissionsAsync()`를 `"granted" | "denied" | "undetermined"` 3가지로
  단순화했다.
- `mobile/src/hooks/useAudioRecorder.ts`: `dev-auth-store`의 `mode`가 `"production"`이면
  `realAudioRecorderFactory`, `"mock"`이면 기존 `mockAudioRecorderFactory`를 쓴다(요구사항
  10번) — 화면 마운트 시점의 mode로 한 번만 레코더를 만든다(녹음 도중 데이터 소스를 바꾸는
  시나리오는 다루지 않는다).

### 20.3 noteId 생성

`mobile/src/services/note-id.ts`: `expo-crypto`의 `randomUUID()`만 쓴다(`Math.random` 기반
UUID 구현 금지 — 요구사항 3번). `record/active.tsx`가 녹음을 실제로 시작하기 직전(마이크 권한
확인 후)에 noteId와 녹음 시작 시각(`recordedAt`, ISO 문자열)을 함께 생성해 이후 업로드/처리
요청 전체에서 재사용한다.

### 20.4 로컬 파일 관리 — 삭제 시점을 "처리 시작 성공 후"로 못 박음

`mobile/src/services/recording-file.ts`(신규): `expo-file-system`의 새 `File` 클래스로 존재
여부(`file.exists`)와 크기(`file.size`)를 확인하고, 삭제는 예외를 삼켜 실패해도 앱이 죽지
않게 했다(요구사항 4번 "앱 캐시 정리 실패로 앱이 죽지 않도록").

**삭제 시점**: `useRealProcessingRun.ts`의 `runUploadAndProcess()`가 `POST /api/process`
요청이 **예외 없이 응답을 반환한 직후**에만 `deleteRecordingFile()`을 호출한다 — 업로드(PUT)
자체가 실패하면 파일을 그대로 남겨 재시도할 수 있고, `presign`/PUT 단계에서 실패해도 마찬가지다.
오디오가 이미 R2에 있고 서버가 note를 만든 뒤에는(처리 결과가 done/error/진행 중 무엇이든)
로컬 사본이 더 필요 없으므로 이 시점에 지운다.

### 20.5 업로드 파일 크기 제한 — 24 MiB (R2_MAX_UPLOAD_BYTES와 다른 개념)

`mobile/src/config/limits.ts`: `MAX_RECORDING_UPLOAD_BYTES = 24 * 1024 * 1024`. backend가
whisper-1 전사 모델을 쓰는 한(25MiB 업로드 한도) 안전 마진을 두고 모바일에서 먼저 24MiB로
제한한다. **`backend/.env.local`의 `R2_MAX_UPLOAD_BYTES`(현재 200MiB, R2 저장소 자체의 업로드
상한)와는 다른 값이며 절대 같은 곳에서 재사용하지 않는다** — 주석에도 명시했다. 초과 시
`useRealProcessingRun`이 presign 요청을 아예 시도하지 않고 즉시 "현재는 긴 녹음 파일을 처리할
수 없습니다. 녹음을 나누어 진행해주세요."로 안내한다. 장시간 녹음 분할 전사는 이번 작업에서
구현하지 않았다(요구사항 12번 — 후속 과제, `docs/PHASE_STATUS.md` 참고).

### 20.6 실제 업로드 — presigned PUT, base64/multipart 금지

`mobile/src/services/upload-service.ts`(신규):

1. `POST /api/uploads/presign`(`apiPost` 사용, `backend/app/api/uploads/presign/route.ts`의
   실제 요청/응답 스키마를 확인해 `{noteId, fileName: \`${noteId}.m4a\`, contentType:
   "audio/mp4", sizeBytes}` → `{noteId, audioPathname, uploadUrl, expiresIn}`로 그대로
   맞췄다).
2. `expo-file-system`의 새 `File` 클래스 `file.upload(uploadUrl, { httpMethod: "PUT",
   uploadType: UploadType.BINARY_CONTENT, mimeType: "audio/mp4", headers: {"Content-Type":
   "audio/mp4"} })`로 파일 URI를 바이너리 그대로 스트리밍 업로드한다 — **base64 변환이나
   multipart/form-data는 쓰지 않는다**(요구사항 6번). `UploadType.BINARY_CONTENT`가 SDK
   기본값이지만 명시적으로 지정해 의도를 분명히 했다.
3. `result.status`가 2xx가 아니면 명확한 오류(`RecordingFlowError`, stage: "upload")로
   변환한다.

presigned URL·Authorization 헤더·토큰은 이 파일 어디에도 로그로 남기지 않는다(`console.*`
호출 자체가 없음 — grep 재확인, 요구사항 6번).

### 20.7 처리 시작 API — 200(PublicNote)과 202(accepted) 응답을 하나로 통일

`mobile/src/services/pipeline-schemas.ts`(신규)의 `parseProcessResponse()`가
`backend/lib/note-view.ts`의 `toProcessResult()`가 반환하는 두 형태를 판별한다 —
`status: "running"`은 backend의 `note_status` enum 8종 어디에도 없는 값이라 두 형태를
확실하게 구분할 수 있다(§18.4의 zod discriminated 판별과 같은 원리).

`mobile/src/services/process-service.ts`(신규): `startProcessing()`이
`POST /api/process`를, `retryProcessing()`이 `POST /api/notes/:id/retry`
(`backend/app/api/notes/[id]/retry/route.ts` 확인 — body 없이 URL param만, 응답 형태는
`/api/process`와 동일)를 호출한다. `recordedAt`은 녹음 시작 시각 ISO 문자열, `durationSeconds`는
`Math.max(1, Math.round(...))`로 항상 양의 정수를 보장해 backend의 `z.number().int().positive()`
검증과 어긋나지 않게 했다.

### 20.8 처리 상태 폴링 — 2초 간격, 백그라운드 중단, 10분 타임아웃

`mobile/src/hooks/useProcessingPoll.ts`(신규):

- `GET /api/notes/:id`를 2초 간격으로 폴링한다. `AppState`를 구독해 앱이 백그라운드면 조회를
  건너뛰고, 다시 활성화되면 즉시 1회 조회한다(PROJECT_SPEC 16장 원칙 그대로 재사용).
- 순수 정책 함수(`mobile/src/services/poll-policy.ts`, 신규)로 "10분 초과"·"연속 5회 실패 시
  포기"를 분리했다 — 일시적인 실패 한두 번으로는 전체 흐름을 포기하지 않는다.
- `noteId`가 유지되는 한 `useEffect`의 유일한 의존성이 `noteId`라 폴링 루프가 하나만 존재한다
  (중복 폴링 방지).
- unmount 시 예약된 타이머와 `AbortController`(진행 중인 요청 자체)를 모두 정리한다 — 이를
  위해 `api-client.ts`의 `apiGet`/`apiPost`에 외부 `AbortSignal`을 받는 경로를 추가했다(내부
  타임아웃용 컨트롤러와 별개로, 외부 signal이 abort되면 내부 컨트롤러도 abort하도록 연결).
- backend 공개 API가 `completedStages`를 반환하지 않으므로, 화면에 보여줄 "지나온 단계"는
  `status`의 고정 진행 순서(`PROCESSING_STAGE_ORDER`)에서 "현재 status 이전 단계들"만
  파생시킨다 — **반환되지 않는 값을 임의로 완료 처리하지 않는다**(요구사항 8번을 코드로
  강제).
- `poll` 함수는 `useCallback`이 아니라 `useEffect` 내부의 지역 함수로 정의했다 — 컴포넌트
  스코프의 `useCallback`으로 재귀 함수를 뽑으면 React Compiler의
  `react-hooks/immutability` 규칙(자기 참조 시점의 클로저 안정성)과 충돌해 lint가 실패했다.

### 20.9 오케스트레이션 훅 — 실패 지점에 따라 다르게 재시도

`mobile/src/services/recording-flow-error.ts`(신규): `RecordingFlowStage`(permission/
recording/file/presign/upload/process/polling)별 `RecordingFlowError`. `wrapApiError()`가
`ApiClientError`의 code를 요구사항 4번이 지정한 정확한 문구로 변환한다(401/네트워크·타임아웃/
스키마 검증 실패/5xx/토큰 없음 — §18에서 이미 확정한 문구를 그대로 재사용).

`mobile/src/hooks/useRealProcessingRun.ts`(신규, `useMockProcessingRun`과 동일한
`{state, retry}` 형태 반환): 파일 확인 → 업로드 → 처리 시작 → 폴링을 순서대로 실행한다.
`retry()`는 아직 서버에 노트가 없으면(업로드/처리 시작 자체가 실패) 처음부터 다시 실행하고,
이미 노트가 있으면(폴링 중 note-error/timeout) 오디오를 재업로드하지 않고
`POST /api/notes/:id/retry`만 호출한다.

**ApiClientError 분리**: `mobile/src/services/api-client-error.ts`(신규)로 `ApiClientError`
클래스를 `api-client.ts`에서 분리했다 — `api-client.ts`는 `dev-auth-store.ts`(→
`expo-secure-store`)를 import하므로, 순수 Node 테스트 환경(vitest)에서 `api-errors.ts`/
`recording-flow-error.ts`를 그대로 로드하려면 이 네이티브 의존성을 끊어야 했다.

### 20.10 화면 연결

- `app/record/type.tsx`: Production 선택 + hydration 미완료면 로딩, 토큰 없으면 "녹음을
  시작하기 전에" 설정 화면으로 안내한다(요구사항 10번 — 실제로 녹음을 시작하기 전에 막는다).
- `app/record/active.tsx`: Production 모드에서만 `ensureMicrophonePermission()`을 호출하고
  거부되면 전용 화면(재시도 없이 "뒤로 가기"만 제공 — 시스템 설정에서 권한을 바꿔야 하므로).
  녹음 시작 자체가 실패하면(`RealAudioRecorder.start()` 예외) 별도 오류 화면에 재시도 버튼을
  보여준다. "녹음 종료" 버튼과 "업로드 시작" 버튼 모두 처리 중 재탭을 막는 로컬 플래그가 있다
  (`RecordButton`에 `disabled` prop을 추가했다 — 기존 컴포넌트의 최소 확장).
- `app/upload/[noteId].tsx`: **두 훅(`useRealProcessingRun`/`useMockProcessingRun`)을 한
  컴포넌트에서 동시에 호출하지 않는다** — 그러면 Mock 모드에서도 실제 업로드 훅의 `useEffect`가
  실행돼 실제 API를 호출해버린다. 대신 최상위 컴포넌트가 `mode`로 완전히 다른 하위 컴포넌트
  (`RealUploadStatusView`/`MockUploadStatusView`)를 렌더링하도록 분기했다 — 선택되지 않은
  쪽은 마운트조차 되지 않으므로 그 안의 훅도 실행되지 않는다. 타임라인 렌더링(단계별 아이콘/
  라벨/설명)은 `ProcessingTimelineView`라는 순수 표시 컴포넌트로 뽑아 두 분기가 그대로
  공유한다 — "기존 화면 디자인과 흐름 유지" 요구사항을 코드 재사용으로 만족시켰다. 완료 시
  Production은 실제 noteId로, Mock은 기존처럼 `addMockNote()` 삽입 후 상세로 이동한다.

### 20.11 검증

| 항목 | 결과 |
|---|---|
| `npm run typecheck` | 통과 |
| `npm run lint` | 통과(React Compiler 규칙 위반 여러 건을 이 코드베이스의 기존 관용구(`setTimeout(...,0)`, effect 내부 지역 함수)로 수정 후 재통과) |
| `npm run test`(신규, vitest) | **53/53 통과** — 파일 크기 제한, `parseProcessResponse`(200/202 판별), 상태 매핑(backend 8종 status → mobile 6종 stage), 폴링 타임아웃/연속실패 판정, 오류 문구 매핑(요구사항 4번 고정 문구) |
| `npx expo export --platform android` | 성공(3.6MB 번들, JS 레벨 검증 — 네이티브 모듈 3종의 실제 동작은 새 Development Build에서만 확인 가능) |
| `console.*`로 토큰/헤더/presigned URL 노출 여부 | grep 재확인, 없음 |

### 20.12 단위 테스트 인프라 — vitest 신규 설치(devDependency, 네이티브 아님)

`mobile`에 테스트 러너가 전혀 없었다(package.json에 `test` 스크립트/테스트 프레임워크 없음).
"가능하면 실제 API를 호출하지 않는 단위 테스트도 추가"라는 요구사항에 따라 `vitest`를
devDependency로 새로 설치했다 — 순수 JS 개발 도구라 "새 네이티브 패키지 금지" 지시와는
무관하다. `vitest.config.ts`가 `src/**/*.test.ts`만 대상으로 삼아 RN 컴포넌트/화면은 건드리지
않는다. RN/expo 네이티브 의존성이 있는 파일(예: 원래의 `api-client.ts`)을 테스트에서 안전하게
쓰기 위해 §20.9에서 설명한 `ApiClientError` 분리, §20.8에서 설명한 `poll-policy.ts` 분리를
함께 진행했다.

### 20.13 새 EAS Development Build 필요

`expo-audio`/`expo-file-system`/`expo-crypto` 모두 네이티브 모듈이다(`expo-crypto`는 대부분
JS 폴백이 있지만 `expo-audio`/`expo-file-system`은 완전히 네이티브 코드에 의존). 기존 실기기의
Development Build 바이너리에는 이 모듈들이 링크되어 있지 않으므로, Fast Refresh만으로는
반영되지 않는다.

```bash
cd mobile
npx eas build --profile development --platform android
```

새 APK를 설치한 뒤에도, 마이크 권한 다이얼로그 문구·백그라운드 녹음 시 알림 표시·24MiB 초과
파일 처리 등은 실제 갤럭시 기기에서 눈으로 확인이 필요하다(이번 세션에는 연결된 실기기가
없어 코드/타입 레벨 검증과 `expo export`까지만 진행했다).

## 21. 새 Development Build 착수 전 최종 감사 + OpenAI 요약 모델 변경

새 EAS Development Build를 만들기 전에 사용자가 요청한 최종 감사(녹음 확장자, 24MiB 처리)와
OpenAI 요약 모델 교체를 진행했다. 기존에 완료된 모바일 녹음·업로드 코드는 재작성하지 않았고,
장시간 자동 분할도 이번에 구현하지 않았다(사용자가 명시적으로 제외).

### 21.1 녹음 파일 확장자 감사 — 실제 코드는 이미 `.m4a`, 완료 보고 쪽 표기 문제였음

완료 보고에 `.m4`로 보이는 부분이 있다는 지적에 따라 실제 코드를 다시 읽어 확인했다:

| 위치 | 확인 결과 |
|---|---|
| `mobile/src/services/real-audio-recorder.ts` | `MEETING_RECORDING_OPTIONS.extension: ".m4a"` |
| `mobile/src/services/upload-service.ts` | presign 요청 `fileName: \`${noteId}.m4a\`` |
| presign `contentType` | `"audio/mp4"` (`AUDIO_CONTENT_TYPE` 상수) |
| Android 녹음 옵션 | `outputFormat: "mpeg4"`, `audioEncoder: "aac"` |
| `mobile/src/services/recording-file.ts` | 확장자를 다루지 않음(존재/크기만 확인) — 해당 없음 |
| `docs/DECISIONS.md`, `docs/PHASE_STATUS.md`, `CLAUDE.md` | grep으로 재확인 — 잘못된 `.m4` 표기 없음 |

**결론: 코드는 처음부터 `.m4a`로 정확했다. 코드 수정은 하지 않았다** — 이전 세션의 완료 보고
텍스트(대화 응답)에서만 표기가 어긋났던 것으로 보인다. 최종 기준(확장자 `.m4a`/MIME
`audio/mp4`/AAC/mono/16kHz/32kbps) 전부 일치를 재확인했다.

### 21.2 24MiB 처리 감사 — 전부 코드 기준으로 확인, 변경 없음

| 확인 항목 | 결과 |
|---|---|
| 정확한 제한값이 `24 * 1024 * 1024`바이트인지 | `mobile/src/config/limits.ts`의 `MAX_RECORDING_UPLOAD_BYTES` — 정확히 일치 |
| 초과 파일이 R2 업로드 전에 차단되는지 | `useRealProcessingRun.ts`가 `uploadRecording()`(= presign 요청, R2 업로드의 첫 단계)을 호출하기 **전에** `exceedsUploadSizeLimit()`을 검사 — 초과 시 presign 자체를 시도하지 않음 |
| 초과 안내 문구가 올바른지 | "현재는 긴 녹음 파일을 처리할 수 없습니다. 녹음을 나누어 진행해주세요." — 사용자가 지정한 문구와 정확히 일치 |
| 녹음 자체가 24MiB에서 자동 중단되는지 | 아니다 — `MEETING_RECORDING_OPTIONS`에 Android `maxFileSize`를 설정하지 않았다(`RecordingOptionsAndroid.maxFileSize`는 옵션 필드이며 미설정 시 자동 중단 없음). 녹음은 사용자가 직접 종료할 때까지 계속된다 |
| 장시간 자동 분할이 mobile에 미구현인지 | `mobile/src` 전체를 `chunk|split|segment|merge|maxFileSize`로 grep — 매치 없음 |
| backend에 chunk/split/merge 코드가 없는지 | `backend` 전체를 grep한 결과 `backend/lib/notion.ts`의 `chunkText()`만 매치됐는데, 이는 **Notion rich text 2000자 제한 때문에 이미 완성된 전사문 텍스트를 문단 블록으로 나누는 것**(`TRANSCRIPT_CHUNK_SIZE = 1800`, PROJECT_SPEC 9.3)이지 오디오 분할 전사와는 무관한 별개 개념이다. `ffmpeg`/`TranscriptSegment`/오디오 분할 관련 코드는 backend에 전혀 없음을 재확인했다 |

**결론: 감사 항목 전부 문서(§20.5)의 기존 서술과 일치했다. 코드 변경은 하지 않았다.** 이번
요청에 따라 장시간 자동 분할은 여전히 구현하지 않은 채로 둔다 — 향후 방향은 "R2 원본 기준
backend가 분할 → 조각별 전사 → 시간순 병합"이며(PROJECT_SPEC 7장), 모바일이 아니라 backend
쪽 작업이 될 예정이다(설계만, 코드 없음).

### 21.3 OpenAI 요약 모델 변경 — `gpt-5-mini` → `gpt-5.4-mini`

`OPENAI_SUMMARY_MODEL`을 `gpt-5.4-mini`로 변경했다. 값 자체는 로그/문서 어디에도 원문으로
찍지 않고, 변경 전후 모두 `grep -c`로 존재 여부(0/1)만 확인하는 방식으로 다뤘다.

- `backend/.env.local`: `sed`로 해당 줄만 치환(파일을 통째로 읽어 값을 노출시키지 않음).
- Vercel Production: `vercel env rm OPENAI_SUMMARY_MODEL production --yes` 후
  `printf '<모델명>' | vercel env add OPENAI_SUMMARY_MODEL production`으로 stdin을 통해
  값을 전달해 터미널 출력에 값이 찍히지 않게 했다. `vercel env ls production`으로 변수
  이름·암호화 여부·갱신 시각만 확인했다(값은 이 명령으로도 보이지 않는다).
- `backend/.env.local.example`: 원래부터 `OPENAI_SUMMARY_MODEL=`만 있고 실제 모델명이
  하드코딩되어 있지 않았다(9.6번 결정 — 기본값 자체를 두지 않기로 했었다) — 수정 불필요.
- `OPENAI_TRANSCRIBE_MODEL=whisper-1`, `OPENAI_API_KEY` 등 다른 환경변수는 건드리지 않았다
  (`grep -c`로 `OPENAI_TRANSCRIBE_MODEL=whisper-1`이 그대로임을 확인).
- 과거 기록 절(9.3, 10.3번 등)에 남아있는 `gpt-5-mini`, `gpt-5.6-terra` 언급은 **그 시점의
  실제 사실 기록이므로 고치지 않았다** — "이 문서는 그 당시 확정한 값을 기록한다"는 이 문서
  서두의 원칙과 같다. 현재 값은 이 21.3번과 CLAUDE.md의 새 절이 최신 기준이다.

### 21.4 reasoning 설정 — Responses API 확인 후 `low` 적용

`backend/lib/openai.ts`의 `structureMeetingNotes()`는 처음부터 **Responses API**
(`openai.responses.parse()`)를 쓰고 있었다(Chat Completions API가 아님) — 기존 구조를 그대로
확인만 했다.

기존에는 `reasoning` 파라미터 자체가 없었다. `node_modules/openai/resources/responses/
responses.d.ts`와 `resources/shared.d.ts`를 직접 읽어 실제 지원 형태를 확인했다:

```ts
// resources/responses/responses.d.ts (ResponseCreateParamsBase)
reasoning?: Shared.Reasoning | null; // "gpt-5 and o-series models only"

// resources/shared.d.ts
interface Reasoning {
  effort?: ReasoningEffort | null;
  // ...
}
type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | null;
```

`"low"`가 SDK 타입상 유효한 값임을 확인한 뒤 `reasoning: { effort: "low" }`를 추가했다(존재
확인 없이 추측해서 넣지 않음). `text: { format: zodTextFormat(...) }`(Structured Outputs)와
`meetingNotesResultSchema.parse()`(응답 재검증)는 그대로 유지했다 — 출력 스키마와 파싱 로직은
전혀 손대지 않았다.

**실제 적용된 요청 형태** (비밀값 제외):

```ts
openai.responses.parse({
  model: env.OPENAI_SUMMARY_MODEL, // gpt-5.4-mini
  instructions: "...(요약 원칙)...",
  input: transcript,
  text: { format: zodTextFormat(meetingNotesResultSchema, "meeting_notes") },
  reasoning: { effort: "low" },
  store: false,
});
```

### 21.5 회귀 테스트 — 실제 API 호출로 확인, Production 데이터는 건드리지 않음

`npm run verify:openai-summarize`(기존 테스트 전사문 그대로, 실제 API 호출)를 재실행했다.

| 확인 항목 | 결과 |
|---|---|
| `gpt-5.4-mini` 호출 성공 | 성공 |
| 기존 JSON 구조 유지 | `title`/`summary`/`keyPoints`/`actionItems`/`contentType` 그대로, zod 재검증 통과 |
| 제목/요약/핵심 포인트 | 정상 반환, 전사문 내용 정확히 반영 |
| 할 일(actionItems)/후속 조치 | `task`/`owner`/`dueDate` 형태로 반환(이번 샘플은 둘 다 값이 채워진 케이스) |
| 빈 항목(null) 처리 | 0단계 로컬 스키마 점검에서 `actionItems.owner`가 여전히 nullable(anyOf에 null 포함)로 생성됨을 확인 — 실제 API 응답 재검증(zod)도 nullable 필드를 그대로 허용 |
| 한국어 출력 | 전체 한국어로 반환 |
| refusal | 없음 |

**"결정사항" 관련 참고**: `meetingNotesResultSchema`에는 원래부터 `decisions`라는 별도
필드가 없다(title/summary/keyPoints/actionItems/contentType만 생성 — §Version 0.1 결정,
mobile 쪽 `docs/DECISIONS.md` 17.4번에도 이미 "backend가 decisions 필드를 생성하지 않는다"고
기록되어 있음). 결정사항 성격의 내용은 `summary`/`keyPoints` 안에 자연어로 포함된다 — 이번
모델 교체로 새로 생긴 제약이 아니라 기존부터 있던 스키마 구조다.

이번 회귀 테스트는 `test-fixtures`의 샘플 전사문만 사용했고, 실제 Production Neon/R2/Notion
데이터는 전혀 재처리하지 않았다.

### 21.6 검증 및 배포

| 항목 | 결과 |
|---|---|
| `npm run typecheck`(backend) | 통과 |
| `npm run lint`(backend) | 통과 |
| `npm run test`(backend, vitest 단위 테스트) | 통과 |
| `npm run build`(backend, `next build`) | 통과 |
| Vercel Production 재배포 | 완료 |
| `GET /api/health`(재배포 후) | `ok: true`, `configured.openai: true` 확인(실제 키/모델 값은 응답에 없음 — 애초에 boolean만 반환) |
| `npm run typecheck`/`lint`/`test`(mobile) | 통과(이번 감사에서 코드 변경이 없었으므로 회귀 없음) |
| `npx expo export --platform android`(mobile) | 통과 |

### 21.7 새 Development Build 진행 가능 여부

이번 작업은 backend(OpenAI 모델/reasoning)와 문서만 변경했고, **mobile 코드는 전혀
수정하지 않았다**(감사만 수행, 실제 코드가 이미 올바른 상태였음). 따라서 이전에 안내한
`npx eas build --profile development --platform android` 그대로 진행하면 된다 — 이번 감사
때문에 새로 추가/변경된 네이티브 의존성은 없다.

## 22. 송터뷰 Android 빠른 녹음 기능

갤럭시 측면 버튼 두 번 누르기/Android App Shortcut → `songterview://record?autostart=true` →
유형 선택 생략 → 실제 녹음 화면 자동 진입 → hydration/인증/권한 확인 → 약 1초 후 자동 녹음
시작 → 성공 시 haptic. `backend/`는 수정하지 않았다.

### 22.1 사전 감사 결과(코드 작성 전 확인)

- Expo SDK ~57.0.8 / React Native 0.86.0 / Expo Router ~57.0.8, 설정 파일은 `app.json`(순수
  JSON). `android/` 네이티브 폴더 없음 — 완전 managed/CNG 워크플로.
  `scheme: "songterview"`는 이미 설정되어 있었다.
  커스텀 `Linking` 리스너는 어디에도 없었다(`Linking.openURL`/`openSettings` 단발 호출뿐) —
  Expo Router의 파일 기반 라우팅이 cold start/foreground 딥링크를 이미 처리하고 있었다.
- 라우트: `app/(tabs)/*`, `app/record/type.tsx`, `app/record/active.tsx`,
  `app/upload/[noteId].tsx`, `app/notes/[id].tsx`. `app/record/index.tsx`는 없었다.
- 녹음 유형 enum은 `mobile/src/types/note.ts`의 `RecordingType = "meeting" | "lecture" |
  "other"`(backend도 동일 3종). 표시 매핑(`TYPE_LABEL`, 각 화면에 개별 정의)에서
  `other → "기타"`.
- 인증/hydration: `dev-auth-store.ts`(mode/token/hydrated). `record/type.tsx`가 이미
  "hydration 대기 → production+토큰없음 시 설정 안내(EmptyState + '설정으로 이동')" 가드를
  갖고 있었다. **`record/active.tsx`에는 이 가드가 없었다** — 정상 흐름은 항상 `record/type`을
  거치므로 문제되지 않았지만, 빠른 녹음은 이 화면을 건너뛰므로 그대로 두면 인증값 없이도
  녹음이 시작되는 문제가 있었다.
- 권한: `audio-permissions.ts`에 `ensureNotificationPermission`/`ensureMicrophonePermission`/
  `ensureRecordingPermissions`/`prepareRecordingIfPermitted`가 이미 구현되어 있어 그대로
  재사용했다(§18 참고).
- **녹음 상태 enum은 `idle|recording|paused|stopped|error` 5종뿐**이었다 — `preparing`/
  `starting`/`stopping`에 대응하는 별도 공개 상태값은 없다(내부적으로 `RealAudioRecorder`의
  private `starting`/`stopping` 불리언과 화면의 로컬 `phase`가 그 역할을 함).
  noteId는 `note-id.ts`의 `generateNoteId()`(`Crypto.randomUUID()`).
- **동시성 보호**: `RealAudioRecorder` 내부에 start/stop 중복 방지 플래그는 있었지만, 화면
  인스턴스를 벗어난 전역/공유 "지금 녹음 중" 상태는 없었다 — 새로 만들었다(22.4번).
- `expo-crypto` 설치돼 있었음(재사용). **`expo-haptics`는 미설치**였다 — `npx expo install
  expo-haptics`로 새로 설치했다(`~57.0.1`).
- 테스트는 vitest, 이전까지 fake timer 사용 사례 없음(이번에 처음 도입). `eas.json`의
  Development Build profile명은 `development`.
- `npx uri-scheme`은 on-demand 설치로 실행 가능했다(v2.2.0 확인). **`adb`는 이 환경 PATH에
  없어 실기기 명령은 제공만 하고 직접 실행하지 못했다.**

### 22.2 감사 중 발견해 함께 고친 기존 버그

`useAudioRecorder.ts`의 레코더 생성 조건이 `hydrated`를 확인하지 않았다:

```ts
// 이전
if (recorderRef.current === null) {
  const factory = mode === "production" ? realAudioRecorderFactory : mockAudioRecorderFactory;
  recorderRef.current = factory.create();
}
```

SecureStore hydration이 끝나기 전에는 `mode`가 항상 기본값 `"mock"`이다. 이 코드는 레코더를
**첫 렌더 시점**에 한 번만 만들기 때문에, hydration이 끝나기 전에 화면이 먼저 렌더되면(빠른
녹음의 콜드 스타트 경로에서 실제로 벌어질 수 있음) 실제로는 Production 기기인데도 Mock
레코더로 영구 고정되는 잠재 버그가 있었다. `hydrated`가 true인 렌더에서만 생성하도록 최소
수정했고, 레코더 상태 구독 effect의 의존성 배열에도 `hydrated`를 추가해(레코더가 나중에
생겨도 구독이 걸리도록) 짝을 맞췄다. 정상 흐름(hydration이 이미 끝난 뒤 화면 진입)에서는
동작이 전혀 바뀌지 않는다 — 이 버그가 실제로 드러나는 경우는 빠른 녹음의 콜드 스타트뿐이라
이번 작업 범위에 포함했다.

### 22.3 딥링크 — 별도 Linking 리스너 없음

Expo Router가 이미 cold start/foreground/백그라운드 재활성화 딥링크를 전부 처리하므로 별도
리스너를 추가하지 않았다. `songterview://record`(+ `?autostart=...`)는 새로 만든
`app/record/index.tsx`(gateway route, 아래 22.4번)로 라우팅된다. `app/_layout.tsx`의 루트
`Stack`에 `<Stack.Screen name="record" options={{ headerShown: false }} />`를 추가해 이 화면이
헤더 없이 즉시 지나가도록 했다.

### 22.4 gateway route — `app/record/index.tsx`

```text
songterview://record?autostart=true
  → app/record/index.tsx (아무것도 그리지 않고 항상 즉시 이동)
  → 진행 중인 세션이 있으면: 아무것도 만들지 않고 되돌아감(router.back(), 불가능하면 홈으로)
  → 아니면: autostart=true에 한해 중복 전달 여부 확인(shouldConsumeAutoStartRequest)
  → app/record/active.tsx로 replace(type=기본유형, quickStartRequestId=새 UUID, autostart)
```

- 외부 URL에서는 `autostart`만 읽는다 — `type`/`token`/`dataSource`/`noteId`/파일 경로/API
  URL 등 다른 파라미터는 이 코드가 아예 참조하지 않는다(안전 설계 — 화이트리스트 대신 "읽지
  않음" 자체로 신뢰 경계를 만듦). 빠른 녹음 기본 유형은 항상 내부 상수
  `QUICK_RECORD_DEFAULT_TYPE = "other"`.
- 딥링크 URL 전체나 파라미터를 로그로 남기는 코드가 없다(grep 재확인).
- `quickStartRequestId`는 `note-id.ts`에 추가한 `generateQuickStartRequestId()`
  (`Crypto.randomUUID()` 재사용, `Math.random()` 기반 UUID 아님)로 만든다 — noteId와는 완전히
  별개 개념(URL이나 특정 녹음을 영구 식별/차단하는 값이 아니라 "이번 자동 시작 시도"만
  식별).

### 22.5 진행 중 세션 보호 — `src/state/recording-session.ts`

AudioRecorder 인스턴스나 noteId/파일 URI 같은 실제 데이터는 전혀 담지 않는, "지금 녹음 화면이
떠 있고 아직 정지 전인가"만 나타내는 아주 얇은 전역 불리언이다(`markRecordingSessionActive`/
`markRecordingSessionEnded`/`isRecordingSessionActive`). `record/active.tsx`가 마운트되면
즉시 active로 표시하고, unmount 또는 정지 후 "reviewing"(업로드 대기) 단계로 넘어가는 순간
해제한다 — 요구사항이 명시한 "preparing/starting/recording/paused/stopping" 구간 전체를
보수적으로 덮는다.

gateway route는 이 값이 true면 noteId/레코더/파일 무엇도 새로 만들지 않고 그대로
`router.canGoBack() ? router.back() : router.replace("/")`로 빠진다 — 이미 떠 있는 녹음
화면은 전혀 리렌더/리마운트되지 않는다.

### 22.6 자동 시작 오케스트레이션 — `src/services/quick-record-auto-start.ts`

React나 타이머에 의존하지 않는 순수 비동기 함수 `runQuickRecordAutoStart()`로 뽑아 실제
기기/네이티브 모듈 없이 단위 테스트할 수 있게 했다(hydration 대기 자체는 이 함수의 책임이
아니다 — 호출부인 `record/active.tsx`의 `useEffect`가 `hydrated`를 의존성에 넣어 완료 전에는
아예 호출하지 않는다).

순서(요구사항 5번): Production 인증값 확인 → (Production만) 알림 권한 → 마이크 권한(기존
`ensureRecordingPermissions` 재사용) → 유효성 재확인 → 약 1초 대기
(`QUICK_RECORD_AUTO_START_DELAY_MS`, 화면 mount 완료·hydration/권한 상태 확정·라우트 전환
안정화·중복 호출 방지·최소한의 시각적 피드백을 위한 의미 있는 이름의 상수) → 실제 녹음 시작
→ 성공 시 haptic(실패해도 무시).

`isStillValid()` 콜백을 permission 확인 전/후, 대기 후 총 3곳에서 호출해 "start 직전에도
녹음 상태와 mount 상태를 다시 확인"을 강제한다. `record/active.tsx`는 이 콜백에
`isMountedRef`, 이 마운트의 `quickStartRequestId`가 아직 최신인지, `useAudioRecorder()`의
`status === "idle"`을 모두 담아 넘긴다.

`record/active.tsx`의 실제 연결:

- `quickStartRequestId`가 있고 `autostart === "true"`일 때만(`isQuickAutoStartRequest()`,
  아래 22.7번) 이 새 경로를 탄다. `quickStartRequestId`만 있고 autostart가 그 외 값이면(바로
  `songterview://record` 또는 `?autostart=false`로 연 경우) 유형 선택만 생략하고 **기존 일반
  흐름(즉시 자동 시작, 추가 게이팅 없음)을 그대로 재사용**한다 — 자동 시작 로직을 두 번
  구현하지 않는다.
- `quickStartHandledRef`로 이 마운트에서 실제 시도는 한 번만 일어나게 한다. `hydrated`만
  effect 의존성에 넣어, hydration이 끝나면 이 effect가 다시 실행되어 이어간다.
- 대기 타이머(`autoStartTimerRef`)는 React state가 아니라 컴포넌트가 직접 소유해, unmount
  cleanup에서 `clearTimeout`으로 확실히 정리한다.
- 결과 처리: `denied` → 알림/마이크 각각 다른 화면(`permission-denied-notification`/
  `permission-denied-microphone`), `auth-missing` → 기존 `record/type.tsx`와 **동일한
  EmptyState 문구("설정 > 개발자 도구에서 인증값을 입력한 뒤 다시 시도해주세요." + "설정으로
  이동")를 그대로 재사용**한 새 phase, `cancelled`는 화면을 벗어난 경우라 별도 처리 없음,
  예외 발생 시 기존 `start-error` 화면 재사용.

### 22.7 중복 실행 방지

| 위험 | 방지 방법 |
|---|---|
| cold start와 foreground가 같은 이벤트를 두 번 처리 | gateway route의 `shouldConsumeAutoStartRequest()` — `QUICK_RECORD_DEDUPE_WINDOW_MS`(1.5초) 이내 재호출은 소비하지 않음 |
| 여러 effect 실행에도 타이머가 여러 개 생성 | `quickStartHandledRef`(전체 시도 1회) + `autoStartTimerRef`(대기 타이머 1개만 소유) |
| 이미 recording/preparing/starting/paused/stopping인데 새 start | gateway route의 `isRecordingSessionActive()` 확인(화면 진입 자체를 막음) + `isStillValid()`의 `status === "idle"` 확인(진입 후에도 재확인) |
| 화면 unmount 후 자동 시작 | `isMountedRef` + `isStillValid()`, unmount cleanup에서 타이머 clear |
| Fast Refresh로 effect 재실행 | `quickStartHandledRef`가 이미 true면 재실행 무시 |

**동일 URL을 영구 차단하지 않는다** — `shouldConsumeAutoStartRequest()`는 시간 기준
deduplication일 뿐이다. 창(1.5초)이 지나면 같은 URL이라도 새 정상 요청으로 허용한다(단위
테스트로 확인). `isQuickAutoStartRequest()`로 판별 로직 자체를 `quick-record.ts`에 뽑아
`record/active.tsx`와 테스트가 같은 함수를 쓰게 했다.

**단위 테스트 작성 중 실제 버그 발견**: `shouldConsumeAutoStartRequest()`의 최초 상태를
`lastConsumedAt = 0`으로 뒀더니, 테스트가 작은 `now`값(예: 1000)을 넘기면 "최초 호출인데도
창 이내"로 오판되어 거짓 `false`를 반환했다. 실제 서비스에서는 `Date.now()`가 항상 창보다
훨씬 큰 값이라 드러나지 않았을 결함이다. `lastConsumedAt`을 `number | null`로 바꿔 "아직 한
번도 소비한 적 없음"을 명시적으로 표현하도록 고쳤다.

### 22.8 Mock/Production 동작

기존 `useAudioRecorder()`의 mode 분기(§13)를 그대로 재사용한다 — 빠른 녹음이 데이터 소스를
바꾸거나 화면마다 분기를 새로 만들지 않는다. `runQuickRecordAutoStart()`는 `mode !==
"production"`이면 `ensurePermissions()`(즉 실제 Android 마이크/알림 권한 요청) 자체를 호출하지
않는다 — 단위 테스트로 확인.

### 22.9 haptic — `src/services/haptics.ts`

`expo-haptics`의 `Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)`(SDK가 제공하는 가장
가벼운 강도)를 쓴다. `triggerRecordingStartHaptic()` 자체가 내부에서 예외를 흡수해 항상
resolve하고, `runQuickRecordAutoStart()`도 한 번 더 try/catch로 감싼다(이중 방어). 녹음 시작
(`await deps.start()`)이 성공한 뒤에만 호출되므로, 시작이 실패하면 haptic 자체가 아예
호출되지 않는다(단위 테스트로 확인).

### 22.10 Android App Shortcut — config plugin

`mobile/plugins/withQuickRecordShortcut.js`(순수 CommonJS — 이 프로젝트는 `app.json`만 쓰고
`app.config.ts`가 없어 별도 TS 빌드 단계 없이 Node가 바로 require할 수 있어야 한다).
`@expo/config-plugins`의 `withStringsXml`/`withAndroidManifest`/`withDangerousMod`와
`createRunOncePlugin`(expo-audio 자체 플러그인과 동일한 패턴)을 썼다.

- **문자열**: `AndroidConfig.Resources.buildResourceItem()` + `AndroidConfig.Strings.
  setStringItem()`으로 `quick_record_shortcut_short_label = "녹음 바로 시작"`을
  `res/values/strings.xml`에 추가 — `setStringItem`은 같은 `name`의 기존 항목을 대체하므로
  (라이브러리 소스로 확인) 재실행해도 중복되지 않는다.
- **`res/xml/shortcuts.xml`**: `AndroidConfig.Paths.getResourceFolderAsync()`로 얻은 경로에
  `withDangerousMod("android", ...)`로 직접 쓴다(고정 문자열 내용을 매번 덮어쓰므로 그 자체로
  idempotent). 아이콘은 새로 만들지 않고 `@mipmap/ic_launcher`(Expo가 adaptive icon 설정으로
  이미 표준 생성하는 런처 아이콘)를 재사용한다 — 요구사항의 아이콘 우선순위 1번(기존 리소스
  재사용)에 해당. `<intent>`에 `targetPackage`/`targetClass`를 지정하지 않았다 — `songterview`
  scheme에 대한 VIEW/BROWSABLE intent-filter는 Expo의 `scheme` 설정이 MAIN Activity에 이미
  등록해주므로, 액티비티 클래스 이름을 하드코딩하지 않아도 시스템이 그 필터로 앱을 찾는다.
- **Manifest**: `AndroidConfig.Manifest.getMainActivityOrThrow()`로 얻은 MAIN/LAUNCHER
  Activity에 `meta-data(android.app.shortcuts → @xml/shortcuts)`를 직접 추가한다(같은
  이름의 기존 항목이 있으면 값만 갱신, 없으면 새로 push — 재실행 안전). `ManifestActivity`
  타입에는 `meta-data` 필드가 타입 정의상 없어(라이브러리 `.d.ts`의 실제 한계 — `activity`
  요소 자체에는 meta-data를 안 두는 것으로 모델링돼 있음, `ManifestApplication`/
  `ManifestActivityAlias`에만 있음) 플러그인 파일에서는 `// @ts-check`를 쓰지 않는 순수 JS로
  남겨뒀다(`tsconfig`의 `allowJs: true`/`checkJs` 기본 false 덕분에 `tsc --noEmit`에 영향
  없음 — 실제로 넣어봤다가 타입 오류가 나서 제거했다).

경로는 전부 `config.modRequest.projectRoot` + Node `path.join()`으로 계산해 프로젝트 절대
경로를 하드코딩하지 않았고, `path.join`이 OS별 구분자를 알아서 처리하므로 Windows/EAS Linux
양쪽에서 동일하게 동작한다. 파일은 UTF-8로 쓴다.

### 22.11 임시 디렉터리 prebuild 실전 검증(실제로 실행함)

`mobile/`을 `node_modules` 제외하고 스크래치패드 임시 디렉터리로 복사한 뒤, Windows NTFS
junction(`New-Item -ItemType Junction`)으로 실제 `node_modules`를 링크해(관리자 권한 불필요)
`npx expo prebuild --platform android --no-install`을 두 차례(한 번은 기본 clean, 한 번은
`--no-clean`으로 기존 android/ 위에 재적용) 실제로 실행했다. 원본 프로젝트의 `mobile/`은
전혀 건드리지 않았다(복사본에서만 작업).

| 확인 항목 | 결과 |
|---|---|
| `res/xml/shortcuts.xml` 생성 | 확인 — 의도한 shortcutId/아이콘/라벨/intent 그대로 |
| shortcut label string resource | 확인 — `values/strings.xml`에 `quick_record_shortcut_short_label` |
| `android.app.shortcuts` manifest metadata | 확인 — MAIN/LAUNCHER `.MainActivity`에 정확히 연결됨(다른 activity/alias 아님) |
| `songterview` VIEW/BROWSABLE intent-filter | 확인 — 1개만 존재(중복 없음), `exp+songterview`(dev client용)와 함께 정상 등록 |
| config plugin 재실행(`--no-clean`) 시 중복 여부 | **중복 없음** — string/manifest metadata/intent-filter/shortcuts.xml의 shortcut 항목 전부 정확히 1개씩(grep -c로 재확인) |
| Windows 절대 경로 하드코딩 여부 | 생성된 3개 파일(shortcuts.xml/strings.xml/AndroidManifest.xml) 전체를 grep — 없음 |

### 22.12 검증

| 항목 | 결과 |
|---|---|
| `npm run typecheck` | 통과 |
| `npm run lint` | 통과(React Compiler `react-hooks/refs` 규칙이 `useAudioRecorder.ts`의 지연 초기화 패턴에 `hydrated` 조건을 추가하자 오탐 — 중첩 `if`로 원래 인식되던 형태를 유지해 해결) |
| `npm run test`(vitest) | **96/96 통과** — query 파싱, 일반/빠른 실행 구분, dedup, 상태 보호, 인증/권한/hydration 순서, haptic, 1초 타이머 전부 포함 |
| `npx expo export --platform android` | 성공(3.6MB 번들 — JS 레벨 검증. App Shortcut의 네이티브 연결은 이걸로 검증되지 않는다) |
| `npx expo config --type public` | `scheme: "songterview"` 확인, 새 plugins 항목(`expo-audio`, `./plugins/withQuickRecordShortcut.js`) 반영 확인 |
| 임시 디렉터리 `expo prebuild`(2회) | 22.11번 표 참고 — 전부 통과 |

**gateway route/session-guard의 React Navigation 상호작용(같은 URL을 foreground에서 재실행
했을 때 실제로 화면이 방해받지 않는지, App Shortcut 롱프레스 메뉴 노출, 갤럭시 측면 버튼 세부
기능 목록 노출)은 React 컴포넌트 테스트 러너가 이 프로젝트에 없어 자동화 테스트로 검증하지
못했다** — 코드 리뷰와 실제 기기 확인이 필요하다(22.13번).

### 22.13 실제 기기에서만 확인 가능한 것 / 새 Development Build

`expo-haptics`(신규 네이티브 패키지)와 scheme·config plugin·Android manifest metadata·XML/
문자열 리소스가 추가됐으므로 **새 EAS Development Build가 반드시 필요하다.**

```bash
cd mobile
npx eas build --profile development --platform android
```

실기기 확인 절차(문서화만 — 이 환경에는 연결된 기기가 없어 실행하지 못했다):

- 앱 아이콘 길게 누르기 → "녹음 바로 시작" 노출 확인(App Shortcut, 실제 구현·검증 대상).
- 설정 → 유용한 기능 → 측면 버튼 → 두 번 누르기 → 앱 선택/앱 옆 설정 아이콘에서 "녹음 바로
  시작" 세부 기능이 노출되는지 확인(**기종·One UI 버전·지역·통신사에 따라 달라질 수 있고,
  정적 App Shortcut만으로 반드시 노출된다고 보장되지 않는다** — 이 메뉴 이름 자체도 기기마다
  다를 수 있다).
- 잠금화면에서 실행 시 인증/잠금 해제가 요구될 수 있음, Android 14+에서는 마이크 foreground
  service 시작 제약이 적용될 수 있음 — 둘 다 이 작업이 우회하거나 보장하지 않는다.
- 딥링크 수동 테스트 명령(연결된 기기가 있을 때):

```bash
npx uri-scheme open "songterview://record?autostart=true" --android
npx uri-scheme open "songterview://record?autostart=false" --android
npx uri-scheme open "songterview://record" --android
```

  또는:

```bash
adb shell am start -W -a android.intent.action.VIEW -d "songterview://record?autostart=true"
```

  `npx uri-scheme`은 이 환경에서 on-demand 실행 가능함을 확인했다(v2.2.0). `adb`는 이 환경
  PATH에 없어 두 방식 모두 **명령 제공까지만** 했고 실제로 실행하지 못했다.
