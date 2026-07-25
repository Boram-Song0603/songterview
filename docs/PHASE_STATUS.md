# Phase 상태

## 현재 Phase

**Phase 1 완료. 백엔드 Phase 2 3단계(Notion 중복 방지 보강 + Wiki 아키텍처 설계) 완료. 사용자
설명에 따르면 이후 별도 작업으로 실제 Vercel Production 배포까지 완료됐다(고정 URL
`https://songterview-backend.vercel.app`, 환경변수 15개 등록, 실제 E2E 성공, 임시 검증용
`/api/verify-workflow` 삭제 확인) — 다만 이 배포 자체는 로컬 저장소에 커밋 이력이 없어(`git log`
"no commits yet") 이 문서 갱신 시점에 코드로 교차 검증하지는 못했다(자세한 내용은
`docs/DECISIONS.md` 17.1번). 모바일은 UI 프로토타입("송터뷰")에 이어 **실제 Production API
조회(GET) 연결까지 완료** — mock을 기본값으로 유지한 채 개발자 도구에서 Production으로 전환하면
실제 `GET /api/notes`, `GET /api/notes/:id`, `GET /api/health`를 호출한다. 실제 녹음/R2 업로드/
`POST /api/process`/retry는 여전히 mock이다(아래 "모바일 — 실제 Production API 조회 연결" 절
참고). 이후 실기기에서 Production 조회가 항상 "네트워크 오류"로 보이는 버그를 진단·수정했고
(토큰 trim 누락이 원인, 아래 "모바일 — 실기기 버그 수정" 절), 개발용 인증값(Device Access
Token) 저장 방식도 **메모리 전용에서 `expo-secure-store` 영구 저장으로 전환**했다(아래
"모바일 — 개발용 인증값 저장 방식 전환" 절) — 이 저장은 여전히 개발용이며, 정식 출시 인증은
Firebase App Check/Play Integrity로 교체할 예정이다. 이 전환 때문에 **실기기에는 새 EAS
Development Build 재설치가 필요하다.** 이후 **실제 마이크 녹음 → R2 업로드 →
`POST /api/process` → 상태 폴링 → 완료 후 실제 상세 이동까지 전체 흐름을 연결**했다(아래
"모바일 — 실제 녹음·업로드·처리 흐름 연결" 절) — Production 선택 시에만 실제 흐름이 동작하고
Mock은 기존 목업 그대로 유지된다. `expo-audio`/`expo-file-system`/`expo-crypto` 3개 네이티브
패키지가 추가되어 **다시 한번 새 EAS Development Build가 필요하다.** 이후 backend 감사·
`OPENAI_SUMMARY_MODEL`을 `gpt-5.4-mini`로 교체(아래 "새 Development Build 착수 전 최종 감사"
절)에 이어, **Android 빠른 녹음(갤럭시 측면 버튼/App Shortcut → 딥링크 자동 녹음 시작)**을
연결했다(아래 "송터뷰 Android 빠른 녹음" 절) — `expo-haptics` 신규 설치와 scheme/Android
App Shortcut config plugin이 추가되어 **다시 한번 새 EAS Development Build가 필요하다.**

Phase 0.5까지 검증한 OpenAI 전사·구조화 위에, presign 업로드 → 처리 요청 → validating →
transcribing → summarizing → publishing → done까지 이어지는 백엔드 파이프라인을 구현하고
(`docs/DECISIONS.md` 12번), 실제 서비스로 end-to-end 1회 성공을 확인해 Phase 1을 완료로
판정했다(아래 "Phase 1 최종 검증 결과" 참고). Phase 2 1단계는 모바일 앱이 아니라
**배포·보안 아키텍처 설계**였고(`docs/DECISIONS.md` 13번), 2단계에서 그 설계의 핵심인
**`VercelWorkflowEngine`(비동기 처리 엔진)을 실제로 구현하고 로컬 dev 서버에서 real
end-to-end로 검증**했다(`docs/DECISIONS.md` 14번). 3단계에서는 **Notion 중복 생성 방지를
App Note ID 검색까지 보강**하고 **`docs/WIKI_ARCHITECTURE.md`(개인 Wiki 미래 구조 설계)**를
신설했다(`docs/DECISIONS.md` 15번). 같은 턴에 요청됐던 **실제 Vercel 배포 검증**은 Vercel CLI
인증(로그인/토큰)이 없어 진행할 수 없었고, 사용자가 "나머진 이따가 할게"로 명시적으로 보류를
선택해 다음 작업으로 미뤘다(15.3번). 이후 별도 작업으로 `meeting-notes/mobile/`에 Expo +
Expo Router 기반 Android 우선 모바일 앱 "송터뷰(Songterview)"의 UI/UX 프로토타입을 신설했다 —
실제 백엔드는 호출하지 않고 전부 mock 데이터로 동작한다(`docs/DECISIONS.md` 16번, 아래
"모바일 UI 프로토타입" 절 참고). `backend/`는 이 작업에서 전혀 수정하지 않았다.

## Phase 1 최종 검증 결과 (실제 서비스, 2026-07-25)

`backend/scripts/verify-e2e.ts`로 `test-fixtures/sample.m4a`를 실제 로컬 서버(`npm run dev`)에
흘려 1회 end-to-end로 확인했다.

| 항목 | 결과 |
|---|---|
| `POST /api/uploads/presign` → R2 presigned PUT → 실제 업로드 | 성공 (HTTP 200) |
| `POST /api/process` (동기 파이프라인 전체 실행) | 성공, 17.4초 |
| `GET /api/notes/:id` 폴링 → `status=done` | 성공 (1회 만에 done 확인 — 동기 엔진이라 process 응답 시점에 이미 완료 상태) |
| R2 원본 오디오 + 전사문(`transcripts/{noteId}/full.txt`, 184바이트) 저장 확인 | 성공 (R2 직접 조회) |
| 삼성 Android 3gp4 컨테이너 보정 | 실제 파이프라인에서도 적용 확인 (`originalContainerBrand=3gp4`, `containerBrandFixed=true`) |
| OpenAI 전사·Structured Outputs | 성공 (title/summary/keyPoints/actionItems 저장 확인) |
| Neon `notes` 레코드 저장 | 성공 (DB 직접 조회) |
| Notion 페이지 생성 + Notion API 재조회로 실제 존재 확인 | 성공 |
| `completedStages` | `["validated","transcribed","structured","published"]` 전체 완료 |
| `npm run test:integration` | 5 passed (OpenAI 2 + R2 1 + Notion 1 + Neon 1, 스킵 없음) |
| `npm run typecheck` / `npm run lint` | 통과 |

이 e2e 실행은 테스트로 생성된 R2 객체·Neon 레코드·Notion 페이지를 삭제하지 않고 그대로 남겨뒀다 —
필요하면 직접 확인 가능하다.

### 아직 "실제 조건"으로 검증하지 않은 것

Phase 2 2단계(`VercelWorkflowEngine` 구현, `docs/DECISIONS.md` 14번)에서 아래 첫 번째 항목은
**실제로 검증 완료**로 갱신했다. 두 번째 항목은 여전히 단위 테스트로만 검증됐다 — 14.7번 후속
과제로 남겼다.

- ~~동일 noteId로 `POST /api/process`를 두 번 호출해도 Notion 페이지가 중복 생성되지 않는지 실제
  확인~~ → **완료.** `PROCESSING_ENGINE=vercel-workflow`로 띄운 로컬 서버에 동일 noteId로 거의
  동시에 두 번 `POST /api/process`를 보낸 결과, 하나만 `202 running`으로 처리를 시작했고 다른
  하나는 기존 레코드를 그대로 반환했다. 완료 후 Notion 페이지가 정확히 하나만 생성된 것을 실제로
  확인했다(`docs/DECISIONS.md` 14.5번).
- 의도적으로 실패시킨 뒤 `POST /api/notes/:id/retry`가 이미 끝난 단계를 반복하지 않는지 실제 확인
  — 여전히 미검증(`tests/unit/process-meeting-workflow.test.ts`의 목 기반 단위 테스트로만 확인,
  `docs/DECISIONS.md` 14.7번 후속 과제).

