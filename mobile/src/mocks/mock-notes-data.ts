import type { NoteDetail, RecordingType } from "../types/note";

/** 화면 흐름 검증용 목데이터. 실제 회의/강의 내용이 아니다. */
export const MOCK_NOTES: NoteDetail[] = [
  {
    id: "note-1",
    title: "3분기 로드맵 점검 회의",
    recordedAt: "2026-07-24T10:00:00+09:00",
    contentType: "meeting",
    durationSeconds: 2415,
    status: "done",
    summary:
      "3분기 로드맵 진행 상황을 점검하고, 지연되고 있는 결제 모듈 작업의 우선순위를 다시 논의했다. " +
      "다음 스프린트부터 결제 모듈에 인력을 추가 배치하기로 결정했다.",
    keyPoints: [
      "결제 모듈 개발이 2주 지연되고 있음",
      "디자인 시스템 마이그레이션은 예정대로 진행 중",
      "다음 릴리스는 8월 둘째 주로 목표",
    ],
    decisions: [
      "결제 모듈에 인력 1명 추가 배치",
      "디자인 시스템 마이그레이션은 현재 일정 유지",
    ],
    actionItems: [
      { task: "결제 모듈 인력 배치 계획 공유", owner: "김민준", dueDate: "2026-07-28" },
      { task: "8월 릴리스 체크리스트 작성", owner: "박지훈", dueDate: "2026-08-01" },
      { task: "디자인 시스템 마이그레이션 진행률 문서화", owner: null, dueDate: null },
    ],
    transcript:
      "김민준: 지금 3분기 로드맵 기준으로 진행 상황을 한번 점검해볼게요. 결제 모듈부터 볼까요.\n" +
      "박지훈: 결제 모듈은 예상보다 2주 정도 늦어지고 있습니다. 외부 PG사 연동 문서가 생각보다 복잡해서요.\n" +
      "김민준: 그러면 다음 스프린트부터 인력을 좀 더 투입하는 게 좋겠네요.\n" +
      "박지훈: 네, 한 명 정도 추가되면 일정 맞출 수 있을 것 같습니다.\n" +
      "김민준: 좋습니다. 디자인 시스템 쪽은 어떤가요?\n" +
      "박지훈: 그쪽은 순조롭게 진행 중이고, 예정대로 가면 될 것 같아요.\n" +
      "김민준: 알겠습니다. 그럼 8월 둘째 주 릴리스 목표로 계속 진행하시죠.",
    notionUrl: "https://app.notion.com/mock/note-1",
    wikiExportStatus: "exported",
    error: null,
  },
  {
    id: "note-2",
    title: "머신러닝 개론 5주차 강의",
    recordedAt: "2026-07-22T14:00:00+09:00",
    contentType: "lecture",
    durationSeconds: 4520,
    status: "done",
    summary:
      "지도학습과 비지도학습의 차이, 대표적인 알고리즘(선형회귀, k-means)의 개념과 적용 사례를 " +
      "다뤘다. 다음 주에는 실습 위주로 진행될 예정이다.",
    keyPoints: [
      "지도학습 vs 비지도학습 구분 기준",
      "선형회귀의 손실 함수(MSE) 개념",
      "k-means 클러스터링의 동작 원리",
      "다음 주는 실습 중심 수업",
    ],
    decisions: [],
    actionItems: [
      { task: "실습 환경(Jupyter) 설치해오기", owner: null, dueDate: "2026-07-29" },
    ],
    transcript:
      "교수: 오늘은 지도학습과 비지도학습의 차이부터 시작하겠습니다. 지도학습은 정답 레이블이 있는 " +
      "데이터로 학습하는 방식이고, 비지도학습은 레이블 없이 데이터 자체의 구조를 찾는 방식입니다. " +
      "예를 들어 이메일이 스팸인지 아닌지를 구분하는 문제는 지도학습이고, 고객을 몇 개의 그룹으로 " +
      "나누는 군집 분석은 비지도학습에 해당합니다.\n\n" +
      "먼저 선형회귀부터 살펴보겠습니다. 선형회귀는 입력 변수와 출력 변수 사이의 관계를 직선으로 " +
      "근사하는 가장 기본적인 지도학습 모델입니다. 모델이 예측한 값과 실제 값의 차이를 줄이기 위해 " +
      "손실 함수로 평균제곱오차(MSE)를 주로 사용하는데, 예측값과 실제값의 차이를 제곱해서 평균을 " +
      "낸 값입니다. 이 손실 함수를 최소화하는 방향으로 가중치를 조금씩 업데이트하는 과정이 바로 " +
      "경사하강법입니다.\n\n" +
      "질문: 그러면 손실 함수가 꼭 MSE여야 하나요?\n" +
      "교수: 아닙니다. 문제 유형에 따라 다른 손실 함수를 쓸 수 있습니다. 분류 문제에서는 " +
      "교차 엔트로피를 더 많이 씁니다. 오늘은 회귀 문제 위주로 설명드리는 것뿐입니다.\n\n" +
      "이제 비지도학습 쪽으로 넘어가서 k-means 클러스터링을 보겠습니다. k-means는 군집의 개수 k를 " +
      "미리 정해두고, 각 데이터를 가장 가까운 군집 중심에 배정한 다음, 배정된 데이터들의 평균으로 " +
      "군집 중심을 다시 계산하는 과정을 반복합니다. 중심이 더 이상 크게 움직이지 않을 때까지 이 " +
      "과정을 반복하면 수렴합니다. 다만 k값을 몇으로 정할지, 초기 중심을 어디로 잡을지에 따라 " +
      "결과가 달라질 수 있다는 한계가 있습니다.\n\n" +
      "정리하면, 오늘 다룬 내용은 크게 세 가지입니다. 첫째, 지도학습과 비지도학습의 구분 기준. " +
      "둘째, 선형회귀와 MSE 손실 함수의 개념. 셋째, k-means 클러스터링의 동작 원리와 한계였습니다. " +
      "다음 주에는 오늘 배운 내용을 직접 코드로 구현해보는 실습을 진행할 예정이니, 미리 Jupyter " +
      "환경을 설치해오시기 바랍니다.",
    notionUrl: "https://app.notion.com/mock/note-2",
    wikiExportStatus: "pending",
    error: null,
  },
  {
    id: "note-3",
    title: "신규 기능 아이디어 브레인스토밍",
    recordedAt: "2026-07-20T16:30:00+09:00",
    contentType: "other",
    durationSeconds: 1180,
    status: "done",
    summary: "다음 분기에 검토할 신규 기능 아이디어를 자유롭게 나눴다. 우선순위는 아직 정하지 않았다.",
    keyPoints: ["오프라인 모드 지원 아이디어", "다국어 지원 요청 다수", "공유 기능 개선 필요"],
    decisions: [],
    actionItems: [],
    transcript:
      "A: 오프라인일 때도 최소한 읽기는 되면 좋겠어요.\nB: 다국어 지원 요청이 최근에 많이 들어오고 있어요.\n" +
      "A: 공유 기능도 지금은 링크만 되는데, 좀 더 다양하게 되면 좋을 것 같아요.",
    notionUrl: "https://app.notion.com/mock/note-3",
    wikiExportStatus: "failed",
    error: null,
  },
  {
    id: "note-4",
    title: "고객 인터뷰 - 온보딩 경험",
    recordedAt: "2026-07-18T11:00:00+09:00",
    contentType: "meeting",
    durationSeconds: 1860,
    status: "done",
    summary:
      "신규 사용자 온보딩 과정에서 겪는 어려움을 파악하기 위한 인터뷰. 초기 설정 단계가 복잡하다는 " +
      "피드백이 반복적으로 나왔다.",
    keyPoints: ["초기 설정 단계가 너무 많다는 피드백", "튜토리얼 스킵 기능 요청"],
    decisions: ["온보딩 단계를 5단계에서 3단계로 축소 검토"],
    actionItems: [{ task: "온보딩 플로우 초안 다시 그리기", owner: "이서연", dueDate: "2026-07-31" }],
    transcript:
      "진행자: 처음 앱을 쓰실 때 어떤 점이 어려우셨나요?\n" +
      "참가자: 초기 설정이 너무 많았어요. 계정 만들고 나서도 단계가 여러 개 더 있더라고요.\n" +
      "진행자: 혹시 건너뛰고 싶으셨던 단계가 있었나요?\n" +
      "참가자: 튜토리얼 부분이요. 그냥 바로 써보고 싶었거든요.",
    notionUrl: "https://app.notion.com/mock/note-4",
    wikiExportStatus: "not_planned",
    error: null,
  },
];

