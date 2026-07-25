# 개인 Wiki 아키텍처 (미래 구조 설계)

> **이 문서의 범위.** 여기 정의하는 것은 데이터 계약과 아키텍처 경계뿐이다. 이번 단계에서는
> GitHub 연동, Wiki 발행, `knowledge_exports` 테이블 생성, Wiki Export Workflow 구현 중 **어느
> 것도 실제로 만들지 않았다.** 지금 코드베이스에 이 문서와 관련된 실행 코드는 전혀 없다 —
> Phase 3 이후 실행 계획을 세울 때 참조할 설계 기준점으로만 존재한다.

## 1. 왜 이 문서가 필요한가

지금까지 파이프라인(`services/process-meeting.ts`, `workflows/process-meeting-workflow.ts`)의
최종 목적지는 Notion 페이지 하나였다. 그런데 이 프로젝트의 더 큰 목표는 "회의/강의 기록을
Claude Code가 참조할 수 있는 개인 지식 베이스로 누적하는 것"이다. Notion은 사람이 읽기 좋은
화면일 뿐, 코드 에이전트가 반복적으로 검색·인용하기에 적합한 저장소가 아니다(API 페이지네이션,
rate limit, 블록 트리 구조가 전문 검색에 최적화되어 있지 않음). 그래서 Notion과는 별도로,
Markdown 파일 기반의 개인 Wiki를 장기 목적지로 두려고 한다.

이 문서는 그 Wiki를 실제로 만들기 **전에**, 지금 파이프라인을 건드리지 않고 나중에 안전하게
얹을 수 있도록 데이터 경계를 먼저 확정해두는 문서다.

## 2. 4개 저장소의 역할 분리

같은 회의록 데이터가 4곳에 존재하게 되는데, 각자 역할이 다르다 — 이 역할 구분을 지키지 않으면
"어디가 진짜 데이터인지" 불분명해진다.

| 계층 | 역할 | 무엇이 여기에 있어야 하는가 |
|---|---|---|
| **Cloudflare R2** | 원본 저장소(raw storage) | 원본 오디오 파일, 원문 전사문 텍스트. 가공되지 않은 1차 자료. 다른 어떤 계층도 이 원본을 대체하지 않는다 — 구조화/요약이 잘못됐다는 게 나중에 밝혀져도 원본 전사문으로 다시 돌아갈 수 있어야 한다. |
| **Neon Postgres** | canonical source(정본) | 회의록의 "진짜" 구조화 데이터 — title/summary/keyPoints/actionItems/상태/재시도 이력 등. 다른 모든 계층(Notion, Wiki)은 여기서 파생된 **뷰(view)**다. Neon에 없는 정보가 Notion이나 Wiki에만 있어서는 안 된다. |
| **Notion** | 사람을 위한 presentation layer | 사용자가 눈으로 훑어보고, 검색하고, 회의 중에 메모를 남기는 화면. Neon의 데이터를 사람이 읽기 좋은 형태(속성 + 블록)로 옮겨놓은 것 — 즉 파생물이다. Notion 페이지가 삭제돼도 Neon만 있으면 다시 만들 수 있어야 한다(실제로 15번에서 이미 이 방향으로 idempotent 재생성을 구현했다). |
| **개인 Wiki**(미래) | Claude Code가 읽는 장기 지식 저장소 | 코드 에이전트가 grep/검색으로 과거 회의 맥락을 참조하기 위한 Markdown 아카이브. 사람이 매일 들여다보는 화면이 아니라, "이 프로젝트에 대해 예전에 무슨 얘기가 있었는지" 같은 질문에 답하기 위한 축적된 문헌이다. |

**핵심 불변식**: 데이터는 항상 R2 → Neon → (Notion, Wiki) 방향으로만 흐른다. Notion이나 Wiki를
수정해서 Neon에 역으로 반영하는 흐름은 이 아키텍처에 없다(Notion 페이지를 사람이 직접 편집해도
Neon은 그 편집을 인식하지 못한다 — 이는 알려진 제약으로 남긴다).

## 3. Workflow 분리 — 핵심 파이프라인과 Wiki Export는 다른 워크플로다

