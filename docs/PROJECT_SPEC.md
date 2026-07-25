<!--
이 문서는 첨부된 850줄 설계서의 내용을 변경하지 않고 링크만 마크다운 형식으로 정리한 파일입니다.
-->

# 회의·강의 비서 앱 정리

## Context

강의/회의를 녹음하면 자동으로 전사·요약본이 Notion에 정리되는 개인용 도구를 만들고 싶다는 요청에서 출발한다. 처음엔 로컬 스크립트 방식도 검토했지만, 학생이 만든 유사 앱("아티브")의 실제 UX를 보고 실제 Android 모바일 앱으로 direction을 굳혔다. 초기 아키텍처 검토(간단한 Vercel waitUntil 기반 파이프라인)는 데모 수준에는 충분했지만, 사용자가 이후 "개발이 오래 걸려도 향후 몇 년 쓸 수 있는 앱"을 원한다고 명확히 하면서, 실사용 안정성(화면 잠금 중 녹음, 네트워크 장애 복구, 단계별 재시도, 장시간 녹음 분할 처리, 보안)을 처음부터 정식 요구사항으로 포함하는 상세한 확장 스타일로 피벗 되었다. 이 문서는 그 피벗 이후 산출물이다.

> **Android 녹음 → AI 전사·요약 → Notion 자동 등록**

## 1. 프로젝트 개요

사용자가 삼성 Android 폰에서 회의나 강의를 녹음하면 앱이 자동으로 다음 작업을 수행한다.

- 음성 녹음
- Vercel Blob 업로드
- OpenAI Speech-to-Text API 전사
- Claude API 구조화 및 요약
- Notion 데이터베이스에 페이지 생성
- 앱에서 처리 상태와 과거 노트 확인

대상은 상담·면접 평가가 아니라 일반적인 회의나 강의이며, 결과는 다음 구조로 생성한다.

- 제목
- 한줄짜리 보드 요약
- 핵심 포인트
- 액션아이템
- 전체 전사문
- 녹음 일시 및 길이
- Notion 페이지 링크

Android 전용 개인 앱으로 개발하며 Google Play Store에는 등록하지 않고 APK를 직접 설치한다.

## 2. 핵심 개발 원칙

### 2.1 실제 사용 안정성을 기능보다 우선한다

1분짜리 데모가 동작하는 것보다 다양 상황에서 녹음이 유실되지 않는 것이 중요하다.

- 화면이 잠긴 경우
- 앱이 백그라운드로 이동할 경우
- 비행기 인터넷 연결이 끊긴 경우
- 업로드 중 앱을 종료한 경우
- OpenAI 또는 Notion API가 일시적으로 실패한 경우

따라서 녹음파일은 업로드가 되든디 바로 삭제하지 않고, 전체 처리가 완료될 때까지 폰의 앱 전용 저장공간을 유지한다.

### 2.2 각 처리 단계는 재시행 가능해야 한다

전사까지 완료됐는데 Notion 등록만 실패한 경우 다시 음성 전사부터 시작하면 비용과 시간이 낭비된다.

각 단계의 결과를 별도로 저장한다.

- 녹음파일: Vercel Blob
- 전사문: Vercel Blob
- 구조화 결과: 노트 상의 JSON
- 최종 결과: Notion 페이지

재시도 시 마지막으로 실패한 단계부터 다시 실행한다.

### 2.3 모델과 외부 서비스는 환경변수로 교체 가능하게 한다

특정 모델명을 코드에 직접 고정하지 않는다.

- OPENAI_TRANSCRIBE_MODEL
- ANTHROPIC_MODEL
- NOTION_VERSION

이렇게 하면 향후 더 저렴하거나 저렴한 모델이 출시되어도 코드 변경 없이 환경변수만 수정할 수 있다.

## 3. 최종 아키텍처

> **Superseded Decision (Phase 0.5):** 아래 다이어그램의 "Vercel Blob" 관련 단계(3~4번, 7번)는
> Cloudflare R2 Presigned PUT으로 대체되었다. 자세한 내용은 6장 상단 노트와 docs/DECISIONS.md 참고.