## Phase 1 구현 완료 항목

| 영역 | 항목 |
|---|---|
| DB | `notes` 테이블 재설계(필수 컬럼 전부 + `recorded_at`), `note_status`/`error_stage` Postgres enum, 마이그레이션 생성(`drizzle/0000_wooden_wolfsbane.sql`) |
| 저장소 | `repositories/notes-repository.ts` — 원자적 `claimForStart`/`claimForRetry`, `appendCompletedStage`, `markError`/`markDone` |
| R2 | `lib/storage.ts`에 `putObject` 추가(전사문 저장용), `lib/pathnames.ts`로 pathname 생성/검증 일원화 |
| OpenAI | `lib/openai.ts`를 버퍼 기반(`transcribeAudioBuffer`)으로 리팩터링, `originalContainerBrand`/`containerBrandFixed` 결과 노출, `AudioTooLargeError` 분리 |
| Notion | `lib/notion.ts`에 `createMeetingNotePage()` 추가 — 속성 동적 매핑, 본문 블록(요약/핵심 포인트/액션아이템/전사문 토글), 1,800자 청킹 + 90개 배치 append |
| 서비스 계층 | `services/{validate-audio, transcribe-audio, structure-notes, publish-notion, process-meeting}.ts` — 각 단계가 자기 오류를 stage 포함 `AppError`로 던짐 |
| 처리 엔진 | `lib/processing-engine.ts` — `ProcessingEngine` 인터페이스 + `LocalDirectProcessingEngine`(개발/테스트 전용, 동기 실행) |
| 오류 처리 | `lib/errors.ts` — `AppError`(code/message/stage/statusCode/retryable), `cause`는 서버 로그 전용 |
| API | `GET /api/health`(무인증), `POST /api/uploads/presign`, `POST /api/process`, `GET /api/notes`, `GET /api/notes/:id`, `POST /api/notes/:id/retry` — 전부 `Authorization: Bearer DEVICE_ACCESS_TOKEN` 요구(health 제외) |
| 정리 | Phase 0.5의 `/api/r2/upload-url`, `/api/r2/confirm-upload`는 삭제하고 위 엔드포인트로 대체 |

`npm run typecheck` / `npm run lint` / `npm run build` 모두 통과 (라우트 9개 정상 컴파일 확인).

## 테스트 성공 항목

### 단위 테스트 — `npm run test` (실제 외부 API 호출 없음)

**64/64 통과** (8개 파일). 사용자가 요청한 10개 항목을 모두 다뤘다.

| 요청 항목 | 테스트 파일 |
|---|---|
| Device token 인증 | `tests/unit/auth.test.ts` |
| pathname 검증 | `tests/unit/pathnames.test.ts` |
| 상태 전환 | `tests/unit/processing-status.test.ts` |
| 중복 요청 차단 | `tests/unit/process-route.test.ts` (실제 `POST /api/process` 핸들러를 리포지토리/스토리지/엔진을 목으로 대체해 호출) |
| retry 시작 단계 계산 | `tests/unit/processing-status.test.ts` (`ERROR_STAGE_TO_RESUME_STAGE`) |
| 3gp4 컨테이너 보정 | `tests/unit/container-brand.test.ts` |
| 정상 M4A에는 보정 미적용 | `tests/unit/container-brand.test.ts` (동일 파일, brand가 이미 정상인 경우) |
| OpenAI 구조화 결과 스키마 | `tests/unit/openai-schema.test.ts` (zod 스키마 + `zodTextFormat`이 만든 실제 JSON Schema 구조까지 확인) |
| Notion 전사문 청킹 | `tests/unit/notion-chunking.test.ts` |
| 오류 매핑 | `tests/unit/errors.test.ts` |

### 통합 테스트 — `npm run test:integration` (실제 외부 API 호출, 명시적 명령으로만 실행)

**5 passed, 0 skipped** (`tests/integration/pipeline.integration.test.ts`). 모든 서비스 env가
채워진 뒤 재실행해 전부 실제로 통과했다 (이전 기록은 2 passed/6 skipped였다 — 아래 과거 기록 참고).

| 서비스 | 결과 |
|---|---|
| OpenAI 전사 (`test-fixtures/sample.m4a`) | **성공** — 실제 API 호출 |
| OpenAI Structured Outputs | **성공** — 실제 API 호출 |
| Cloudflare R2 (put/head/get/delete round-trip) | **성공** — 실제 API 호출 |
| Notion 페이지 생성 | **성공** — 실제 API 호출 (URL이 `app.notion.com`/`notion.so` 중 어느 쪽이든 통과하도록 테스트 수정됨) |
| Neon Postgres CRUD | **성공** — 실제 DB 연결 |

## blocked_by_user_setup 항목

**없음.** OpenAI/R2/Neon/Notion/Device Access Token 전부 `.env.local`에 채워져 있고, 위 e2e
검증에서 전부 실제로 성공했다.

## 외부 통합 테스트 상태 요약

| 구간 | 상태 |
|---|---|
| presign → R2 직접 업로드 | **실제 검증됨** (e2e) |
| R2 HeadObject 검증(validating) | **실제 검증됨** (e2e) |
| R2 다운로드 → OpenAI 전사(transcribing) | **실제 검증됨** (e2e, 3gp4 보정 포함) |
| 전사문 R2 저장 | **실제 검증됨** (e2e) |
| OpenAI Structured Outputs(summarizing) | **실제 검증됨** (e2e + 통합 테스트) |
| Postgres 저장 | **실제 검증됨** (e2e + 통합 테스트) |
| Notion 페이지 생성(publishing) | **실제 검증됨** (e2e — Notion API 재조회로 확인) |
| GET API 상태 조회 | **실제 검증됨** (e2e) |
| 재시도(`/retry`) | 코드 작성 + 단위 테스트(목 기반)만 완료, **실제 조건 미검증** (14.7 후속 과제) |
| 동일 noteId 중복 `POST /api/process` 방지 | **실제 검증됨** — `VercelWorkflowEngine` 기준, 동시 요청 2건 중 1건만 처리 시작, Notion 페이지 1개만 생성 (14.5) |
| `POST /api/process` → `VercelWorkflowEngine` 비동기 처리 전체 흐름(202 응답 → 폴링 → done) | **실제 검증됨** — 로컬 dev 서버(`PROCESSING_ENGINE=vercel-workflow`)에서 real e2e 2회 성공 (14번) |

## Phase 2 — 1단계: 배포·보안 아키텍처 설계 (완료, 설계 문서)

Phase 2의 첫 작업은 모바일 UI가 아니라 배포·보안 아키텍처 설계였다. 다음을 분석·설계해
`docs/DECISIONS.md` 13번에 기록했다.

1. 현재 17.4초 동기 처리 방식의 Vercel 배포 안전성 분석 → **짧은 녹음은 안전, 긴 녹음(최대 90분
   목표)은 안전하지 않음** (13.1)
2. Vercel 실행시간 제한을 고려한 비동기 처리 필요성 → **필요함, `VercelWorkflowEngine`으로 전환
   필요** (13.1) — **2단계에서 실제로 구현·검증 완료** (아래 참고)
3. 모바일 앱에 시크릿을 포함하지 않는 원칙 → 이미 지켜지고 있음, Vercel 환경변수 스코프 가이드로
   공식화 (13.2)
4. 시크릿은 Vercel 환경변수에서만 관리 → 위와 동일 (13.2)
5. `DEVICE_ACCESS_TOKEN` 프로덕션 하드닝 설계(타이밍 안전 비교, 로테이션, rate limit) (13.3) —
   설계만, 구현은 아직 (14.7 후속 과제)
6. Presigned URL 만료시간/파일 크기 제한/MIME 검증/요청 속도 제한 검토 → 대부분 이미 구현됨,
   **R2/OpenAI 크기 제한 불일치 발견**(13.4, 실제 설정 기준으로 25MiB 초과 200MiB 이하 파일이
   대상 — 정정 내용 아래 참고), rate limiting 미구현 확인·설계(구현은 아직)
