/* =========================================================
   예밍이네 심리사전 - 정적 빌드 스크립트 (SSG)
   ---------------------------------------------------------
   하는 일:
   - posts/posts.json 의 글 메타데이터를 읽습니다.
   - 최신 발행일순으로 정렬합니다.
   - 글 카드 HTML을 "정적으로" 생성합니다. (런타임 fetch/렌더링 없음)
   - index.html 의 <!-- POSTS_START --> ~ <!-- POSTS_END --> 사이를
     생성한 카드 HTML로 갈아끼웁니다. (그 외 영역은 건드리지 않음)
   - 메인 1페이지에서만 FEATURED / CATSECTIONS 마커를 채웁니다.
   - 안내·오류 페이지를 제외한 HTML의 HEAD_ADSENSE 마커에 광고 코드를 넣습니다.
   - 본문 FAQ와 검색용 구조화 데이터, 메뉴와 작성자 정보를 동기화합니다.

   실행: node build.js

   ※ 새 글 추가 워크플로우는 이 파일 하단 주석 또는 README.md 참고.
========================================================= */

const fs = require("fs");
const path = require("path");
const { createHash } = require("node:crypto");

const ROOT = __dirname;
const POSTS_JSON = path.join(ROOT, "posts", "posts.json");
const INDEX_HTML = path.join(ROOT, "index.html");
const SITEMAP_XML = path.join(ROOT, "sitemap.xml");

const SITE_ORIGIN = "https://yeminga.com";
const PAGE_SIZE = 12;
const HOME_PAGE_SIZE = 16;
const AUTHOR_NAME = "예밍";

const DEFAULT_PAGE_TITLE =
  "예밍이네 심리사전 | 소비·감정·인간관계 심리 이야기";
const DEFAULT_PAGE_DESC =
  "복잡한 마음, 예밍이랑 쉽게 풀어봐요. 소비, 감정, 인간관계 속 작은 심리들을 쉽고 다정하게 풀어내는 공간이에요.";

const DEFAULT_HERO_H1 = "복잡한 마음, 예밍이랑 쉽게 풀어봐요";
const DEFAULT_HERO_DESC =
  "소비, 감정, 인간관계 속 작은 심리들을 쉽고 다정하게 풀어내는 공간이에요.";

const POSTS_MARKER = /<!-- POSTS_START -->[\s\S]*?<!-- POSTS_END -->/;
const PAGINATION_MARKER = /<!-- PAGINATION_START -->[\s\S]*?<!-- PAGINATION_END -->/;
const HERO_MARKER = /<!-- HERO_START -->[\s\S]*?<!-- HERO_END -->/;
const START_HERE_MARKER = /<!-- START_HERE_START -->[\s\S]*?<!-- START_HERE_END -->/;
const SELF_TESTS_MARKER = /<!-- SELF_TESTS_START -->[\s\S]*?<!-- SELF_TESTS_END -->/;
const FEATURED_MARKER = /<!-- FEATURED_START -->[\s\S]*?<!-- FEATURED_END -->/;
const CATSECTIONS_MARKER = /<!-- CATSECTIONS_START -->[\s\S]*?<!-- CATSECTIONS_END -->/;
const POSTSHEAD_MARKER = /<!-- POSTSHEAD_START -->[\s\S]*?<!-- POSTSHEAD_END -->/;