export function findMockNoteById(id: string): NoteDetail | undefined {
  return MOCK_NOTES.find((note) => note.id === id);
}

/**
 * 방금 녹음을 마친 노트의 mock 제목 후보. 실제 연동 후에는 이 함수가 사라지고 서버가 만든
 * AI 생성 제목(title: string, 데이터 모델은 이미 이 구조 그대로다)이 그 자리를 대신한다 —
 * 그때까지는 "강의 녹음 (2026. 7. 25.)" 같은 기계적인 표현 대신 실제 회의록처럼 자연스러운
 * 제목을 보여준다.
 */
const PLACEHOLDER_TITLE_BY_TYPE: Record<RecordingType, string[]> = {
  meeting: ["신제품 기획 회의", "주간 진행 상황 점검", "디자인 리뷰 회의"],
  lecture: ["생성형 AI 활용 전략 강의", "프로덕트 매니지먼트 특강", "데이터 분석 기초 강의"],
  other: ["팀 인터뷰", "아이디어 스케치 메모", "고객 피드백 노트"],
};

export function pickPlaceholderTitle(type: RecordingType): string {
  const options = PLACEHOLDER_TITLE_BY_TYPE[type];
  const picked = options[Math.floor(Math.random() * options.length)];
  return picked ?? "새 녹음";
}

/**
 * 목업 녹음 흐름(record → upload → done)이 끝나면 방금 "처리된" 노트를 목록 맨 앞에 추가한다.
 * 실제 전사문이 없으므로 안내 문구로 채운다 — 실제 연동 후에는 이 함수 자체가 필요 없어진다
 * (서버가 실제 결과를 돌려주므로).
 */
export function addMockNote(note: NoteDetail): void {
  const existingIndex = MOCK_NOTES.findIndex((existing) => existing.id === note.id);
  if (existingIndex >= 0) {
    MOCK_NOTES[existingIndex] = note;
    return;
  }
  MOCK_NOTES.unshift(note);
}

/** Mock 데이터 소스에서 회의록 삭제 UI를 검증하기 위한 카운터파트. 없는 id는 조용히 무시한다
 * (실제 API도 반복 삭제 요청에 안전해야 하므로 동일하게 동작시킨다). */
export function removeMockNote(id: string): void {
  const index = MOCK_NOTES.findIndex((note) => note.id === id);
  if (index >= 0) MOCK_NOTES.splice(index, 1);
}