7. 중복 process 요청 방지와 idempotency 재검토 → 이미 구현된 원자적 claim 방식이 프로덕션에도
   충분한지 분석 (13.5) — **2단계에서 VercelWorkflowEngine 기준으로 실제 검증 완료** (14.5)
8. 실패 재시도 및 처리 상태 조회 구조 재검토 → 폴링 기반 유지 권장, 비동기 전환 시 필요한 조정
   정리 (13.6)

## Phase 2 — 2단계: VercelWorkflowEngine 구현 (완료)

`workflow@4.6.2`("use workflow"/"use step")로 실제 비동기 처리 엔진(`VercelWorkflowEngine`)을
구현하고, `PROCESSING_ENGINE=vercel-workflow`로 띄운 로컬 dev 서버에서 real end-to-end로
검증했다 — 자세한 구현 내용, 스텝별 재시도 정책, 실제 검증 로그는 `docs/DECISIONS.md` 14번.

- `POST /api/process`가 이제 처리 완료를 기다리지 않고 `202 {noteId, status:"running",
  workflowRunId}`로 즉시 응답한다(엔진이 `LocalDirectProcessingEngine`일 때는 기존과 동일하게
  200 + 전체 노트를 반환 — 응답 형태는 `notes.status`가 종료 상태인지로 자동 판단).
- validate/transcribe/structure/publish/markDone 5개의 독립된 durable 스텝으로 분리했고, 각
  스텝은 `notes.completed_stages`를 스스로 다시 읽어 이미 끝난 단계를 건너뛴다.
- **R2 업로드 한도 정정**: 이전 절(13.4)이 "R2 30MB"로 설명한 것은 `lib/env.ts`의 코드
  기본값일 뿐이었고, 실제 `.env.local`에는 `R2_MAX_UPLOAD_BYTES=209715200`(200MiB)이 설정되어
  있었다. 이번 작업에서 이 값을 낮추지 않았다(90분 목표 유지) — R2(200MiB)/OpenAI(25MiB) 불일치
  자체는 여전히 남아있고, 근본 해법(오디오 분할 전사)은 후속 과제다(`docs/DECISIONS.md` 13.4,
  14.7).

Phase 2 3단계 이후 실행 순서와 남은 기술 위험은 `docs/DECISIONS.md` 14.7번 참고.

## Phase 2 — 3단계: Notion 중복 방지 보강 + Wiki 아키텍처 설계 (완료), 실제 Vercel 배포 (보류)

- **Notion 중복 생성 방지 2단계 보강** — `notionPageId`가 Neon에 기록되기 전에 실패하는 좁은
  창까지 막기 위해, `publishNoteToNotion()`이 새 페이지를 만들기 전에 Notion "App Note ID"
  속성으로 기존 페이지를 먼저 검색하도록 바꿨다(`lib/notion.ts`의 `findExistingPageByNoteId()`).
  찾으면 재사용, 못 찾을 때만 생성. 단위 테스트 2건 추가, 85/85 통과. 자세한 내용은
  `docs/DECISIONS.md` 15.1번.
- **`docs/WIKI_ARCHITECTURE.md` 신설** — R2/Neon/Notion/개인 Wiki 4계층 역할 분리,
  `KnowledgeArtifactV1` 데이터 계약, `knowledge_exports` 테이블 설계, idempotency 규칙, 핵심
  파이프라인과 분리된 Wiki Export Workflow 구조를 정의했다. 코드는 전혀 추가하지 않았다(설계
  문서만). 요약은 `docs/DECISIONS.md` 15.2번.
- **실제 Vercel 배포 검증 — 이번 턴에는 진행하지 않음.** Vercel CLI 인증(로그인 또는 Access
  Token)이 없어 시도 전에 막혔고, 사용자가 직접 "나머진 이따가 할게"로 보류를 선택했다. 다음
  작업 시 필요한 것: Vercel CLI 인증 → 프로젝트 연결 → 환경변수 14개 등록(`PROCESSING_ENGINE`은
  등록하지 않음) → Fluid Compute 확인 → 배포 → 14번에서 로컬로 했던 검증(e2e/202/polling/
  workflow 실행 내역/중복 요청/강제 실패 재시도)을 배포 URL 기준으로 재실행. 자세한 내용과
  등록할 환경변수 이름 목록은 `docs/DECISIONS.md` 15.3번.

## 모바일 UI 프로토타입 — "송터뷰" (완료, mock 데이터 전용)

`meeting-notes/mobile/`에 Expo + Expo Router + TypeScript 기반 Android 우선 모바일 앱을
신설했다. `backend/`는 전혀 수정하지 않았고, 이 프로토타입은 실제 API를 하나도 호출하지 않는다
— 전 화면이 mock repository/service로 동작한다. 자세한 내용은 `docs/DECISIONS.md` 16번,
실행 방법은 `mobile/README.md`.

- **브랜딩**: 앱 이름 "송터뷰"(영문 Songterview), slug `songterview`,
  `android.package: com.songterview.app`. "Meeting Notes"/"회의록 앱" 같은 임시 이름은 쓰지
  않았다. 아이콘/스플래시는 이번 단계에서 기본 Expo 아이콘을 그대로 쓴다(구조만 준비, 실제
  브랜드 이미지는 다음 단계).
- **패키지**: `expo 57.0.8`, `expo-router 57.0.8`, `react 19.2.3`, `react-native 0.86.0` 등
  — `expo install`로 SDK 57과 서로 호환되는 정확한 버전을 받았다. 전체 목록은
  `docs/DECISIONS.md` 16.1번.
- **필수 화면 7개 전부 구현**: 홈 / 녹음 유형 선택 / 녹음 중(+ 종료 확인 + 업로드 확인) / 업로드·
  처리 상태 / 회의록 목록 / 회의록 상세 / 설정(개발자 도구 포함).
- **mock 상태 제어**: `AudioRecorder`/`NotesRepository` 인터페이스와 mock 구현을 분리해 다음
  단계에 실제 구현으로 교체하기 쉽게 했다. `useMockProcessingRun` 훅이 backend의 durable step
  skip-재시도 정신을 목업으로 재현한다. 설정 화면의 "개발자 도구"에서 loading/success/error/
  retry/empty/offline 상태를 버튼으로 바로 확인할 수 있다.
- **Wiki 데이터 모델만 준비**: `NoteDetail.wikiExportStatus` 필드만 두고 실제 발행 기능은 없다
  — `docs/WIKI_ARCHITECTURE.md`의 "Wiki 실패가 처리 완료 상태에 영향을 주지 않는다" 원칙을
  화면 문구로도 재확인시킨다.
- **보안**: OpenAI/R2/Neon/Notion 키, `DATABASE_URL`은 어디에도 없음(grep으로 재확인).
  `EXPO_PUBLIC_API_BASE_URL` 자리만 준비(비어있음), `DEVICE_ACCESS_TOKEN` 관련 코드는 아예 없음.
- **검증**: `npm run typecheck`/`npm run lint` 통과. `npx expo export --platform android`로
  실제 Android 프로덕션 번들이 에러 없이 만들어지는 것을 확인했고, `npx expo start`로 개발
  서버를 띄워 Expo Go가 요청하는 것과 동일한 매니페스트·JS 번들이 200으로 정상 응답하는 것도
  확인했다(매니페스트에 브랜딩이 정확히 반영됨). **실제 Android 물리 기기로 Expo Go 접속은
  이 환경에 연결된 기기가 없어 직접 하지 못했다** — `mobile/README.md`에 QR 스캔 절차를
  문서화해 사용자가 직접 확인하도록 남겼다.
- **다음 단계 연결 지점**: 실제 마이크 녹음 모듈, `ApiNotesRepository`(실제 백엔드 호출),
  `POST /api/process` + 폴링 연동, Device Access Token 입력/SecureStore 저장 UI — 전부
  `mobile/README.md`에 목록화.