```text
[삼성 Android 폰 — Expo 앱]

1. expo-audio로 녹음
2. 녹음 종료 후 앱 전용 폴더에 파일 보존
3. POST /api/upload를 통해 Blob 클라이언트 업로드 토큰 요청
4. 오디오를 Vercel Blob에 직접 업로드
5. POST /api/process { noteId, audioBlobUrl }
6. 서버가 Vercel Workflow 실행
7. GET /api/notes/:id로 처리 상태 확인
8. 완료 후 요약 및 Notion 링크 표시
9. GET /api/notes로 히스토리 목록 표시

[백엔드 — Next.js App Router + Vercel]

/api/upload
  - 기기 토큰 검증
  - 파일 형식과 크기 제한
  - Blob 클라이언트 업로드 토큰 발급

/api/process
  - 요청 검증
  - 중복 처리 방지
  - Note 상태 생성
  - Vercel Workflow 시작
  - 즉시 noteId와 queued 상태 반환

/workflows/process-meeting
  Step 1. Blob 파일 검증
  Step 2. 필요 시 오디오 분할
  Step 3. OpenAI 전사
  Step 4. 전사문 Blob 저장
  Step 5. Claude 구조화
  Step 6. Notion 페이지 생성
  Step 7. 완료 상태 저장
  Step 8. 보관 정책에 따라 오디오 삭제

/api/notes
  - 최근 노트 목록

/api/notes/:id
  - 노트 상세 및 처리 상태

/api/notes/:id/retry
  - 실패한 단계부터 재처리

/api/notes/:id/delete
  - Blob 메타데이터와 오디오 삭제
  - Notion 페이지는 기본적으로 유지

/api/health
  - 백엔드 배포 및 환경변수 기본 상태 확인
```

## 4. Vercel 비동기 처리 방식 보완

기존의 /api/process → waitUntil() 구조는 짧은 테스트에는 사용할 수 있지만 최종 구조로는 충분하지 않다.

Next.js 15.1 이상에서는 waitUntil보다 after() 사용이 권장된다. 그러나 after()에서 실행되는 작업은 해당 Vercel Function의 최대 실행시간을 공유하며, Hobby 플랜의 함수 실행 하드는 현재 최대 300초다. 60~90분 녹음의 전사, 요약, Notion 게시가 한 함수 안에서 처리되면 중간 종료 가능성이 있다.

따라서 최종 구조는 Vercel Workflows를 사용한다.

Vercel Workflows는 각 단계를 별도 실행 단위로 관리하고, 배포된 일시적 오류가 발생해도 중단된 단계부터 재개할 수 있다. 단계별 재시도와 실행 기록도 제공한다.

#### 권장 워크플로

```text
queued
  ↓
validating
  ↓
splitting
  ↓
transcribing
  ↓
summarizing
  ↓
publishing
  ↓
done
```

실패 시 다음 정보도 저장한다.

```ts
type ProcessingError = {
  stage: ProcessingStage;
  code: string;
  message: string;
  retryable: boolean;
  attempt: number;
};
```

## 5. 오디오 녹음 설계

### 5.1 기본 녹음 설정

```ts
const MEETING_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
};
```

32kbps 기준 이론적 파일 크기는 다음과 같다.

- 1분: 약 0.24MB
- 60분: 약 14.4MB
- 90분: 약 21.6MB
- 100분: 약 24MB

다만 Android 기기의 AAC 인코더가 설정값을 정확히 적용하지 않을 수 있으므로, 녹음 종료 후 실제 파일 크기를 반드시 확인한다.

- 파일 크기 23.5MB 이하 → 단일 전사 가능
- 파일 크기 23.5MB 초과 → 분할 전사

OpenAI 음성 전사 API의 업로드 파일 하드는 현재 25MB이며, m4a 형식을 지원한다. whisper-1 외에도 gpt-4o-mini-transcribe, gpt-4o-transcribe를 사용할 수 있으므로 모델은 환경변수로 관리한다.

### 5.2 화면 잠금 중 녹음

화면 잠금 상태 녹음은 부가기능이 아니라 개인 녹음 앱의 핵심 기능이다. 따라서 Phase 4가 아니라 최초 모바일 버전에 포함한다.

Expo의 Android 백그라운드 녹음은 foreground service를 사용하며, 녹음 중임을 지속 알림과 유지 버튼이 표시된다. allowsBackgroundRecording 설정과 네이티브 권한 구성이 필요하다.

기본 녹음 테스트는 Expo Go에서도 가능하지만, foreground service와 앱 설정을 포함한 실제 검증은 EAS 개발 빌드에서 수행한다.

### 5.3 녹음파일 로컬 보존

녹음 진행 캐시 파일을 앱의 document 디렉토리로 이동한다.

```text
recordings/{noteId}/original.m4a
```

#### 로컬 상태 예시:

```ts
type LocalRecording = {
  noteId: string;
  localUri: string;
  durationSec: number;
  fileSize: number;
  uploadStatus:
    | 'local'
    | 'uploading'
    | 'uploaded'
    | 'failed';
  serverStatus?: ProcessingStatus;
  createdAt: string;
};
```

