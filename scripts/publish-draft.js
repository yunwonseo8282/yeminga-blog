/* 공개 전 원고(drafts/) 하나를 글로 공개합니다. 외부 요청 없음.
   사용: node scripts/publish-draft.js <슬러그> [YYYY-MM-DD]
   - drafts/<슬러그>.html → posts/<슬러그>.html 로 옮기고 화면의 발행일을 맞춥니다.
   - drafts/pending.json 의 항목을 posts/posts.json 에 발행일과 함께 추가합니다.
   - 항목의 replaces(예전 비공개 글)가 있으면 build.js HIDDEN_POSTS 의 이동 대상을 새 글로 바꿉니다.
   이후 node build.js, node scripts/validate.js 로 확인한 뒤 커밋·푸시합니다. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const [slug, dateArg] = process.argv.slice(2);
const pendingPath = path.join(root, 'drafts', 'pending.json');
const fail = (msg) => { console.error('공개 중단: ' + msg); process.exit(1); };

if (!slug) {
  const list = fs.existsSync(pendingPath) ? JSON.parse(fs.readFileSync(pendingPath, 'utf8')) : [];
  console.log('사용: node scripts/publish-draft.js <슬러그> [YYYY-MM-DD]');
  console.log('공개 대기: ' + (list.map((p) => p.url.replace(/^\/posts\/|\.html$/g, '')).join(', ') || '없음'));
  process.exit(1);
}
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const date = dateArg || today;
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('날짜 형식은 YYYY-MM-DD 입니다: ' + date);
if (date > today) fail('미래 날짜로는 공개할 수 없습니다: ' + date);

const draftFile = path.join(root, 'drafts', `${slug}.html`);
const postFile = path.join(root, 'posts', `${slug}.html`);
if (!fs.existsSync(draftFile)) fail('원고 없음: drafts/' + slug + '.html');
if (fs.existsSync(postFile)) fail('이미 공개된 파일이 있음: posts/' + slug + '.html');

const pending = JSON.parse(fs.readFileSync(pendingPath, 'utf8'));
const entry = pending.find((p) => p.url === `/posts/${slug}.html`);
if (!entry) fail('drafts/pending.json 에 항목 없음: ' + slug);

const postsPath = path.join(root, 'posts', 'posts.json');
const posts = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
if (posts.some((p) => p.url === entry.url)) fail('posts.json 에 이미 있음: ' + entry.url);

// 1) 본문: 화면 발행일과 구조화 데이터 날짜
const [y, m, d] = date.split('-').map(Number);
let html = fs.readFileSync(draftFile, 'utf8');
html = html.replace(/(<div class="article-meta">[\s\S]*?)<time datetime="[^"]*">[^<]*<\/time>/,
  `$1<time datetime="${date}">${y}. ${m}. ${d}.</time>`);
html = html.replace(/"datePublished": "[^"]*"/, `"datePublished": "${date}"`)
  .replace(/"dateModified": "[^"]*"/, `"dateModified": "${date}"`);

// 2) build.js: 예전 비공개 글 주소를 새 글로 이동 (확인 후 쓰기)
const buildPath = path.join(root, 'build.js');
let build = fs.readFileSync(buildPath, 'utf8');
if (entry.replaces) {
  const re = new RegExp(`("${entry.replaces}": )(null|"[^"]*")`);
  if (!re.test(build)) fail('build.js HIDDEN_POSTS 에 예전 주소 없음: ' + entry.replaces);
  build = build.replace(re, `$1"${slug}"`);
}

// 썸네일: drafts/images/ 에 있으면 함께 공개, 없으면 이미 공개된 이미지여야 합니다.
const thumbTarget = path.join(root, entry.thumbnail.replace(/^\//, ''));
const thumbDraft = path.join(root, 'drafts', 'images', path.basename(entry.thumbnail));
if (!fs.existsSync(thumbTarget) && !fs.existsSync(thumbDraft)) fail('썸네일 없음: ' + entry.thumbnail);

// 3) 쓰기
if (!fs.existsSync(thumbTarget)) fs.renameSync(thumbDraft, thumbTarget);
fs.writeFileSync(postFile, html, 'utf8');
const { replaces, ...meta } = entry;
posts.push({ title: meta.title, excerpt: meta.excerpt, category: meta.category, date,
  thumbnail: meta.thumbnail, url: meta.url, tags: meta.tags });
fs.writeFileSync(postsPath, JSON.stringify(posts, null, 2) + '\n', 'utf8');
if (replaces) fs.writeFileSync(buildPath, build, 'utf8');
fs.writeFileSync(pendingPath, JSON.stringify(pending.filter((p) => p !== entry), null, 2) + '\n', 'utf8');
fs.unlinkSync(draftFile);

console.log(`공개 준비 완료: /posts/${slug} (발행일 ${date})`);
if (replaces) console.log(`예전 주소 /posts/${replaces} → /posts/${slug} 로 이동하도록 바꿨습니다.`);
console.log('다음: node build.js && node scripts/validate.js 실행 후, about.html 수정 기록에 한 줄 남기고 커밋·푸시하세요.');