```
POST /api/process
    │
    ▼
processMeetingWorkflow (workflows/process-meeting-workflow.ts, 이미 구현됨)
    validate → transcribe → structure → publish(Notion) → markDone
    │
    │  notes.status = "done"
    ▼
(미래) wikiExportWorkflow (별도 "use workflow" 함수, 별도 트리거)
    buildArtifact → writeMarkdown → commit/push → recordExport
```

**왜 분리하는가**: 회의록 처리의 성공 기준은 "사용자가 Notion에서 결과를 볼 수 있는가"이지,
"Wiki에도 커밋됐는가"가 아니다. 둘을 하나의 워크플로에 넣으면 Wiki 저장소 쪽 문제(예: Git push
실패, 원격 저장소 일시 장애)가 회의록 처리 자체를 실패시키는 것처럼 보이게 된다. 이는 이번에
Phase 2에서 지켜온 원칙(각 단계는 자신의 책임 범위 안에서만 실패해야 한다, `docs/DECISIONS.md`
14.3번의 스텝별 실패 처리 정책과 같은 정신)과도 맞지 않는다.

그래서 Wiki Export는:

- `notes.status = "done"`이 된 **이후에** 별도로 트리거되는 완전히 독립된 워크플로다(예:
  `processMeetingWorkflow`의 마지막 단계에서 `wikiExportWorkflow`를 fire-and-forget으로 시작하거나,
  `notes.status = "done"`을 폴링/webhook으로 감지하는 별도 트리거를 둔다 — 정확한 트리거 방식은
  아직 미정이며 실제 구현 시점에 결정한다).
- 자기 자신의 상태를 `notes` 테이블이 아니라 **별도 테이블**(`knowledge_exports`, 5번 참고)에
  기록한다.
- 실패해도 `processMeetingWorkflow`가 이미 기록한 `notes.status = "done"`을 절대 건드리지 않는다
  (4번 참고).

## 4. Wiki 오류가 회의록 처리 성공 여부에 영향을 주지 않는다

이것은 설계 원칙이자 명시적 불변식이다: **`knowledge_exports`에 쓰는 어떤 로직도 `notes` 테이블의
`status`/`completedStages`/`errorStage` 등 처리 파이프라인 자체의 상태 컬럼을 수정해서는 안
된다.** Wiki Export가 몇 번을 재시도하다 완전히 포기하더라도, 사용자 입장에서 그 회의록은 여전히
"완료"다 — Notion 페이지가 있고 Neon에 정본 데이터가 있기 때문이다. Wiki는 부가 산출물이지
필수 산출물이 아니다.

구현 시 지켜야 할 것(참고용, 아직 코드 없음): `wikiExportWorkflow`는 `processMeetingWorkflow`가
정의된 `workflows/process-meeting-workflow.ts`와 **다른 파일**에 있어야 하고, `notesRepo`의
쓰기 함수(`markError`, `markDone`, `appendCompletedStage` 등)를 import하지 않아야 한다 — 애초에
그런 함수를 호출할 수 없게 만들어서 원칙을 코드 구조로도 강제한다.

## 5. 회의별 Markdown 파일 — 불변 기록(immutable record)

각 회의는 하나의 Markdown 파일로 내보내지고, 그 파일은 **한 번 쓰이면 그 내용을 덮어쓰지
않는다.** 노트가 나중에 재처리되어(예: `/retry` 이후 구조화 결과가 바뀌어) 내용이 달라지면,
같은 경로의 파일을 수정하는 게 아니라 **새로운 `contentHash`를 가진 새 커밋**을 만든다(11번
idempotency 규칙 참고). 파일 이름/경로 자체는 `noteId` 또는 `slug`로 고정하되, 그 파일의
Git 히스토리 전체가 "이 회의록이 시간에 따라 어떻게 바뀌었는가"의 불변 기록이 된다 — Git이
이미 이 불변성을 자연스럽게 보장해주는 도구이므로 별도 버저닝 체계를 새로 만들지 않는다.

이 파일들은 **synthesis 문서(6번)가 참조하는 leaf 노드**다. topics/people/actions 같은 집계
문서가 이 회의별 파일들을 가리키며 요약하는 구조이지, 회의별 파일이 집계 문서를 참조하는 구조가
아니다(단방향 참조).

## 6. topics/people/actions 문서 — 별도 synthesis 작업

회의별 Markdown 파일 하나를 커밋하는 것과, "프로젝트 X에 대해 지금까지 나온 모든 논의"나 "김민준이
맡은 액션아이템 전체" 같은 **여러 회의를 가로지르는 집계 문서**를 갱신하는 것은 서로 다른 작업이다.