서버 처리가 done이 된 이후에만 로컬 녹음파일을 삭제한다. 설정 화면에 보관 옵션을 제공한다.

- 처리 완료 즉시 삭제
- 7일 후 삭제
- 직접 삭제할 때까지 보관

## 6. 업로드 구조

> **Superseded Decision (Phase 0.5, docs/DECISIONS.md 참고):**
> Vercel Blob 클라이언트 SDK(`@vercel/blob/client`)는 Expo/Hermes 번들링에 실패했으며,
> 서버 릴레이는 Vercel Function 요청 크기 제한(약 4.5MB) 때문에 사용하지 않는다.
> 오디오 저장소는 Cloudflare R2 Presigned PUT 방식으로 변경한다.
> 아래 6장 원문은 삭제하지 않고 남겨두지만, 실제 구현은 이 결정을 따르지 않는다.
> 최신 구조는 `lib/storage.ts`의 `ObjectStorage` 인터페이스와 `/api/r2/upload-url`,
> `/api/r2/confirm-upload` 라우트를 참고한다.

4.5MB가 넘는 파일은 백엔드 함수의 요청 본문을 통하지 않고 Vercel Blob으로 직접 업로드한다. Vercel은 대용량 파일에는 클라이언트 업로드 방식을 권장하며, 업로드 토큰을 발급하기 전에 사용자 인증과 권한 검증을 요구한다.

#### 업로드 흐름

1. 앱이 noteId 생성
2. POST /api/upload
3. 서버가 기기 접근 토큰 확인
4. 허용된 콘텐츠 유형과 파일 크기 확인
5. 임시 업로드 토큰 발급
6. 앱이 Vercel Blob으로 직접 업로드
7. Blob URL과 pathname 반환
8. POST /api/process
#### 업로드 제한

```ts
allowedContentTypes: [
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
];

maximumSizeInBytes: 25 * 1024 * 1024;
```

실제 로드 API 하드보다 사전 작게 앱에서 23.5~24MB를 기준으로 분할한다.

#### React Native 사전 검증

@vercel/blob/client가 Expo의 Hermes 환경에서 파일 URI을 정상적으로 동작하는지를 Phase 0 기술 검증 항목으로 둔다.

우선 순위는 다음과 같다.

- fetch(localUri).blob()과 @vercel/blob/client 사용
- 동작하지 않으면 expo-file-system 업로드 태스크 사용
- Blob 클라이언트 토큰 교환 규격은 그대로 유지

## 7. 장시간 녹음 분할 전사

90분 강의를 안전적으로 처리하려면 분할 전사를 최종 이후 과제가 아니라 정식 APK 출시 전 요구사항으로 포함해야 한다.

#### 적용 기준

- 23.5MB 이하: 단일 파일 전사
- 23.5MB 초과: 15~20분 단위 분할
- 각 조각은 별도 Workflow step에서 전사
- 조각 순서대로 전사문 결합
- 각 조각 시작 시간을 메타데이터로 저장

```ts
type TranscriptSegment = {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
};
```

서버에서 ffmpeg를 사용할 경우 재인코딩하지 않고 스트림 복사 방식으로 분할해 처리시간을 최소화한다.

```text
original.m4a
  ├─ segment-001.m4a
  ├─ segment-002.m4a
  ├─ segment-003.m4a
  └─ segment-004.m4a
```

분할 경계에서 문장이 끊길 수 있으므로 최종 전사 결합 후 Claude에게 다음 작업을 요청한다.

- 중복 문장 제거
- 끊긴 문장 자연스럽게 연결
- 발화 의미를 바꾸지 않는 범위에서 문장부호 보정

## 8. Claude 구조화 설계

> **Superseded Decision (Version 0.1):** Version 0.1은 아키텍처 단순화를 위해 Anthropic(Claude)을
> 사용하지 않는다. 회의록 구조화(title/summary/keyPoints/actionItems)는 OpenAI 텍스트 모델의
> Structured Outputs(`responses.parse()` + `zodTextFormat`, JSON Schema strict 모드)로 대체한다 —
> Anthropic strict tool-use와 동일하게 스키마가 강제된다(모든 필드 필수 + `additionalProperties: false`).
> 아래 8장 원문은 삭제하지 않고 남겨두지만 실제 구현은 이 결정을 따르지 않는다. `ANTHROPIC_API_KEY`는
> Version 0.1 필수 환경변수에서 제외됐고, 기존 Anthropic 코드는 `experiments/anthropic/`에 보관되어
> 있다. 최신 구조는 `backend/lib/openai.ts`의 `structureMeetingNotes()`를 참고. 자세한 배경은
> docs/DECISIONS.md 참고.