/* 브라우저 URL — .html 확장자 제거 (물리 경로·posts.json url 은 그대로) */
function toCleanPath(p) {
  if (!p || p === "/" || /\/$/.test(p)) return p;
  return p.replace(/\.html(?=[?#]|$)/, "");
}

/* 구글 애드센스 — HEAD_ADSENSE 마커 사이에 빌드 시 주입 */
const ADSENSE_SCRIPT =
  '  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4067927801872250" crossorigin="anonymous"></script>';
const HEAD_ADSENSE_MARKER = /<!-- HEAD_ADSENSE_START -->[\s\S]*?<!-- HEAD_ADSENSE_END -->/;

/* 카테고리 코드 → 한글 라벨 / 배지 클래스 매핑 */
const CATEGORY_MAP = {
  consume: {
    label: "소비 심리",
    badge: "badge--consume",
    heading: "왜 자꾸 지갑이 열릴까요",
    heroDesc:
      "할인, 무료 배송, 구독 해지… 일상 소비 속에 숨은 심리를 예밍이랑 쉽게 풀어봐요.",
  },
  emotion: {
    label: "감정과 자아",
    badge: "badge--emotion",
    heading: "내 마음, 조금 더 잘 이해하기",
    heroDesc:
      "기분, 자존감, 동기… 감정과 자아 속 심리를 다정하게 풀어내는 공간이에요.",
  },
  relation: {
    label: "인간관계 심리",
    badge: "badge--relation",
    heading: "사람 사이에 있는 심리",
    heroDesc:
      "첫인상, 비교, 애착… 관계 속 작은 심리들을 쉽고 따뜻하게 풀어봐요.",
  },
};

/* 내부 링크 치환 (멱등 — 이미 치환된 값은 needle 이 없으므로 건너뜀) */
const INTERNAL_LINK_REPLACEMENTS = [
  ["href=\"/#consume\"", "href=\"/category/consume/\""],
  ["href=\"/#emotion\"", "href=\"/category/emotion/\""],
  ["href=\"/#relation\"", "href=\"/category/relation/\""],
  ["href=\"/about.html#contact\"", "href=\"/about#contact\""],
  ["href=\"/about.html\"", "href=\"/about\""],
  ["href=\"/privacy.html\"", "href=\"/privacy\""],
  ["href=\"/terms.html\"", "href=\"/terms\""],
];

/* --------------------------------------------------------
   비공개로 돌린 글 (2026-12-11)
   - 심리 주제에서 벗어난 생활 비교·메모 글을 posts.json 과
     posts/ 에서 뺐습니다. 원문은 git 커밋 3fef5c3 에 남아 있습니다.
   - 값이 글 주소이면 비슷한 심리 글로 301 이동, null 이면 404 로 둡니다.
   - 다시 공개할 때는 이 목록에서 빼고 posts.json 에 다시 넣습니다.
-------------------------------------------------------- */
const HIDDEN_POSTS = {
  // 비공개
  "coupon-discount-final-price": "anchoring-effect-price-tag",
  "unit-price-bundle-discount": "decoy-effect-middle-option",
  "combined-versus-separate-shipping": "zero-price-effect-free-shipping",
  "partial-return-shipping-refund": "zero-price-effect-free-shipping",
  "annual-monthly-subscription-break-even": "loss-aversion-subscription",
  "repair-estimate-remaining-cost": "sunk-cost-fallacy-cant-stop",
  "fragmented-time-task-fit": "planning-fallacy-deadline",
  "group-booking-change-cost": null,
  "tool-rental-or-purchase": null,
  "bag-compartments-use-check": null,
  "product-reviews-use-conditions": null,
  "shared-meal-bill-splitting": null,
  "borrowed-items-return-check": null,
  "meeting-date-common-options": null,
  "group-photo-sharing-permission": null,
  "conflicting-feedback-revision-plan": null,
  "missed-promise-apology-repair-plan": null,
  "refusal-reasons-repeated-requests": null,
  "worry-after-action-waiting-note": null,
  // 심리 개념으로 다시 쓸 때까지 비공개
  "task-resume-note": "attention-residue-task-switching",
  "instant-discount-versus-reward-points": "present-bias-discount",
  "group-chat-request-owner": "bystander-effect-group-chat",
  "decision-before-after-outcome": "hindsight-bias-outcome",
  "read-recall-check-review": "testing-effect-retrieval-practice",
  "listening-or-advice-support-conversation": null,
};

/* HTML 특수문자 이스케이프 (속성/텍스트 안전 삽입용) */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* 날짜 YYYY-MM-DD → YYYY.MM.DD 표시용 */
function plainText(html) {
  return String(html).replace(/<[^>]*>/g, " ")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) =>
      String.fromCodePoint(code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : Number(code)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

/* 본문을 수정한 뒤 구조화 데이터에 이전 답변이 남지 않도록 동기화합니다. */
function syncStructuredData(html, post) {
  const faq = [...html.matchAll(/<div class="faq-item">([\s\S]*?)<\/div>/g)].map((match) => {
    const question = match[1].match(/<h3[^>]*>([\s\S]*?)<\/h3>/);
    const answers = [...match[1].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)];
    if (!question || !answers.length) return null;
    return { "@type": "Question", name: plainText(question[1]), acceptedAnswer: {
      "@type": "Answer", text: answers.map((answer) => plainText(answer[1])).join(" "),
    } };
  }).filter(Boolean);
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (_, raw) => {
    const data = JSON.parse(raw);
    const entities = Array.isArray(data["@graph"]) ? data["@graph"] : [data];
    for (const entity of entities) {
      if (entity["@type"] === "Article" || entity["@type"] === "BlogPosting") {
        Object.assign(entity, {
          headline: post.title, description: post.excerpt,
          datePublished: post.date, dateModified: post.dateModified || post.date,
          mainEntityOfPage: SITE_ORIGIN + toCleanPath(post.url),
          author: { "@type": "Person", name: AUTHOR_NAME, url: SITE_ORIGIN + "/about#operator" },
        });
      }
      if (entity["@type"] === "FAQPage") entity.mainEntity = faq;
    }
    if (Array.isArray(data["@graph"])) data["@graph"] = entities.filter((entity) => entity["@type"] !== "FAQPage" || faq.length);
    return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, "\\u003c")}\n  </script>`;
  });
}

function formatDate(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = String(isoDate).split("-");
  if (!y || !m || !d) return isoDate;
  return `${y}.${m}.${d}`;
}

/* 날짜 YYYY-MM-DD → 2026년 9월 5일 */
function formatDateKo(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = String(isoDate).split("-");
  if (!y || !m || !d) return isoDate;
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}

/* --------------------------------------------------------
   getRelatedPosts(currentPost, allPosts, max)
   - 기준 글을 제외한 후보를 3단계 우선순위로 정렬해 최대 max개 반환
   - 1순위: 공유 태그 수 (많을수록 위)
   - 2순위: 같은 카테고리 여부
   - 3순위: 발행일 최신순
   - 0개이면 빈 배열 반환
-------------------------------------------------------- */
function getRelatedPosts(currentPost, allPosts, max = 4) {
  const others = allPosts.filter((p) => p.url !== currentPost.url);
  if (others.length === 0) return [];

  const currentTags = Array.isArray(currentPost.tags) ? currentPost.tags : [];

  function sortByRelevance(posts) {
    return [...posts].sort((a, b) => {
      const aTags = Array.isArray(a.tags) ? a.tags : [];
      const bTags = Array.isArray(b.tags) ? b.tags : [];
      const aShared = currentTags.filter((t) => aTags.includes(t)).length;
      const bShared = currentTags.filter((t) => bTags.includes(t)).length;
      if (bShared !== aShared) return bShared - aShared;
      return String(b.date).localeCompare(String(a.date));
    });
  }

  const selected = [];
  const selectedUrls = new Set();

  function pick(post) {
    if (!post || selectedUrls.has(post.url)) return;
    selected.push(post);
    selectedUrls.add(post.url);
  }

  const sameCount = Math.floor(max / 2);
  const otherCategoryKeys = Object.keys(CATEGORY_MAP).filter(
    (k) => k !== currentPost.category
  );
  const perOtherCategory = Math.floor(
    (max - sameCount) / otherCategoryKeys.length
  );

  /* 같은 카테고리: 상위 sameCount개 */
  const sameCategoryPosts = sortByRelevance(
    others.filter((p) => p.category === currentPost.category)
  );
  for (let i = 0; i < sameCount && i < sameCategoryPosts.length; i++) {
    pick(sameCategoryPosts[i]);
  }

  /* 다른 카테고리: 각 카테고리에서 perOtherCategory개 */
  for (const cat of otherCategoryKeys) {
    const catPosts = sortByRelevance(others.filter((p) => p.category === cat));
    for (let i = 0; i < perOtherCategory && i < catPosts.length; i++) {
      pick(catPosts[i]);
    }
  }

  /* 부족분: 미선택 후보에서 관련도순으로 채움 */
  if (selected.length < max) {
    const remaining = sortByRelevance(
      others.filter((p) => !selectedUrls.has(p.url))
    );
    for (const post of remaining) {
      if (selected.length >= max) break;
      pick(post);
    }
  }

  return selected.slice(0, max);
}

/* 관련 글 카드 1개 HTML */
function createRelatedCardHtml(post) {
  const cat = CATEGORY_MAP[post.category] || {
    label: "심리",
    badge: "badge--emotion",
  };

  const thumb = post.thumbnail
    ? `<img class="thumb" src="${escapeHtml(post.thumbnail)}" alt="${escapeHtml(
        post.title
      )} 썸네일" loading="lazy" />`
    : `<div class="thumb" aria-hidden="true"></div>`;

  return `          <a class="related-card" href="${escapeHtml(toCleanPath(post.url))}">
            ${thumb}
            <div class="related-card-body">
              <span class="badge ${cat.badge}">${escapeHtml(cat.label)}</span>
              <p class="related-card-title">${escapeHtml(post.title)}</p>
            </div>
          </a>`;
}

/* 관련 글 섹션 전체 HTML (후보 0개면 빈 문자열 반환) */
function createRelatedSectionHtml(currentPost, allPosts) {
  const related = getRelatedPosts(currentPost, allPosts);
  if (related.length === 0) return "";

  const cardsHtml = related.map(createRelatedCardHtml).join("\n");

  return `        <section class="related-posts" aria-label="이런 글도 있어요">
          <h2 class="related-posts-title">📚 이런 글도 있어요</h2>
          <div class="related-grid">
${cardsHtml}
          </div>
        </section>`;
}

