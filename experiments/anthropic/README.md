# Anthropic 구조화 실험 (Version 0.1에서 제외됨, 보관용)

이 폴더는 회의록 구조화(title/summary/keyPoints/actionItems)에 Claude(Anthropic API)를 쓰던
Phase 0 코드를 **삭제하지 않고** 보관한 것이다. Version 0.1부터는 OpenAI 텍스트 모델의
Structured Outputs 기능(`responses.parse` + `zodTextFormat`)만으로 전사와 구조화를 모두 처리한다.
자세한 배경은 최상위 `docs/DECISIONS.md`의 "OpenAI 단일화" 절을 참고.

## 왜 뺐는가

- API 공급자를 하나로 줄여 아키텍처와 환경변수를 단순화하기 위함 (전용 아키텍처 판단, 기술적 결함 때문은
  아니다 — Anthropic strict tool-use 자체는 Phase 0에서 정상 동작이 확인됐었다).
- OpenAI만으로도 `responses.parse()`의 Structured Outputs가 Anthropic strict tool-use와 동등한 수준의
  스키마 강제(모든 필드 필수 + `additionalProperties: false`)를 제공한다.

## 이 폴더의 코드는 그대로 실행되지 않는다

`experiments/vercel-blob/`과 동일한 원칙이다 — 이동 당시 상대 import 경로를 그대로 유지하고 있어
이 폴더 자체로는 컴파일되지 않는 참고용 스냅샷이다.

- `backend/lib/anthropic.ts` — Anthropic 싱글턴 클라이언트 + `submit_meeting_notes` strict tool-use 구조화
- `backend/scripts/verify-anthropic.ts` — 짧은 한국어 회의 전사문으로 구조화 결과를 Zod로 재검증하는 스크립트

## 다시 쓰고 싶다면 (선택 사항)

1. `backend/package.json`에 `@anthropic-ai/sdk`를 다시 추가하고 `npm install`
2. `backend/lib/env.ts`에 `anthropicEnvSchema`/`loadAnthropicEnv`를 다시 추가 (git 이력 또는 이 폴더의
   과거 버전 참고)
3. 이 폴더의 두 파일을 `backend/lib/anthropic.ts`, `backend/scripts/verify-anthropic.ts`로 복사
4. `.env.local`에 `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` 추가

Version 0.1 완료 조건에는 포함되지 않는 완전히 선택적인 작업이다.
