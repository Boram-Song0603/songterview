import { defineConfig } from "vitest/config";

/**
 * expo/react-native 네이티브 모듈에 의존하지 않는 순수 로직 파일만 테스트 대상으로 삼는다
 * (RN 컴포넌트·화면은 대상이 아니다 — 여긴 실제 기기/에뮬레이터 없이 검증 가능한 로직만 다룬다).
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