/* --------------------------------------------------------
   buildRelatedPosts(posts)
   - 각 글 HTML의 RELATED_START ~ RELATED_END 마커를
     관련 글 섹션으로 교체합니다.
   - 마커가 없는 파일은 경고만 출력하고 건너뜁니다.
-------------------------------------------------------- */
function buildRelatedPosts(posts) {
  const POSTS_DIR = path.join(ROOT, "posts");
  const markerRe = /<!-- RELATED_START -->[\s\S]*?<!-- RELATED_END -->/;
  const backLinkAnchor = '        <a class="back-link"';
  let updated = 0;

  for (const post of posts) {
    const fileName = path.basename(post.url); // "slug.html"
    const filePath = path.join(POSTS_DIR, fileName);

    if (!fs.existsSync(filePath)) {
      console.warn(`[build] 경고: ${filePath} 파일을 찾을 수 없습니다.`);
      continue;
    }

    let html = fs.readFileSync(filePath, "utf8");
    const sectionHtml = createRelatedSectionHtml(post, posts);

    if (markerRe.test(html)) {
      /* ── 마커 있음: 마커 사이를 교체 ── */
      const replacement = sectionHtml
        ? `<!-- RELATED_START -->\n${sectionHtml}\n        <!-- RELATED_END -->`
        : `<!-- RELATED_START --><!-- RELATED_END -->`;
      html = html.replace(markerRe, replacement);

    } else {
      /* ── 마커 없음: 중복 확인 후 back-link 앞에 삽입 ── */

      // 이미 섹션이 존재하면(중복 방지) 건너뜀
      if (html.includes('class="related-posts"')) {
        console.warn(`[build] 경고: ${fileName} 에 마커 없이 관련 글 섹션이 이미 존재합니다. 건너뜁니다.`);
        continue;
      }

      // 후보 0개면 삽입 안 함
      if (!sectionHtml) continue;

      // back-link 앵커를 찾아 그 앞에 섹션+마커를 삽입
      if (!html.includes(backLinkAnchor)) {
        console.warn(`[build] 경고: ${fileName} 에서 back-link 앵커를 찾지 못했습니다. 건너뜁니다.`);
        continue;
      }

      const wrapped =
        `        <!-- RELATED_START -->\n` +
        `${sectionHtml}\n` +
        `        <!-- RELATED_END -->\n`;
      html = html.replace(backLinkAnchor, wrapped + backLinkAnchor);
    }

    fs.writeFileSync(filePath, html, "utf8");
    updated++;
  }

  console.log(`[build] 관련 글 섹션 완료: ${updated}개 글 HTML 업데이트`);
}

/* 글 1개 → 카드 HTML (정적 문자열).
   - data-category 속성을 항상 부여 → JS 없이도 필터 대상 식별 가능
   - 썸네일이 없으면 파스텔 그라데이션 div 사용 */
function createCardHtml(post) {
  const cat = CATEGORY_MAP[post.category] || {
    label: "심리",
    badge: "badge--emotion",
  };

  const thumb = post.thumbnail
    ? `<img class="thumb" src="${escapeHtml(post.thumbnail)}" alt="${escapeHtml(
        post.title
      )} 썸네일" loading="lazy" />`
    : `<div class="thumb" aria-hidden="true"></div>`;

  return `          <a class="post-card" href="${escapeHtml(toCleanPath(post.url))}" data-category="${escapeHtml(post.category)}">
            ${thumb}
            <div class="card-body">
              <span class="badge ${cat.badge}">${escapeHtml(cat.label)}</span>
              <h2 class="card-title">${escapeHtml(post.title)}</h2>
              <p class="card-excerpt">${escapeHtml(post.excerpt)}</p>
              <div class="card-meta">
                <span>${AUTHOR_NAME}</span>
                <time datetime="${escapeHtml(post.date)}">${formatDate(
    post.date
  )}</time>
              </div>
            </div>
          </a>`;
}

/* 메인 상단 뉴스형 2단 HTML (posts[0]~[9], 메인 1페이지 전용) */
function createFeaturedBlockHtml(posts) {
  if (!posts || posts.length === 0) return "";

  const lead = posts[0];
  const leadCat = CATEGORY_MAP[lead.category] || {
    label: "심리",
    badge: "badge--emotion",
  };
  const leadHref = escapeHtml(toCleanPath(lead.url));
  const leadThumb = lead.thumbnail
    ? `<img class="thumb thumb--wide" src="${escapeHtml(lead.thumbnail)}" alt="${escapeHtml(
        lead.title
      )} 썸네일" loading="lazy" />`
    : `<div class="thumb thumb--wide" aria-hidden="true"></div>`;

  const subLinks = posts
    .slice(1, 3)
    .map(
      (p) =>
        `            <li><a href="${escapeHtml(toCleanPath(p.url))}">· ${escapeHtml(
          p.title
        )}</a></li>`
    )
    .join("\n");

  const listItems = posts
    .slice(3, 10)
    .map((p) => {
      const cat = CATEGORY_MAP[p.category] || { label: "심리" };
      const thumb = p.thumbnail
        ? `<img class="hero-list-thumb" src="${escapeHtml(p.thumbnail)}" alt="" loading="lazy" />`
        : `<span class="hero-list-thumb hero-list-thumb--empty" aria-hidden="true"></span>`;
      return (
        `          <a class="hero-list-item" href="${escapeHtml(toCleanPath(p.url))}">\n` +
        `            <span class="hero-list-text">\n` +
        `              <span class="hero-list-cat">${escapeHtml(cat.label)}</span>\n` +
        `              <span class="hero-list-title">${escapeHtml(p.title)}</span>\n` +
        `            </span>\n` +
        `            ${thumb}\n` +
        `          </a>`
      );
    })
    .join("\n");

  return (
    `        <div class="hero-featured">\n` +
    `          <div class="hero-lead">\n` +
    `            <a class="hero-lead-main" href="${leadHref}">\n` +
    `              ${leadThumb}\n` +
    `              <span class="badge ${leadCat.badge}">${escapeHtml(leadCat.label)}</span>\n` +
    `              <h2 class="hero-lead-title">${escapeHtml(lead.title)}</h2>\n` +
    `              <p class="hero-lead-excerpt">${escapeHtml(lead.excerpt)}</p>\n` +
    `            </a>\n` +
    (subLinks
      ? `            <ul class="hero-sub-links">\n${subLinks}\n            </ul>\n`
      : "") +
    `          </div>\n` +
    `          <div class="hero-list">\n` +
    `${listItems}\n` +
    `          </div>\n` +
    `        </div>`
  );
}

/* 카테고리별 섹션 HTML (메인 1페이지 전용)
   - 대표 영역(posts[0]~[9])에 이미 나온 글은 제외
   - 왼쪽 최신 1개(리드) + 오른쪽 제목 리스트 4개 */
function createCategorySectionsHtml(posts) {
  const order = ["consume", "emotion", "relation"];
  const featuredUrls = new Set(posts.slice(0, 10).map((p) => p.url));
  const sections = [];

  for (const cat of order) {
    const info = CATEGORY_MAP[cat];
    if (!info) continue;

    const catPosts = posts.filter(
      (p) => p.category === cat && !featuredUrls.has(p.url)
    );
    if (catPosts.length === 0) continue;

    const lead = catPosts[0];
    const listPosts = catPosts.slice(1, 5);
    const leadHref = escapeHtml(toCleanPath(lead.url));
    const leadThumb = lead.thumbnail
      ? `<img class="thumb thumb--wide" src="${escapeHtml(lead.thumbnail)}" alt="${escapeHtml(
          lead.title
        )} 썸네일" loading="lazy" />`
      : `<div class="thumb thumb--wide" aria-hidden="true"></div>`;

    const listHtml = listPosts
      .map((p) => {
        const itemCat = CATEGORY_MAP[p.category] || { label: "심리" };
        const thumb = p.thumbnail
          ? `<img class="category-section-list-thumb" src="${escapeHtml(
              p.thumbnail
            )}" alt="" loading="lazy" />`
          : `<span class="category-section-list-thumb category-section-list-thumb--empty" aria-hidden="true"></span>`;
        return (
          `            <a class="category-section-list-item" href="${escapeHtml(
            toCleanPath(p.url)
          )}">\n` +
          `              <span class="category-section-list-text">\n` +
          `                <span class="category-section-list-cat">${escapeHtml(
            itemCat.label
          )}</span>\n` +
          `                <span class="category-section-list-title">${escapeHtml(
            p.title
          )}</span>\n` +
          `              </span>\n` +
          `              ${thumb}\n` +
          `            </a>`
        );
      })
      .join("\n");

    sections.push(
      `        <section class="category-section" aria-label="${escapeHtml(info.label)}">\n` +
        `          <div class="category-section-head">\n` +
        `            <h2 class="category-section-title">${escapeHtml(info.label)}</h2>\n` +
        `            <a class="category-more" href="/category/${escapeHtml(cat)}/">더 보기</a>\n` +
        `          </div>\n` +
        `          <div class="category-section-body">\n` +
        `            <div class="category-section-lead">\n` +
        `              <a class="category-section-lead-main" href="${leadHref}">\n` +
        `                ${leadThumb}\n` +
        `                <h3 class="category-section-lead-title">${escapeHtml(lead.title)}</h3>\n` +
        `                <p class="category-section-lead-excerpt">${escapeHtml(lead.excerpt)}</p>\n` +
        `              </a>\n` +
        `            </div>\n` +
        `            <div class="category-section-list">\n` +
        `${listHtml}\n` +
        `            </div>\n` +
        `          </div>\n` +
        `        </section>`
    );
  }

  return sections.join("\n");
}