Claude는 자유 형식 JSON 응답이 아니라 strict tool-use 방식으로 호출한다.

Anthropic의 strict tool-use는 도구 입력이 지정된 JSON Schema를 따르도록 보장하므로 필드 누락이나 타입 오류를 줄일 수 있다. claude-sonnet-5는 현재 공식 모델 ID다.

#### 구조화 스키마

```ts
{
  name: 'submit_meeting_notes',
  description: '회의 또는 강의 전사문을 구조화한다.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      title: {
        type: 'string'
      },
      summary: {
        type: 'string'
      },
      keyPoints: {
        type: 'array',
        items: {
          type: 'string'
        }
      },
      actionItems: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            task: { type: 'string' },
            owner: {
              type: ['string', 'null']
            },
            dueDate: {
              type: ['string', 'null']
            }
          },
          required: ['task', 'owner', 'dueDate'],
          additionalProperties: false
        }
      },
      contentType: {
        type: 'string',
        enum: ['meeting', 'lecture', 'other']
      }
    },
    required: [
      'title',
      'summary',
      'keyPoints',
      'actionItems',
      'contentType'
    ],
    additionalProperties: false
  }
}
```

#### 요약 원칙

- 전사문에 없는 내용을 추측하지 않는다.
- 담당자나 기한이 명확하지 않으면 null로 표시한다.
- 단순 감사 내용을 억지로 액션아이템으로 작성하지 않는다.
- 한국어 전사문은 한국어로 정리한다.
- 불필요한 인사말과 반복 발언은 요약에서 제외한다.
- 의사결정, 숫자, 후속 과제를 우선적으로 추출한다.

## 9. Notion 연동 설계

### 9.1 최신 API 구조 반영

최신 Notion API에서는 데이터베이스와 데이터 소스가 분리된다. 2025년 9월 이후 API에서는 페이지 생성 시 일반적으로 database_id가 아니라 data_source_id를 부모로 사용한다. 최신 API 버전은 현재 2026-03-11이다.

따라서 환경변수를 다음과 같이 변경한다.

```env
NOTION_API_KEY=
NOTION_DATA_SOURCE_ID=
NOTION_VERSION=2026-03-11
```

사용자가 데이터베이스 ID만 알고 있는 경우 verify-notion.ts 스크립트가 데이터베이스를 조회해 연결된 data source ID를 찾아 출력하도록 한다.

### 9.2 권장 Notion 속성

데이터베이스 이름: 회의·강의 노트

| 속성 | 타입 | 용도 |
|---|---|---|
| Name | Title | AI가 생성한 제목 |
| Recorded At | Date | 녹음 일시 |
| Type | Select | 회의·강의·기타 |
| Duration | Number | 녹음 길이(분) |
| Status | Select | 완료·오류 |
| Source | URL | 원본 오디오 링크 |
| App Note ID | Rich text | 앱 내부 식별자 |

Source 속성은 오디오를 일정 기간 후 삭제할 경우 빈 값 또는 만료된 링크가 될 수 있으므로 선택 항목으로 둔다.

### 9.3 Notion 페이지 본문

```text
[한줄짜리 보드 요약]
요약문

[핵심 포인트]
• 핵심 포인트 1
• 핵심 포인트 2

[액션아이템]
☐ 담당자 / 할 일 / 기한
☐ 담당자 / 할 일 / 기한

[전체 전사문]
▶ 한 글 블록
  전체 스크립트
```

Notion은 rich text 필드 항목의 최대 2,000자이며 한 번의 블록 추가 요청에는 최대 100개 블록을 넣을 수 있다. 따라서 전사문은 약 1,800자 단위로 나누고, 50개 내외 블록씩 순차 등록한다. 429 또는 529 오류 발생 시 Retry-After를 반영해 재시도한다.

## 10. 메타데이터 저장 구조

> **Superseded Decision (CLAUDE.md 우선 결정 + Phase 0.5):** 노트 상태/제목/요약/오류/Notion URL은
> 처음부터 Postgres(Neon)에 저장한다 (Blob JSON 아님, CLAUDE.md 참고). 아래 `audio/`, `transcripts/`
> 경로 구조 자체(디렉터리 네이밍)는 유지하되, 실제 저장소는 Vercel Blob이 아니라 Cloudflare R2다.

초기 버전 범위에서는 별도 데이터베이스 없이 Vercel Blob JSON을 사용한다.

```text
notes/{year}/{month}/{createdAt}_{noteId}.json
transcripts/{noteId}/full.txt
transcripts/{noteId}/segments.json
audio/{noteId}/original.m4a
audio/{noteId}/segments/*.m4a
```

#### Note 데이터 구조

