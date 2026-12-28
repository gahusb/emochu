import { defineConfig } from 'vitest/config';
import path from 'node:path';

// npm test · release-green 에서는 돌지 않는다. 실행법 = docs/runbooks/food-places-publish.md 「올리기 전 AI 확인」
export default defineConfig({
  resolve: { alias: { '@': path.resolve(process.cwd()) } },
  test: { environment: 'node', include: ['scripts/db-id.probe.ts'], testTimeout: 90_000, reporters: ['verbose'], silent: false },
});
