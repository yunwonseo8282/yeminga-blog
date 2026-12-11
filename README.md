# 예밍이네 심리사전

HTML/CSS/JavaScript로 만든 개인 심리학 교양 블로그입니다. 운영 주소는 https://yeminga.com 입니다. 글 본문과 목록은 정적 HTML이므로 JavaScript 없이도 읽을 수 있습니다.

## 관리하는 파일

- `posts/*.html`: 본문, 참고 자료, 가상 사례, FAQ
- `posts/posts.json`: 글 제목·요약·카테고리·발행일·수정일·썸네일·주소
- `about.html`: 운영자, 작성 기준과 주요 정정 기록
- `privacy.html`, `terms.html`: 이용 안내
- `css/style.css`, `js/main.js`: 공통 화면과 모바일 메뉴
- `build.js`: 목록, 관련 글, 메타데이터, FAQ 구조화 데이터, 사이트맵과 이전 주소 이동 규칙 생성
- `scripts/validate.js`: 내부 링크·이미지·제목·날짜·FAQ·전체 목록의 중복/누락 검사

## 글 수정

1. 해당 본문을 수정합니다. 연구의 표본·측정 항목과 비율의 분모를 원자료에서 확인하고, 일상 해석과 가상 예시를 구분합니다.
2. `posts/posts.json`의 제목과 요약을 함께 수정하고, 실질적인 내용 변경을 했으면 `dateModified`를 실제 수정일로 설정합니다. 원래 발행일은 유지합니다.
3. `node build.js`를 실행합니다. 본문 제목, 검색/공유 요약, Article 메타데이터와 화면 FAQ에서 추출한 FAQPage 내용이 동기화됩니다.
4. `node scripts/validate.js`를 실행하고 변경한 글과 모바일 메뉴를 브라우저에서 확인합니다.
5. 변경 사항을 커밋한 뒤 원격 저장소에 푸시하면 기존 Cloudflare Pages 연동으로 배포됩니다. 실제 도메인에서도 변경 내용과 응답을 확인합니다.

`dateModified`는 자료 확인일이 아닙니다. `referenceCheckedOn`은 해당 글의 참고 자료를 확인한 기록이 있을 때만 별도로 입력합니다. 이 필드를 비워두면 자료 확인일을 표시하지 않습니다. 숫자 한 개를 점검한 것으로 모든 자료를 재검토했다고 표시하지 않습니다.

사이트맵의 글별 `lastmod`는 `dateModified` 또는 원래 발행일을 사용합니다. 고정 페이지와 목록 페이지에는 빌드할 때마다 새 날짜를 만들지 않습니다. `sitemap.xml`과 `_redirects`는 자동 생성 파일이므로 직접 수정하지 않습니다.

## 새 글

기존 글 HTML을 새 파일로 복사한 뒤 본문, 참고 자료, FAQ, Article의 인용 정보와 썸네일을 새 주제에 맞게 작성합니다. 이전 글의 내용이나 출처를 남기지 않도록 확인하세요.

`posts/posts.json`에 제목, 요약, 카테고리, 발행일, 썸네일, 주소와 태그를 추가합니다. 카테고리는 `consume`, `emotion`, `relation` 중 하나입니다. 주소 형식은 `/posts/new-article.html`입니다. 글 HTML에는 `RELATED_START`/`RELATED_END` 및 `HEAD_ADSENSE_START`/`HEAD_ADSENSE_END` 마커를 유지합니다. 빌드가 글 URL 형식, 중복과 본문 존재 여부를 검사합니다.

## 비공개 글

사이트 루트 전체가 배포되므로, 글을 비공개로 돌릴 때는 `posts/posts.json` 항목과 `posts/슬러그.html` 파일을 함께 뺍니다. 그리고 `build.js`의 `HIDDEN_POSTS`에 슬러그를 적습니다. 값에 비슷한 공개 심리 글의 슬러그를 적으면 빌드가 `_redirects`에 301 이동을 만들고, `null`이면 404로 둡니다. 빌드는 비공개 글이 목록이나 폴더에 남아 있거나 이동 대상이 공개 글이 아니면 멈춥니다. 2026-12-11에 비공개로 돌린 25편의 원문은 커밋 `3fef5c3`에서 `git show 3fef5c3:posts/슬러그.html`로 볼 수 있습니다. 다시 공개할 때는 `HIDDEN_POSTS`에서 빼고 posts.json과 본문을 되돌린 뒤 빌드합니다.