```ts
type MeetingNote = {
  schemaVersion: 1;
  id: string;

  createdAt: string;
  updatedAt: string;
  recordedAt: string;

  durationSec: number;
  fileSize: number;

  status:
    | 'uploaded'
    | 'queued'
    | 'validating'
    | 'splitting'
    | 'transcribing'
    | 'summarizing'
    | 'publishing'
    | 'done'
    | 'error';

  completedStages: string[];

  audioBlobUrl?: string;
  transcriptBlobUrl?: string;

  title?: string;
  summary?: string;
  keyPoints?: string[];
  actionItems?: ActionItem[];

  notionPageId?: string;
  notionUrl?: string;

  workflowRunId?: string;

  error?: {
    stage: string;
    code: string;
    message: string;
    retryable: boolean;
    attempt: number;
  };
};
```

Blob JSON은 개인 사용과 초기 수백 건 규모에는 충분하지만 검색·정렬·동시 업데이트가 많아지면 한계가 있다.

다음 조건 중 하나에 해당하면 Neon Postgres 등 실제 데이터베이스로 이전한다.

- 노트 300건 이상
- 검색 기능 추가
- 여러 기기 사용
- 여러 사용자 지원
- 태그·즐겨찾기·필터 기능 추가
- 상태 업데이트 충돌 발생

스토리지 구현은 NotesStore 인터페이스로 분리해 향후 교체할 수 있게 한다.

```ts
interface NotesStore {
  create(note: MeetingNote): Promise<void>;
  get(id: string): Promise<MeetingNote | null>;
  update(id: string, patch: Partial<MeetingNote>): Promise<void>;
  list(options: ListOptions): Promise<MeetingNote[]>;
}
```

## 11. 멱등성과 중복 처리 방지

noteId는 녹음을 시작할 때 모바일 앱에서 생성한다.

```text
noteId = UUID
audio pathname = audio/{noteId}/original.m4a
```

POST /api/process가 동일한 noteId로 여러 번 호출되더라도 새로운 처리를 중복 실행하지 않는다.

- 이미 done이면 기존 결과 반환
- 이미 처리 중이면 현재 상태 반환
- error이면 /retry 사용
- Blob 파일이 다르면 요청 거절

전사문이 저장된 상태에서 Notion 생성만 실패하면 재시도 과정은 다음과 같다.

```text
전사 응답
→ 기존 전사문 로드
→ 기존 구조화 결과 로드
→ Notion 생성만 재실행
```

## 12. 보안 설계

### 12.1 공용 시크릿의 한계

APK 안에 포함된 고정 문자열은 완전한 서버 시크릿으로 볼 수 없다. APK를 분석하면 추출될 가능성이 있기 때문이다.

따라서 APP_SHARED_SECRET이라는 명칭 대신 DEVICE_ACCESS_TOKEN을 사용한다.

개인용 앱에서는 다음 수준으로 방어한다.

- 32바이트 이상의 랜덤 토큰
- 앱 코드에 직접 작성하지 않음
- 최초 설정 화면에서 입력
- Expo SecureStore에 저장
- 서버에서 언제든 회기·교체 가능
- 모든 API 요청에 Bearer 토큰 전달
- 업로드 파일 크기와 타입 제한
- 같은 noteId 중복 처리 방지

Expo SecureStore는 Android에서 Keystore로 암호화된 저장공간을 사용한다.

### 12.2 Blob URL 검증

> **Superseded Decision (Phase 0.5):** R2 구조에서는 클라이언트가 URL을 전달하지 않는다 — 서버가
> noteId로부터 pathname을 직접 생성하고(`audio/{noteId}/original.m4a`), presigned PUT 발급도 서버가
> 한다. 업로드 완료 여부는 클라이언트 응답이 아니라 서버의 R2 HeadObject 호출로 재확인한다
> (`/api/r2/confirm-upload`). 아래 원문의 검증 항목들은 R2 기준으로도 동일한 사상이 적용된다
> (호스트/pathname 접두사/콘텐츠 유형/크기 확인 → R2 버킷/pathname 패턴/HeadObject의 content type·크기로 대체).

/api/process가 외부에서 전달받은 임의 URL을 그대로 fetch하면 SSRF 위험이 있다.

서버는 다음을 반드시 확인한다.

- 허용된 Vercel Blob 호스트인지
- 현재 프로젝트 Blob의 파일인지
- pathname이 audio/{noteId}/로 시작하는지
- 파일 콘텐츠 유형이 오디오인지
- 파일 크기가 허용 범위인지
- 해당 noteId의 업로드 토큰 payload가 일치하는지