- **실제 갤럭시 기기 피드백 반영 (완료)**: 사용자가 실제 기기에서 확인한 뒤 발견한 문제들 —
  탭 아이콘 깨짐(이모지 유니코드 문자열 → `@expo/vector-icons` `MaterialIcons`로 교체),
  홈/설정 화면 제목 중복(본문 큰 제목 제거, 헤더만 유지), 녹음 버튼 아이콘 오해(마이크/사각형
  variant 분리), 인증 토큰 문구, 개발자 도구를 `__DEV__` 조건부로 숨김, 한국어 통일 재점검
  (Expo Router 기본 404 화면 한국어화 포함) — 를 전부 수정했다. "오른쪽 위 톱니바퀴 버튼"은
  코드에 실존하지 않았고 깨진 탭 아이콘을 오인한 것으로 추정된다(탭 아이콘 수정으로 함께
  해결). 자세한 내용은 `docs/DECISIONS.md` 16.10번.
- **Expo Go → Android Development Build 전환 (EAS 빌드 준비까지 완료)**: 실제 갤럭시에서
  Expo Go가 1~2초 후 반복 종료되는 현상(Metro/JS 오류 없음 → Expo Go 자체 네이티브 크래시로
  판단)에 대응해 `expo-dev-client 57.0.9`를 설치하고 `app.json` plugins에 추가, `eas.json`을
  신설했다(`development` 프로필: `developmentClient: true` + `distribution: internal` +
  `android.buildType: apk`). `app/`, `src/`의 화면 코드는 전혀 건드리지 않았다 — 순수하게
  네이티브 빌드 설정만 바꿨다. `npm run typecheck`/`lint`/`npx expo export` 전부 통과.
  **EAS 로그인과 실제 빌드는 사용자 단계로 남겼다**(이 환경에 `eas-cli` 미설치, `eas login`은
  브라우저 인증 필요). 자세한 내용과 다음 명령은 `docs/DECISIONS.md` 16.11번.
- **EAS Build "Install dependencies" 실패 수정 (완료)**: 사용자가 실제로 `eas build`를 실행하니
  `npm ci`가 `--legacy-peer-deps` 없이 실행돼 peer dependency 충돌로 설치 단계에서 실패했다.
  `mobile/.npmrc`(`legacy-peer-deps=true`)를 추가해 EAS 워커의 `npm ci --include=dev`도 로컬과
  동일한 설정을 쓰게 했다. `node_modules`를 지우고 `npm ci --include=dev`를 직접 실행해 EAS와
  같은 조건으로 성공을 재현했고, `package-lock.json`은 이번에도 변경되지 않았다(SHA-256 해시
  전후 동일 — lockfile 자체는 처음부터 문제가 없었다). `typecheck`/`lint`/`expo export` 전부
  재통과, 앱 코드는 손대지 않았다. 자세한 내용은 `docs/DECISIONS.md` 16.12번.
- **실제 갤럭시 Development Build UI/UX 개선 일괄 반영 (완료)**: 녹음 유형 선택 카드 선택 표시
  (파란 테두리+배경+체크 아이콘), 녹음 길이 공통 포맷터(`formatDurationLabel`, "강의 · 0분" 같은
  어색한 표현 제거), 다시 녹음 파괴적 동작 확인창, 처리 진행 화면 4단계 상태 구분(대기/진행 중/
  완료/실패, 아이콘·색상 포함) 및 동적 화면 제목, 회의록 상세의 "Wiki"→"위키" 통일·개발 전용
  안내 문구 `__DEV__` 조건부 처리·Notion 버튼 활성 스타일(아이콘+테두리)·자연스러운 mock
  제목, 전사문 펼침/접힘 기준 정리(220자, 버튼 문구 개선), 설정 화면 문구 간소화를 한 번에
  반영했다. `backend/`, 서비스 인터페이스, 라우트 구조는 전혀 건드리지 않았다.
  `typecheck`/`lint`/`expo export` 전부 통과. 자세한 내용은 `docs/DECISIONS.md` 16.13번.

## 모바일 — 실제 Production API 조회 연결 (완료, GET만)

`mobile/`에서 Mock 데이터 대신 실제 배포된 Production 백엔드를 조회할 수 있게 됐다. `backend/`는
전혀 수정하지 않았고, 실제 녹음·R2 업로드·`POST /api/process`·retry는 이번에도 포함하지 않았다
(사용자가 명시적으로 범위에서 제외함). 자세한 내용은 `docs/DECISIONS.md` 17번.

- **착수 전 확인한 차이**: (1) `docs/PHASE_STATUS.md`가 "Vercel 배포 보류"로 남아있었는데
  사용자는 배포 완료를 설명함 — git 커밋이 없어 교차 검증은 못 했지만 코드상 모순은 없어 사용자
  설명을 반영해 문서를 갱신했다. (2) 이전 세션에 "모바일에 토큰 입력/저장 UI를 만들지 않는다"는
  결정이 남아있어 CLAUDE.md(SecureStore 저장)와 충돌했다 — 사용자에게 확인해 **메모리 전용 보관**
  방식으로 확정했다.
- **데이터 소스**: 기본값은 여전히 Mock. 설정 화면의 `__DEV__` 전용 "개발자 도구 — 데이터 소스"
  에서 Mock/Production을 전환한다. Production 선택 시 개발용 인증값(Device Access Token)을
  마스킹된 입력창에 입력해야 하며, 이 값은 `src/state/dev-auth-store.ts`의 메모리 상태에만
  존재한다 — 파일/AsyncStorage/로그 어디에도 저장하지 않고, 앱 재시작이나 개발 서버 재연결 시
  사라진다. 토큰이 없으면 API 클라이언트가 요청 자체를 시도하지 않고 안내 문구를 보여준다.
- **API 클라이언트**: `src/services/api-client.ts`(공통 GET, 10초 타임아웃, 401/404/5xx/네트워크/
  타임아웃을 `ApiClientError`로 통일), `src/services/health-check.ts`(`GET /api/health`, 인증
  불필요, 연결됨/실패만 표시).
- **저장소**: `src/services/api-notes-repository.ts`(기존 `NotesRepository` 인터페이스 구현),
  `src/services/active-notes-repository.ts`(mode에 따라 mock/api 중 선택). 홈·목록·상세 화면 모두
  `mockNotesRepository` 직접 import를 제거하고 `useActiveNotesRepository()`를 쓴다.
- **응답 검증/매핑**: `src/services/note-mapping.ts`에 zod로 backend `PublicNote` 응답을 검증하고
  기존 모바일 `NoteSummary`/`NoteDetail` 타입으로 매핑한다. **알려진 한계**: backend 공개 API가
  아직 `recordedAt`/`durationSeconds`/전사문 원문을 반환하지 않아 각각 `createdAt` 근사값/`0`/빈
  문자열로 채운다 — 실제 값이 필요하면 backend `PublicNote`에 필드 추가가 필요하다(이번 범위
  밖, `docs/DECISIONS.md` 17.4번).
- **화면 상태**: 로딩/빈 목록/네트워크 오류/401/서버 오류/당겨서 새로고침(홈·목록)/상세 재조회
  실패 후 재시도를 모두 연결했다. 목록 화면의 기존 `?empty=1`/`?error=1`/`?offline=1` 개발자
  미리보기 분기는 그대로 유지된다.
- **새 의존성**: zod 4.4.3(mobile) — 순수 JS라 네이티브 빌드에 영향 없음. 그 외 새 패키지 없음
  (`expo-secure-store` 등 영구 저장용 네이티브 패키지는 메모리 전용 결정에 따라 설치하지 않음).
- **검증**: `npm run typecheck`/`npm run lint`/`npx expo export --platform android` 전부 통과.
  토큰/Authorization 헤더를 로그로 출력하는 코드가 없음을 grep으로 재확인.
- **Fast Refresh만으로 충분** — 새 네이티브 패키지가 없어 기존 Development Build를 다시 만들
  필요가 없다.

## 모바일 — 실기기 버그 수정: Production 목록 조회가 항상 "네트워크 오류"로 표시되던 문제 (완료)