/* items를 size 단위로 잘라 페이지 배열로 반환 */
function paginate(items, size) {
  if (items.length === 0) return [[]];
  const pages = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

/* 메인 대표글 10개 + 카드 6개 다음부터 이어지는 전체 글 목록 */
function paginateArchive(posts) {
  const first = posts.slice(0, HOME_PAGE_SIZE);
  const remaining = posts.slice(HOME_PAGE_SIZE);
  return [first, ...(remaining.length ? paginate(remaining, PAGE_SIZE) : [])];
}

/* 페이지네이션 내비 HTML */
function createPaginationHtml({
  currentPage,
  totalPages,
  getPageHref,
  prevHref,
  nextHref,
}) {
  if (totalPages <= 1) return "";

  const parts = ['        <nav class="pagination" aria-label="페이지 내비게이션">'];

  if (prevHref) {
    parts.push(
      `          <a class="page-prev" href="${escapeHtml(toCleanPath(prevHref))}" rel="prev">← 이전</a>`
    );
  }

  for (let i = 1; i <= totalPages; i++) {
    if (i === currentPage) {
      parts.push(`          <span class="page-current" aria-current="page">${i}</span>`);
    } else {
      parts.push(`          <a href="${escapeHtml(toCleanPath(getPageHref(i)))}">${i}</a>`);
    }
  }

  if (nextHref) {
    parts.push(
      `          <a class="page-next" href="${escapeHtml(toCleanPath(nextHref))}" rel="next">다음 →</a>`
    );
  }

  parts.push("        </nav>");
  return parts.join("\n");
}

/* 소비 카테고리 첫 페이지에서만 기존 도구와 메모의 범위를 안내합니다. */
function createConsumeGuideHtml() {
  return `<section class="start-here consume-guide" aria-labelledby="consume-guide-title">
  <div class="start-here-heading">
    <h2 id="consume-guide-title">지금 비교하려는 것은 무엇인가요?</h2>
    <p>무료 배송과 구독 글에 있는 계산기로 내 숫자를 넣어 총지출을 비교해 볼 수 있어요.</p>
    <p><a href="#consume-post-list">소비 심리 글 목록 바로 보기 ↓</a></p>
  </div>
  <p class="consume-guide-label"><strong>숫자를 넣어 비교하기</strong></p>
  <div class="start-here-links start-here-links--two">
    <a href="/posts/zero-price-effect-free-shipping#shipping-calculator">
      <span class="start-here-kind">자동 계산</span>
      <h3>무료배송을 채우려고 더 담을까요?</h3>
      <p><strong>입력:</strong> 필요한 상품값·추가 상품값·배송비·무료배송 기준</p>
      <p><strong>결과:</strong> 필요한 것만 살 때와 더 담을 때의 총액·차이를 보여줘요.</p>
      <p><strong>범위:</strong> 한 배송 묶음·모든 상품이 기준에 포함된 경우예요. 쿠폰 등은 자동 반영하지 않아요.</p>
      <span class="start-here-action">계산기로 가기 →</span>
    </a>
    <a href="/posts/loss-aversion-subscription">
      <span class="start-here-kind">자동 계산</span>
      <h3>다음 달 구독과 단건 이용, 얼마씩 낼까요?</h3>
      <p><strong>입력:</strong> 다음 한 달 구독료·예상 이용 횟수·단건 가격</p>
      <p><strong>결과:</strong> 예상 횟수에서의 비용 차이와 몇 회부터 구독이 더 저렴한지 보여줘요.</p>
      <p><strong>범위:</strong> 같은 이용을 단건 구매할 수 있어야 해요. 연간 선결제·환불·위약금은 제외해요.</p>
      <p>글 상단의 ‘내 이용 계획으로 다음 달 구독 비용 비교하기’를 누르면 계산기로 내려가요.</p>
      <span class="start-here-action">글에서 계산기로 이동하기 →</span>
    </a>
  </div>
  <p class="consume-guide-note">최종 가격과 적용 조건은 판매처 표시로 확인해요. 금액의 차이만으로 상품의 필요성이나 품질까지 정해지지는 않아요.</p>
</section>`;
}

/* index.html 템플릿 기반 목록/카테고리 페이지 생성 */
function renderListPage({
  template,
  cards,
  outPath,
  canonicalPath,
  pageTitle,
  pageDesc,
  heroH1,
  heroDesc,
  prevHref,
  nextHref,
  currentPage,
  totalPages,
  getPageHref,
  featuredHtml = "",
  catSectionsHtml = "",
  postsHeadTitle = "이런 글도 있어요",
}) {
  let html = template;
  const canonicalUrl = `${SITE_ORIGIN}${toCleanPath(canonicalPath)}`;
  const isCategoryPage = String(canonicalPath).startsWith("/category/");

  // 홈 시작 지점은 보존하고 소비 첫 페이지에는 해당 비교 안내를 넣습니다.
  if (canonicalPath !== "/") {
    html = html.replace(START_HERE_MARKER, canonicalPath === "/category/consume/"
      ? `<!-- START_HERE_START -->\n${createConsumeGuideHtml()}\n      <!-- START_HERE_END -->`
      : "<!-- START_HERE_START --><!-- START_HERE_END -->");
    html = html.replace(SELF_TESTS_MARKER, "<!-- SELF_TESTS_START --><!-- SELF_TESTS_END -->");
  }

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(pageTitle)}</title>`);
  html = html.replace(
    /<meta name="description" content="[^"]*" \/>/,
    `<meta name="description" content="${escapeHtml(pageDesc)}" />`
  );
  html = html.replace(
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${canonicalUrl}" />`
  );
  html = html.replace(
    /<meta property="og:title" content="[^"]*" \/>/,
    `<meta property="og:title" content="${escapeHtml(pageTitle)}" />`
  );
  html = html.replace(
    /<meta property="og:description" content="[^"]*" \/>/,
    `<meta property="og:description" content="${escapeHtml(pageDesc)}" />`
  );
  html = html.replace(
    /<meta property="og:url" content="[^"]*" \/>/,
    `<meta property="og:url" content="${canonicalUrl}" />`
  );

  if (HERO_MARKER.test(html)) {
    html = html.replace(
      HERO_MARKER,
      `<!-- HERO_START -->\n        <h1>${escapeHtml(heroH1)}</h1>\n        <p>${escapeHtml(heroDesc)}</p>\n        <!-- HERO_END -->`
    );
  } else {
    console.warn(
      `[build] 경고: ${path.relative(ROOT, outPath)} 에서 HERO 마커를 찾지 못했습니다.`
    );
  }

  if (FEATURED_MARKER.test(html)) {
    const featuredReplacement = featuredHtml
      ? `<!-- FEATURED_START -->\n${featuredHtml}\n        <!-- FEATURED_END -->`
      : `<!-- FEATURED_START --><!-- FEATURED_END -->`;
    html = html.replace(FEATURED_MARKER, featuredReplacement);
  } else {
    console.warn(
      `[build] 경고: ${path.relative(ROOT, outPath)} 에서 FEATURED 마커를 찾지 못했습니다.`
    );
  }

  /* 그리드 제목: 메인은 "이런 글도 있어요", 카테고리는 "{라벨} 글" */
  const resolvedPostsHead = postsHeadTitle;
  if (POSTSHEAD_MARKER.test(html)) {
    html = html.replace(
      POSTSHEAD_MARKER,
      `<!-- POSTSHEAD_START -->\n        <div class="category-section-head">\n          <h2 class="category-section-title"${canonicalPath === "/category/consume/" ? ' id="consume-post-list"' : ""}>${escapeHtml(
        resolvedPostsHead
      )}</h2>\n        </div>\n        <!-- POSTSHEAD_END -->`
    );
  } else {
    console.warn(
      `[build] 경고: ${path.relative(ROOT, outPath)} 에서 POSTSHEAD 마커를 찾지 못했습니다.`
    );
  }

  if (!POSTS_MARKER.test(html)) {
    console.error(
      "[build] 오류: index.html 에서 <!-- POSTS_START --> ~ <!-- POSTS_END --> 마커를 찾지 못했습니다."
    );
    process.exit(1);
  }

  html = html.replace(
    POSTS_MARKER,
    `<!-- POSTS_START -->\n${cards}\n          <!-- POSTS_END -->`
  );

  if (CATSECTIONS_MARKER.test(html)) {
    const catReplacement = catSectionsHtml
      ? `<!-- CATSECTIONS_START -->\n${catSectionsHtml}\n        <!-- CATSECTIONS_END -->`
      : `<!-- CATSECTIONS_START --><!-- CATSECTIONS_END -->`;
    html = html.replace(CATSECTIONS_MARKER, catReplacement);
  } else {
    console.warn(
      `[build] 경고: ${path.relative(ROOT, outPath)} 에서 CATSECTIONS 마커를 찾지 못했습니다.`
    );
  }

  const paginationHtml = createPaginationHtml({
    currentPage,
    totalPages,
    getPageHref,
    prevHref,
    nextHref,
  });

  if (!PAGINATION_MARKER.test(html)) {
    console.warn(
      `[build] 경고: ${path.relative(ROOT, outPath)} 에서 PAGINATION 마커를 찾지 못했습니다.`
    );
  } else {
    const paginationReplacement = paginationHtml
      ? `<!-- PAGINATION_START -->\n${paginationHtml}\n        <!-- PAGINATION_END -->`
      : `<!-- PAGINATION_START --><!-- PAGINATION_END -->`;
    html = html.replace(PAGINATION_MARKER, paginationReplacement);
  }

  const dir = path.dirname(outPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(outPath, html, "utf8");
}

