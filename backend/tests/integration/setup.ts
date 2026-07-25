import { config } from "dotenv";
import path from "node:path";

// vitest는 `node --env-file`로 실행되지 않으므로 .env.local을 직접 로드한다.
config({ path: path.resolve(process.cwd(), ".env.local") });
