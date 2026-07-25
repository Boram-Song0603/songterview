# Meeting Notes App 개발 지침

이 프로젝트는 Android 폰으로 회의나 강의를 녹음하면 자동으로 전사·요약하여 Notion에 등록하는 개인용 앱이다.

상세 요구사항은 다음 문서를 기준으로 한다.

@docs/PROJECT_SPEC.md

## 우선 적용할 기술 결정

PROJECT_SPEC.md와 아래 내용이 충돌하면 아래 지침을 우선한다.

1. **오디오/전사문 저장소는 Cloudflare R2다 (Vercel Blob 아님).** Phase 0에서 Vercel Blob 클라이언트
   SDK가 Expo/Hermes에서 번들링되지 않고, 서버 릴레이 방식은 Vercel Function 요청 본문 한도(~4.5MB) 때문에
   실제 녹음 파일에 쓸 수 없다는 것이 확인되어 폐기했다 (docs/DECISIONS.md 참고). 관련 실험 코드는
   삭제하지 않고 `experiments/vercel-blob/`에 보관한다.
2. 노트 상태, 제목, 요약, 오류, Notion URL은 처음부터 Postgres(Neon)에 저장한다.
3. ORM은 Drizzle ORM을 사용한다.
4. **오디오 업로드는 모바일 앱이 R2에 Presigned PUT URL로 직접 업로드한다.** 서버는 파일 바이트를
   중계하지 않는다 — 요청 본문을 거치는 릴레이 방식은 대용량 녹음 파일에 쓸 수 없다.
5. R2 Bucket은 Private으로 설정한다. R2 Access Key/Secret은 서버 환경변수에만 저장하고 모바일 앱에는
   절대 포함하지 않는다.
6. 모바일 앱에서 임의의 오디오 URL을 서버로 전달하지 않는다.
7. 오디오 업로드 경로(pathname)는 서버가 생성한다. 클라이언트가 임의의 전체 pathname을 지정할 수 없다.
8. Presigned PUT 요청이 성공했다는 클라이언트 응답만으로 업로드 완료를 신뢰하지 않는다. 서버가 R2에
   HeadObject를 호출해 객체 존재, pathname, 크기, content type을 재확인한 뒤에만 완료로 인정한다.
9. OpenAI, Notion, R2, Database API 키/자격증명은 모바일 앱에 포함하지 않는다.
10. 모바일 앱에는 Backend URL과 Device Access Token만 저장한다.
11. Device Access Token은 Expo SecureStore에 저장한다.
12. 모델명과 Notion API 버전은 환경변수로 관리한다.
13. **Version 0.1은 OpenAI API 하나로 전사와 회의록 구조화를 모두 처리한다 (Anthropic 미사용).**
    음성 전사는 OpenAI 음성 전사 API(`OPENAI_TRANSCRIBE_MODEL`), title/summary/keyPoints/actionItems
    구조화는 OpenAI 텍스트 모델의 Structured Outputs(`OPENAI_SUMMARY_MODEL`, JSON Schema strict 모드)로
    처리한다. `ANTHROPIC_API_KEY`는 Version 0.1 필수 환경변수가 아니다. 기존 Anthropic 코드는 삭제하지
    않고 `experiments/anthropic/`에 보관하며, 관련 검증(`verify-anthropic`)은 선택 사항이다.
14. 전체 프로젝트를 한 번에 구현하지 않는다.
15. 각 Phase가 테스트를 통과한 후 다음 Phase로 진행한다.

## 개발 순서

1. 현재 워크스페이스와 기존 코드 조사
2. 기술 위험 검증
3. 백엔드 최소 파이프라인
4. Android 최소 앱
5. 실제 삼성폰 테스트
6. 오류 복구와 히스토리
7. 장시간 오디오 분할
8. APK 빌드

각 Phase를 시작하기 전에 다음 내용을 먼저 설명한다.

* 이번 Phase의 목표
* 생성하거나 수정할 파일
* 사용할 패키지
* 주요 위험
* 테스트 방법
* 완료 기준

각 Phase가 끝나면 다음 내용을 보고한다.