원인은 Device Access Token을 trim하지 않아 `Authorization` 헤더 값이 깨지고, RN의 fetch가
서버에 도달하기도 전에 reject되어 실제 원인(401/스키마 불일치/5xx)과 무관하게 전부 "네트워크
오류"로 보고되던 것이었다. 저장/사용 양쪽에서 공백을 제거하도록 고치고, 오류 문구를 401/타임아웃·
네트워크/스키마 검증 실패/5xx/토큰 없음 5가지로 구분했다. 설정 화면의 "서버 연결 확인"도 2단계
(`/api/health` → Production+토큰 있으면 `/api/notes?limit=1`까지)로 강화했다. 자세한 내용은
`docs/DECISIONS.md` 18번. `typecheck`/`lint`/`expo export` 전부 통과, 새 네이티브 패키지 없음
(Fast Refresh로 충분).

## 모바일 — 개발용 인증값 저장 방식 전환: 메모리 전용 → expo-secure-store (완료)

이전 절의 "메모리 전용 보관" 결정은 **폐기**됐다 — 앱을 재시작할 때마다 토큰을 다시 입력해야
하는 불편 때문에, `expo-secure-store`(Android Keystore 암호화 저장소)에 영구 저장하는 방식으로
바꿨다. 여전히 개발/테스트 목적이며, 정식 출시 인증 방식은 Firebase App Check / Play Integrity로
교체할 예정이라는 원칙은 유지된다. 자세한 내용은 `docs/DECISIONS.md` 19번, CLAUDE.md에도 이
결정 갱신을 반영했다.

- **새 패키지**: `expo-secure-store@~57.0.1`(`npx expo install`로 SDK 호환 버전 자동 선택).
  설치 시 `app.json` `plugins`에 `expo-secure-store`가 자동 추가됐다.
- **저장 키**: `songterview.devAccessToken`(토큰), `songterview.dataSource`(`"mock"`/
  `"production"`만 허용). 둘 다 `requireAuthentication: false`.
- **`dev-auth-store.ts`**: 동기 메모리 스토어에서 `hydrated`/`persistError`를 포함한 비동기
  hydration 스토어로 재작성. `app/_layout.tsx`가 앱 시작과 동시에 `hydrateDevAuthState()`를
  호출한다. 저장/복원 실패해도 앱이 죽지 않고 `persistError` 문구만 남는다.
  `console.*`로 토큰/SecureStore 값을 출력하는 코드 없음(grep 재확인).
- **API 클라이언트**: hydration이 끝나기 전에는 요청 자체를 시도하지 않고 `TOKEN_NOT_READY`
  내부 오류로 구분한다.
  화면(홈/목록/상세)도 `hydrated`를 조회 조건에 추가해, 복원 중에는 로딩 상태를 유지하고
  복원이 끝나면(자동으로) 조회를 시작한다 — 앱 재실행 후 저장된 Production 설정이 있으면
  별도 조작 없이 바로 실제 데이터를 불러온다.
- **설정 화면**: 저장된 토큰의 실제 값은 다시 보여주지 않고 "인증값 저장됨" 상태만 표시하며,
  "변경"(새 입력)/"삭제" 버튼과 "저장" 버튼(키 입력마다 자동 저장하지 않음)을 제공한다.
- **검증**: `npm run typecheck`/`npm run lint`/`npx expo export --platform android` 전부 통과.
- **새 EAS Development Build 필요** — `expo-secure-store`는 네이티브 모듈이라 기존 실기기의
  Development Build 바이너리에는 포함되어 있지 않다. `npx eas build --profile development
  --platform android`로 새 APK를 만들어 재설치해야 실제로 동작한다. Fast Refresh만으로는
  반영되지 않는다(이전 zod 추가와 다른 점).

## 모바일 — 실제 녹음·업로드·처리 흐름 연결 (완료)

녹음 유형 선택 → 실제 마이크 녹음 → 일시정지/재개 → 종료 → R2 업로드 → `POST /api/process` →
상태 폴링 → 완료된 실제 회의록 상세 이동까지 최종 사용자 흐름 전체를 연결했다. `backend/`는
전혀 수정하지 않았다. 자세한 내용은 `docs/DECISIONS.md` 20번.

- **새 네이티브 패키지**: `expo-audio@~57.0.3`(실제 녹음), `expo-crypto@~57.0.1`(noteId용
  `randomUUID()`), `expo-file-system@~57.0.1`(파일 확인/바이너리 업로드). `app.json`의
  `expo-audio` 플러그인에 마이크 권한 문구·`recordAudioAndroid`·`enableBackgroundRecording`을
  명시적으로 설정해, 백그라운드 녹음 시 foreground service 알림이 정상적으로 뜨도록 했다.
- **녹음 포맷**: mono, 16kHz, 32kbps AAC, `.m4a`(PROJECT_SPEC 5.1 그대로). `RecordingOptions`
  타입 정의를 직접 확인해 실제 지원 필드만 채웠다.
- **업로드**: presigned PUT + `expo-file-system`의 `File.upload()`로 바이너리 그대로
  전송(base64/multipart 금지). 로컬 파일은 `POST /api/process`가 성공적으로 응답을 반환한
  뒤에만 삭제한다 — 업로드/처리 시작 실패 시에는 재시도할 수 있도록 남겨둔다.
- **파일 크기 제한**: 24 MiB(`MAX_RECORDING_UPLOAD_BYTES`) — **임시 제한이며,
  `R2_MAX_UPLOAD_BYTES`(backend 저장소 상한, 200MiB)와는 다른 개념**이다. 초과 시 업로드를
  시도하지 않고 안내 문구만 보여준다.
- **장시간 녹음 분할 전사는 이번 작업에서 구현하지 않았다** — 24MiB(대략 100분 분량) 이하
  단일 파일만 지원한다. 분할 처리는 후속 과제로 남는다(아래 "후속 과제" 참고).
- **처리 상태 폴링**: `GET /api/notes/:id` 2초 간격, 백그라운드 시 중단·활성화 시 즉시 재개,
  10분 타임아웃, unmount 시 타이머/요청 정리, 같은 noteId 중복 폴링 방지. backend 공개 API가
  `completedStages`를 반환하지 않으므로, 화면에 보여줄 "지나온 단계"는 `status`의 고정 진행
  순서에서만 파생시킨다(임의로 완료 처리하지 않음).
- **Production/Mock 분기**: Mock 선택 시 기존 목업 흐름 그대로, Production 선택 시에만 실제
  API를 호출한다. 업로드 화면은 두 훅(`useRealProcessingRun`/`useMockProcessingRun`)을
  완전히 분리된 컴포넌트로 분기해, Mock 모드에서 실제 훅의 `useEffect`가 실행되며 API를
  호출해버리는 사고를 코드 구조로 차단했다.
- **오류 문구**: 마이크 권한 거부/녹음 시작 실패/녹음 파일 없음/파일 크기 초과/인증 오류/
  presign 실패/R2 업로드 실패/처리 시작 실패/처리 중 서버 오류/처리 시간 초과/네트워크 오류를
  모두 구분해서 표시한다. 비밀값·서버 응답 원문은 노출하지 않는다.
- **단위 테스트 인프라 신규 추가**: mobile에 테스트 러너가 없어 `vitest`(devDependency, 순수
  JS라 네이티브 아님)를 새로 설치했다. 파일 크기 제한/process 응답 판별/폴링 종료 조건/오류
  문구 매핑 등 순수 로직 53개 테스트 전부 통과.
- **검증**: `npm run typecheck`/`npm run lint`/`npm run test`(53/53)/
  `npx expo export --platform android` 전부 통과.
- **새 EAS Development Build 필요** — 이번에 추가한 3개 패키지 모두(대부분) 네이티브 모듈이라
  기존 Development Build로는 동작하지 않는다. `npx eas build --profile development --platform
  android`로 다시 빌드해야 한다.

## 후속 과제 (이번 범위에 포함하지 않음)

- **장시간 녹음 분할 전사**(24MiB/약 100분 초과 시 조각내어 순차 전사, PROJECT_SPEC 7장) —
  2026-07-26 감사에서 mobile/backend 모두 여전히 미구현임을 재확인했다. 방향은 **R2에 저장된
  원본 오디오를 기준으로 backend가 분할 → 조각별 전사 → 시간순 병합**이며, 모바일이 아니라
  backend 쪽 작업이 될 예정이다(아직 설계 문서도 없음).