- 회의별 파일 커밋(5번)은 **Wiki Export Workflow**가 담당하고, 노트 하나가 처리될 때마다 실행된다.
- topics/people/actions 같은 집계·색인 문서 갱신은 **별도의 synthesis 작업**이 담당한다. 이
  작업은 노트 하나의 완료 이벤트에 반응하는 게 아니라(그러면 매 회의마다 모든 집계 문서를 다시
  훑어야 해서 비효율적이고, 여러 회의가 동시에 끝나면 같은 집계 문서에 대한 쓰기 경합이 생긴다),
  주기적으로(예: 배치 작업) 또는 명시적으로 트리거되는 별개의 프로세스로 둔다.
- synthesis 작업의 정확한 트리거 방식(cron, 수동 실행, 일정 개수 누적 시 실행 등)과 알고리즘은
  이 문서의 범위 밖이다 — Wiki Export Workflow와 `KnowledgeArtifactV1` 계약이 먼저 안정되어야
  그 위에 설계할 수 있다.

## 7. `KnowledgeArtifactV1` 데이터 계약

Wiki Export Workflow가 Neon의 `notes` 레코드로부터 만들어내는 **직렬화 가능한 중간 표현**이다.
Markdown 파일 생성과 `knowledge_exports` 기록이 둘 다 이 타입을 기준으로 동작하게 해서,
"무엇을 Wiki로 내보내는가"라는 질문에 대한 답을 한곳에 모아둔다. `schemaVersion`을 필드로 둔
이유는, Wiki 파일 포맷이 나중에 바뀌어도(예: `people` 필드 구조 변경) 이미 커밋된 과거 파일들과
새 파일이 같은 스키마라고 잘못 가정하지 않도록 하기 위함이다.

```ts
type KnowledgeArtifactV1 = {
  schemaVersion: 1;

  // Neon notes 레코드 식별/원본 연결
  noteId: string;               // notes.id (UUID)
  transcriptPathname: string;   // R2 원문 전사문 경로 — Wiki 문서가 원본으로 되돌아갈 수 있는 유일한 통로

  // 사람이 읽는 메타데이터
  title: string;
  slug: string;                 // 파일 경로에 쓰는 URL/파일시스템 안전 식별자 (title에서 파생, 충돌 시 noteId 접미사)
  recordedAt: string | null;    // ISO 8601
  contentType: "meeting" | "lecture" | "other";

  // 구조화된 본문 (Neon 정본에서 그대로 가져옴)
  summary: string;
  keyPoints: string[];
  decisions: string[];          // 현재 notes 스키마에는 없는 새 필드 — 8번 참고
  actionItems: { task: string; owner: string | null; dueDate: string | null }[];

  // 색인/연결용 메타데이터
  tags: string[];                // 자유 태그 (수동 또는 자동 분류)
  topics: string[];              // synthesis가 topics 문서와 연결할 때 쓰는 상위 주제
  people: string[];              // synthesis가 people 문서와 연결할 때 쓰는 참석자/언급 인물

  // 다른 계층으로의 역참조
  notionUrl: string | null;      // presentation layer로 돌아가는 링크

  // idempotency 기준
  sourceHash: string;            // 이 아티팩트를 만든 입력(요약/키포인트/액션아이템 등 직렬화)의 해시 — 11번 참고
};
```

**`decisions` 필드에 대한 참고**: 지금 `notes` 스키마(`db/schema.ts`)에는 `decisions`라는
컬럼이 없다 — `keyPoints`와 `summary` 안에 의사결정 내용이 섞여 들어가 있다. Wiki 아티팩트에
별도 필드를 미리 정의해두는 이유는, 나중에 `structureMeetingNotes()`(`lib/openai.ts`)의 Structured
Outputs 스키마를 확장해 "의사결정"을 별도로 추출하게 되더라도 `KnowledgeArtifactV1` 계약이 이미
그 자리를 갖고 있게 하기 위함이다. **지금 당장은 `notes.keyPoints`에서 의사결정처럼 보이는 항목을
추리는 로직이 없다** — 실제 구현 시 `decisions: []`로 비워두거나, `keyPoints`를 그대로 복사하는
임시 처리 중 하나를 고를 수 있다(둘 다 이번 문서 범위 밖의 결정이다).