* 생성하거나 수정한 파일
* 실행한 명령
* 테스트 결과
* 남은 문제
* 사용자가 직접 해야 할 작업

사용자의 명시적인 지시 없이 다음 Phase를 시작하지 않는다.

## 코드 품질

* TypeScript strict mode
* 외부 API 입력과 응답은 Zod로 검증
* 실제 API 키와 토큰은 Git에 커밋하지 않음
* 동일 noteId의 중복 처리 방지
* 완료된 처리 단계는 반복 실행하지 않음
* 사용자 오류 메시지와 서버 내부 로그 구분
* 주요 외부 패키지 버전 고정
* typecheck와 lint 수행

## 모바일 개발용 인증값 저장 — 진행 상황 참고

다음은 위 우선 적용 결정과 별개로, 실제 작업 진행 중 확정된 최신 상태다(전체 경위는
docs/DECISIONS.md 17~19번 참고).

- Version 0.1 모바일 UI 프로토타입 단계에서 한때 "모바일에 토큰 입력/저장 UI를 아예 만들지
  않는다"는 결정이 있었으나, 이후 실제 Production API 조회 연결 작업에서 **폐기**됐다.
- 현재는 개발용 인증값(Device Access Token)을 `expo-secure-store`(Android Keystore 기반
  암호화 저장소)에 저장한다 — 위 9~11번의 "SecureStore에 저장" 원칙과 방향은 같지만, 이
  저장은 **여전히 개발/테스트 목적**이며 정식 배포 인증 체계 자체는 아니다.
- 정식 출시 전에는 이 방식(Device Access Token + SecureStore)을 Firebase App Check /
  Play Integrity 같은 서버 검증 방식으로 교체할 예정이다 — 최종 인증 방식은 아직 확정되지
  않았다.

## 모바일 실제 녹음·업로드·처리 흐름 — 진행 상황 참고

실제 마이크 녹음 → R2 업로드 → `POST /api/process` → 상태 폴링 → 완료 후 상세 이동까지 최종
사용자 흐름을 연결했다(전체 경위는 docs/DECISIONS.md 20번 참고).

- 업로드 파일 크기는 모바일에서 **24 MiB로 임시 제한**한다 — 위 14번의 `R2_MAX_UPLOAD_BYTES`
  (backend 저장소 상한, 현재 200MiB)와는 다른 값이며 혼동하지 않는다.
- **장시간 녹음 분할 전사(PROJECT_SPEC 7장)는 아직 구현하지 않았다** — 24MiB(약 100분) 초과
  녹음은 처리할 수 없다는 안내만 표시한다. 후속 과제로 docs/PHASE_STATUS.md에 남아 있다.
  2026-07-26 감사에서 재확인: 정확히 `24 * 1024 * 1024`바이트, R2 업로드(presign 요청) 전에
  모바일이 먼저 차단, 녹음 자체는 24MiB를 넘어도 자동 중단되지 않음(`maxFileSize` 미설정),
  backend에도 오디오 분할/병합 코드가 없음(Notion 전사문 청킹은 rich text 2000자 제한 때문일
  뿐 별개 개념) — 전부 코드 기준으로 확인됐다.
- **향후 분할 전사 목표(설계만, 미구현)**: R2에 저장된 원본 오디오를 기준으로 backend가
  분할 → 조각별 전사 → 시간순 병합하는 방향으로 간다(PROJECT_SPEC 7장). 모바일이 아니라
  backend가 분할을 맡는다.
- 녹음 포맷은 `.m4a`/AAC/mono/16kHz/32kbps로 확정됐다(real-audio-recorder.ts,
  upload-service.ts, presign 요청 fileName/contentType 전부 일치 확인, 2026-07-26).
- 백그라운드 녹음은 `expo-audio` 플러그인의 `enableBackgroundRecording`이 자동 등록하는
  Android foreground service 알림으로 동작한다(PROJECT_SPEC 5.2 원칙 그대로).
- Production 선택 시에만 실제 흐름이 동작하고, Mock 선택 시에는 기존 목업 흐름이 그대로
  유지된다.

## OpenAI 요약 모델 — 진행 상황 참고