- 화자 분리.
- 녹음 파일 재생 UI.
- 정식 출시 인증 방식(Firebase App Check / Play Integrity)으로 개발용 Device Access Token
  방식 교체.
- 앱스토어(Play Store) 배포.
- private Git Wiki export(`docs/WIKI_ARCHITECTURE.md` 설계만 존재, 코드 없음).

## 새 Development Build 착수 전 최종 감사 + OpenAI 요약 모델 변경 (완료)

새 EAS Development Build를 만들기 전에 사용자 요청으로 최종 감사와 모델 교체를 진행했다.
기존 모바일 녹음·업로드 코드는 재작성하지 않았고, 장시간 자동 분할도 이번에는 구현하지
않았다. 자세한 내용은 `docs/DECISIONS.md` 21번.

- **녹음 확장자 감사**: `real-audio-recorder.ts`/`upload-service.ts`/presign 요청 fileName·
  contentType을 다시 읽어 확인한 결과 처음부터 `.m4a`/`audio/mp4`/AAC/mono/16kHz/32kbps로
  정확했다 — 이전 완료 보고 텍스트에서만 표기가 어긋났을 뿐 **코드 수정은 없었다.**
- **24MiB 처리 감사**: 제한값(`24 * 1024 * 1024`), R2 업로드 전 차단, 안내 문구, 녹음 자체
  자동 미중단, mobile/backend 분할 코드 없음 — 전부 코드 기준으로 재확인, 문서와 일치, 코드
  변경 없음.
- **요약 모델 변경**: `OPENAI_SUMMARY_MODEL`을 `gpt-5-mini` → **`gpt-5.4-mini`**로 변경
  (`backend/.env.local`, Vercel Production 모두 갱신). `OPENAI_TRANSCRIBE_MODEL=whisper-1`은
  그대로 유지.
- **reasoning 설정**: `structureMeetingNotes()`는 원래부터 Responses API였다. openai SDK
  타입(`Shared.Reasoning`/`ReasoningEffort`)으로 실제 지원 값을 확인한 뒤
  `reasoning: { effort: "low" }`를 새로 추가했다(기존에 이 파라미터 자체가 없었음).
  Structured Outputs·출력 스키마·파싱 로직은 그대로다.
- **회귀 테스트**: `npm run verify:openai-summarize`(동일 샘플 전사문, 실제 API 호출)로
  `gpt-5.4-mini` 호출 성공, 기존 JSON 구조(title/summary/keyPoints/actionItems/contentType)
  유지, 한국어 출력, refusal 없음을 확인. Production 데이터는 재처리하지 않았다.
- **검증/배포**: backend `typecheck`/`lint`/`test`/`build` 전부 통과, Vercel Production
  재배포 완료, `GET /api/health` 정상(`configured.openai: true`, 실제 값은 노출 안 됨).
  mobile은 이번에 코드 변경이 없어 회귀 없음(`typecheck`/`lint`/`test`/`expo export` 재확인).
- **새 Development Build**: 이번 작업은 backend와 문서만 변경했고 mobile 코드는 변경하지
  않았다 — 이전에 안내한 `npx eas build --profile development --platform android`를 그대로
  진행하면 된다.

## 송터뷰 Android 빠른 녹음 (완료 — 코드/자동화 테스트/임시 prebuild 검증까지, 실기기 확인은 별도)

갤럭시 측면 버튼 두 번 누르기/Android App Shortcut → `songterview://record?autostart=true` →
유형 선택 생략 → 실제 녹음 화면 자동 진입 → hydration/인증/권한 확인 → 약 1초 후 자동 녹음
시작 → 성공 시 haptic까지 연결했다. 위 "후속 과제" 목록에 있던 항목을 이번에 구현했다.
`backend/`는 수정하지 않았다. 자세한 내용은 `docs/DECISIONS.md` 22번.

- **감사 우선**: 코드 대규모 수정 전에 기존 구조(Expo Router/scheme/권한/인증/enum/녹음 상태
  등)를 먼저 감사해 이미 있는 것은 재사용하고, 없는 것만 최소로 추가했다. 감사 중
  `useAudioRecorder.ts`가 hydration 완료 전 렌더에서 mode를 "mock"으로 영구 고정할 수 있는
  기존 잠재 버그를 발견해 함께 최소 수정했다(빠른 녹음의 콜드 스타트 경로에서 실제로 드러날
  수 있어 이번 범위에 포함).
- **새 파일**: `app/record/index.tsx`(gateway route), `src/services/quick-record.ts`,
  `src/services/quick-record-auto-start.ts`, `src/services/haptics.ts`,
  `src/state/recording-session.ts`, `mobile/plugins/withQuickRecordShortcut.js` + 대응
  테스트 4개.
- **딥링크**: 별도 Linking 리스너 없음(Expo Router가 이미 처리). gateway route가 유일한
  진입점이고, 외부 URL은 `autostart`만 읽는다(`type`/`token`/`dataSource`/`noteId` 등은 아예
  안 읽음).
- **진행 중 세션 보호**: 아주 얇은 전역 플래그(`recording-session.ts`)로 이미 녹음 중이면
  gateway route가 아무것도 만들지 않고 그대로 되돌아간다.
- **중복 방지**: 1.5초 deduplication window(`QUICK_RECORD_DEDUPE_WINDOW_MS`) + 여러 ref 기반
  가드. 동일 URL을 영구 차단하지 않는다(창이 지나면 새 요청으로 허용, 테스트로 확인).
- **Mock/Production**: 기존 `useAudioRecorder()` 분기 그대로 재사용 — Mock 모드에서는 실제
  권한 요청 자체를 안 한다(테스트로 확인).
- **haptic**: `expo-haptics`(신규 설치) `impactAsync(Light)`, 녹음 시작 성공 후에만, 실패해도
  무시.
- **Android App Shortcut**: 재실행 가능한 config plugin으로 `res/xml/shortcuts.xml`+문자열
  리소스+MAIN Activity manifest metadata를 생성/연결. 임시 디렉터리에 프로젝트를 복사해
  `expo prebuild`를 두 번(clean 1회 + `--no-clean` 1회) 실제로 실행해 생성 결과와 재실행
  안전성(중복 없음)까지 확인했다 — 원본 프로젝트는 건드리지 않았다.
- **검증**: `npm run typecheck`/`lint` 통과, `npm run test` **96/96 통과**(테스트 작성 중
  dedup 로직의 실제 초기 상태 버그 하나 발견·수정), `npx expo export --platform android` 성공,
  `npx expo config --type public`에서 scheme 확인.
- **새 EAS Development Build 필요** — `expo-haptics` + scheme/config plugin/manifest
  metadata/XML·문자열 리소스가 추가됐다.
- **실기기에서만 확인 가능**: 갤럭시 측면 버튼 두 번 누르기 메뉴에 "녹음 바로 시작"이 세부
  기능으로 노출되는지는 기종/One UI 버전에 따라 다르며, 이 환경엔 연결된 기기가 없어(adb도
  PATH에 없음) 실행하지 못했다 — App Shortcut 롱프레스 노출과 딥링크 자동 시작 전체 흐름
  모두 실기기 확인이 필요하다.

---

# 과거 기록 (Phase 0 / Phase 0.5, Phase 1 착수 이전 스냅숏)

아래는 Phase 0.5 완료 시점까지의 기록이다. 삭제하지 않고 그대로 남겨둔다. 현재 상태는 위 섹션을
기준으로 한다.

## npm 검증 스크립트 환경변수 로딩 수정

`backend/package.json`의 로컬 검증 스크립트 7개(`verify:env`, `verify:openai`, `verify:openai-models`,
`verify:openai-summarize`, `verify:notion`, `verify:r2`, `verify:db`)를 `node --env-file=.env.local
--import tsx scripts/....ts` 형태로 바꿨다. 기존 `tsx scripts/....ts` + 스크립트 내부 `import
"dotenv/config"` 조합에서는 `npm run` 경유 시 `.env.local` 값이 로드되지 않는 문제가 있었다. `next
dev`/`next build` 등 Next.js 런타임과 Vercel 배포 코드는 건드리지 않았다 (Next.js는 원래부터
`.env.local`을 자동으로 읽는다). `verify:workflow`는 `.env.local`의 서비스 자격증명을 쓰지 않아
그대로 뒀다. 자세한 원인과 근거는 `docs/DECISIONS.md` 10.1~10.2번.