`tags`/`topics`/`people`도 마찬가지로 지금 파이프라인은 이 정보를 추출하지 않는다 — Wiki Export
Workflow가 실제로 구현될 때 어떻게 채울지(수동 태깅? 별도 OpenAI 호출로 추출? 6번 synthesis가
사후에 채우는 방식?) 결정이 필요하며, 이 문서는 "이 필드가 계약에 존재한다"까지만 정의한다.

## 8. `knowledge_exports` 테이블 설계

Wiki Export의 상태를 추적하는 새 테이블 — `notes` 테이블과 완전히 분리한다(4번 원칙). 하나의
`noteId`가 여러 export 시도(재시도, 재발행)를 가질 수 있으므로 `noteId` 하나당 여러 행이 있을
수 있다(가장 최근 성공 행이 "현재 Wiki에 반영된 버전"이다).

| 컬럼 | 타입(안) | 설명 |
|---|---|---|
| `id` | `uuid`, PK | export 시도 자체의 식별자 |
| `noteId` | `uuid`, FK → `notes.id` | 어느 회의록의 export인지 |
| `destination` | `text` | 내보낸(또는 내보낼) 대상. 초기값은 `"private-git"` 하나뿐이지만, 나중에 다른 목적지(예: 로컬 파일시스템, 다른 Git 호스팅)가 생길 수 있어 enum이 아니라 문자열로 열어둔다 |
| `status` | `text` (`"pending" \| "success" \| "failed"`) | 이번 시도의 결과 |
| `externalPath` | `text \| null` | 목적지 저장소 안에서의 파일 경로(예: `meetings/2026/07/2026-07-25-project-x-sync.md`) |
| `externalId` | `text \| null` | 목적지 시스템이 부여한 식별자(예: Git 커밋 SHA) |
| `contentHash` | `text` | `KnowledgeArtifactV1`을 정규화한 내용의 해시 — idempotency 판단 기준(11번) |
| `schemaVersion` | `integer` | 이 export가 사용한 `KnowledgeArtifactV1.schemaVersion` |
| `attempts` | `integer`, default 1 | 이 export가 몇 번째 시도인지(재시도 횟수 추적, `notes.processingAttempt`와 같은 패턴) |
| `lastError` | `text \| null` | 실패 시 사람이 읽을 수 있는 오류 메시지(내부 스택은 로그로만, `notes.errorMessage`와 같은 원칙) |
| `publishedAt` | `timestamptz \| null` | `status = "success"`가 된 시각. `null`이면 아직 성공하지 못한 시도 |
| `createdAt` | `timestamptz` | 이 시도가 시작된 시각 |

`notes` 테이블의 기존 패턴(`errorCode`/`errorMessage`/`retryable`/`processingAttempt`,
`db/schema.ts`)을 그대로 본떴다 — 새 개념을 만들지 않고 이미 검증된 상태 추적 방식을 재사용한다.

## 9. Idempotency — 같은 noteId·contentHash는 다시 커밋하지 않는다

Wiki Export를 다시 실행해도(재시도, 워크플로 재개, 사용자가 수동으로 다시 트리거) 내용이 바뀌지
않았다면 새 커밋을 만들지 않는다. 판단 기준은 다음과 같다.

1. `KnowledgeArtifactV1`을 만든 뒤, 그 내용을 정규화(키 순서 고정 등)해 JSON으로 직렬화하고
   `sourceHash`(= 그대로 `contentHash`로 사용)를 계산한다.