- 요약 모델(`OPENAI_SUMMARY_MODEL`)을 `gpt-5.4-mini`로 변경했다(`backend/.env.local`, Vercel
  Production 환경변수 모두 갱신, 2026-07-26). 전사 모델(`OPENAI_TRANSCRIBE_MODEL=whisper-1`)은
  변경하지 않았다.
- `structureMeetingNotes()`(Responses API, `openai.responses.parse()`)에 gpt-5 계열 reasoning
  모델 전용 파라미터 `reasoning: { effort: "low" }`를 추가했다(SDK 타입
  `Shared.Reasoning`/`ReasoningEffort`로 실제 지원 값 확인 후 적용). Structured Outputs
  (`zodTextFormat`, JSON Schema strict 모드)와 출력 스키마/파싱 로직은 그대로다.
- 자세한 배경과 회귀 테스트 결과는 docs/DECISIONS.md 21번 참고.

## 송터뷰 Android 빠른 녹음 — 진행 상황 참고

`songterview://record?autostart=true` 딥링크/Android App Shortcut("녹음 바로 시작")으로 유형
선택 화면을 건너뛰고 바로 실제 녹음 화면에 진입해 자동으로 녹음을 시작하는 기능을 추가했다.
자세한 구조와 검증 결과는 docs/DECISIONS.md 22번 참고.

- **gateway route**(`app/record/index.tsx`)가 유일한 진입점이다 — 별도의 커스텀 `Linking`
  리스너는 추가하지 않았다(Expo Router의 파일 기반 라우팅이 cold start/foreground를 이미
  처리함을 실제 코드 감사로 확인).
- 빠른 녹음 기본 유형은 기존 `RecordingType` enum의 `"other"`(사용자 표시 "기타")를 그대로
  쓴다 — 새 유형을 추가하지 않았다.
- 외부 URL에서는 `autostart`만 읽는다. `type`/`token`/`dataSource`/`noteId` 등 다른 파라미터는
  코드가 아예 읽지 않는다(신뢰하지 않음).
- 자동 시작 순서: hydration 대기 → Production이면 인증값 확인(기존 record/type의 안내 문구
  재사용, 새 로그인 화면 없음) → 알림 권한 → 마이크 권한(기존 `ensureRecordingPermissions`
  재사용) → 약 1초 대기(`QUICK_RECORD_AUTO_START_DELAY_MS`) → 실제 녹음 시작 → 성공 시에만
  짧은 haptic(`expo-haptics`, 실패해도 녹음 결과에 영향 없음).
- 이미 진행 중인 녹음 세션(`src/state/recording-session.ts`)이 있으면 gateway route가 아무것도
  건드리지 않고 그대로 되돌아간다 — 새 noteId/레코더/파일을 만들지 않는다.
- 실제 녹음 로직(`useAudioRecorder`, `RealAudioRecorder`, 업로드/24MiB 제한/backend)은 전혀
  건드리지 않았다 — 일반 녹음과 완전히 같은 코드를 재사용한다.
- **scheme·config plugin·Android manifest metadata·문자열/XML 리소스를 추가했으므로 새 EAS
  Development Build가 필요하다.** JS/TS만 바뀐 이전 작업들과 다르다.
- App Shortcut 자체(길게 누르기)는 실제 prebuild로 생성 결과까지 검증했지만, **갤럭시 측면 버튼
  두 번 누르기에서 "녹음 바로 시작"이 세부 기능으로 노출되는지는 기종/One UI 버전에 따라
  달라지며 실기기에서 직접 확인해야 한다** — 이 기능은 표준 Android Shortcut/Intent를 제공하는
  것까지가 범위다.

## 기존 프로젝트 조사

다음 프로젝트가 있으면 읽기 전용으로 조사한다.

C:\cursor_ai\report-studio

특히 다음 패턴을 확인한다.

* Next.js App Router 구조
* Anthropic 클라이언트
* 환경변수 검증
* 오류 처리
* API 응답 구조

필요한 코드는 meeting-notes 프로젝트로 복사해 독립적으로 관리한다. meeting-notes가 report-studio 코드를 직접 import하게 만들지 않는다.
