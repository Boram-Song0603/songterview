import { defineConfig } from "vitest/config";

/**
 * 통합 테스트 전용 설정. 실제 OpenAI/Notion/R2/Neon을 호출하므로 `npm run test:integration`으로만
 * 명시적으로 실행한다 (`npm run test`에는 포함되지 않는다). backend/.env.local 값을 setup 파일에서
 * 직접 로드한다 (vitest는 node --env-file로 실행되지 않으므로).
 */
export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    setupFiles: ["./tests/integration/setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