## 공개 전 원고

공개 전 글은 `drafts/`에 둡니다. 이 폴더는 `.gitignore`로 제외되어 있어 커밋·푸시에 포함되지 않고, 따라서 배포되지 않습니다. 이 PC에만 있으므로 지우지 않도록 주의하세요. `drafts/pending.json`에는 공개할 때 posts.json에 넣을 정보와, 새 글로 연결할 예전 비공개 주소(`replaces`)가 있습니다.

공개 순서:

1. `node scripts/publish-draft.js` — 공개 대기 목록을 봅니다.
2. `node scripts/publish-draft.js 슬러그` — 원고를 `posts/`로 옮기고 오늘 날짜로 posts.json에 추가합니다. `replaces`가 있으면 `HIDDEN_POSTS`의 예전 주소가 새 글로 이동하게 바꿉니다.
3. `node build.js`와 `node scripts/validate.js`를 실행합니다. 검증은 `drafts/` 원고도 함께 검사합니다.
4. `about.html` 수정 기록에 한 줄 남기고 커밋·푸시합니다.

## 화면과 광고

- 홈페이지는 대표 글 10편과 카드 6편, 다음 페이지부터 12편씩 이어집니다. 페이지 경계의 중복과 누락을 검증합니다.
- 모바일 메뉴는 실제 버튼으로 조작합니다. JavaScript가 없으면 메뉴 링크를 펼친 상태로 제공합니다.
- 홈페이지·카테고리·본문의 애드센스 연결 코드는 빌드에서 유지합니다. 404, 소개, 개인정보처리방침, 이용약관에는 광고 스크립트를 넣지 않습니다.
- `ads.txt`의 게시자 ID는 현재 계정과 맞는 값만 사용합니다. 광고 코드나 ads.txt가 존재하는 것은 애드센스 승인을 의미하지 않습니다.
- Cloudflare Pages의 정적 HTML 주소 정규화에 따라 사용자 링크에서는 `.html`을 생략하고 실제 파일과 메타데이터에서는 확장자를 유지합니다.

## 직접 입력하는 비용 비교기

무료 배송 글의 `#shipping-calculator`, 구독 글의 `#subscription-calculator`, 단위가격 글의 `#unit-price-calculator`에서 독자가 금액·이용 횟수·받는 양과 예상 사용량을 직접 비교할 수 있습니다. 단위가격 비교는 g/kg·mL/L·개처럼 차원이 같은 단위를 사용하며, 다른 차원의 단위를 서로 바꾸지 않습니다. 계산 로직과 화면 연결은 `js/spending-tools.js`, 스타일은 `css/spending-tools.css`에서 관리합니다. 기능은 브라우저에서만 계산하며 입력을 저장하거나 전송하지 않습니다. JavaScript가 꺼져도 기존 가상 계산 예시와 본문을 읽을 수 있습니다.

기능 수정 후 `node scripts/test-spending-tools.js`로 계산 경계값을 확인하고 전체 빌드·검증과 모바일 화면 확인을 진행합니다. 홈페이지의 `START_HERE_START`/`START_HERE_END` 영역은 이 도구와 생각 정리 예시로 연결합니다. 소비 카테고리 첫 페이지에는 `build.js`의 `createConsumeGuideHtml()`에서 관리하는 계산기·수기 메모 선택 안내를 넣고, 다른 카테고리와 다음 목록 페이지에서는 제거합니다. 홈의 기존 시작 카드는 보존합니다.

홈페이지의 `SELF_TESTS_START`/`SELF_TESTS_END` 영역은 공개된 예밍아놀자 테스트의 시작 페이지로 연결합니다. 이 소개도 홈페이지에서만 표시하며, 카테고리 및 다음 목록 페이지에서는 제거됩니다.

## 배포

로컬에서 생성 결과까지 커밋하여 Cloudflare Pages가 루트를 게시하는 기존 방식을 유지합니다. 별도 패키지 설치 없이 Node.js로 빌드와 검증을 실행합니다. 문제가 생기면 해당 변경을 되돌린 새 커밋으로 복구할 수 있습니다.
