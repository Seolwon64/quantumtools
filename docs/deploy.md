# 배포 — GitHub Pages 를 테스트 뒤에 둔다

`main` 에 푸시하면 `.github/workflows/pages.yml` 이 리눅스에서 `node --test` 를 돌리고, 통과한 커밋만
`https://seolwon64.github.io/quantumtools/` 에 올린다. 실패하면 사이트는 직전 배포 그대로다.

> **2026-11-01 현재 Pages 소스는 아직 브랜치(main, /)다.** 아래 "전환" 의 단계 2 를 마치기 전까지 이 문서의 관문은 적용되지
> 않는다 — 그때까지는 `main` 푸시가 곧 검사 없는 공개 배포다.

왜 이렇게 바꾸나: 2efe9eb 는 import 경로가 깨진 채 `main` 에 올라가 공개 사이트를 통째로 죽였다. `node --test` 는 에이전트 턴 끝의
Stop 훅에서만 돌아, 사람이 한 커밋에는 아무 검사도 없었다(backlog 하네스 절).

## 흐름

| 잡 | 언제 | 하는 일 | 권한 |
|---|---|---|---|
| `test` | push(main) · pull_request(main) · workflow_dispatch | checkout → Node 26.5.0 → `node --test` → 작업 트리가 깨끗한지 → `scripts/pages-site.mjs _site` → 묶음 올리기 | `contents: read` |
| `deploy` | `test` 통과 + `main` 의 push · workflow_dispatch | `main` 의 최신 커밋일 때만 `deploy-pages` | `pages: write` · `id-token: write` |
| `smoke` | 실제로 배포했을 때 | `/` · `js/main.js` · `fonts/qt-math.woff2` 200, `.claude/settings.json` 404 | 없음 |

- **PR 에서는 배포하지 않는다.** `test` 와 묶음까지만 돈다 — 올라갈 파일 목록을 PR 의 Artifacts(`github-pages`)에서 볼 수 있다.
- **Node 를 26.5.0 으로 고정한다.** `test/imports.test.mjs` 가 실험 플래그 `--experimental-vm-modules` 에 기댄다. 로컬 Node 를 올리면
  워크플로의 판도 같이 올린다.
- **concurrency 는 `deploy` 잡에만 건다.** 워크플로 전체에 걸면 PR 실행이 대기 중인 `main` 배포를 취소한다(그룹의 대기 자리는 하나다).
- 이 구조(`needs: test`, 상태 함수 없는 `if`, `continue-on-error` 없음, 단계 순서, 올리는 폴더)는 `test/pages.test.mjs` 가 지킨다.

## 실패하면

- **`test` 가 실패하면** 뒤 단계(작업 트리 검사 · 묶음 만들기 · 올리기)가 건너뛰어지고 `deploy` 도 건너뛴다. 사이트는 직전 판이다.
  고쳐서 다시 푸시한다.
- **`deploy` 가 실패하면** 사이트는 직전 판이다. Actions 의 로그를 본다.
- **`smoke` 가 실패하면 이미 공개된 상태다.** `smoke` 는 배포 뒤에 돈다 — 깨졌을 수 있는 판이 이미 나갔다. 사이트를 열어 보고,
  필요하면 바로 revert 커밋을 푸시한다. `smoke` 는 CDN 때문에 "새 판" 인지까지는 보지 않는다.

### 최신 main 확인이 만드는 동작

`deploy` 는 `deploy-pages` 앞에서 `git ls-remote` 로 `main` 머리를 보고, 이 실행의 커밋이 아니면 배포를 건너뛴다(notice 를 남긴다).
concurrency 가 잡 단위라 실행 순서를 지키지 않기 때문이다 — 연달아 푸시한 둘 중 새 쪽의 `test` 가 먼저 끝나면 옛 커밋이 마지막에
배포된다. 그 결과로 생기는 동작이 둘 있다.

- **(가) 새 커밋의 테스트가 실패하면, 그 앞의 통과한 커밋도 배포되지 않는다.** 앞 커밋의 `deploy` 는 `main` 이 이미 새 커밋으로
  앞서 있어 건너뛰고, 새 커밋은 `test` 에서 멈춘다. 사이트는 그보다 앞 판에 머문다 — 고친 커밋이 배포한다.
- **(나) 옛 실행을 다시 돌려도(Re-run) 배포되지 않는다.** 이 확인에 걸린다.

## 다시 배포 · 옛 판으로

- **같은 판을 다시 배포:** Actions → Pages → Run workflow, 브랜치 `main`.
- **옛 판으로 돌리기는 revert 커밋이다.** 옛 실행의 Re-run 은 위 (나)로 막히고, 묶음도 하루만 남는다(`upload-pages-artifact` 의
  `retention-days` 기본값 1).

## 무엇이 공개되나

`scripts/pages-site.mjs` 의 `isPublished` · `listPublished` 가 정한다 — 워크플로와 테스트가 같은 함수를 부른다. 브랜치 배포(Jekyll)가
공개하던 범위를 그대로 잇는 것이 목표다.

- **규칙(Jekyll 3.10.0 `EntryFilter`, github-pages 232):** 경로 조각마다 첫 글자가 `.` `_` `#` `~` 이거나 끝이 `~` 면 뺀다.
  `.htaccess` 는 살린다(Jekyll `include` 기본값). 루트에서 `CNAME` 으로 시작하는 경로를 뺀다(github-pages 의 `exclude`).