가능하면 앱이 임의 audioUrl을 전달하게 하지 않고, 서버가 확인 가능한 Blob pathname과 noteId를 전달받는다.

### 12.3 데이터 보관

기본 정책을 다음과 같이 설정한다.

- 처리 실패 중: 원본 오디오 유지
- 처리 완료 후: 7일간 오디오 유지
- 7일 후: 원본과 분할 오디오 모두 삭제
- 전사문과 요약: 계속 유지
- 앱에서 즉시 삭제 기능 제공

현재 내부 회의는 개인정보가 포함된 녹음을 외부 AI 서비스와 Notion으로 전송되므로, 사내 보안 기준에 맞는 범위에서만 사용한다. 초기 개인용 범위는 공개 회의, 외부 세미나, 개인 메모 등 비기밀 콘텐츠를 우선 대상으로 한다.

## 13. 폴더 구조

```text
meeting-notes/
├── README.md
├── .gitignore
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │       ├── health/
│   │       │   └── route.ts
│   │       ├── upload/
│   │       │   └── route.ts
│   │       ├── process/
│   │       │   └── route.ts
│   │       └── notes/
│   │           ├── route.ts
│   │           └── [id]/
│   │               ├── route.ts
│   │               ├── retry/
│   │               │   └── route.ts
│   │               └── delete/
│   │                   └── route.ts
│   │
│   ├── workflows/
│   │   └── process-meeting.ts
│   │
│   ├── steps/
│   │   ├── validate-audio.ts
│   │   ├── split-audio.ts
│   │   ├── transcribe-audio.ts
│   │   ├── summarize-transcript.ts
│   │   ├── publish-to-notion.ts
│   │   └── cleanup-audio.ts
│   │
│   ├── lib/
│   │   ├── anthropic.ts
│   │   ├── openai.ts
│   │   ├── notion.ts
│   │   ├── blob.ts
│   │   ├── auth.ts
│   │   ├── notes-store.ts
│   │   ├── schemas.ts
│   │   ├── errors.ts
│   │   └── logger.ts
│   │
│   ├── scripts/
│   │   ├── verify-env.ts
│   │   ├── verify-openai.ts
│   │   ├── verify-anthropic.ts
│   │   ├── verify-notion.ts
│   │   └── process-test-audio.ts
│   │
│   ├── .env.local.example
│   ├── next.config.ts
│   ├── package.json
│   └── tsconfig.json
│
└── mobile/
    ├── app/
    │   ├── _layout.tsx
    │   ├── index.tsx
    │   ├── record.tsx
    │   ├── settings.tsx
    │   └── note/
    │       └── [id].tsx
    │
    ├── components/
    │   ├── RecordButton.tsx
    │   ├── RecordingTimer.tsx
    │   ├── NoteCard.tsx
    │   ├── ProcessingStatus.tsx
    │   └── EmptyState.tsx
    │
    ├── lib/
    │   ├── api.ts
    │   ├── recording.ts
    │   ├── upload.ts
    │   ├── upload-queue.ts
    │   ├── secure-storage.ts
    │   ├── local-recordings.ts
    │   └── types.ts
    │
    ├── app.config.ts
    ├── eas.json
    ├── package.json
    └── tsconfig.json
```

report-studio/lib/anthropic.ts의 싱글턴 클라이언트 패턴을 재사용하되, 프로젝트 간 코드를 직접 참조하지 않고 meeting-notes/backend/lib/anthropic.ts로 복사한 뒤 독립적으로 관리한다.

## 14. 환경변수

> **Superseded Decision (Phase 0.5):** `BLOB_READ_WRITE_TOKEN`은 더 이상 사용하지 않는다. 대신
> `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`,
> `R2_MAX_UPLOAD_BYTES`, `R2_PRESIGNED_URL_EXPIRES_SECONDS`를 사용한다. 최신 값은
> `backend/.env.local.example`을 기준으로 한다.
>
> **Superseded Decision (Version 0.1):** `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`은 Version 0.1
> 필수 환경변수에서 제외됐다 (8장 참고). 대신 `OPENAI_SUMMARY_MODEL`을 사용한다.

```env
# Anthropic
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-5

# OpenAI
OPENAI_API_KEY=
OPENAI_TRANSCRIBE_MODEL=whisper-1

# Notion
NOTION_API_KEY=
NOTION_DATA_SOURCE_ID=
NOTION_VERSION=2026-03-11

# Vercel Blob
BLOB_READ_WRITE_TOKEN=

# Application access
DEVICE_ACCESS_TOKEN=

# Retention
AUDIO_RETENTION_DAYS=7
```

.env.local.example에는 실제 키를 넣지 않고 변수명과 설명만 기록한다.

