// Pages 배포 — 무엇이 공개되는가(scripts/pages-site.mjs)와 테스트가 배포의 관문으로 남아 있는가(.github/workflows/pages.yml).
//
// 왜: 브랜치 배포(Jekyll)를 Actions 배포로 바꾸면 공개 범위를 이 리포가 정한다. 고르는 규칙이 틀리면 .claude/ 가 공개되거나 앱이
// 읽는 파일이 빠진다. 워크플로는 한 줄만 바뀌어도(`always()`, `continue-on-error`, `|| true`) 테스트를 통과하지 못한 커밋을 다시
// 공개한다 — 2efe9eb 처럼 사이트를 통째로 죽이는 커밋을 막으려고 둔 관문이 조용히 열린다. 절차와 근거는 docs/deploy.md.
//
// 어떻게: 워크플로는 YAML 파서 없이(의존성 0) 줄과 들여쓰기로 읽는다 — 워크플로가 블록 형식만 쓰는 까닭이다. 읽을 블록을 못 찾으면
// "모양이 바뀌었다" 로 실패한다. 0개를 보고 통과하지 않는다.
//
// 알려진 한계: JS 가 문자열로 만드는 자산 경로(fetch · new URL — 2026-11-01 에 0개)와 md 안의 이미지 경로는 보지 않는다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isPublished, listPublished } from "../scripts/pages-site.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const FIXTURE = JSON.parse(read("test/fixtures-pages-public.json"));

// ── 공개 규칙 ───────────────────────────────────────────────────────────────

test("공개 규칙은 브랜치 배포가 2026-11-01 에 공개한 81개를 공개하고, 숨긴 12개를 숨긴다", () => {
  // 실측 목록(추적 파일마다 공개 주소에 HEAD 요청)과 대조한다. 둘 다 얼린 목록이라 리포에 파일을 더해도 낡지 않는다.
  assert.equal(FIXTURE.public.length, 81);
  assert.equal(FIXTURE.hidden.length, 12);
  assert.deepEqual(
    { missing: FIXTURE.public.filter((p) => !isPublished(p)), leaked: FIXTURE.hidden.filter(isPublished) },
    { missing: [], leaked: [] },
    "missing: Jekyll 이 공개했는데 빠진다 · leaked: Jekyll 이 숨겼는데 공개된다",
  );
});

// 리포에 실제 파일이 없는 갈래. 근거는 Jekyll 3.10.0 `EntryFilter` 와 github-pages 232 `Configuration::DEFAULTS` 의 소스다.
const JEKYLL_CASES = [
  ["#notes.md", false, "첫 글자 # — SPECIAL_LEADING_CHARACTERS"],
  ["~draft.md", false, "첫 글자 ~ — SPECIAL_LEADING_CHARACTERS"],
  ["style.css~", false, "끝 ~ — backup?"],
  ["_site/index.html", false, "첫 글자 _"],
  ["docs/_draft.md", false, "아래 조각의 첫 글자도 본다"],
  [".well-known/security.txt", false, "첫 글자 ."],
  ["CNAME", false, "github-pages 232 의 exclude"],
  ["CNAME.txt", false, "exclude 는 루트 기준 접두 일치다"],
  ["docs/CNAME", true, "exclude 는 루트 기준이다"],
  [".htaccess", true, "include 가 첫 글자 판정보다 먼저다"],
  ["js/.htaccess", true, "include 는 이름으로도 맞춘다"],
  ["Gemfile", true, "Jekyll 기본 exclude 는 github-pages 가 덮어써 Pages 에서 쓰이지 않는다"],
  ["node_modules/a.js", true, "같은 이유"],
  ["vendor/bundle/a.rb", true, "같은 이유"],
  ["docs/a#b.md", true, "# 는 첫 글자일 때만"],
  ["a.b/c~d.txt", true, ". 은 첫 글자일 때만, ~ 는 첫 글자 · 끝일 때만"],
];

test("공개 규칙은 Jekyll 3.10 · github-pages 232 의 판정을 그대로 따른다 — 점 · 밑줄 · # · ~ 와 CNAME", () => {
  const wrong = JEKYLL_CASES.filter(([path, expected]) => isPublished(path) !== expected)
    .map(([path, expected, why]) => `${path}: ${expected ? "공개돼야" : "빠져야"} 한다 — ${why}`);
  assert.deepEqual(wrong, []);
});

test("지금 리포의 공개 목록에는 점 · 밑줄로 시작하는 경로 조각이 없고, index.html · js/main.js · fonts/ 의 파일이 모두 든다", () => {
  const listed = listPublished(ROOT);
  // .htaccess 는 규칙상 공개되지만(Jekyll include) 지금 리포에 없다 — 생기면 여기서 멈춰 사람이 본다.
  assert.deepEqual(listed.filter((p) => p.split("/").some((name) => /^[._]/.test(name))), []);
  const fonts = readdirSync(join(ROOT, "fonts")).map((f) => `fonts/${f}`);
  assert.ok(fonts.length > 0, "fonts/ 가 비었다");
  const required = ["index.html", "js/main.js", ...fonts];
  assert.deepEqual(required.filter((p) => !listed.includes(p)), [], "앱이 읽는 파일이 공개 목록에서 빠졌다");
});