2. `knowledge_exports`에서 `noteId`가 같고 `status = "success"`인 가장 최근 행을 찾는다.
3. 그 행의 `contentHash`가 방금 계산한 값과 같으면 — **아무것도 하지 않는다.** 새 행을 추가하지
   않고, Git에 커밋하지도 않는다. (완전히 조용히 넘어가는 것과, `status="skipped"`라는 세 번째
   상태를 별도로 남기는 것 중 실제 구현 시 하나를 고르면 된다 — 이 문서는 "같은 내용이면 다시
   커밋하지 않는다"는 규칙만 확정한다.)
4. 값이 다르면(재처리로 요약이 바뀌었거나, 스키마 버전이 올라갔거나) — 새 `knowledge_exports`
   행을 만들고 실제로 새 커밋을 만든다. 이때도 같은 파일 경로에 새 버전을 커밋하는 것이지, 예전
   커밋을 rewrite하지 않는다(5번의 불변 기록 원칙과 일치 — Git 히스토리 자체가 변경 이력이 된다).

이 규칙 덕분에 Wiki Export Workflow를 몇 번을 재시도해도(네트워크 문제로 Git push만 실패하고
나머지는 성공한 경우 등) 중복 커밋이 쌓이지 않는다 — `processMeetingWorkflow`가 `notes` 테이블에
대해 갖는 idempotency 보장(`docs/DECISIONS.md` 14.3, 15번)과 같은 사상을 `knowledge_exports`/
Wiki 파일에 대해 적용한 것이다.

## 10. 최종 저장 방식 — private Git 저장소(우선안, 미구현)

`knowledge_exports.destination = "private-git"`을 1순위 후보로 둔다. 이유:

- Markdown + Git의 조합은 Claude Code가 별도 어댑터 없이 파일시스템으로 직접 읽을 수 있다 —
  "Claude Code가 읽는 장기 지식 저장소"라는 목적(4번)에 가장 직접적으로 맞는다.
- 5번의 불변 기록 원칙, 9번의 idempotency 원칙 둘 다 Git의 커밋 히스토리가 자연스럽게
  제공해주는 특성과 일치한다 — 새로운 버저닝 시스템을 만들 필요가 없다.
- 비공개 저장소로 두면 개인 회의/강의 내용(민감할 수 있는 정보)이 외부에 노출되지 않는다.

**의도적으로 구현하지 않은 이유**: 이 저장소가 정확히 어디에 있을지(GitHub private repo인지,
자체 호스팅 Git 서버인지, 로컬 전용 저장소를 어딘가에 동기화하는 것인지), 어떤 자격증명으로
push할지, 실제 "개인 Wiki"라고 부르는 도구/뷰어가 이미 있는지(예: Obsidian vault를 Git으로
동기화하는 기존 워크플로가 있는지)가 아직 사용자에게 확인되지 않았다. 이 경로가 잘못 결정되면
나중에 커밋 히스토리를 통째로 옮겨야 하는 되돌리기 어려운 작업이 되므로, **실제 경로가 확인되기
전까지는 어떤 Git 연동 코드도 작성하지 않는다.**

## 11. 이번 단계에서 하지 않은 것 (명시적 범위 제외)

- `knowledge_exports` 테이블 마이그레이션 생성 — 스키마는 8번에 설계만 했고, `db/schema.ts`에
  실제 Drizzle 테이블 정의를 추가하지 않았다.
- `wikiExportWorkflow` 워크플로 파일 — 3번에 구조만 설계했고, `workflows/` 아래 실제 파일을
  만들지 않았다.
- `KnowledgeArtifactV1`을 실제로 만드는 변환 함수(`notes` → 아티팩트) — 7번은 타입 계약일 뿐,
  구현체가 없다.
- Git push/커밋 로직, GitHub(또는 다른 Git 호스팅) 인증 — 10번에서 설명한 대로 실제 저장소
  위치가 확인되기 전까지 보류.
- topics/people/actions synthesis 작업 자체 — 6번은 이 작업이 별도여야 한다는 경계만 정의했다.

## 12. 다음 단계로 넘어가기 위한 선행 확인 사항

이 설계를 실제로 구현하려면 다음이 먼저 정해져야 한다 — 사용자 확인이 필요한 항목이다.

1. 개인 Wiki가 실제로 어디에 있는가(기존 Git 저장소/Obsidian vault/새로 만들 저장소 등)와 그
   경로.
2. Git push에 쓸 자격증명을 어떻게 관리할 것인가(Vercel 환경변수에 넣을 것인가, 아니면 Wiki
   Export를 Vercel 밖의 다른 실행 환경에서 돌릴 것인가 — 이 판단은 R2/OpenAI/Notion 시크릿을
   Vercel에만 두는 지금 원칙과 동일한 기준으로 다시 검토해야 한다).
3. `decisions`/`tags`/`topics`/`people` 필드를 실제로 어떻게 채울 것인가(수동/자동 추출 여부).
4. synthesis 작업의 트리거 방식과 실행 환경(Vercel Cron? 로컬 스크립트? 별도 워크플로?).