- **Jekyll 기본 제외 목록(Gemfile · node_modules · vendor/…)은 Pages 에서 쓰이지 않았다.** github-pages 232 가 `exclude` 를
  `["CNAME"]` 로 주고 Jekyll 3.10 의 설정 병합이 배열을 덮어쓴다(소스로 확인 — 해당 이름이 리포에 없어 사이트로는 재지 못했다).
  그래서 이 규칙에도 없다.
- **2026-11-01 실측:** 추적 파일 93개 중 81개가 공개(200), 12개가 숨김(404 — `.claude/**` · `.gitignore`)이었다. 이 목록이
  `test/fixtures-pages-public.json` 이고, 규칙이 그것과 같은지 테스트가 본다.
- **디스크를 걷는다.** Jekyll 도 checkout 디스크를 걸었다. 그래서 테스트가 리포 안에 파일을 남기면 그것도 공개된다 — `test` 잡은
  `pages-site.mjs` 앞에서 `git status --porcelain --untracked-files=all` 이 비어 있는지 본다.
- **앱이 읽는 파일이 빠지지 않는지:** `index.html` · CSS 의 로컬 참조와 `js/` 전체가 공개 목록에 대소문자까지 있는지 테스트가 본다.
  JS 가 문자열로 만드는 경로(`fetch` · `new URL`)는 보지 않는다(지금 0개).

### 없어지는 것 — Jekyll 렌더 페이지 5개

`CLAUDE.html` · `docs/backlog.html` · `docs/design-spec.html` · `docs/quantum-spec.html` · `fonts/SOURCES.html` 은 전환 뒤 404 가 된다.
Jekyll 플러그인(jekyll-optional-front-matter)이 머리말 없는 `.md` 를 테마 입힌 `.html` 로도 낸 **의도하지 않은 부산물**이었다.
원본 `.md` 는 그대로 공개된다(`text/markdown` — 플러그인의 `remove_originals` 가 꺼져 있어 Jekyll 때도 둘 다 나갔다). 리포 안에서
이 다섯 주소를 가리키는 링크는 없다(2026-11-01 확인). README 는 원래 렌더되지 않았다(`README.html` 404 — 플러그인 v0.3.2 의
`FILENAME_BLACKLIST` 에 README · LICENSE 가 있다).

## 전환 — 한 번만 한다

설정 · 커밋 · 푸시는 사람이 한다. 단계마다 확인하고 다음으로 간다.

1. **브랜치와 PR 로 리눅스 `test` 를 본다(배포 없음).**
   - 할 일: 이 파일들을 브랜치에 커밋하고 푸시한 뒤 `main` 으로 PR 을 연다(병합하지 않는다).
   - 확인: `test` ✓(Node 26.5.0, 테스트 수가 로컬과 같다), `deploy` · `smoke` 건너뜀. Artifacts 의 `github-pages` 파일 목록이
     81개 + 새로 공개되는 파일이고 `.github/` · `.claude/` 가 없다.
   - 되돌리기: PR 을 닫고 브랜치를 지운다. 소스가 아직 브랜치라 사이트는 그대로다.
2. **소스를 먼저 바꾸고, 그다음 병합한다.**
   - 할 일: Settings → Pages → Source → **GitHub Actions**. 사이트가 그대로 열리는지(직전 판, `Last-Modified` 불변) 확인하고 PR 을
     병합한다. 그 사이에는 `main` 에 다른 푸시를 하지 않는다.
   - 왜 이 순서인가: 병합을 먼저 하면 브랜치 소스의 Jekyll 빌드와 이 워크플로가 같은 푸시로 둘 다 배포한다. `deploy-pages` 는 소스가
     브랜치여도 그 브랜치(환경 정책 `main`)에서 온 배포를 받는다(액션 README). 늦게 끝난 쪽이 이기는 이중 배포가 된다.
   - 확인: 병합 커밋의 `Pages` 실행이 test ✓ · deploy ✓ · smoke ✓, 같은 커밋으로 `pages build and deployment` 가 돌지 않았다.
     공개 사이트에서 점 경로 404, 렌더 5개 404, 원본 바이트가 커밋과 같다.
   - 되돌리기: 아래.

## 되돌리기 — 브랜치 배포로

- Settings → Pages → Source → **Deploy from a branch**(main, / (root)), 그리고 Actions → Pages → **Disable workflow**. 워크플로를
  끄지 않으면 다음 푸시에 둘 다 배포한다. 둘 다 설정이라 커밋이 필요 없다. 워크플로 파일은 그 뒤 revert 커밋으로 지운다.
- 소스를 되돌린 뒤 브랜치 빌드(`pages build and deployment`)가 도는지 Actions 에서 본다.
- **단계 2 의 첫 배포가 Pages 설정 관련 오류로 실패하면,** 되돌리기 전에 먼저 `actions/configure-pages` 를 `deploy` 잡(`deploy-pages`
  앞)에 넣어 본다 — 정적 업로드에는 필요 없어 뺐지만, Pages 사이트 설정을 읽고 맞추는 단계다.

## 남는 구멍

backlog 하네스 절에 있다 — 깨진 커밋도 `main` 에는 들어간다(사이트만 지킨다), 브라우저 실행 오류는 테스트도 `smoke` 도 못 본다 등.