test("index.html 과 스타일시트가 가리키는 로컬 파일, 그리고 js/ 의 모든 모듈은 공개 목록에 대소문자까지 그대로 있다", () => {
  // listPublished 는 readdirSync 가 낸 이름 그대로다 — Windows 는 대소문자를 안 가려 열리지만 Pages 는 404 를 낸다.
  const listed = new Set(listPublished(ROOT));
  const refs = [];
  for (const file of listed) {
    if (file.endsWith(".html")) for (const m of read(file).matchAll(/\b(?:src|href)\s*=\s*["']([^"']*)["']/gi)) refs.push([file, m[1]]);
    if (file.endsWith(".css")) for (const m of read(file).matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)) refs.push([file, m[2]]);
  }
  // 스킴(https: · data: · mailto:) · 프로토콜 상대(//) · 조각(#)은 이 사이트의 파일이 아니다.
  const local = refs.filter(([, ref]) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(ref));
  assert.ok(local.length > 0, "로컬 참조를 하나도 찾지 못했다 — 읽기가 틀렸다");
  const bad = [];
  for (const [from, ref] of local) {
    const path = ref.split(/[?#]/)[0];
    if (path.startsWith("/")) {
      bad.push(`${from}: "${ref}" — 루트 경로다(Pages 는 /quantumtools/ 아래라 깨진다)`);
      continue;
    }
    const target = posix.normalize(posix.join(posix.dirname(from), path));
    if (!listed.has(target)) bad.push(`${from}: "${ref}" → ${target} 가 공개 목록에 없다(없는 파일 · 대소문자 · 빠지는 경로)`);
  }
  // import 대상이 js/ 안에 있다는 것은 test/imports.test.mjs 가 지킨다 — 여기서는 js/ 가 통째로 올라가는지만 본다.
  const modules = readdirSync(join(ROOT, "js"), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.m?js$/.test(e.name))
    .map((e) => [...relative(ROOT, e.parentPath).split(sep), e.name].join("/"));
  assert.ok(modules.length > 0, "js/ 에서 모듈을 찾지 못했다");
  for (const m of modules) if (!listed.has(m)) bad.push(`${m}: 모듈이 공개 목록에 없다`);
  assert.deepEqual(bad, []);
});

// ── 워크플로 ────────────────────────────────────────────────────────────────

const indentOf = (line) => line.length - line.trimStart().length;
const isBlank = (line) => line.trim() === "" || line.trimStart().startsWith("#");

/** lines 에서 들여쓰기 indent 의 `key:` 줄과 그 아래 블록. 없으면 null. */
function block(lines, indent, key) {
  const head = `${" ".repeat(indent)}${key}:`;
  const start = lines.findIndex((l) => l === head || l.startsWith(`${head} `));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && (isBlank(lines[end]) || indentOf(lines[end]) > indent)) end++;
  return lines.slice(start, end);
}