모바일 앱에는 다음 두 항목만 저장한다.

- Backend URL
- Device Access Token

OpenAI, Anthropic, Notion, Blob의 키는 모바일 앱에 절대 포함하지 않는다.

## 15. 모바일 UI

#### 홈 화면

- 상단: 앱 이름과 설정 버튼
- 중앙: 그라데이션 녹음 시작 버튼
- 하단: 최근 노트 목록
- 처리 중 노트는 현재 단계를 표시
- 빈 상태에서는 사용 방법 카드 표시

#### 녹음 화면

- 경과 시간
- 음성 레벨 애니메이션
- 일시정지·재개
- 녹음 종료
- 백그라운드 녹음 안내
- 남은 예상 파일 용량 표시

#### 업로드 화면

- 업로드 진행률
- 네트워크 오류 표시
- 재시도 버튼
- "앱을 닫아도 녹음파일은 보관됩니다" 안내

#### 상세 화면

- 제목
- 녹음 일시와 길이
- 처리 상태
- 요약
- 핵심 포인트
- 액션아이템
- 전체 전사문
- Notion에서 열기
- 실패 시 재처리
- 노트 삭제

#### 설정 화면

- 백엔드 URL
- 기기 접근 토큰
- API 연결 테스트
- 녹음파일 보관 기간
- 처리 완료 후 로컬 파일 삭제 여부
- 앱 버전
- 진단 정보 복사

UI는 아티브의 실습 녹음과 히스토리 구조만 참고하고, 색상·아이콘·카드·타이포그래피는 독자적으로 설계한다.

## 16. 상태 조회 방식

고정 3초 폴링 대신 단계적 폴링을 사용한다.

- 처리 시작 후 30초: 2초 간격
- 30초~3분: 5초 간격
- 3분 이후: 10초 간격
- 앱이 백그라운드일 때: 폴링 중단
- 앱이 다시 활성화될 때: 즉시 상태 조회

앱이 종료되더라도 홈 화면을 다시 열면 서버 상태를 조회해 처리를 이어서 보여준다.

## 17. 단계별 개발 계획

### Phase 0 — 외부 서비스 및 기술 사전 검증

목표는 전체 코드를 만들기 전에 실패 가능성이 높은 부분을 개별 확인하는 것이다.

#### 검증 항목

- OpenAI API 키 발급 및 1분 음성 전사
- Anthropic API 키 발급 및 strict tool-use 테스트
- Notion 통합 생성 및 data source ID 확인
- Notion 테스트 페이지 생성
- Vercel Blob 스토어 연결
- Expo에서 Blob 직접 업로드 가능 여부 확인
- Vercel Workflow 기본 실행 확인

#### 완료 기준

- 테스트 오디오에서 전사문 생성
- 전사문을 Claude가 지정된 스키마로 반환
- Notion 테스트 페이지 생성
- Android 테스트 앱에서 5MB 이상 파일 Blob 업로드

### Phase 1 — 백엔드 파이프라인

#### 검증 항목

- 인증 미들웨어
- Blob 업로드 라우트
- Note 상태 저장
- Workflow 구현
- 단일 파일 전사
- Claude 구조화
- Notion 등록
- 실패 단계 저장
- 재처리 API
- 테스트 스크립트

#### 완료 기준

배포된 Vercel URL에 테스트 오디오를 전달했을 때 다음 과정이 완료된다.

```text
업로드
→ queued
→ transcribing
→ summarizing
→ publishing
→ done
→ Notion 페이지 생성
```

### Phase 2 — 최소 모바일 앱

#### 검증 항목

- Expo Router
- 녹음 권한
- foreground service
- 화면 잠금 중 녹음
- 녹음파일 로컬 보관
- Blob 업로드
- 처리 요청
- 상태 조회
- 결과 화면
- SecureStore 설정

#### 완료 기준

실제 삼성 Android 폰에서 다음 과정이 성공한다.

```text
10분 녹음
→ 화면 잠금
→ 녹음 종료
→ 업로드
→ 요약 확인
→ Notion 페이지 확인
```

### Phase 3 — 안정성 및 장시간 처리

#### 검증 항목

- 25MB 초과 오디오 분할
- 분할 전사문 결합
- 업로드 재시도
- 앱 재실행 후 업로드 재개
- 단계별 재처리
- 오디오 자동 삭제
- Notion API rate limit 대응
- 로깅 오류 코드 정리

#### 완료 기준

- 네트워크를 끊었다가 다시 연결해도 업로드 재개
- Notion 등록 실패 후 전사 없이 Notion 단계만 재시도
- 90분 녹음 전 과정 완료

### Phase 4 — 히스토리와 디자인

