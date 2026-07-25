import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * 단위 테스트 전용 설정. 외부 API를 실제로 호출하지 않는 순수 로직만 대상으로 한다.
 * 통합 테스트는 vitest.integration.config.ts + `npm run test:integration`으로 분리했다.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