/** 들여쓰기 indent 의 `key: 값`. 값이 `|` 면 아래 줄들을 잇는다. 없으면 undefined. */
function scalar(lines, indent, key) {
  const b = block(lines, indent, key);
  if (!b) return undefined;
  const value = b[0].slice(indent + key.length + 1).replace(/\s+#.*$/, "").trim();
  if (value !== "|") return value;
  return b.slice(1).filter((l) => l.trim() !== "").map((l) => l.trim()).join("\n");
}

/** 잡의 steps 항목마다 줄 목록. `      - key: v` 를 `        key: v` 로 펴서 다른 키와 같은 들여쓰기(8)로 읽는다. */
function stepsOf(job) {
  const b = block(job, 4, "steps");
  if (!b) return [];
  const items = [];
  for (const l of b.slice(1)) {
    if (/^ {6}- /.test(l)) items.push([`${" ".repeat(8)}${l.slice(8)}`]);
    else if (items.length) items.at(-1).push(l);
  }
  return items;
}

function readWorkflow() {
  const lines = read(".github/workflows/pages.yml").replace(/\r\n/g, "\n").split("\n");
  const on = block(lines, 0, "on");
  const jobs = block(lines, 0, "jobs");
  const job = (name) => {
    const b = jobs && block(jobs, 2, name);
    if (!b) return null;
    return {
      needs: scalar(b, 4, "needs"),
      if: scalar(b, 4, "if"),
      continueOnError: scalar(b, 4, "continue-on-error"),
      concurrency: block(b, 4, "concurrency"),
      steps: stepsOf(b).map((s) => ({
        run: scalar(s, 8, "run"),
        uses: scalar(s, 8, "uses"),
        if: scalar(s, 8, "if"),
        continueOnError: scalar(s, 8, "continue-on-error"),
        with: (key) => {
          const w = block(s, 8, "with");
          return w ? scalar(w, 10, key) : undefined;
        },
      })),
    };
  };
  const wf = { on, topConcurrency: block(lines, 0, "concurrency"), test: job("test"), deploy: job("deploy") };
  assert.ok(
    on && wf.test?.steps.length && wf.deploy?.steps.length,
    "워크플로 모양이 바뀌었다 — on · jobs.test · jobs.deploy · steps 를 줄과 들여쓰기로 찾지 못했다. 블록 형식을 지키거나 이 읽기를 같이 고친다",
  );
  return wf;
}

const DEPLOY_IF = "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')";
const normalizeExpr = (e) => e?.replace(/^\$\{\{\s*|\s*\}\}$/g, "").replace(/\s+/g, " ").trim();

test("deploy 잡은 test 잡이 통과해야만, main 의 push · workflow_dispatch 에서만 돈다", () => {
  const wf = readWorkflow();
  const triggers = wf.on.slice(1).filter((l) => !isBlank(l) && indentOf(l) === 2).map((l) => l.trim().replace(/:.*$/, ""));
  assert.deepEqual(triggers.sort(), ["pull_request", "push", "workflow_dispatch"],
    "트리거는 push · pull_request · workflow_dispatch 셋뿐이다 — pull_request_target 은 포크의 코드를 쓰기 권한으로 돌린다");
  for (const t of ["push", "pull_request"]) assert.equal(scalar(block(wf.on, 2, t) ?? [], 4, "branches"), "[main]", `${t} 는 main 에만 건다`);
  assert.equal(wf.deploy.needs, "test", "deploy 가 test 를 기다리지 않는다 — 테스트가 실패해도 배포된다");
  const withStatus = [["deploy 잡", wf.deploy.if], ...wf.deploy.steps.map((s, i) => [`deploy 단계 ${i + 1}`, s.if])]
    .filter(([, e]) => e && /\b(?:always|failure|cancelled)\s*\(/.test(e));
  assert.deepEqual(withStatus, [], "if 의 상태 함수가 기본 success() 를 덮는다 — test 가 실패해도 deploy 가 돈다");
  assert.equal(normalizeExpr(wf.deploy.if), DEPLOY_IF, "deploy 는 main 의 push · workflow_dispatch 에서만 돈다 — PR · 다른 브랜치에서 돌면 안 된다");
  assert.equal(wf.topConcurrency, null, "concurrency 가 워크플로 전체에 걸렸다 — PR 실행이 대기 중인 main 배포를 취소한다");
  assert.ok(wf.deploy.concurrency, "deploy 잡에 concurrency 가 없다 — 배포가 겹친다");
});

test("test 잡은 실패를 삼키지 않고, 테스트 뒤 깨끗한 작업 트리에서 고른 폴더만 올린다", () => {
  const { test: job } = readWorkflow();
  const swallow = [["test 잡", job.continueOnError], ...job.steps.map((s, i) => [`test 단계 ${i + 1}`, s.continueOnError])]
    .filter(([, v]) => v !== undefined);
  assert.deepEqual(swallow, [], "continue-on-error 가 테스트 실패를 성공으로 바꿔 deploy 로 넘긴다");
  const at = (pred) => job.steps.findIndex(pred);
  const order = {
    "node --test": at((s) => s.run === "node --test"),
    "작업 트리 검사": at((s) => s.run?.includes("git status --porcelain --untracked-files=all")),
    "pages-site": at((s) => /^node scripts\/pages-site\.mjs \S+$/.test(s.run ?? "")),
    "upload-pages-artifact": at((s) => s.uses?.startsWith("actions/upload-pages-artifact@")),
  };
  assert.deepEqual(Object.keys(order).filter((k) => order[k] < 0), [],
    "test 잡에 이 단계가 없다 — node --test 는 꼬리 없이 그 줄 그대로여야 한다(`|| true` 는 실패를 삼킨다)");
  const positions = Object.values(order);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b),
    `순서는 node --test → 작업 트리 검사 → pages-site → 올리기다(테스트가 남긴 파일이 공개되지 않게): ${JSON.stringify(order)}`);
  const out = job.steps[order["pages-site"]].run.split(" ")[2];
  assert.ok(!/^\.\/?$/.test(out), "pages-site 가 리포 자신에 쓴다");
  const upload = job.steps[order["upload-pages-artifact"]];
  assert.equal(upload.with("path"), out, "올리는 폴더가 pages-site 가 채운 폴더가 아니다 — `.` 이면 리포 전체(.claude/ 포함)가 나간다");
  assert.equal(upload.with("include-hidden-files"), undefined, "점 파일을 싣는 설정이다");
});
