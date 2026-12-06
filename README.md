<div align="center">

# 🎙️ 송터뷰 (Songterview)

**녹음 버튼 하나로 회의·인터뷰 기록을 Notion까지 정리하는 개인용 AI 회의록 앱**

Android 폰으로 녹음하면 음성 전사, 화자 분리, AI 요약을 거쳐 Notion 데이터베이스에 회의록을 자동으로 만듭니다.

![Expo](https://img.shields.io/badge/Expo_SDK-57-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-0.86-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?logo=nextdotjs&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-Workflow-000000?logo=vercel&logoColor=white)
<br/>
![Cloudflare R2](https://img.shields.io/badge/Cloudflare-R2-F38020?logo=cloudflare&logoColor=white)
![Neon](https://img.shields.io/badge/Neon-PostgreSQL-00E599?logo=postgresql&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle-ORM-C5F74F?logo=drizzle&logoColor=black)
![OpenAI](https://img.shields.io/badge/OpenAI-API-412991?logo=openai&logoColor=white)
![Notion](https://img.shields.io/badge/Notion-API-000000?logo=notion&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Android-3DDC84?logo=android&logoColor=white)

</div>

> [!NOTE]
> 송터뷰는 **개인용 프로젝트**이며 Google Play Store에 배포하지 않습니다. 현재 인증 방식은 개발·테스트 목적의 단일 토큰 방식이고, 정식 배포용 인증 체계로 교체하기 전 단계입니다. 자세한 내용은 [보안 및 개인정보 보호](#-보안-및-개인정보-보호)를 참고하세요.

---

## 📑 목차

- [프로젝트 소개](#-프로젝트-소개)
- [주요 기능](#-주요-기능)
- [시스템 아키텍처](#️-시스템-아키텍처)
- [기술 스택](#️-기술-스택)
- [프로젝트 구조](#-프로젝트-구조)
- [설치 및 실행](#-설치-및-실행)
- [보안 및 개인정보 보호](#-보안-및-개인정보-보호)
- [개발 이력](#-개발-이력)
- [현재 제약사항](#️-현재-제약사항)
- [향후 로드맵](#️-향후-로드맵)
- [관련 문서](#-관련-문서)

---

## 📖 프로젝트 소개

### 개발 배경

회의나 인터뷰가 끝난 뒤 녹음을 다시 듣고 받아 적고 요약해 공유 문서에 옮기는 일은 생각보다 시간이 많이 듭니다. 송터뷰는 이 과정을 **"녹음 → 정리된 Notion 페이지"** 한 단계로 줄이기 위해 시작한 개인 프로젝트입니다.

데모 수준의 단순한 녹음 앱이 아니라 **몇 년 동안 실제로 쓸 수 있는 도구**를 목표로 합니다. 그래서 기능 수보다 아래 같은 실사용 안정성을 먼저 챙겼습니다.

- 화면이 잠기거나 앱이 백그라운드로 가도 녹음이 끊기지 않을 것
- 네트워크가 잠깐 끊겨도 녹음 파일이 사라지지 않을 것
- 전사는 끝났는데 Notion 등록만 실패했을 때, 전사를 처음부터 다시 하지 않을 것
- API 키 같은 비밀값을 모바일 앱에 넣지 않을 것

### 해결하려는 문제

| 문제 | 송터뷰의 접근 |
|---|---|
| 녹음 후 수동 전사·요약에 시간이 많이 듦 | OpenAI로 전사하고, Structured Outputs로 제목·요약·핵심 포인트·액션아이템을 생성 |
| 누가 말했는지 구분이 안 되는 전사문 | 화자 분리 모델로 `발화자 A`, `발화자 B` 형식의 전사문 생성 |
| 회의록이 여러 곳에 흩어짐 | 결과를 Notion 데이터베이스 한 곳에 자동 등록 |
| 긴 처리 중 일부 단계 실패 | 단계별 결과를 저장하고, 실패한 단계부터 재처리 |
| 녹음 시작까지 단계가 많음 | App Shortcut·딥링크로 유형 선택 없이 바로 녹음 시작 |

### 주요 사용 시나리오

1. **회의 기록** — 회의 시작 시 빠른 녹음으로 바로 녹음하고, 끝나면 업로드합니다. 몇 분 뒤 Notion에서 요약과 액션아이템을 확인합니다.
2. **인터뷰 기록** — 화자 분리가 적용된 전사문으로 질문과 답변을 구분해 다시 읽습니다.
3. **강의·세미나 정리** — 강의를 녹음해 핵심 포인트 중심의 노트로 남깁니다.

> [!IMPORTANT]
> 녹음 내용은 외부 AI 서비스(OpenAI)와 클라우드 서비스(Cloudflare, Neon, Vercel, Notion)로 전송됩니다. 기밀 회의나 민감한 개인정보가 포함된 대화는 소속 조직의 보안 기준을 먼저 확인한 뒤 사용하세요.

---

## ✨ 주요 기능

각 기능의 상태는 **실제 코드와 검증 기록 기준**으로 표시했습니다.

| 표시 | 의미 |
|:---:|---|
| ✅ | 구현 완료 |
| ⚠️ | 구현됐지만 조건부이거나, 실기기 검증 범위가 제한적 |
| ❌ | 아직 구현하지 않음 |

### 🎙️ 녹음

| 기능 | 상태 | 설명 |
|---|:---:|---|
| 모바일 일반 녹음 | ✅ | 녹음 유형(회의·강의·기타)을 고른 뒤 녹음합니다. `.m4a` / AAC / mono / 16kHz / 32kbps |
| 일시정지 및 재개 | ✅ | 녹음 중 일시정지와 재개를 지원합니다. |
| 녹음시간 표시 | ✅ | 경과 시간을 표시합니다. v0.3.0에서 최종 녹음 길이가 1초로 저장되던 문제를 고쳤습니다. |
| 빠른 녹음 (App Shortcut) | ✅ | 앱 아이콘을 길게 눌러 "녹음 바로 시작"을 선택하거나 `songterview://record?autostart=true` 딥링크로 열면, 유형 선택 없이(기본 유형 "기타") 바로 녹음을 시작합니다. |
| 잠금 해제 후 빠른 녹음 | ✅ | 잠금 화면에서 실행해 잠금을 해제한 뒤에도 자동 녹음이 시작되도록 고쳤습니다(v0.4.0). |
| 갤럭시 측면 버튼 연계 | ⚠️ | 표준 Android App Shortcut과 딥링크만 제공합니다. 측면 버튼 두 번 누르기 메뉴에 이 항목이 나타나는지는 **기종과 One UI 버전에 따라 다르며**, 실기기마다 직접 확인해야 합니다. |
| 백그라운드 녹음 | ⚠️ | `expo-audio`의 백그라운드 녹음(Android foreground service, 녹음 중 알림 표시)을 사용합니다. **60~90분짜리 장시간 화면 잠금 녹음은 아직 검증 기록이 없습니다.** |

### ☁️ 업로드 및 처리

| 기능 | 상태 | 설명 |
|---|:---:|---|
| 클라우드 오디오 업로드 | ✅ | 서버가 발급한 Presigned PUT URL로 앱이 Cloudflare R2에 직접 업로드합니다. 서버는 파일 내용을 중계하지 않습니다. |
| 업로드 크기 제한 | ✅ | 모바일에서 **24 MiB(약 100분)** 를 넘는 파일은 업로드 전에 차단하고 안내 문구를 표시합니다. 장시간 녹음 분할은 아직 지원하지 않습니다. |
| 비동기 처리 | ✅ | Vercel Workflow로 검증 → 전사 → 요약 → Notion 게시 단계를 순서대로 실행합니다. 각 단계는 자동 재시도됩니다. |
| 실패 단계 재처리 | ✅ | 완료된 단계는 건너뛰고 실패한 단계부터 다시 실행합니다. |
| 중복 처리 방지 | ✅ | 같은 `noteId`로 요청이 여러 번 와도 처리를 다시 시작하지 않습니다. Notion 페이지도 중복으로 만들지 않습니다. |

### 🤖 AI 전사 및 요약

| 기능 | 상태 | 설명 |
|---|:---:|---|
| AI 음성 전사 | ✅ | OpenAI 음성 전사 API를 사용합니다. 모델은 `OPENAI_TRANSCRIBE_MODEL` 환경변수로 지정합니다. |
| 화자 분리 (Diarization) | ⚠️ | `OPENAI_TRANSCRIBE_MODEL=gpt-4o-transcribe-diarize`로 설정했을 때만 적용됩니다. 연속된 같은 화자의 발화를 합쳐 `발화자 A` 형식의 전사문을 만듭니다. 화자 정보가 오지 않으면 일반 전사문으로 대체합니다. |
| AI 회의록 요약 | ✅ | OpenAI Structured Outputs(JSON Schema strict 모드)로 제목과 한 줄 요약을 생성합니다. |
| 핵심 포인트 추출 | ✅ | 핵심 포인트 목록을 생성합니다. |
| 액션아이템 추출 | ✅ | 할 일·담당자·기한을 추출합니다. 담당자나 기한이 불명확하면 비워 둡니다. |
| 결정사항 추출 | ❌ | 앱 상세 화면에 "결정사항" 섹션은 있지만, **백엔드가 아직 이 항목을 생성하지 않아 항상 비어 있습니다.** 현재는 요약 지시문이 의사결정을 우선 반영하도록 요청하는 수준입니다. |

### 📝 Notion 및 조회

| 기능 | 상태 | 설명 |
|---|:---:|---|
| Notion 자동 저장 | ✅ | 데이터베이스에 페이지를 만들고 요약, 핵심 포인트, 액션아이템(체크박스)을 기록합니다. |
| Notion 전체 전사문 | ✅ | 전체 전사문을 토글 블록 안에 넣습니다. Notion 글자 수 제한에 맞춰 나눠서 넣습니다. |
| 회의록 목록·상세 조회 | ✅ | 앱에서 목록과 상세(요약, 핵심 포인트, 액션아이템, Notion 링크)를 확인합니다. 전체 전사문은 Notion에서 봅니다. |
| 회의록 삭제 | ✅ | 처리 완료 또는 오류 상태인 회의록을 삭제합니다. 삭제 시 동작은 [데이터 삭제 정책](#데이터-삭제-정책)을 참고하세요. |
| 처리 상태 확인 | ✅ | 2초 간격 폴링으로 현재 처리 단계(검증·전사·요약·Notion 게시)를 표시합니다. 푸시 방식의 실시간 알림은 아닙니다. |
| 일시적 네트워크 오류 대응 | ✅ | 상태 조회가 일시적으로 실패하면 간격을 늘려 다시 시도합니다(2초 → 5초 → 10초). 연결 문제를 실제 서버 처리 실패와 구분해 표시합니다(v0.5.0). |
| 잠금 해제 후 처리 상태 복구 | ✅ | 앱이 백그라운드로 가면 조회를 멈추고, 다시 활성화되면 바로 재조회합니다. 백그라운드 시간은 처리 대기 시간(10분)에 포함하지 않습니다. |

---

## 🏗️ 시스템 아키텍처

### 구성요소

```mermaid
flowchart LR
    subgraph Mobile["📱 Android Mobile App<br/>(Expo / React Native)"]
        REC["녹음<br/>expo-audio"]
        SS[("SecureStore<br/>Device Access Token")]
        UI["목록 · 상세 · 상태 화면"]
    end

    subgraph Vercel["▲ Vercel Backend (Next.js App Router)"]
        API["API Routes<br/>Bearer 토큰 검증"]
        WF["Vercel Workflow<br/>validate → transcribe →<br/>summarize → publish → done"]
    end

    R2[("☁️ Cloudflare R2<br/>Private Bucket<br/>오디오 · 전사문")]
    DB[("🐘 Neon PostgreSQL<br/>노트 상태 · 요약 · 오류")]
    OAI["🤖 OpenAI API<br/>전사 · 화자 분리 · 구조화"]
    NOTION["📝 Notion API<br/>회의록 페이지"]

    REC -- "① Presigned PUT 직접 업로드" --> R2
    Mobile -- "HTTPS + Bearer 토큰" --> API
    API -- "Presigned URL 발급 · HeadObject 확인" --> R2
    API -- "노트 생성 · 조회 · 삭제" --> DB
    API -- "워크플로 시작" --> WF
    WF -- "오디오 다운로드 · 전사문 저장" --> R2
    WF -- "전사 · 요약 요청" --> OAI
    WF -- "단계별 상태 기록" --> DB
    WF -- "페이지 생성" --> NOTION
```

### 처리 흐름

```mermaid
sequenceDiagram
    autonumber
    participant App as 📱 Mobile App
    participant API as ▲ Vercel API
    participant R2 as ☁️ Cloudflare R2
    participant DB as 🐘 Neon
    participant WF as ⚙️ Vercel Workflow
    participant AI as 🤖 OpenAI
    participant N as 📝 Notion

    App->>App: 녹음 (noteId 생성, 로컬 .m4a 보관)
    App->>API: POST /api/uploads/presign
    API-->>App: Presigned PUT URL (pathname은 서버가 생성)
    App->>R2: PUT audio/{noteId}/original.m4a
    App->>API: POST /api/process { noteId, audioPathname }
    API->>R2: HeadObject (객체 존재 확인)
    API->>DB: 노트 생성 (중복 noteId면 기존 상태 반환)
    API->>WF: 워크플로 시작
    API-->>App: 202 Accepted
    App->>App: 처리 시작 확인 후 로컬 파일 삭제

    WF->>R2: 오디오 다운로드
    WF->>AI: 음성 전사 (화자 분리)
    WF->>R2: transcripts/{noteId}/full.txt, diarized.json 저장
    WF->>AI: 회의록 구조화 (Structured Outputs)
    WF->>DB: 제목 · 요약 · 핵심 포인트 · 액션아이템 저장
    WF->>N: 페이지 생성 (요약 + 전사문 토글)
    WF->>DB: done + Notion URL 저장

    loop 2초 간격 (실패 시 backoff, 백그라운드에서는 중단)
        App->>API: GET /api/notes/{id}
        API-->>App: 현재 처리 단계
    end
    App->>App: 완료 시 상세 화면으로 이동
```

### 처리 상태

```text
uploaded → queued → validating → transcribing → summarizing → publishing → done
                                      (어느 단계에서든 최종 실패 시 → error, 재처리 가능)
```

각 단계가 끝나면 `completed_stages`에 기록합니다. 재처리할 때는 이 값을 읽어 이미 끝난 단계를 건너뜁니다. 예를 들어 Notion 등록만 실패한 노트는 전사와 요약을 다시 하지 않고 Notion 게시만 다시 실행합니다.

### 백엔드 API

| 메서드 | 경로 | 인증 | 역할 |
|---|---|:---:|---|
| `GET` | `/api/health` | – | 배포 상태와 환경변수 그룹별 설정 여부(true/false)만 반환. 비밀값은 반환하지 않음 |
| `POST` | `/api/uploads/presign` | ✔ | 파일 형식·크기 검증 후 R2 Presigned PUT URL 발급 |
| `POST` | `/api/process` | ✔ | 업로드 확인, 노트 생성, 처리 워크플로 시작 |
| `GET` | `/api/notes` | ✔ | 최근 회의록 목록 |
| `GET` | `/api/notes/:id` | ✔ | 회의록 상세와 처리 상태 |
| `DELETE` | `/api/notes/:id` | ✔ | 회의록 삭제 (완료·오류 상태만) |
| `POST` | `/api/notes/:id/retry` | ✔ | 실패한 단계부터 재처리 |

---

## 🛠️ 기술 스택

`package.json`과 설정 파일에 실제로 있는 기술만 적었습니다.

| 구분 | 기술 | 역할 |
|---|---|---|
| Mobile | Expo SDK 57 / React Native 0.86 | Android 모바일 앱 |
| Mobile Routing | Expo Router | 파일 기반 라우팅, 딥링크 처리 |
| Recording | expo-audio | 녹음, 백그라운드 녹음(foreground service) |
| Secure Storage | expo-secure-store | Device Access Token 저장 (Android Keystore 기반) |
| Language | TypeScript (strict) | 모바일·백엔드 공통 |
| Validation | Zod | 외부 API 입력·응답, 환경변수 검증 |
| Backend | Next.js 15 (App Router) | API 서버 |
| Deployment | Vercel | 백엔드 배포 |
| Workflow | Vercel Workflow SDK (`workflow`) | 단계별 비동기 처리, 자동 재시도 |
| Database | Neon PostgreSQL + Drizzle ORM | 노트 상태, 요약, 오류, Notion URL 저장 |
| Storage | Cloudflare R2 (AWS SDK S3 클라이언트) | 오디오 원본과 전사문 저장 |
| AI | OpenAI API | 음성 전사, 화자 분리, 회의록 구조화 (Structured Outputs) |
| Integration | Notion API (`@notionhq/client`) | 회의록 페이지 자동 생성 |
| Test | Vitest | 백엔드·모바일 단위 테스트 |
| Lint | ESLint | 코드 품질 점검 |
| Mobile Build | EAS Build | Android 빌드 생성 |

> 사용하는 AI 모델명은 코드에 고정하지 않고 환경변수(`OPENAI_TRANSCRIBE_MODEL`, `OPENAI_SUMMARY_MODEL`)로 지정합니다.

---

## 📁 프로젝트 구조

```text
meeting-notes/
├── backend/                  # Next.js API 서버 (Vercel 배포 대상)
│   ├── app/api/              #   API 라우트 (health, uploads, process, notes)
│   ├── workflows/            #   Vercel Workflow 정의 (단계별 처리·재시도)
│   ├── services/             #   단계별 처리 로직 (검증 · 전사 · 구조화 · Notion 게시)
│   ├── lib/                  #   OpenAI · Notion · R2 · 인증 · 환경변수 · 화자 분리 · 오류 처리
│   ├── repositories/         #   Neon 노트 데이터 접근 계층
│   ├── db/                   #   Drizzle 스키마와 DB 클라이언트
│   ├── scripts/              #   외부 서비스 연결 검증 스크립트 (verify:*)
│   └── tests/                #   단위 테스트(unit) · 실제 API 통합 테스트(integration)
│
├── mobile/                   # Expo / React Native Android 앱
│   ├── app/                  #   Expo Router 화면 (탭, 녹음, 업로드·처리 상태, 상세)
│   ├── src/
│   │   ├── services/         #   API 클라이언트, 녹음, 업로드, 폴링 엔진, 빠른 녹음
│   │   ├── hooks/            #   녹음·처리·폴링 React 훅
│   │   ├── state/            #   인증값(SecureStore) 상태, 녹음 세션 상태
│   │   ├── components/       #   공용 UI 컴포넌트
│   │   ├── config/           #   공개 설정값, 업로드 크기 제한
│   │   └── mocks/            #   개발용 Mock 데이터·레코더
│   └── plugins/              #   Android App Shortcut config plugin
│
├── docs/                     # 요구사항, 기술 결정 기록, 진행 상황, 향후 설계 문서
├── experiments/              # 폐기된 실험 코드 보관 (Vercel Blob, Anthropic) — 현재 미사용
└── mobile-lab/               # 초기 기술 검증용 Expo 실험 앱 — 현재 미사용
```

---

## 🚀 설치 및 실행

### 사전 요구사항

- **Node.js 20.6 이상**: 백엔드 스크립트가 `node --env-file`을 사용합니다.
- **npm**
- **외부 서비스 계정**: OpenAI API Platform, Notion(Integration과 데이터베이스), Cloudflare R2, Neon, Vercel
- **Expo 계정과 EAS CLI**: Android 빌드에 필요합니다.
- **Android 기기**: 녹음과 백그라운드 동작은 실기기의 Development Build 또는 Preview 빌드로 확인합니다.

### 1. 저장소 클론

```bash
git clone https://github.com/Boram-Song0603/songterview.git
cd songterview
```

### 2. 백엔드 설정

```bash
cd backend
npm install
cp .env.local.example .env.local   # 값을 채운 뒤 사용 (Git에 커밋하지 않음)
```

#### 백엔드 환경변수

`backend/.env.local`에 아래 변수를 설정합니다. 실제 값은 절대 커밋하지 마세요. 배포 환경에서는 Vercel 프로젝트 환경변수로 등록합니다.

| 변수 | 필수 | 역할 |
|---|:---:|---|
| `OPENAI_API_KEY` | ✔ | OpenAI API 인증 키 |
| `OPENAI_TRANSCRIBE_MODEL` | ✔ | 음성 전사 모델. 화자 분리를 쓰려면 `gpt-4o-transcribe-diarize` |
| `OPENAI_SUMMARY_MODEL` | ✔ | 회의록 구조화(요약)용 텍스트 모델 |
| `NOTION_API_KEY` | ✔ | Notion Integration 토큰 |
| `NOTION_DATA_SOURCE_ID` | △ | 회의록을 등록할 Notion 데이터 소스 ID. `NOTION_DATABASE_ID`와 둘 중 하나는 필수 |
| `NOTION_DATABASE_ID` | △ | 데이터 소스 ID를 모를 때 사용하는 데이터베이스 ID |
| `NOTION_VERSION` | – | Notion API 버전 |
| `R2_ACCOUNT_ID` | ✔ | Cloudflare 계정 ID |
| `R2_ACCESS_KEY_ID` | ✔ | R2 API 액세스 키 ID (서버 전용) |
| `R2_SECRET_ACCESS_KEY` | ✔ | R2 API 시크릿 키 (서버 전용) |
| `R2_BUCKET_NAME` | ✔ | Private R2 버킷 이름 |
| `R2_MAX_UPLOAD_BYTES` | – | 서버가 허용하는 최대 업로드 크기 (바이트) |
| `R2_PRESIGNED_URL_EXPIRES_SECONDS` | – | Presigned URL 만료 시간 (초) |
| `DATABASE_URL` | ✔ | Neon PostgreSQL 연결 문자열 |
| `DEVICE_ACCESS_TOKEN` | ✔ | 모바일 앱 인증 토큰. 32자 이상의 랜덤 문자열 |
| `PROCESSING_ENGINE` | – | `local` 또는 `vercel-workflow`. 비워 두면 Vercel에서는 Workflow, 로컬에서는 동기 실행을 자동으로 선택 |

`DEVICE_ACCESS_TOKEN`은 다음 명령으로 생성할 수 있습니다.

```bash
openssl rand -hex 32
```

사용할 수 있는 OpenAI 모델과 각 외부 서비스 연결은 아래 스크립트로 확인합니다.

```bash
npm run verify:env             # 환경변수 그룹별 설정 여부
npm run verify:openai-models   # 이 API 키로 쓸 수 있는 모델 목록
npm run verify:notion          # Notion 연결과 data source ID 확인
npm run verify:r2              # R2 연결
npm run verify:db              # Neon 연결
```

> `verify:openai`, `verify:openai-summarize`, `verify:diarization`, `verify:e2e` 스크립트는 실제 API를 호출하므로 **비용이 발생할 수 있습니다.** 테스트 오디오는 `backend/test-fixtures/`에 직접 넣어야 합니다. 이 폴더는 Git에서 제외됩니다.

#### 데이터베이스 마이그레이션

`drizzle.config.ts`는 `.env.local`을 자동으로 읽지 않습니다. `migrate` 단계에서는 `DATABASE_URL`을 셸 환경변수로 지정하세요.

```bash
npm run db:generate                      # 스키마로부터 SQL 마이그레이션 생성
DATABASE_URL="<연결 문자열>" npm run db:migrate
```

#### 로컬 실행

```bash
npm run dev
```

로컬에서는 기본적으로 요청 안에서 파이프라인을 동기 실행합니다. Vercel에 배포하면 자동으로 Vercel Workflow 엔진을 사용합니다.

### 3. 모바일 앱 설정

```bash
cd mobile
npm install
cp .env.example .env.local
```

#### 모바일 환경변수

> [!WARNING]
> `EXPO_PUBLIC_`으로 시작하는 값은 **앱 번들에 그대로 포함되는 공개 값**입니다. API 키나 `DEVICE_ACCESS_TOKEN` 같은 비밀값은 절대 넣지 마세요.

| 변수 | 역할 |
|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | 백엔드 URL (공개 값) |
| `EXPO_PUBLIC_ENABLE_TOKEN_SETTINGS` | `true`이면 개발 모드가 아닌 빌드(예: Preview)에서도 설정 화면에 토큰 입력 UI를 표시 |

Device Access Token은 환경변수가 아니라 **앱 설정 화면에서 직접 입력**합니다. 입력한 값은 기기의 SecureStore에 저장됩니다.

#### 개발 실행

`expo-audio`(백그라운드 녹음), `expo-secure-store` 같은 네이티브 모듈과 App Shortcut config plugin을 쓰기 때문에 **Expo Go가 아니라 EAS Development Build가 필요합니다.**

```bash
npx eas build --profile development --platform android   # Development Build 생성 후 기기에 설치
npm start                                                 # Metro 개발 서버 실행
```

개발 모드(`__DEV__`)에서는 설정 화면의 개발자 도구에서 Mock 데이터와 Production API 중 하나를 고를 수 있습니다. Preview처럼 개발 모드가 아닌 빌드는 항상 Production API를 사용합니다.

#### 빠른 녹음 딥링크 테스트

기기가 연결되어 있으면 다음 명령으로 빠른 녹음을 시험할 수 있습니다.

```bash
npx uri-scheme open "songterview://record?autostart=true" --android
```

### 4. Android Preview 빌드

```bash
cd mobile
npx eas build --platform android --profile preview
```

`preview` 프로필은 `eas.json`에 `distribution: "internal"`(내부 배포)로 설정되어 있습니다. 설치용 APK 파일이 꼭 필요하면 `preview` 프로필에 `"android": { "buildType": "apk" }`를 지정하세요. 빌드 결과는 EAS 대시보드에서 내려받습니다.

### 5. 테스트

**백엔드**

```bash
cd backend
npm run typecheck          # TypeScript 타입 검사
npm run lint               # ESLint
npm run test               # 단위 테스트 (외부 API를 호출하지 않음)
npm run test:integration   # 통합 테스트 (실제 외부 API 호출, 비용 발생 가능)
```

**모바일**

```bash
cd mobile
npm run typecheck
npm run lint
npm run test               # 순수 로직 단위 테스트 (폴링 정책, 빠른 녹음, 오류 매핑 등)
```

---

## 🔐 보안 및 개인정보 보호

아래 내용은 **현재 코드에 실제로 구현된 범위**만 설명합니다. 송터뷰는 개인용 프로젝트이며, 별도의 보안 감사나 인증을 받지 않았습니다.

### 현재 구현된 보안 구조

| 항목 | 구현 내용 |
|---|---|
| **Device Access Token 인증** | 헬스 체크를 제외한 모든 API가 `Authorization: Bearer <token>` 헤더를 검증합니다. 서버는 32자 미만의 토큰 설정을 거부합니다. |
| **SecureStore** | 토큰은 앱 코드나 `.env`에 넣지 않고, 사용자가 설정 화면에서 입력하면 `expo-secure-store`(Android Keystore 기반 암호화 저장소)에 저장합니다. 저장된 값은 화면에 다시 표시하지 않습니다. |
| **HTTPS 통신** | 백엔드(Vercel)와 R2 Presigned URL 통신은 HTTPS를 사용합니다. |
| **서버 측 API Key 관리** | OpenAI, Notion, R2, Neon 자격증명은 서버 환경변수에만 둡니다. 모바일 앱에는 Backend URL과 Device Access Token만 저장합니다. |
| **Private R2 Bucket** | 버킷은 공개하지 않습니다. 업로드는 만료 시간이 있는 Presigned PUT URL로만 합니다. 업로드 경로(`audio/{noteId}/original.m4a`)는 서버가 만들고, 클라이언트가 임의 경로나 임의 오디오 URL을 지정할 수 없습니다. |
| **업로드 검증** | Presigned URL 발급 전에 확장자·MIME 타입·크기를 검사합니다. 처리 시작 전에 서버가 R2 HeadObject로 객체가 실제로 있는지 다시 확인합니다. |
| **환경변수 관리** | `.env`와 `.env*.local` 파일은 `.gitignore`로 커밋에서 제외합니다. 저장소에는 값이 비어 있는 예시 파일(`.env.local.example`, `.env.example`)만 둡니다. 환경변수는 Zod로 검증합니다. |
| **오류 응답 분리** | API 오류 응답에는 오류 코드, 메시지, 단계, 재시도 가능 여부만 담습니다. 원인 예외(`cause`)는 서버 로그에만 남깁니다. |
| **AI 응답 저장 최소화** | 회의록 구조화 요청은 `store: false`로 보내 OpenAI 쪽에 응답을 저장하지 않도록 요청합니다. |

### 데이터 삭제 정책

앱에서 회의록을 삭제하면 다음 순서로 처리합니다. 앞 단계가 실패하면 중단하고 노트를 남겨 두므로, 다시 시도할 수 있습니다.

1. **Notion**: 페이지를 완전히 지우지 않고 **보관(archive, 휴지통)** 처리합니다. Notion에서 복구할 수 있습니다.
2. **Cloudflare R2**: 원본 오디오와 전사문(`full.txt`, `diarized.json`)을 삭제합니다.
3. **Neon**: 노트 레코드를 삭제합니다.

휴대폰의 로컬 녹음 파일은 서버가 처리 시작 요청을 정상적으로 받은 뒤에 삭제합니다. 업로드나 처리 시작에 실패하면 재시도할 수 있도록 남겨 둡니다.

### 외부 서비스로 전달되는 데이터

| 서비스 | 전달·저장되는 데이터 |
|---|---|
| OpenAI | 녹음 오디오 원본(전사), 전사문 텍스트(요약) |
| Cloudflare R2 | 오디오 원본, 전사문 |
| Neon | 제목, 요약, 핵심 포인트, 액션아이템, 처리 상태, 메타데이터 |
| Notion | 제목, 요약, 핵심 포인트, 액션아이템, 전체 전사문 |
| Vercel | 위 데이터를 처리하는 백엔드 실행 환경 |

각 서비스의 데이터 보관 정책은 해당 서비스의 약관을 따릅니다.

### 현재 보안상 한계

> [!CAUTION]
> 아래 항목은 알려진 한계이며 향후 개선 대상입니다.

- **단일 공유 토큰**: 기기별로 토큰을 발급하지 않고 서버의 토큰 하나를 공유합니다. 토큰이 유출되면 서버 환경변수를 교체해야 합니다. 정식 배포 전에 Firebase App Check나 Play Integrity 같은 서버 검증 방식으로 바꿀 예정이며, 최종 방식은 아직 정하지 않았습니다.
- **Rate Limiting 없음**: API 요청 속도 제한을 구현하지 않았습니다.
- **접근 로그·감사 기능 없음**: 누가 언제 어떤 회의록에 접근했는지 기록하지 않습니다.
- **자동 오디오 보관 기간 정책 미구현**: 처리 완료 후 일정 기간이 지나면 R2 오디오를 자동으로 삭제하는 기능은 아직 없습니다. 지금은 사용자가 직접 삭제해야 지워집니다.
- **인증서 고정(certificate pinning) 미적용**.

---

## 📜 개발 이력

아래 버전은 **Git 태그 기준**입니다. 정식 스토어 출시 버전이 아니며, 앱 내부 버전(`app.json`의 `version`)은 아직 `0.1.0`입니다. `v0.2.0` 태그는 없습니다.

### v0.5.0 — 2026-07-31

**일시적 네트워크 오류와 실제 서버 오류 분리**

- 처리 상태 폴링 로직을 독립된 폴링 엔진(`poll-engine.ts`)으로 분리하고 단위 테스트를 추가했습니다.
- 화면 잠금 해제 직후처럼 네트워크가 잠깐 끊겨도 처리 실패로 표시하지 않습니다. 연속 실패 횟수에 따라 2초, 5초, 10초로 간격을 늘려 다시 시도합니다.
- 연결 문제(타임아웃, 네트워크 단절, 일시적 5xx)와 실제 처리 실패를 구분해서 표시합니다. 인증 실패나 404처럼 다시 시도해도 해결되지 않는 오류만 최종 실패로 처리합니다.
- AppState가 활성으로 돌아오면 즉시 상태를 다시 조회합니다. 백그라운드였던 시간은 10분 처리 대기 한도에서 뺍니다.

### v0.4.0 — 2026-07-30

**잠금 해제 후 빠른 녹음 개선, 상세 화면 단순화**

- 잠금 화면에서 빠른 녹음을 실행한 경우, 앱이 실제로 포그라운드(AppState `active`)가 될 때까지 기다렸다가 자동 녹음을 시작하도록 고쳤습니다.
- 회의록 상세 화면에서 불필요한 섹션을 정리했습니다.

### v0.3.0 — 2026-07-30

**AI 화자 분리, 녹음시간 수정, 회의록 삭제**

- `gpt-4o-transcribe-diarize` 모델로 화자 분리 전사를 지원합니다. 사람이 읽는 전사문(`full.txt`)과 구조화된 원본(`diarized.json`)을 R2에 저장합니다.
- 화자 분리 결과를 확인하는 검증 스크립트(`npm run verify:diarization`)를 추가했습니다.
- `expo-audio`가 정지 직후 내부 시간을 초기화해 실제 녹음 길이가 1초로 저장되던 문제를 고쳤습니다.
- 회의록 삭제 기능을 추가했습니다(`DELETE /api/notes/:id`, Notion archive → R2 삭제 → DB 삭제).

### 태그 없음 — 2026-07-29

**Standalone Preview 빌드**

- 개발 모드가 아닌 빌드에서는 항상 Production API를 사용하도록 고정했습니다.
- `EXPO_PUBLIC_ENABLE_TOKEN_SETTINGS` 플래그로 Preview 빌드에서도 토큰 입력 UI를 쓸 수 있게 했습니다.

### v0.1.0 — 2026-07-26

**MVP: 녹음부터 Notion 등록까지 전체 흐름**

- 백엔드 파이프라인: R2 Presigned 업로드 → OpenAI 전사 → Structured Outputs 구조화 → Notion 페이지 생성
- Vercel Workflow 기반 비동기 처리, 단계별 재시도, 중복 처리 방지, Notion 중복 페이지 방지
- Expo 모바일 앱: 실제 녹음, 일시정지·재개, 백그라운드 녹음 설정, R2 업로드, 처리 상태 폴링, 결과 상세 화면
- Device Access Token의 SecureStore 저장
- Android App Shortcut과 딥링크 기반 빠른 녹음
- 일부 Android 기기의 m4a 컨테이너 표기(`3gp4`) 때문에 전사 API가 파일을 거부하던 문제를 보정

---

## ⚠️ 현재 제약사항

| 구분 | 제약사항 |
|---|---|
| 녹음 길이 | 24 MiB(약 100분)를 넘는 녹음은 처리할 수 없습니다. 녹음 자체는 자동으로 멈추지 않으며, 업로드 전에 안내만 표시합니다. |
| 플랫폼 | Android 전용이며 Play Store에 배포하지 않습니다. iOS는 검증하지 않았습니다. |
| 실기기 검증 | 장시간 화면 잠금 녹음과 갤럭시 측면 버튼 연계는 아직 충분히 검증하지 않았습니다. |
| 화자 분리 | 특정 전사 모델(`gpt-4o-transcribe-diarize`)을 설정했을 때만 적용됩니다. 화자 이름이 아니라 `발화자 A` 같은 라벨로 표시합니다. |
| 결정사항 | 별도 항목으로 추출하지 않습니다. |
| 앱 내 전사문 | 앱 상세 화면에는 전체 전사문이 없고 Notion에서만 볼 수 있습니다. 녹음 재생 기능도 없습니다. |
| 업로드 | 업로드 도중 앱을 종료하면 자동으로 이어서 올리지 않습니다. |
| 인증·보안 | 단일 공유 토큰을 쓰고 Rate Limiting과 접근 로그가 없습니다. 자세한 내용은 [현재 보안상 한계](#현재-보안상-한계)를 참고하세요. |
| 데이터 보관 | 오디오 자동 삭제(보관 기간) 정책이 없습니다. |

---

## 🗺️ 향후 로드맵

### 현재 구현 범위와 향후 계획

| 영역 | 현재 | 향후 계획 |
|---|---|---|
| 녹음 길이 | 24 MiB(약 100분) 이하 단일 파일만 처리 | 장시간 녹음 분할 전사 |
| 업로드 | 화면이 열려 있을 때 한 번에 업로드, 실패 시 수동 재시도 | 업로드 재개, 백그라운드 업로드 |
| 인증 | 단일 Device Access Token | 기기별 인증과 토큰 관리 |
| 보호 | 토큰 검증, 업로드 크기·형식 검증 | API Rate Limiting, 접근 로그 |
| AI 결과 | 요약, 핵심 포인트, 액션아이템 | 결정사항 추출 |

### 계획 항목

- [ ] **장시간 녹음 및 오디오 분할**: R2에 저장된 원본을 백엔드가 나누고, 조각별로 전사한 뒤 시간순으로 합칩니다. 90분 이상 강의를 처리하는 것이 목표입니다.
- [ ] **업로드 재개 및 백그라운드 업로드**: 앱을 다시 실행했을 때 끝나지 않은 업로드를 찾아 이어서 업로드합니다.
- [ ] **EAS OTA 업데이트**: JS 변경 사항을 APK 재설치 없이 배포합니다.
- [ ] **기기별 인증 및 토큰 관리**: 단일 공유 토큰을 Firebase App Check, Play Integrity 같은 서버 검증 방식으로 바꿉니다.
- [ ] **API Rate Limiting**: 요청 속도를 제한합니다.
- [ ] **보안 감사 및 접근 로그**: 회의록 접근·삭제 이력을 기록합니다.
- [ ] **실기기 안정성 개선**: 장시간 화면 잠금 녹음을 검증하고, 기종별 갤럭시 측면 버튼 연계를 확인합니다.
- [ ] **결정사항 추출**: 구조화 스키마에 결정사항 필드를 추가합니다.
- [ ] **오디오 자동 보관 정책**: 처리 완료 후 일정 기간이 지나면 R2 오디오를 자동으로 삭제합니다.
- [ ] **개인 Wiki 내보내기**: 회의록을 Markdown 지식 베이스로 쌓습니다. [설계 문서](docs/WIKI_ARCHITECTURE.md)만 있고 코드는 없습니다.

---

## 📚 관련 문서

| 문서 | 내용 |
|---|---|
| [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md) | 초기 요구사항과 전체 설계. 일부는 이후 결정으로 대체됨 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 기술 결정 기록 (Vercel Blob → R2 전환, Anthropic → OpenAI 단일화 등) |
| [docs/PHASE_STATUS.md](docs/PHASE_STATUS.md) | 단계별 진행 상황과 검증 결과 |
| [docs/WIKI_ARCHITECTURE.md](docs/WIKI_ARCHITECTURE.md) | 개인 Wiki 내보내기 설계 (미구현) |

---

<div align="center">

**송터뷰**는 개인 사용을 위해 만든 비상업 프로젝트입니다.

</div>
