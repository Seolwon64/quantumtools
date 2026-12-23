// GitHub Pages 에 올릴 파일을 고른다 — 브랜치 배포(Jekyll)가 공개하던 범위를 그대로 잇는다. 워크플로와 테스트가 같은 함수를 쓴다.
//
// 왜: Pages 를 Actions 배포로 바꾸면 무엇을 공개할지 Jekyll 이 정하지 않는다. upload-pages-artifact 에 리포를 통째로 주면
// .claude/ 같은 점 폴더가 나갈 수 있고(점 파일을 빼는 것은 액션 판마다 다르다 — v4 부터), 허용 목록을 두면 새 자산 폴더가 조용히
// 빠진다. 그래서 지금 공개 범위를 만든 규칙 자체를 옮겼다 — 새 폴더는 저절로 들고, 빠지는 것은 Jekyll 이 빼던 것뿐이다.
//
// 규칙의 출처(2026-11-01, 브랜치 배포가 실제로 쓰던 판): jekyll-build-pages v1.0.13 → github-pages 232 → Jekyll 3.10.0.
// - Jekyll 3.10.0 `EntryFilter#filter` 가 경로 조각마다 판정한다. `include` 에 맞으면 살리고, 아니면 첫 글자가
//   `SPECIAL_LEADING_CHARACTERS`(. _ # ~)이거나 끝이 ~(백업 파일)이거나 `exclude` 에 맞으면 뺀다.
//   `include` 기본값은 [".htaccess"] 이고 이름으로도 맞춘다. `exclude` 는 루트 기준 경로의 접두 일치다.
// - **Jekyll 기본 exclude(Gemfile · Gemfile.lock · node_modules · vendor/…)는 Pages 에서 쓰이지 않는다.** github-pages 232 의
//   `Configuration::DEFAULTS` 가 `"exclude" => ["CNAME"]` 를 주고, Jekyll 3.10 의 `Utils.merge_values` 는 배열을 합치지 않고
//   덮어쓴다. "기본값이면 CNAME 을 더한다" 는 `exclude_cname` 은 이미 기본값이 아니라 돌지 않는다. 그래서 실제 exclude 는 CNAME
//   하나다(소스로 확인 — 해당 이름이 리포에 없어 공개 사이트로는 재지 못했다).
// - 렌더는 옮기지 않는다. Jekyll 은 .md 를 .html 로도 냈다(jekyll-optional-front-matter) — 그 5개는 이 배포에서 404 가 된다.
//   원본 .md 는 그대로 나간다. docs/deploy.md 참고.
// - 디스크를 걷는다(git ls-files 가 아니다). Jekyll 도 checkout 디스크를 걸었고, CI 의 디스크는 추적 파일과 .git(제외)뿐이다.
//   그래서 테스트가 리포 안에 파일을 남기면 그것도 공개된다 — 워크플로가 이 스크립트 앞에서 작업 트리가 깨끗한지 본다.
// - 심볼릭 링크는 다루지 않는다(지금 0개). Jekyll(safe 모드는 소스 밖만 뺀다)과 upload-pages-artifact(따라가 복사한다)가 서로 다르게
//   다뤄 어느 쪽을 흉내 낼지 정할 수 없다 — 만나면 멈춘다.
//
// 쓰는 법: node scripts/pages-site.mjs <빈 폴더>   — 고른 파일을 바이트 그대로 그 폴더에 복사한다(CI 는 _site).
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** 리포 기준 posix 경로 하나가 공개되는가. 조각마다 Jekyll 3.10 `EntryFilter` 의 판정을 따른다. */
export function isPublished(path) {
  if (path.startsWith("CNAME")) return false; // github-pages 232 의 exclude — 루트 기준 접두 일치
  return path.split("/").every((name) => name.startsWith(".htaccess") || !(/^[._#~]/.test(name) || name.endsWith("~")));
}

/** root 아래 공개되는 파일을 리포 기준 posix 경로로, 정렬해서 낸다. 빠지는 폴더에는 들어가지 않는다(.git 을 걷지 않는다). */
export function listPublished(root = ROOT) {
  const out = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!isPublished(path)) continue;
      if (entry.isSymbolicLink()) throw new Error(`${path}: 심볼릭 링크다 — 이 스크립트는 링크를 다루지 않는다`);
      if (entry.isDirectory()) walk(join(dir, entry.name), path);
      else if (entry.isFile()) out.push(path);
      else throw new Error(`${path}: 파일도 폴더도 아니다`);
    }
  };
  walk(root, "");
  return out.sort();
}

function fail(message) {
  console.error(`pages-site: ${message}`);
  process.exit(1);
}

if (import.meta.main) {
  const outArg = process.argv[2];
  if (!outArg) fail("사용법: node scripts/pages-site.mjs <빈 폴더>");
  const out = resolve(outArg);
  const inRepo = relative(ROOT, out);
  // 공개되는 이름의 폴더를 리포 안에 만들면 다음 실행이 그 폴더를 다시 싣는다.
  if (!inRepo.startsWith("..") && isPublished(inRepo.split(sep).join("/"))) {
    fail(`${outArg} 는 공개 범위 안이다 — _site 처럼 빠지는 이름을 쓴다`);
  }
  if (existsSync(out) && readdirSync(out).length > 0) fail(`${outArg} 가 비어 있지 않다 — 지난 결과와 섞이지 않게 빈 폴더만 받는다`);
  const files = listPublished(ROOT);
  // 빈 사이트나 앱 없는 사이트를 올리지 않는다.
  if (!files.includes("index.html")) fail(`index.html 이 없다(고른 파일 ${files.length}개)`);
  for (const file of files) {
    const dest = join(out, file);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(ROOT, file), dest);
  }
  console.log(`pages-site: ${files.length}개를 ${outArg} 에 모았다`);
}