수정 후 `npm run verify:env`를 실행하자 OpenAI 그룹이 정상적으로 ✅로 바뀌었다 — 이 변화 자체가
수정 전에는 값이 있어도 로딩이 안 됐다는 증거다.

## R2 코드 검증 결과

| 항목 | 결과 |
|---|---|
| `lib/storage.ts`의 `ObjectStorage`/`R2ObjectStorage` | 작성 완료, backend 빌드에 포함되어 typecheck/lint/build 통과 |
| `POST /api/r2/upload-url` | 작성 완료 (Device Token 검증, noteId/contentType/contentLength 검증, pathname 서버 생성, presigned URL 발급) |
| `POST /api/r2/confirm-upload` | 작성 완료 (HeadObject로 존재/pathname/크기/타입 재확인 후에만 `confirmed: true` 반환) |
| `scripts/verify-r2.ts` | 작성 완료. 실행하면 grouped env 검증 → `blocked_by_user_setup` (R2 자격증명 없음, 아래 참고) |
| `backend tsc --noEmit` | 통과 |
| `backend eslint .` | 통과 |
| `backend next build` | 성공 — 라우트 목록에 `/api/r2/upload-url`, `/api/r2/confirm-upload`가 포함되고 `/api/blob-*` 라우트는 더 이상 없음 (experiments/로 이동됨) |

## OpenAI 단일화 코드 검증 결과

| 항목 | 결과 |
|---|---|
| `lib/openai.ts`의 `structureMeetingNotes()` (responses.parse + zodTextFormat, `store: false`) | 작성 완료, backend 빌드에 포함되어 typecheck/lint/build 통과 |
| `lib/env.ts`에서 `anthropicEnvSchema`/`loadAnthropicEnv` 제거, `allEnvGroups`에서 `anthropic` 제거 | 완료 — `verify:env` 실행 결과에서 Anthropic 그룹이 더 이상 나타나지 않음 |
| `backend/package.json`에서 `@anthropic-ai/sdk` 제거, `verify:anthropic` 스크립트 제거 | 완료. `npm install` 후 확인 |
| `scripts/verify-openai-summarize.ts` (신규) | 작성 완료. 실행하면 `blocked_by_user_setup` (OPENAI_API_KEY 없음, 아래 참고) |
| Anthropic 코드(`lib/anthropic.ts`, `scripts/verify-anthropic.ts`) | 삭제하지 않고 `experiments/anthropic/`로 이동 완료. README.md에 복원 절차 기록 |
| `backend tsc --noEmit` / `eslint .` / `next build` | 모두 통과 (Anthropic 제거 후 재실행 확인) |

### 모델 기본값 제거 (사용자 지적 반영)

`OPENAI_SUMMARY_MODEL`에 검증되지 않은 채 넣었던 기본값 `gpt-5.6-terra`를 제거했다. `OPENAI_TRANSCRIBE_MODEL`,
`OPENAI_SUMMARY_MODEL` 모두 이제 기본값이 없고, 값이 없으면 `loadOpenAIEnv()`가 명확한 설정 오류로
실패한다 (`verify:env` 실행 결과에서 실제로 두 변수가 에러 목록에 나타나는 것을 확인함 — 이전에는
기본값이 있어 에러로 잡히지 않았다). 모델명을 코드에 하드코딩한 곳이 없는지 backend 전체를
`grep`으로 재확인했다 (`lib/openai.ts`, `lib/env.ts` 외 어디에도 없음).

`backend/scripts/list-openai-models.ts`(`npm run verify:openai-models`)를 추가했다. `/v1/models`를
호출해 GPT 계열/Whisper·Transcribe 계열만 걸러서 보여주고, 전체 목록은 출력하지 않으며 API 키도
출력하지 않는다. 자세한 배경은 `docs/DECISIONS.md` 9.6번.

### Structured Outputs — 로컬 스키마 점검 + 실제 API 호출 **모두 성공**

`npm run verify:openai-summarize`는 0단계로 `zodTextFormat`이 만든 JSON Schema를 로컬에서 먼저
점검하고(네트워크 불필요), 이어서 실제 Responses API를 호출한다. 이번에 `OPENAI_API_KEY`가 채워진
상태로 실행해 전체 과정이 성공한 것을 확인했다.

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
  summary: 신규 캠페인 시작일을 8월 첫째 주로 확정하고, 배너 디자인 시안 3개를 이번 주 금요일까지
  이서연 씨가 제출하기로 했음. 예산은 이미 승인되었고, 시안 제출 후 다음 주 월요일에 최종안을
  확정하기로 함.
  keyPoints: [4개 항목 — 시작일 확정, 시안 제출 담당/기한, 예산 승인 완료, 후속 회의 일정]
  actionItems: [
    { "task": "배너 디자인 시안 3개 제작 및 공유", "owner": "이서연", "dueDate": "이번 주 금요일" },
    { "task": "시안 확인 후 최종안 확정 회의 개최", "owner": null, "dueDate": "다음 주 월요일" }
  ]
  contentType: meeting

[verify-openai-summarize] 성공.
```

확인된 항목 (사용자 요청 6개 전부):

| 항목 | 결과 |
|---|---|
| Responses API 실제 호출 | 성공 |
| `store: false` 적용 | 적용됨 (요청 옵션으로 확인) |
| `response.output_parsed` 정상 반환 | 성공 (null 아님, 스키마 일치) |
| title/summary/keyPoints/actionItems/contentType 반환 | 5개 필드 모두 정상 반환, 내용도 전사문 반영 |
| Zod 재검증 통과 | 통과 (예외 없음) |
| refusal 없음 | 없음 |

사용 모델: `OPENAI_SUMMARY_MODEL=gpt-5-mini` (`npm run verify:openai-models`로 이 계정에서 사용 가능한
102개 GPT 계열 모델 중 선택). 전문은 `docs/DECISIONS.md` 10.3번.

### 음성 전사 — "400 Invalid file format" 진단 후 실제 성공

`npm run verify:openai -- ./test-fixtures/sample.m4a`를 처음 실행했을 때 `400 Invalid file format`
오류가 발생했다. 진단 결과 파일 자체(오디오 코덱 AAC-LC, MP4 컨테이너 구조)는 완전히 정상이었고,
원인은 파일의 `ftyp` major_brand가 `"3gp4"`(3GPP 계열)로 잘못 표기되어 있어 OpenAI 쪽 형식 판별
로직이 거부한 것이었다 — 이 Android 녹음 앱의 알려진 특이 동작으로 보인다. `lib/openai.ts`에
`fixM4aContainerBrandIfNeeded()`를 추가해 `.m4a` + `3gp*` 브랜드 조합일 때만 major_brand 4바이트를
`"M4A "`로 고쳐서 업로드하도록 수정했다 (오디오 데이터는 전혀 건드리지 않음). 진단 과정과 근거는
`docs/DECISIONS.md` 11번에 상세히 기록했다.

수정 후 실제로 성공했다:

```
[verify-openai] 파일 크기: 168.6 KB
[verify-openai] 모델: whisper-1
[verify-openai] 컨테이너 브랜드 보정 적용됨 (ftyp major_brand가 3gp 계열이라 M4A로 고쳐서 전송).
[verify-openai] 전사 결과:

해봤어요. 그 다음에 이제 전형적인 예측모드로 돌려. 아직 결과물은 아직 안나왔지만 넣고 그냥 바꿔서
이렇게 성적 힙합에이킹 있으니까

