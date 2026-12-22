const blogText = { kicker: 'TỪ CĂN PHÒNG CỦA NHỮNG CÂU CHUYỆN', title: 'Nhật ký <em>đọc.</em>', intro: 'Vài trang sách, vài ý nghĩ rơi lại. Một nơi để giữ những điều muốn đọc chậm hơn.', indexKicker: 'MỤC LỤC NHỎ', indexTitle: 'Những trang mới viết', all: 'Tất cả', books: 'Chuyện sách', notes: 'Ghi chép', search: 'Tìm trong nhật ký…', empty: 'Chưa có bài nào khớp. Thử một từ khác nhé.', back: 'Về nhật ký', read: 'Đọc bài', count: 'bài viết', dateLocale: 'vi-VN' };

const featuredPost = document.querySelector('#featured-post');
const postList = document.querySelector('#post-list');
const articleContent = document.querySelector('#article-content');
const articleSlug = new URLSearchParams(location.search).get('post');
const selectedPost = blogPosts.find(post => post.slug === articleSlug);
let activeTopic = 'all';

function postDate(post, text) {
  return new Intl.DateTimeFormat(text.dateLocale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${post.date}T00:00:00Z`));
}

// "## " mở đầu là tiêu đề nhỏ, "> " là trích dẫn; **đậm** và *nghiêng* dùng được trong mọi đoạn.
function proseBlock(paragraph) {
  const [, mark, body] = paragraph.match(/^(## |> )?([\s\S]*)$/);
  const element = document.createElement(mark === '## ' ? 'h2' : mark === '> ' ? 'blockquote' : 'p');
  const text = mark === '> ' ? body.replace(/\n> ?/g, '\n') : body;
  for (const part of text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/)) {
    const size = /^\*\*[^*\n]+\*\*$/.test(part) ? 2 : /^\*[^*\n]+\*$/.test(part) ? 1 : 0;
    if (!size) { element.append(part); continue; }
    const styled = document.createElement(size === 2 ? 'strong' : 'em');
    styled.textContent = part.slice(size, -size);
    element.append(styled);
  }
  return element;
}

function postLink(post, text, featured = false) {
  const link = document.createElement('a');
  link.href = `blog.html?post=${encodeURIComponent(post.slug)}`;
  link.className = featured ? `featured-link${post.image ? '' : ' no-image'}` : 'post-row';
  const content = post.content;
  if (featured && post.image) {
    const image = document.createElement('img');
    image.src = post.image;
    image.alt = post.imageAlt || '';
    link.append(image);
  }
  const body = document.createElement('div');
  body.className = featured ? 'featured-copy' : 'post-row-copy';
  const meta = document.createElement('p');
  meta.className = 'post-meta';
  meta.textContent = `${text[post.topic]}  /  ${postDate(post, text)}`;
  const title = document.createElement(featured ? 'h2' : 'h3');
  title.textContent = content.title;
  title.lang = post.language;
  const excerpt = document.createElement('p');
  excerpt.className = 'post-excerpt';
  excerpt.textContent = content.excerpt;
  excerpt.lang = post.language;
  const action = document.createElement('span');
  action.className = 'post-action';
  action.textContent = `${text.read} ↗`;
  body.append(meta, title, excerpt, action);
  link.append(body);
  return link;
}

function renderList() {
  const text = blogText;
  const query = document.querySelector('#post-search').value.trim().toLocaleLowerCase();
  const matches = blogPosts.filter(post => (activeTopic === 'all' || post.topic === activeTopic) &&
    `${post.content.title} ${post.content.excerpt}`.toLocaleLowerCase().includes(query));
  const listed = activeTopic === 'all' && !query ? matches.slice(1) : matches;
  postList.replaceChildren(...listed.map(post => postLink(post, text)));
  document.querySelector('#no-posts').hidden = matches.length > 0;
  document.querySelector('#post-count').textContent = `${matches.length} ${text.count}`;
}

function render() {
  const text = blogText;
  document.querySelector('#blog-kicker').textContent = text.kicker;
  document.querySelector('#blog-title').innerHTML = text.title;
  document.querySelector('#blog-intro').textContent = text.intro;
  document.querySelector('#index-kicker').textContent = text.indexKicker;
  document.querySelector('#index-title').textContent = text.indexTitle;
  document.querySelector('#post-search').placeholder = text.search;
  document.querySelector('#post-search').setAttribute('aria-label', text.search);
  document.querySelector('#no-posts').textContent = text.empty;
  document.querySelector('#back-label').textContent = text.back;
  document.querySelector('#back-end-label').textContent = text.back;
  document.querySelector('#topic-filters').replaceChildren(...['all', 'books', 'notes'].map(topic => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text[topic];
    button.dataset.topic = topic;
    button.setAttribute('aria-pressed', String(topic === activeTopic));
    return button;
  }));

  if (selectedPost) {
    document.querySelector('#blog-list').hidden = true;
    document.querySelector('#blog-article').hidden = false;
    const content = selectedPost.content;
    articleContent.lang = selectedPost.language;
    document.title = `${content.title} — Literati`;
    const header = document.createElement('header');
    header.className = 'article-head';
    const meta = document.createElement('p');
    meta.className = 'post-meta';
    meta.lang = 'vi';
    meta.textContent = `${text[selectedPost.topic]}  /  ${postDate(selectedPost, text)}`;
    const title = document.createElement('h1');
    title.textContent = content.title;
    const excerpt = document.createElement('p');
    excerpt.className = 'article-lede';
    excerpt.textContent = content.excerpt;
    header.append(meta, title, excerpt);
    const nodes = [header];
    if (selectedPost.image) {
      const figure = document.createElement('figure');
      const image = document.createElement('img');
      image.src = selectedPost.image;
      image.alt = selectedPost.imageAlt || '';
      figure.append(image);
      nodes.push(figure);
    }
    const prose = document.createElement('div');
    prose.className = 'article-prose';
    prose.replaceChildren(...content.paragraphs.map(proseBlock));
    nodes.push(prose);
    articleContent.replaceChildren(...nodes);
  } else {
    document.title = 'Nhật ký đọc — Literati';
    featuredPost.replaceChildren(...(blogPosts.length ? [postLink(blogPosts[0], text, true)] : []));
    renderList();
  }
  if (globalThis.lucide) globalThis.lucide.createIcons();
}

document.querySelector('#topic-filters').addEventListener('click', event => {
  const button = event.target.closest('button[data-topic]');
  if (!button) return;
  activeTopic = button.dataset.topic;
  document.querySelectorAll('#topic-filters button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  renderList();
});
document.querySelector('#post-search').addEventListener('input', renderList);
render();