#### 검증 항목

- 다크 테마
- 그라데이션 녹음 버튼
- 히스토리 목록
- 상세 화면
- 설정 화면
- 삭제 기능
- 빈 상태와 오류 상태 디자인
- 접근성 및 글자 크기 점검

#### 완료 기준

- 30건 이상의 테스트 노트를 목록과 상세 화면에서 문제 없이 조회한다.

### Phase 5 — APK 배포

```bash
npx eas login
eas build:configure
eas build --platform android --profile preview
```

eas.json:

```json
{
  "build": {
    "preview": {
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    }
  }
}
```

#### 완료 기준

- APK 다운로드
- 삼성 Android 폰 설치
- 앱 재실행 후 설정 유지
- 30~60분 실사용 테스트
- 90분 강의 최종 테스트
- Notion 결과 확인
- 녹음파일 보관·삭제 정책 확인

## 18. 사용자 사전 준비 체크리스트

### OpenAI

- OpenAI API Platform 계정
- 결제 수단 등록
- API 키 발급
- OPENAI_API_KEY 저장

ChatGPT Business 구독과 OpenAI API 사용료는 별도이므로 API Platform에서 별도 결제 설정이 필요하다.

### Anthropic

> **Superseded Decision (Version 0.1):** 이 절은 Version 0.1에서 필수가 아니다 — OpenAI 하나로
> 전사와 구조화를 모두 처리한다 (8장, docs/DECISIONS.md 참고). `experiments/anthropic/`을 다시
> 활성화하기로 할 때만 아래 준비가 필요하다.

- Anthropic Console 계정
- 결제 수단 등록
- API 키 발급
- ANTHROPIC_API_KEY 저장

Claude 웹 구독과 Anthropic API 사용료는 별도다.

### Notion

- Notion Integration 생성
- Read·Insert·Update 권한 설정
- Internal Integration Secret 복사
- 회의·강의 노트 데이터베이스 생성
- 데이터베이스에 Integration 연결
- 검증 스크립트로 data source ID 확인
- NOTION_API_KEY와 NOTION_DATA_SOURCE_ID 저장

Integration을 데이터베이스에 연결하지 않으면 권한이 없어 404 또는 403 오류가 발생할 수 있다.

### Vercel

- Vercel 계정 생성
- Backend 프로젝트 연결
- Blob Store 생성
- 환경변수 등록
- Workflow 기능 설정
- Production 배포

### Expo

- Expo 계정 생성
- EAS CLI 로그인
- Android APK 빌드
- 키스토어 자동 생성 및 관리

### 기기 접근 토큰

32바이트 이상의 랜덤 문자열을 생성한다.

```bash
openssl rand -hex 32
```

이 값을 Vercel의 DEVICE_ACCESS_TOKEN에 등록하고 앱 설정 화면에도 동일하게 입력한다.

## 19. 최종 검증 시나리오

### 정상 시나리오

```text
90분 강의 녹음
→ 화면 잠금 상태 녹음 유지
→ 로컬 파일 저장
→ Blob 업로드
→ 필요 시 분할
→ 전사
→ 요약
→ Notion 페이지 생성
→ 앱 결과 표시
→ 보관 기간 후 오디오 삭제
```

### 장애 시나리오

- 녹음 중 네트워크 끊김 → 파일은 로컬에 유지되고 연결 복구 후 업로드 가능

- 업로드 중 앱 종료 → 앱 재실행 후 미완료 업로드 확인 및 재시도

- OpenAI 오류 → transcribing 단계 오류 저장 후 재시도

- Claude 오류 → 기존 전사문을 사용해 요약 단계만 재시도

- Notion 오류 → 기존 전사문과 요약을 사용해 게시 단계만 재시도

- 동일 버튼 중복 클릭 → 동일 noteId에 Workflow가 중복 생성되지 않음

- 잘못된 Blob URL 전달 → 서버에서 요청 거절

## 20. 최종 완료 정의

다음 조건을 모두 만족하면 첫 번째 정식 버전이 완성된 것으로 본다.

- Android APK로 직접 설치 가능
- 화면 잠금 중 90분 녹음 가능
- 녹음파일이 앱 종료나 네트워크 장애로 유실되지 않음
- 25MB 초과 파일은 자동 분할해 전사
- 제목·요약·핵심 포인트·액션아이템 생성
- Notion 페이지 자동 등록
- 앱에서 처리 단계와 과거 기록 확인
- 실패한 단계부터 재처리 가능
- API 키가 모바일 앱에 포함되지 않음
- 원본 오디오 자동 삭제 정책 적용
- 실제 강의 녹음 1건이 처음부터 끝까지 성공
</content>