/* --------------------------------------------------------
   buildSitemap(posts)
   - 고정 페이지(메인/about/privacy) + posts.json 글 목록으로
     sitemap.xml 을 자동 생성합니다.
   - node build.js 실행 시 index.html 카드 생성과 함께 호출됩니다.
-------------------------------------------------------- */
function buildSitemap(posts) {
  /* 고정 페이지 정의 */
  const staticPages = [
    { loc: "/", changefreq: "daily", priority: "1.0" },
    { loc: "/about.html", changefreq: "monthly", priority: "0.6" },
    { loc: "/privacy.html", changefreq: "yearly", priority: "0.3" },
    { loc: "/terms.html", changefreq: "yearly", priority: "0.3" },
  ].map((p) => ({ ...p, loc: toCleanPath(p.loc) }));

  /* 글 페이지: lastmod = dateModified(수정일) 우선, 없으면 date(발행일) */
  const postPages = posts.map((p) => ({
    loc: toCleanPath(p.url),
    lastmod: p.dateModified || p.date,
    changefreq: "monthly",
    priority: "0.8",
  }));

  /* 목록 페이지네이션 URL (/page/2 …) */
  const listPaginationPages = [];
  const allPageCount = paginateArchive(posts).length;
  for (let n = 2; n <= allPageCount; n++) {
    listPaginationPages.push({
      loc: toCleanPath(`/page/${n}.html`),
      changefreq: "daily",
      priority: "0.5",
    });
  }

  /* 카테고리 목록 페이지 URL */
  const categoryPaginationPages = [];
  for (const cat of Object.keys(CATEGORY_MAP)) {
    const catPosts = posts.filter((p) => p.category === cat);
    if (catPosts.length === 0) continue;

    categoryPaginationPages.push({
      loc: `/category/${cat}/`,
      changefreq: "weekly",
      priority: "0.7",
    });

    const catPageCount = Math.ceil(catPosts.length / PAGE_SIZE);
    for (let n = 2; n <= catPageCount; n++) {
      categoryPaginationPages.push({
        loc: toCleanPath(`/category/${cat}/page/${n}.html`),
        changefreq: "weekly",
        priority: "0.5",
      });
    }
  }

  const seen = new Set();
  const allPages = [];
  for (const p of [
    ...staticPages,
    ...postPages,
    ...listPaginationPages,
    ...categoryPaginationPages,
  ]) {
    if (seen.has(p.loc)) continue;
    seen.add(p.loc);
    allPages.push(p);
  }

  const urlEntries = allPages
    .map(
      (p) =>
        `  <url>\n` +
        `    <loc>${SITE_ORIGIN}${toCleanPath(p.loc)}</loc>\n` +
        (p.lastmod ? `    <lastmod>${p.lastmod}</lastmod>\n` : "") +
        `    <changefreq>${p.changefreq}</changefreq>\n` +
        `    <priority>${p.priority}</priority>\n` +
        `  </url>`
    )
    .join("\n");

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<!-- 이 파일은 build.js가 자동으로 생성합니다. 직접 수정하지 마세요. -->\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urlEntries +
    `\n</urlset>\n`;

  fs.writeFileSync(SITEMAP_XML, xml, "utf8");
  console.log(`[build] sitemap.xml 생성 완료 (총 ${allPages.length}개 URL)`);
}

/* --------------------------------------------------------
   buildRedirects(posts)
   - 예전 루트 URL (/slug.html) → /posts/slug 301 줄을
     posts.json 기준으로 정적 생성합니다.
   - Cloudflare Pages 는 세그먼트 내 부분 플레이스홀더가
     불안정하므로 와일드카드 없이 한 줄씩 씁니다.
-------------------------------------------------------- */
function buildRedirects(posts) {
  const REDIRECTS = path.join(ROOT, "_redirects");
  const lines = [
    "# 이 파일은 build.js가 자동으로 생성합니다. 직접 수정하지 마세요.",
    "# 형식: /슬러그.html  /posts/슬러그  301",
    "",
  ];

  const seen = new Set();
  for (const post of posts) {
    const clean = toCleanPath(post.url); // "/posts/slug"
    const m = String(clean).match(/^\/posts\/([^/]+)$/);
    if (!m) {
      console.warn(`[build] 경고: url 형식을 해석할 수 없습니다 → ${post.url}`);
      continue;
    }
    const slug = m[1];
    if (seen.has(slug)) continue;
    seen.add(slug);
    lines.push(`/${slug}.html  /posts/${slug}  301`);
  }

  /* 비공개 글 → 비슷한 심리 글 (대상이 없는 글은 규칙 없이 404) */
  let hiddenCount = 0;
  const hiddenLines = [];
  for (const [slug, target] of Object.entries(HIDDEN_POSTS)) {
    if (!target) continue;
    hiddenLines.push(
      `/posts/${slug}  /posts/${target}  301`,
      `/posts/${slug}.html  /posts/${target}  301`,
      `/${slug}.html  /posts/${target}  301`
    );
    hiddenCount++;
  }
  if (hiddenLines.length > 0) {
    lines.push("", "# 비공개로 돌린 글 → 비슷한 심리 글", ...hiddenLines);
  }

  fs.writeFileSync(REDIRECTS, lines.join("\n") + "\n", "utf8");
  console.log(
    `[build] _redirects 생성 완료 (${seen.size}개 리다이렉트, 비공개 글 이동 ${hiddenCount}개)`
  );
}