[verify-openai] 성공.
```

`npm run verify:openai-summarize`를 재실행해 이번 수정이 구조화 경로에 회귀를 일으키지 않았음도
확인했다.

## Expo 번들 검증 결과

| 항목 | 결과 |
|---|---|
| mobile-lab `package.json`에서 `@vercel/blob` 의존성 제거 | 완료. `npm install` 후 `package.json`/`package-lock.json`에서 확인 |
| mobile-lab `tsc --noEmit` | 통과 |
| mobile-lab `npx expo export --platform android` | **성공** — 584 modules, 1.5MB Hermes 번들. `@vercel/blob/client`가 더 이상 import되지 않으므로 Phase 0에서 발견된 `crypto` 모듈 해석 오류가 재현되지 않음 |
| App.tsx의 R2 업로드 흐름(테스트 파일 생성 → upload-url 요청 → PUT → confirm-upload) | 코드/타입 레벨로만 검증됨. 실제 네트워크 왕복은 아래 "실제 기기 검증" 항목 참고 |

## 실제 기기(Android)에서 필요한 검증

Expo export/typecheck만으로는 확인할 수 없고, 실 기기 또는 에뮬레이터 + 실행 중인 backend 서버가 필요하다.

1. `mobile-lab`을 EAS 개발 빌드 또는 Expo Go로 실제 기기에 설치
2. 화면에 backend URL(같은 네트워크의 PC IP:3000)과 Device Access Token 입력
3. 1MB / 5MB / 20MB 버튼을 각각 눌러 다음을 눈으로 확인
   - `upload-url` 요청이 성공하고 presigned URL이 발급되는지
   - `expo-file-system.uploadAsync`의 PUT이 실제 모바일 네트워크(Wi-Fi/LTE)에서 200번대 응답을 받는지
   - `confirm-upload`가 `confirmed: true`와 올바른 `contentLength`를 반환하는지
4. 20MB 업로드가 셀룰러 환경에서도 타임아웃 없이 끝나는지 (Wi-Fi와 별도로 확인 권장)
5. 업로드 중 화면을 끄거나 앱을 백그라운드로 보냈을 때의 동작 (Phase 0.5 App.tsx는 이 시나리오를
   처리하지 않는 디버그 화면이므로 실패해도 예상된 결과 — 정식 업로드 큐는 Phase 2/3 범위)

Phase 0.5에서는 실제 Android 기기가 없어 이 항목들을 직접 실행하지 못했다. 위 절차를 문서화하는 것까지가
이번 범위다.

## 실계정 검증 결과

`backend/.env.local`에 `OPENAI_API_KEY`, `OPENAI_TRANSCRIBE_MODEL=whisper-1`,
`OPENAI_SUMMARY_MODEL=gpt-5-mini`가 채워져 있어 OpenAI 관련 검증은 실제로 실행됐다. 나머지 서비스는
아직 값이 비어 있어 `blocked_by_user_setup`이다.

| 서비스 | 상태 | 실행 명령 |
|---|---|---|
| OpenAI 모델 조회 | **성공** — 총 123개 모델 확인 (GPT 계열 102개, Whisper/Transcribe 계열 7개) | `npm run verify:openai-models` |
| OpenAI (구조화, Structured Outputs) | **성공** — 실제 API 호출, `output_parsed` 정상 반환, Zod 재검증 통과, refusal 없음 | `npm run verify:openai-summarize` |
| OpenAI (전사) | **성공** — 초기 `400 Invalid file format`을 진단(ftyp major_brand `3gp4` 문제)해 수정 후 재실행 성공 (`docs/DECISIONS.md` 11번) | `npm run verify:openai -- ./test-fixtures/sample.m4a` |
| Notion | `blocked_by_user_setup` (API 키/데이터베이스 없음) | `npm run verify:notion` |
| Neon Postgres | `blocked_by_user_setup` (`DATABASE_URL` 없음) | `npm run verify:db` |
| Cloudflare R2 | `blocked_by_user_setup` (R2 자격증명 없음) | `npm run verify:r2` |

Anthropic은 Version 0.1에서 선택 사항으로 전환되어 이 표에서 제외했다 (`experiments/anthropic/` 참고,
다시 검증하려면 README.md의 복원 절차를 먼저 따라야 한다).

## blocked_by_user_setup 항목 (사용자가 준비할 것)

1. ~~**OpenAI**~~ — 완료 (`OPENAI_API_KEY`, `OPENAI_TRANSCRIBE_MODEL`, `OPENAI_SUMMARY_MODEL` 모두 설정됨, 구조화·전사 실제 호출 모두 성공)
2. **Notion**: Integration 생성 + 데이터베이스 연결 → `NOTION_API_KEY`, `NOTION_DATABASE_ID`(또는 `NOTION_DATA_SOURCE_ID`), `NOTION_VERSION`(비워두면 `2026-03-11`)
3. **Neon Postgres**: 프로젝트 생성 → `DATABASE_URL`
4. **Cloudflare R2**: 계정 생성 → Bucket 생성(Private) → API 토큰(Access Key/Secret) 발급 →
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`
5. **기기 접근 토큰**: `openssl rand -hex 32` → `DEVICE_ACCESS_TOKEN`
6. (선택) 실제 Android 기기 또는 에뮬레이터 — 위 "실제 기기 검증" 항목용
7. (선택, Version 0.1에는 불필요) Anthropic API 키 — `experiments/anthropic/`을 되살릴 때만

### 다음 실행 명령

```bash
cd backend
# OpenAI(모델 조회/구조화/전사)는 모두 완료됨. 나머지 서비스는 .env.local에 값 채운 뒤 실행
npm run verify:notion
npm run verify:r2

npm run db:generate
npm run db:migrate
npm run verify:db

npm run dev                         # 다른 터미널에서 유지
npm run verify:workflow             # 위 dev 서버가 떠 있어야 함
```

## Phase 1 진입 가능 여부

**게이트 조건은 충족됐지만, 아직 진입하지 않는다.**

이전 요청이 명시한 Phase 1 진입 게이트는 다음 두 가지가 모두 실제 API 호출로 성공하는 것이었다.

| # | 조건 | 상태 |
|---|---|---|
| 1 | OpenAI Structured Outputs 구조화 호출 성공 | **성공** — `npm run verify:openai-summarize` 실행 결과 `output_parsed` 정상 반환, Zod 재검증 통과, refusal 없음, `store: false` 적용 확인 (위 "Structured Outputs" 절 참고) |
| 2 | 실제 m4a 음성 파일 전사 성공 | **성공** — `400 Invalid file format` 진단·수정 후 `npm run verify:openai -- ./test-fixtures/sample.m4a` 실행 결과 정상 전사, "성공" 출력 확인 (위 "음성 전사" 절, `docs/DECISIONS.md` 11번) |

두 조건 모두 실제 API 호출로 확인됐다. 그럼에도 **Phase 1을 시작하지 않는다** — 이번 요청은
"verify-openai.ts의 파일 업로드 방식만 진단하고 수정"하는 것으로 범위가 명시적으로 한정되어 있고,
사용자가 별도로 Phase 1 착수를 지시하지 않았다.

참고로 Phase 0.5의 나머지 코드/빌드 레벨 조건(Expo에 Vercel Blob 의존성 없음, presigned PUT API 구현,
5MB 초과 파일이 Vercel Function 본문을 거치지 않음, R2 HeadObject 서버 검증 가능, OpenAI 단일화 코드
반영, 검증되지 않은 모델 기본값 제거, npm 스크립트 환경변수 로딩 수정)은 모두 충족된 상태다. Notion,
R2, Neon Postgres 실계정 검증과 실제 Android 기기 업로드 테스트는 이번 요청의 Phase 1 게이트에는
포함되지 않았지만, Phase 1 착수 전 별도로 마무리하는 것을 권장한다 (CLAUDE.md 15번 원칙).

(Anthropic 관련 검증은 Version 0.1에서 선택 사항이므로 Phase 1 진입 조건에서 제외한다.)

사용자가 Phase 1 착수를 지시하면 `/api/r2/upload-url`·`/api/r2/confirm-upload`를 정식
`/api/upload`·`/api/process` 흐름에 연결하고, notes 테이블 상태 갱신(각 라우트에 남겨둔
`TODO(Phase 1)` 주석 위치)과 `fixM4aContainerBrandIfNeeded()` 같은 실전 보정 로직을 파이프라인에
반영하는 것으로 이어갈 수 있다.
