# 송터뷰 (Songterview) — 모바일 UI 프로토타입

Android 폰으로 회의/강의를 녹음하면 자동으로 전사·요약해 Notion에 정리해주는 개인용 앱 "송터뷰"의
모바일 클라이언트다. **이 단계는 UI/UX 프로토타입이다 — 실제 백엔드(OpenAI/R2/Neon/Notion)를
호출하지 않고, 전부 mock 데이터로 동작한다.** 백엔드는 `../backend`에 별도로 있으며 이번 작업에서
전혀 수정하지 않았다.

## 실행 방법

```bash
cd mobile
npm install       # 이미 설치돼 있다면 생략 가능
npm run typecheck
npm run lint
npm start          # Expo 개발 서버 시작 (Metro Bundler)
```

`npm start` 실행 후 터미널에 QR 코드가 뜬다.

## 실제 Android 기기에서 확인하기

1. Android 기기에 **Expo Go** 앱을 Play Store에서 설치한다.
2. 기기와 PC가 **같은 Wi-Fi 네트워크**에 연결되어 있는지 확인한다.
3. PC에서 `npm start` 실행 후 터미널(또는 브라우저로 열리는 개발자 도구)에 뜨는 QR 코드를
   Expo Go 앱의 "Scan QR Code"로 스캔한다.
4. 앱이 자동으로 번들을 내려받아 실행된다. 코드를 수정하면 자동으로 새로고침된다(Fast Refresh).

Wi-Fi로 QR 스캔이 안 되는 환경(회사망 분리 등)이라면:

```bash
npm run android -- --tunnel   # 또는 npx expo start --tunnel
```

USB로 연결된 Android 기기 + adb가 설정되어 있다면:

```bash
npm run android
```

## 개발용 화면 상태 미리보기

**설정** 탭 하단의 "개발자 도구" 섹션에서 다음을 버튼 하나로 바로 확인할 수 있다 (스크린샷 확인용):

- 회의록 목록의 빈 상태 / 오류 상태 / 오프라인 상태
- 회의록 상세 화면
- 처리 흐름의 성공 / 전사 실패 / Notion 등록 실패 / 오프라인 시나리오

업로드·처리 상태 화면(`/upload/[noteId]`) 안에도 "테스트용 컨트롤" 영역이 있어 자동 진행을
기다리지 않고 "다음 단계로" 버튼으로 즉시 다음 단계를 볼 수 있다.

## 실제 기기 확인 스크린샷을 뜰 때

1. `npm start`로 개발 서버를 켠다.
2. Expo Go(또는 개발 빌드)로 접속한다.
3. 핵심 흐름(홈 → 녹음 유형 선택 → 녹음 중 → 종료 확인 → 업로드 확인 → 처리 상태 → 완료 →
   상세)을 실제로 눌러보면서 확인하거나, 설정 탭의 개발자 도구로 각 상태에 바로 진입해 확인한다.

## 폴더 구조

```
app/                     Expo Router 라우트
  _layout.tsx             루트 스택 레이아웃
  (tabs)/                 하단 탭(홈/회의록/설정)
  record/type.tsx         녹음 유형 선택
  record/active.tsx       녹음 중 → 종료 확인 → 업로드 확인
  upload/[noteId].tsx     업로드 및 처리 상태(mock 파이프라인)
  notes/[id].tsx          회의록 상세
src/
  types/                  Note, ProcessingStage, WikiExportStatus 등 데이터 모델
  services/                실제 구현으로 교체 가능한 인터페이스(AudioRecorder, NotesRepository)
  mocks/                   위 인터페이스의 mock 구현 + 목데이터
  hooks/                   useAudioRecorder, useMockProcessingRun
  theme/                   라이트/다크 색상 토큰
  components/               공용 UI 컴포넌트
  config/env.ts            EXPO_PUBLIC_API_BASE_URL 자리(다음 단계용, 현재 비어있음)
```

## 다음 단계(실제 백엔드 연동)에서 바꿀 지점

- `src/config/env.ts`의 `API_BASE_URL` — `.env.local`에 `EXPO_PUBLIC_API_BASE_URL`을 채우면 됨.
- `src/services/notes-repository.ts`를 구현하는 `ApiNotesRepository` 추가 — `GET /api/notes`,
  `GET /api/notes/:id` 호출로 교체 (`src/mocks/mock-notes-repository.ts`가 지금 이 자리에 있음).
- `src/services/audio-recorder.ts`를 구현하는 실제 녹음 모듈(RealAudioRecorder) 추가 —
  `src/mocks/mock-audio-recorder.ts`를 대체.
- `app/upload/[noteId].tsx`의 `useMockProcessingRun`을 실제 `POST /api/process` 호출 +
  `GET /api/notes/:id` 폴링으로 교체.
- Device Access Token 입력 UI + `expo-secure-store` 저장 로직 추가(CLAUDE.md 10, 11번) — 지금은
  코드가 전혀 없음.