/* --------------------------------------------------------
   fixPostNavLinks()
   - posts/*.html 의 nav·푸터 내부 링크를 정규 URL로 일괄 치환
-------------------------------------------------------- */
function fixPostNavLinks() {
  const POSTS_DIR = path.join(ROOT, "posts");

  const files = fs
    .readdirSync(POSTS_DIR)
    .filter((f) => f.endsWith(".html"))
    .map((f) => path.join(POSTS_DIR, f));

  let updated = 0;

  for (const filePath of files) {
    let html = fs.readFileSync(filePath, "utf8");
    let changed = false;

    for (const [from, to] of INTERNAL_LINK_REPLACEMENTS) {
      if (html.includes(from)) {
        html = html.split(from).join(to);
        changed = true;
      }
    }

    if (changed) {
      fs.writeFileSync(filePath, html, "utf8");
      updated++;
    }
  }

  console.log(`[build] 글 HTML nav/푸터 링크 수정 완료: ${updated}개 파일`);
}

/* --------------------------------------------------------
   fixPostMeta(posts)
   - posts/*.html 의 canonical·og:url 을 확장자 없는 URL로 일괄 치환
   - 글 상세 작성자 표기를 "예밍이"로 통일
   - JSON-LD dateModified / 화면 수정일 표기 동기화
-------------------------------------------------------- */
function fixPostMeta(posts) {
  const POSTS_DIR = path.join(ROOT, "posts");
  const bySlug = new Map();
  for (const p of posts) {
    const clean = toCleanPath(p.url); // "/posts/slug"
    const m = String(clean).match(/^\/posts\/([^/]+)$/);
    if (m) bySlug.set(m[1], p);
  }

  const files = fs
    .readdirSync(POSTS_DIR)
    .filter((f) => f.endsWith(".html"))
    .map((f) => path.join(POSTS_DIR, f));

  let updated = 0;

  for (const filePath of files) {
    const slug = path.basename(filePath, ".html");
    const cleanUrl = `${SITE_ORIGIN}/posts/${slug}`;
    const post = bySlug.get(slug);
    let html = fs.readFileSync(filePath, "utf8");
    const before = html;

    html = html.replace(
      /(<link rel="canonical" href=")[^"]*(" \/>)/,
      `$1${cleanUrl}$2`
    );
    html = html.replace(
      /(<meta property="og:url" content=")[^"]*(" \/>)/,
      `$1${cleanUrl}$2`
    );

    /* 작성자 표기: 예밍이네 심리사전 → 예밍이 (사이트명·publisher 는 유지) */
    html = html.replace(/작성자:\s*예밍이네 심리사전/g, "작성자: 예밍이");
    html = html.replace(
      /("author"\s*:\s*\{[^}]*?"name"\s*:\s*")예밍이네 심리사전(")/gs,
      "$1예밍이$2"
    );

    if (post) {
      const published = post.date || "";
      const modifiedIso = post.dateModified || published;

      html = html.replace(/<title>[\s\S]*?<\/title>/,
        `<title>${escapeHtml(post.title)} | 예밍이네 심리사전</title>`);
      html = html.replace(/(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*("\s*\/?>)/g,
        (_, before, after) => before + escapeHtml(post.excerpt) + after);
      html = html.replace(/(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*("\s*\/?>)/g,
        (_, before, after) => before + escapeHtml(post.title) + after);
      if (post.thumbnail) {
        html = html.replace(/(<meta (?:property="og:image"|name="twitter:image") content=")[^"]*("\s*\/?>)/g,
          (_, before, after) => before + escapeHtml(SITE_ORIGIN + post.thumbnail) + after);
      }
      html = html.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, `<h1>${escapeHtml(post.title)}</h1>`);
      html = html.replace(/<span>작성자:[\s\S]*?<\/span>/,
        `<span>작성·편집: <a href="/about#operator">${AUTHOR_NAME}</a></span>`);
      html = syncStructuredData(html, post);

      /* JSON-LD dateModified = dateModified || date */
      if (modifiedIso) {
        html = html.replace(
          /"dateModified"\s*:\s*"[^"]*"/g,
          `"dateModified": "${modifiedIso}"`
        );
      }

      /* 화면: 기존 수정 표기 제거 후, dateModified ≠ date 일 때만 다시 삽입 */
      html = html.replace(
        /\n?\s*<span class="article-modified">[\s\S]*?<\/span>/g,
        ""
      );
      if (
        post.dateModified &&
        published &&
        post.dateModified !== published
      ) {
        const modLabel = escapeHtml(formatDate(post.dateModified));
        html = html.replace(
          /(<div class="article-meta">[\s\S]*?<time[^>]*>[\s\S]*?<\/time>)/,
          `$1\n            <span class="article-modified">수정: ${modLabel}</span>`
        );
      }

      /* 글 수정은 자료 재확인과 다릅니다. 명시적으로 기록한 확인일만 표시합니다. */
      html = html.replace(/\s*<p class="ref-checked">[\s\S]*?<\/p>/g, "");
      if (post.referenceCheckedOn) {
        const checkedLabel = escapeHtml(formatDateKo(post.referenceCheckedOn));
        html = html.replace(
          /(<div class="ref-box">[\s\S]*?<\/ul>)(\s*)(<\/div>)/,
          `$1\n  <p class="ref-checked">자료 확인일: ${checkedLabel}</p>\n$3`
        );
      }
    }

    if (html !== before) {
      fs.writeFileSync(filePath, html, "utf8");
      updated++;
    }
  }

  console.log(
    `[build] 글 HTML canonical/og:url·작성자·dateModified 수정 완료: ${updated}개 파일`
  );
}

/* --------------------------------------------------------
   fixStaticPages()
   - about/privacy/terms.html 의 nav·푸터·canonical·og:url 정규화
-------------------------------------------------------- */
function fixStaticPages() {
  const staticFiles = [
    { filePath: path.join(ROOT, "about.html"), cleanPath: "/about" },
    { filePath: path.join(ROOT, "privacy.html"), cleanPath: "/privacy" },
    { filePath: path.join(ROOT, "terms.html"), cleanPath: "/terms" },
  ];

  let updated = 0;

  for (const { filePath, cleanPath } of staticFiles) {
    if (!fs.existsSync(filePath)) continue;

    let html = fs.readFileSync(filePath, "utf8");
    const before = html;
    const cleanUrl = `${SITE_ORIGIN}${cleanPath}`;

    for (const [from, to] of INTERNAL_LINK_REPLACEMENTS) {
      if (html.includes(from)) {
        html = html.split(from).join(to);
      }
    }

    html = html.replace(
      /(<link rel="canonical" href=")[^"]*(" \/>)/,
      `$1${cleanUrl}$2`
    );
    html = html.replace(
      /(<meta property="og:url" content=")[^"]*(" \/>)/,
      `$1${cleanUrl}$2`
    );

    if (html !== before) {
      fs.writeFileSync(filePath, html, "utf8");
      updated++;
    }
  }

  console.log(`[build] 정적 페이지(about/privacy/terms) URL 정규화 완료: ${updated}개 파일`);
}

/* --------------------------------------------------------
   buildHeadAdsense()
   - 모든 HTML 파일의 HEAD_ADSENSE_START ~ END 마커 사이에
     구글 애드센스 스크립트를 일괄 주입합니다.
   - 마커가 없는 파일은 경고 후 건너뜁니다.
   - 재실행해도 스크립트가 중복 삽입되지 않습니다.
-------------------------------------------------------- */
function collectHtmlFilesRecursive(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectHtmlFilesRecursive(full));
    } else if (entry.name.endsWith(".html")) {
      results.push(full);
    }
  }
  return results;
}

function buildHeadAdsense() {
  const htmlFiles = [
    INDEX_HTML,
    path.join(ROOT, "about.html"),
    path.join(ROOT, "privacy.html"),
    path.join(ROOT, "terms.html"),
    path.join(ROOT, "404.html"),
    ...collectHtmlFilesRecursive(path.join(ROOT, "page")),
    ...collectHtmlFilesRecursive(path.join(ROOT, "category")),
    ...fs
      .readdirSync(path.join(ROOT, "posts"))
      .filter((f) => f.endsWith(".html"))
      .map((f) => path.join(ROOT, "posts", f)),
  ];

  let updated = 0;
  let skipped = 0;

  for (const filePath of htmlFiles) {
    if (!fs.existsSync(filePath)) {
      console.warn(`[build] 경고: ${filePath} 파일을 찾을 수 없습니다.`);
      skipped++;
      continue;
    }

    let html = fs.readFileSync(filePath, "utf8");

    if (!HEAD_ADSENSE_MARKER.test(html)) {
      console.warn(
        `[build] 경고: ${path.relative(ROOT, filePath)} 에서 HEAD_ADSENSE 마커를 찾지 못했습니다.`
      );
      skipped++;
      continue;
    }

    const utilityPage = ["404.html", "about.html", "privacy.html", "terms.html"].includes(path.relative(ROOT, filePath));
    const replacement = utilityPage
      ? "<!-- HEAD_ADSENSE_START --><!-- HEAD_ADSENSE_END -->"
      : `<!-- HEAD_ADSENSE_START -->\n${ADSENSE_SCRIPT}\n  <!-- HEAD_ADSENSE_END -->`;
    html = html.replace(HEAD_ADSENSE_MARKER, replacement);
    fs.writeFileSync(filePath, html, "utf8");
    updated++;
  }

  console.log(`[build] 애드센스 head 주입 완료: ${updated}개 (마커 없음 ${skipped}개)`);
}

function buildListPages(template, posts) {
  const emptyCards =
    '          <p class="empty-state">아직 등록된 글이 없어요. 곧 채워질 예정이에요!</p>';
  let generated = 0;

  const allPages = paginateArchive(posts);
  const totalAllPages = allPages.length;
  const archiveDir = path.join(ROOT, "page");
  if (fs.existsSync(archiveDir)) {
    for (const filename of fs.readdirSync(archiveDir)) {
      const match = filename.match(/^(\d+)\.html$/);
      if (match && (Number(match[1]) > totalAllPages || Number(match[1]) === 1)) {
        // 이 빌드가 생성하는 숫자 이름의 목록 페이지만 정리합니다.
        fs.unlinkSync(path.join(archiveDir, filename));
      }
    }
  }

  allPages.forEach((pagePosts, idx) => {
    const pageNum = idx + 1;
    let cardsHtml;
    let featuredHtml = "";
    let catSectionsHtml = "";

    if (pageNum === 1 && posts.length > 0) {
      /* 메인 1페이지: 상단 뉴스형(posts[0]~[9]) + 그리드 posts.slice(10, 16) */
      featuredHtml = createFeaturedBlockHtml(posts);
      const gridPosts = pagePosts.slice(10);
      cardsHtml =
        gridPosts.length > 0
          ? gridPosts.map(createCardHtml).join("\n")
          : emptyCards;
      catSectionsHtml = createCategorySectionsHtml(posts);
    } else {
      cardsHtml =
        pagePosts.length > 0
          ? pagePosts.map(createCardHtml).join("\n")
          : emptyCards;
    }

    const outPath =
      pageNum === 1 ? INDEX_HTML : path.join(ROOT, "page", `${pageNum}.html`);
    const canonicalPath = pageNum === 1 ? "/" : `/page/${pageNum}`;
    const pageTitle =
      pageNum === 1 ? DEFAULT_PAGE_TITLE : `예밍이네 심리사전 (${pageNum}페이지)`;
    const pageDesc =
      pageNum === 1
        ? DEFAULT_PAGE_DESC
        : `예밍이네 심리사전 ${pageNum}페이지. ${DEFAULT_PAGE_DESC}`;
    const heroDesc =
      pageNum === 1
        ? DEFAULT_HERO_DESC
        : `${DEFAULT_HERO_DESC} (전체 글 목록 ${pageNum}페이지)`;
    const prevHref =
      pageNum > 1 ? (pageNum === 2 ? "/" : `/page/${pageNum - 1}`) : null;
    const nextHref =
      pageNum < totalAllPages ? `/page/${pageNum + 1}` : null;

    renderListPage({
      template,
      cards: cardsHtml,
      outPath,
      canonicalPath,
      pageTitle,
      pageDesc,
      heroH1: DEFAULT_HERO_H1,
      heroDesc,
      prevHref,
      nextHref,
      currentPage: pageNum,
      totalPages: totalAllPages,
      getPageHref: (n) => (n === 1 ? "/" : `/page/${n}`),
      featuredHtml,
      catSectionsHtml,
      postsHeadTitle: pageNum === 1 ? "더 읽어보기" : `전체 글 목록 · ${pageNum}페이지`,
    });
    generated++;
  });

  for (const cat of Object.keys(CATEGORY_MAP)) {
    const catPosts = posts.filter((p) => p.category === cat);
    if (catPosts.length === 0) continue;

    const catPages = paginate(catPosts, PAGE_SIZE);
    const totalCatPages = catPages.length;

    // 글 수가 줄어 생성하지 않게 된 카테고리 목록 페이지를 정리합니다.
    const catPageDir = path.join(ROOT, "category", cat, "page");
    if (fs.existsSync(catPageDir)) {
      for (const filename of fs.readdirSync(catPageDir)) {
        const match = filename.match(/^(\d+)\.html$/);
        if (match && (Number(match[1]) > totalCatPages || Number(match[1]) === 1)) {
          fs.unlinkSync(path.join(catPageDir, filename));
        }
      }
      if (fs.readdirSync(catPageDir).length === 0) fs.rmdirSync(catPageDir);
    }
    const label = CATEGORY_MAP[cat].label;
    const { heading, heroDesc: catHeroDesc } = CATEGORY_MAP[cat];

    catPages.forEach((pagePosts, idx) => {
      const pageNum = idx + 1;
      const cardsHtml = pagePosts.map(createCardHtml).join("\n");
      const outPath =
        pageNum === 1
          ? path.join(ROOT, "category", cat, "index.html")
          : path.join(ROOT, "category", cat, "page", `${pageNum}.html`);
      const canonicalPath =
        pageNum === 1 ? `/category/${cat}/` : `/category/${cat}/page/${pageNum}`;
      let pageTitle = `${label} | 예밍이네 심리사전`;
      if (pageNum >= 2) pageTitle += ` (${pageNum}페이지)`;
      let pageDesc = `${label} 카테고리 글 모음. ${DEFAULT_PAGE_DESC}`;
      if (pageNum >= 2) pageDesc = `${label} 카테고리 글 모음 (${pageNum}페이지). ${DEFAULT_PAGE_DESC}`;
      let heroDesc = catHeroDesc;
      if (pageNum >= 2) heroDesc = `${catHeroDesc} (${pageNum}페이지)`;
      const prevHref =
        pageNum > 1
          ? pageNum === 2
            ? `/category/${cat}/`
            : `/category/${cat}/page/${pageNum - 1}`
          : null;
      const nextHref =
        pageNum < totalCatPages ? `/category/${cat}/page/${pageNum + 1}` : null;

      renderListPage({
        template,
        cards: cardsHtml,
        outPath,
        canonicalPath,
        pageTitle,
        pageDesc,
        heroH1: heading,
        heroDesc,
        prevHref,
        nextHref,
        currentPage: pageNum,
        totalPages: totalCatPages,
        getPageHref: (n) =>
          n === 1 ? `/category/${cat}/` : `/category/${cat}/page/${n}`,
        featuredHtml: "",
        catSectionsHtml: "",
        postsHeadTitle: `${label} 글`,
      });
      generated++;
    });
  }

  console.log(
    `[build] 목록/카테고리 페이지 생성 완료: ${generated}개 (전체 ${posts.length}글, PAGE_SIZE ${PAGE_SIZE})`
  );
}

/* 생성 결과 전체의 공통 탐색 요소를 한 번에 맞춥니다. */
function syncPageChrome() {
  // 스타일이 바뀌면 기존 방문자의 브라우저 캐시와 다른 주소로 요청합니다.
  const styleVersion = createHash("sha256")
    .update(fs.readFileSync(path.join(ROOT, "css/style.css"), "utf8").replace(/\r\n/g, "\n"))
    .digest("hex").slice(0, 12);
  const files = collectHtmlFilesRecursive(ROOT).filter((file) => !file.includes(`${path.sep}.git${path.sep}`));
  for (const file of files) {
    let html = fs.readFileSync(file, "utf8");
    html = html.replace(/href="\/css\/style\.css(?:\?[^\"]*)?"/g,
      `href="/css/style.css?v=${styleVersion}"`);
    html = html.replace(/<input type="checkbox" id="nav-toggle"[^>]*>\s*<label[^>]*>[\s\S]*?<\/label>/,
      '<button class="menu-toggle" type="button" aria-controls="main-navigation" aria-expanded="false" hidden>메뉴 열기</button>');
    html = html.replace(/<nav class="main-nav"(?! id=)/, '<nav class="main-nav" id="main-navigation"');
    if (!html.includes('class="skip-link"')) html = html.replace(/<body>/,
      '<body>\n  <a class="skip-link" href="#main-content">본문 바로가기</a>');
    html = html.replace(/<main(?![^>]*\bid=)([^>]*)>/, '<main id="main-content" tabindex="-1"$1>');
    html = html.replace(/(<nav class="footer-nav"[^>]*>)([\s\S]*?)(<\/nav>)/, (_, open, body, close) =>
      open + (body.includes('/about#editorial') ? body : body + '        <a href="/about#editorial">콘텐츠 작성 기준</a>\n      ') + close);
    fs.writeFileSync(file, html, "utf8");
  }
}

function build() {
  // 1) 데이터 읽기
  const raw = fs.readFileSync(POSTS_JSON, "utf8");
  const posts = JSON.parse(raw);

  const urls = new Set();
  for (const post of posts) {
    if (!post.title || !post.excerpt || !CATEGORY_MAP[post.category] ||
        !/^\/posts\/[a-z0-9-]+\.html$/.test(post.url) || !/^\d{4}-\d{2}-\d{2}$/.test(post.date)) {
      throw new Error(`글 메타데이터를 확인하세요: ${post.url || "URL 없음"}`);
    }
    if (urls.has(post.url)) throw new Error(`중복 글 주소: ${post.url}`);
    if (!fs.existsSync(path.join(ROOT, post.url.slice(1)))) throw new Error(`본문 파일 없음: ${post.url}`);
    urls.add(post.url);
  }

  // 비공개 글이 목록이나 배포 폴더에 남지 않았는지, 이동 대상은 공개 글인지 확인
  for (const [slug, target] of Object.entries(HIDDEN_POSTS)) {
    if (urls.has(`/posts/${slug}.html`)) throw new Error(`비공개 글이 posts.json 에 남아 있음: ${slug}`);
    if (fs.existsSync(path.join(ROOT, "posts", `${slug}.html`))) {
      throw new Error(`비공개 글 파일이 배포 폴더에 남아 있음: posts/${slug}.html`);
    }
    if (target && !urls.has(`/posts/${target}.html`)) {
      throw new Error(`비공개 글 이동 대상이 공개 글이 아님: ${slug} → ${target}`);
    }
  }

  // 2) 최신 발행일순 정렬 (내림차순)
  posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  // 3) index.html 템플릿 읽기 → 목록/카테고리 페이지 생성
  const template = fs.readFileSync(INDEX_HTML, "utf8");
  if (!POSTS_MARKER.test(template)) {
    console.error(
      "[build] 오류: index.html 에서 <!-- POSTS_START --> ~ <!-- POSTS_END --> 마커를 찾지 못했습니다."
    );
    process.exit(1);
  }
  buildListPages(template, posts);

  // 4) 각 글 HTML에 관련 글 섹션 삽입
  buildRelatedPosts(posts);

  // 5) 글 HTML nav/푸터 링크 수정
  fixPostNavLinks();

  // 6) 글 HTML canonical/og:url·dateModified 정규화
  fixPostMeta(posts);

  // 7) about/privacy/terms URL 정규화
  fixStaticPages();

  // 8) sitemap.xml 자동 생성
  buildSitemap(posts);

  // 9) 예전 /slug.html → /posts/slug 301 (_redirects)
  buildRedirects(posts);

  // 10) 콘텐츠 페이지에 광고 코드, 전체 페이지에 공통 메뉴 반영
  buildHeadAdsense();
  syncPageChrome();
}

build();

/* ---------------------------------------------------------
   새 글 추가 워크플로우
   1) 기존 글의 구조를 참고해 posts/ 에 새 글 HTML 작성
      (head에 <!-- HEAD_ADSENSE_START --><!-- HEAD_ADSENSE_END --> 마커 포함)
   2) posts/posts.json 에 항목 1개 추가 (title, excerpt, category,
      date, thumbnail, url). category 는 consume | emotion | relation
      글을 수정·재작성한 경우 선택적으로 "dateModified": "YYYY-MM-DD" 추가
      (sitemap lastmod·JSON-LD dateModified·화면 "수정:" 표기에 사용.
       참고 자료 확인일은 별도로 확인한 경우에만 referenceCheckedOn 으로 기록)
   3) node build.js 실행 → 목록/카테고리 페이지 + 관련 글 + _redirects
      + 애드센스 head 주입
   4) node scripts/validate.js 및 화면 확인 후 커밋·푸시하면 Cloudflare Pages 자동 배포
--------------------------------------------------------- */
