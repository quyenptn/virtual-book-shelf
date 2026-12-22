const view = document.querySelector('#view');
let hashes = {};
let dirty = false;
let toastTimer;
let uploads = 0;

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const plain = value => String(value ?? '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const asset = path => (/^https?:/.test(path) ? path : `../${path}`);
const today = () => { const now = new Date(); return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
function uniqueId(text, taken) {
  const base = plain(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'muc';
  let id = base;
  for (let n = 2; taken.includes(id); n += 1) id = `${base}-${n}`;
  return id;
}
function toast(message, error = false) {
  const box = document.querySelector('#toast');
  box.textContent = message;
  box.className = `visible${error ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = ''; }, error ? 9000 : 3000);
}
async function request(path, options) {
  let response;
  try { response = await fetch(path, options); }
  catch { throw new Error('Trang quản lý đã tắt. Mở lại file "Quan ly Literati" rồi thử lại, đừng đóng trang này.'); }
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Lỗi ${response.status}`);
  return response;
}
async function refreshPending() {
  const state = await (await request('/api/state')).json();
  const waiting = state.pending.length + state.unpushed;
  document.querySelector('#pending').textContent = waiting ? 'Có thay đổi chưa đăng' : 'Không có thay đổi mới';
  document.querySelector('#publish').disabled = !waiting;
  return state;
}
// Ghi trước, chỉ đổi dữ liệu trên màn hình khi đã ghi xong.
async function save(file, data) {
  const response = await request('/api/save', { method: 'POST', body: JSON.stringify({ file, data, base: hashes[file] }) });
  hashes[file] = (await response.json()).hash;
  refreshPending().catch(() => {});
}
const replaceAll = (list, next) => list.splice(0, list.length, ...next);

/* ---------- Ảnh ---------- */
async function decode(blob) {
  const url = URL.createObjectURL(blob);
  try { const image = new Image(); image.src = url; await image.decode(); return image; }
  finally { URL.revokeObjectURL(url); }
}
async function uploadImage(file, name) {
  let image;
  try { image = await decode(file); }
  catch { image = await decode(await (await request('/api/convert', { method: 'POST', body: file })).blob()); }
  // Vẽ lại để thu nhỏ và bỏ thông tin vị trí GPS trong ảnh.
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  if (!jpeg) throw new Error('Không xử lý được ảnh này.');
  const response = await request('/api/image', { method: 'POST', body: jpeg, headers: { 'X-Name': plain(name).replace(/[^a-z0-9]+/g, '-') } });
  return (await response.json()).path;
}
// Khung thêm ảnh: bấm chọn, kéo thả hoặc dán. Trả về mảng đường dẫn đang dùng.
function photoField(holder, initial, { multiple, name }) {
  const photos = [...initial];
  holder.innerHTML = `<div class="photos"></div><div class="drop"><button type="button">Chọn ảnh</button><input type="file" accept="image/*,.heic,.heif" ${multiple ? 'multiple' : ''} hidden /><div>hoặc kéo thả, dán ảnh vào đây</div></div>`;
  const list = holder.querySelector('.photos');
  const drop = holder.querySelector('.drop');
  const input = holder.querySelector('input');
  const draw = () => { list.innerHTML = photos.map((path, index) => `<figure><img src="${esc(asset(path))}" alt="Ảnh ${index + 1}" /><button type="button" data-remove="${index}">Bỏ ảnh</button>${index ? `<button type="button" data-first="${index}">Đưa lên đầu</button>` : ''}</figure>`).join(''); };
  async function add(files) {
    const images = [...files].filter(file => file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name));
    if (!images.length) return;
    uploads += 1;
    dirty = true;
    drop.querySelector('div').textContent = 'Đang thêm ảnh…';
    try {
      for (const file of multiple ? images : images.slice(0, 1)) {
        const path = await uploadImage(file, name() || 'anh');
        if (!multiple) photos.length = 0;
        if (!photos.includes(path)) photos.push(path);
        draw();
      }
    } catch (error) { toast(error.message, true); }
    uploads -= 1;
    drop.querySelector('div').textContent = 'hoặc kéo thả, dán ảnh vào đây';
  }
  drop.querySelector('button').addEventListener('click', () => input.click());
  input.addEventListener('change', async () => { await add(input.files); input.value = ''; });
  drop.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', event => { event.preventDefault(); drop.classList.remove('over'); add(event.dataTransfer.files); });
  holder.closest('form').addEventListener('paste', event => { if (event.clipboardData.files.length) { event.preventDefault(); add(event.clipboardData.files); } });
  list.addEventListener('click', event => {
    const { remove, first } = event.target.dataset;
    if (remove !== undefined) photos.splice(Number(remove), 1);
    else if (first !== undefined) photos.unshift(...photos.splice(Number(first), 1));
    else return;
    dirty = true;
    draw();
  });
  draw();
  return photos;
}

/* ---------- Dùng chung cho các form ---------- */
const field = (label, control, hint = '') => `<label class="field"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ''}</label>`;
const input = (name, value = '', extra = '') => `<input name="${name}" value="${esc(value)}" ${extra} />`;
const select = (name, options, value) => `<select name="${name}">${options.map(([key, label]) => `<option value="${esc(key)}" ${key === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
const formButtons = (existing, label) => `<div class="actions"><button class="primary" type="submit">Lưu</button><button type="button" data-cancel>Hủy</button>${existing ? `<button type="button" class="danger" data-delete>Xóa ${label}</button>` : ''}</div>`;
function setupForm(form, back, submit, remove) {
  dirty = false;
  form.addEventListener('input', () => { dirty = true; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (uploads) return toast('Ảnh đang được thêm, chờ một chút nhé.');
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try {
      const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));
      await submit(values);
      dirty = false;
      toast('Đã lưu trên máy. Bấm "Đăng lên web" khi muốn công khai.');
      location.hash = back;
    } catch (error) { toast(error.message, true); }
    button.disabled = false;
  });
  form.querySelector('[data-cancel]').addEventListener('click', () => { location.hash = back; });
  form.querySelector('[data-delete]')?.addEventListener('click', async () => {
    if (!confirm('Xóa hẳn mục này?')) return;
    try { await remove(); dirty = false; toast('Đã xóa.'); location.hash = back; }
    catch (error) { toast(error.message, true); }
  });
}
const bookList = () => `<datalist id="book-titles">${books.map(book => `<option value="${esc(book.title)}">${esc(book.author)}</option>`).join('')}</datalist>`;
const bookTitle = value => books.find(book => book.id === value)?.title ?? value ?? '';
const bookValue = text => books.find(book => plain(book.title) === plain(text.trim()))?.id ?? text.trim();

/* ---------- Sách ---------- */
let bookQuery = '';
let bookShelf = 'all';
const statusOf = book => library.statuses[book.id] || defaultStatuses[book.id];
const coverOf = book => (book.cover ? asset(book.cover) : book.isbn ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(book.isbn)}-M.jpg` : '');
function showBooks() {
  view.innerHTML = `<div class="head"><h1>Sách</h1><button class="primary" data-go="#sach/moi">Thêm sách</button></div><div class="tools"><input id="book-search" type="search" placeholder="Tìm tên sách hoặc tác giả" aria-label="Tìm sách" value="${esc(bookQuery)}" />${select('shelf', [['all', 'Mọi kệ'], ...Object.entries(readingStatuses).map(([key, info]) => [key, info.name])], bookShelf)}</div><div id="rows"></div>`;
  const rows = view.querySelector('#rows');
  const draw = () => {
    const found = books.filter(book => (bookShelf === 'all' || statusOf(book) === bookShelf) && plain(`${book.title} ${book.author}`).includes(plain(bookQuery.trim())));
    rows.innerHTML = found.map(book => `<div class="row"><img class="thumb" src="${esc(coverOf(book))}" alt="" loading="lazy" /><div><h3>${esc(book.title)}</h3><p>${esc(book.author)}</p></div><div class="row-actions">${book.added ? `<button data-go="#sach/${esc(book.id)}">Sửa</button>` : ''}<div class="shelves" role="group" aria-label="Kệ của ${esc(book.title)}">${Object.entries(readingStatuses).map(([key, info]) => `<button data-status="${key}" data-id="${esc(book.id)}" aria-pressed="${statusOf(book) === key}">${key === 'wishlist' ? 'Sẽ đọc' : info.name}</button>`).join('')}</div></div></div>`).join('') || '<p class="hint">Không thấy cuốn nào.</p>';
  };
  view.querySelector('#book-search').addEventListener('input', event => { bookQuery = event.target.value; draw(); });
  view.querySelector('[name=shelf]').addEventListener('change', event => { bookShelf = event.target.value; draw(); });
  rows.addEventListener('click', async event => {
    const { status, id } = event.target.dataset;
    if (!status) return;
    const group = event.target.closest('.shelves');
    if (group.dataset.busy) return;
    group.dataset.busy = '1';
    try {
      const statuses = { ...library.statuses, [id]: status };
      await save('library', { ...library, statuses });
      library.statuses = statuses;
      group.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.status === status)));
      toast(`Đã chuyển "${bookTitle(id)}" sang ${readingStatuses[status].name.toLocaleLowerCase('vi')}.`);
    } catch (error) { toast(error.message, true); }
    delete group.dataset.busy;
  });
  draw();
}
function rebuildBooks(added) {
  library.books = added;
  replaceAll(books, [...added.map(book => ({ ...book, added: true })), ...books.filter(book => !book.added)]);
}
function editBook(id) {
  const book = library.books.find(item => item.id === id);
  if (id !== 'moi' && !book) return showBooks();
  const current = book || {};
  const countries = [...new Set(books.map(item => item.authorCountry).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  view.innerHTML = `<a class="back" href="#sach">Về danh sách</a><div class="head"><h1>${book ? 'Sửa sách' : 'Thêm sách'}</h1></div><form>
    ${field('Tên sách', input('title', current.title, 'required'))}
    <div class="pair">${field('Tác giả', input('author', current.author, 'required'))}${field('Kệ', select('status', Object.entries(readingStatuses).map(([key, info]) => [key, info.name]), book ? statusOf(book) : 'finished'))}</div>
    <div class="field"><span>Bìa sách</span><div id="cover"></div></div>
    ${field('ISBN', input('isbn', current.isbn, 'inputmode="numeric"'), 'Không có ảnh bìa thì điền ISBN, web sẽ thử lấy bìa từ Open Library.')}
    ${field('Tóm tắt hoặc cảm nhận', `<textarea name="summary" rows="7">${esc(current.summary)}</textarea>`)}
    <details ${book ? 'open' : ''}><summary>Thông tin thêm</summary><div>
      <div class="pair">${field('Thể loại', select('kind', [['fiction', 'Hư cấu'], ['nonfiction', 'Phi hư cấu']], current.kind))}${field('Nhóm', select('category', Object.entries(categories).map(([key, info]) => [key, info.name]), current.category))}</div>
      <div class="pair">${field('Quốc gia của tác giả', input('authorCountry', current.authorCountry, 'list="countries"'))}${field('Năm xuất bản lần đầu', input('year', current.year))}</div>
      ${field('Tóm tắt tiếng Anh', `<textarea name="summaryEn" rows="4">${esc(current.summaryEn)}</textarea>`, 'Có thể bỏ trống.')}
    </div></details><datalist id="countries">${countries.map(country => `<option value="${esc(country)}"></option>`).join('')}</datalist>
    ${formButtons(book, 'sách')}</form>`;
  const form = view.querySelector('form');
  const cover = photoField(form.querySelector('#cover'), current.cover ? [current.cover] : [], { multiple: false, name: () => form.elements.title.value });
  setupForm(form, '#sach', async ({ status, ...values }) => {
    const next = { ...current, ...values, isbn: values.isbn.replace(/[^\dXx]/g, ''), cover: cover[0] || '', id: book?.id || uniqueId(values.title, books.map(item => item.id)) };
    for (const key of Object.keys(next)) if (next[key] === '') delete next[key];
    const added = book ? library.books.map(item => (item.id === book.id ? next : item)) : [next, ...library.books];
    const statuses = { ...library.statuses, [next.id]: status };
    await save('library', { statuses, books: added });
    library.statuses = statuses;
    rebuildBooks(added);
  }, async () => {
    const statuses = { ...library.statuses };
    delete statuses[book.id];
    const added = library.books.filter(item => item.id !== book.id);
    await save('library', { statuses, books: added });
    library.statuses = statuses;
    rebuildBooks(added);
  });
}

/* ---------- Blog ---------- */
function showPosts() {
  view.innerHTML = `<div class="head"><h1>Blog</h1><button class="primary" data-go="#blog/moi">Viết bài mới</button></div>${blogPosts.map(post => `<div class="row"><img class="thumb" src="${esc(post.image ? asset(post.image) : '')}" alt="" /><div><h3>${esc(post.content.title)}</h3><p>${esc(post.date.split('-').reverse().join('/'))}</p></div><div class="row-actions"><button data-open="../blog.html?post=${encodeURIComponent(post.slug)}">Xem thử</button><button data-go="#blog/${esc(post.slug)}">Sửa</button></div></div>`).join('') || '<p class="hint">Chưa có bài nào.</p>'}`;
}
function editPost(slug) {
  const post = blogPosts.find(item => item.slug === slug);
  if (slug !== 'moi' && !post) return showPosts();
  const content = post?.content || {};
  view.innerHTML = `<a class="back" href="#blog">Về danh sách</a><div class="head"><h1>${post ? 'Sửa bài' : 'Viết bài mới'}</h1></div><form>
    ${field('Tiêu đề', input('title', content.title, 'required'))}
    ${field('Giới thiệu ngắn', `<textarea name="excerpt" rows="2">${esc(content.excerpt)}</textarea>`, 'Hiện dưới tiêu đề ở trang danh sách. Bỏ trống thì lấy câu đầu của bài.')}
    <div class="field"><label for="body"><b>Nội dung</b></label><div class="format"><button type="button" data-format="**">Đậm</button><button type="button" data-format="*">Nghiêng</button><button type="button" data-line="## ">Tiêu đề nhỏ</button><button type="button" data-line="> ">Trích dẫn</button></div><textarea id="body" name="body" rows="18" required>${esc((content.paragraphs || []).join('\n\n'))}</textarea><small>Để một dòng trống giữa hai đoạn.</small></div>
    <div class="field"><span>Ảnh</span><div id="photo"></div></div>
    ${field('Mô tả ảnh', input('imageAlt', post?.imageAlt), 'Dành cho người dùng trình đọc màn hình.')}
    <div class="pair">${field('Mục', select('topic', [['books', 'Chuyện sách'], ['notes', 'Ghi chép']], post?.topic))}${field('Ngày', input('date', post?.date || today(), 'type="date" required'))}</div>
    ${field('Ngôn ngữ của bài', select('language', [['vi', 'Tiếng Việt'], ['en', 'Tiếng Anh']], post?.language))}
    ${formButtons(post, 'bài')}</form>`;
  const form = view.querySelector('form');
  const photo = photoField(form.querySelector('#photo'), post?.image ? [post.image] : [], { multiple: false, name: () => form.elements.title.value });
  const body = form.elements.body;
  form.querySelector('.format').addEventListener('click', event => {
    const { format, line } = event.target.dataset;
    if (!format && !line) return;
    const { selectionStart: start, selectionEnd: end, value } = body;
    body.focus();
    if (format) {
      body.setRangeText(`${format}${value.slice(start, end)}${format}`, start, end, 'end');
      if (start === end) body.setSelectionRange(start + format.length, start + format.length);
    } else {
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      body.setRangeText(line, lineStart, lineStart, 'end');
    }
    dirty = true;
  });
  setupForm(form, '#blog', async values => {
    const paragraphs = values.body.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(text => text.trim()).filter(Boolean);
    const first = (paragraphs.find(text => !/^(## |> )/.test(text)) || paragraphs[0]).replace(/\*+/g, '');
    const excerpt = values.excerpt || (first.match(/^[\s\S]{20,180}?[.!?…](?=\s|$)/)?.[0] ?? (first.length > 160 ? `${first.slice(0, 160).replace(/\s+\S*$/, '')}…` : first));
    const next = { slug: post?.slug || uniqueId(values.title, blogPosts.map(item => item.slug)), date: values.date, topic: values.topic, language: values.language, content: { title: values.title, excerpt, paragraphs } };
    if (photo[0]) Object.assign(next, { image: photo[0], imageAlt: values.imageAlt });
    const posts = (post ? blogPosts.map(item => (item === post ? next : item)) : [next, ...blogPosts]).sort((a, b) => b.date.localeCompare(a.date));
    await save('posts', posts);
    replaceAll(blogPosts, posts);
  }, async () => {
    const posts = blogPosts.filter(item => item !== post);
    await save('posts', posts);
    replaceAll(blogPosts, posts);
  });
}

/* ---------- Cây ---------- */
function showPlants() {
  view.innerHTML = `<div class="head"><h1>Cây</h1><button class="primary" data-go="#cay/moi">Thêm cây</button></div>${plants.map(plant => `<div class="row"><img class="thumb" src="${esc(plant.photos[0] ? asset(plant.photos[0]) : '')}" alt="" /><div><h3>${esc(plant.name)}</h3><p>${plant.photos.length ? `${plant.photos.length} ảnh` : 'Chưa có ảnh'}, ${plant.quotes.length ? `${plant.quotes.length} trích dẫn` : 'chưa có trích dẫn'}</p></div><div class="row-actions"><button data-open="../garden.html?plant=${encodeURIComponent(plant.id)}">Xem thử</button><button data-go="#cay/${esc(plant.id)}">Sửa</button></div></div>`).join('') || '<p class="hint">Chưa có cây nào.</p>'}`;
}
function editPlant(id) {
  const plant = plants.find(item => item.id === id);
  if (id !== 'moi' && !plant) return showPlants();
  const current = plant || { photos: [], quotes: [] };
  view.innerHTML = `<a class="back" href="#cay">Về danh sách</a><div class="head"><h1>${plant ? 'Sửa cây' : 'Thêm cây'}</h1></div><form>
    ${field('Tên cây', input('name', current.name, 'required'))}
    <div class="field"><span>Ảnh</span><div id="photos"></div><small>Ảnh đầu tiên là ảnh đại diện.</small></div>
    <fieldset><legend>Trích dẫn</legend><div id="quotes"></div><div><button type="button" id="add-quote">Thêm trích dẫn</button></div></fieldset>
    ${field('Gặp trong sách', input('book', bookTitle(current.book), 'list="book-titles"'), 'Chọn từ kệ, hoặc gõ tên sách bất kỳ. Sách ở phần trích dẫn sẽ tự được tính.')}
    ${field('Ghi chú', `<textarea name="note" rows="4">${esc(current.note)}</textarea>`)}
    <details><summary>Bản tiếng Anh</summary><div>${field('Tên tiếng Anh', input('nameEn', current.nameEn))}${field('Ghi chú tiếng Anh', `<textarea name="noteEn" rows="3">${esc(current.noteEn)}</textarea>`)}</div></details>
    ${bookList()}${formButtons(plant, 'cây')}</form>`;
  const form = view.querySelector('form');
  const photos = photoField(form.querySelector('#photos'), current.photos, { multiple: true, name: () => form.elements.name.value });
  const quotes = form.querySelector('#quotes');
  const addQuote = (quote = {}) => {
    quotes.insertAdjacentHTML('beforeend', `<div class="quote"><textarea rows="3" data-part="text" aria-label="Câu trích" placeholder="Chép câu văn vào đây, không cần dấu ngoặc kép">${esc(quote.text)}</textarea><div class="quote-source"><input data-part="book" list="book-titles" aria-label="Trích từ sách" placeholder="Tên sách" value="${esc(bookTitle(quote.book))}" /><input data-part="page" aria-label="Trang" placeholder="Trang" value="${esc(quote.page)}" /><button type="button" data-drop-quote>Bỏ</button></div><label class="scene"><input type="checkbox" data-part="scene" ${quote.scene ? 'checked' : ''} /> Đây là lời mô tả cảnh, không phải câu nguyên văn</label></div>`);
  };
  (current.quotes.length ? current.quotes : [{}]).forEach(addQuote);
  form.querySelector('#add-quote').addEventListener('click', () => { addQuote(); quotes.lastElementChild.querySelector('textarea').focus(); });
  quotes.addEventListener('click', event => { if ('dropQuote' in event.target.dataset) { event.target.closest('.quote').remove(); dirty = true; } });
  setupForm(form, '#cay', async values => {
    const collected = [...quotes.children].map(item => {
      const part = name => item.querySelector(`[data-part=${name}]`).value.trim();
      return { text: part('text').replace(/^["“”]+|["“”]+$/g, ''), book: bookValue(part('book')), page: part('page'), ...(item.querySelector('[data-part=scene]').checked && { scene: true }) };
    });
    if (collected.some(quote => !quote.text && (quote.book || quote.page))) throw new Error('Có trích dẫn điền sách hoặc trang nhưng chưa có câu trích.');
    const next = { id: plant?.id || uniqueId(values.name, plants.map(item => item.id)), name: values.name, nameEn: values.nameEn, book: bookValue(values.book), note: values.note, noteEn: values.noteEn, photos: [...photos], quotes: collected.filter(quote => quote.text) };
    const list = plant ? plants.map(item => (item === plant ? next : item)) : [next, ...plants];
    await save('plants', list);
    replaceAll(plants, list);
  }, async () => {
    const list = plants.filter(item => item !== plant);
    await save('plants', list);
    replaceAll(plants, list);
  });
}

/* ---------- Điều hướng, đăng web ---------- */
let shownHash = null;
function route() {
  const hash = location.hash || '#sach';
  if (hash === shownHash) return;
  if (dirty && !confirm('Bạn chưa lưu. Bỏ những gì vừa nhập?')) { history.replaceState(null, '', shownHash); return; }
  dirty = false;
  shownHash = hash;
  const [section, id] = decodeURIComponent(hash.slice(1)).split('/');
  document.querySelectorAll('nav a').forEach(link => { if (link.hash === `#${section}`) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); });
  const [list, edit] = { blog: [showPosts, editPost], cay: [showPlants, editPlant] }[section] || [showBooks, editBook];
  if (id) edit(id); else list();
  window.scrollTo(0, 0);
}
view.addEventListener('click', event => {
  const { go, open: target } = event.target.dataset;
  if (go) location.hash = go;
  if (target) window.open(target, '_blank');
});
view.addEventListener('error', event => { if (event.target.matches?.('.thumb')) event.target.removeAttribute('src'); }, true);
window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });

const publishDialog = document.querySelector('#publish-dialog');
document.querySelector('#publish').addEventListener('click', async () => {
  if (dirty) return toast('Lưu mục đang sửa trước đã nhé.', true);
  try {
    const state = await refreshPending();
    document.querySelector('#publish-files').innerHTML = state.pending.map(path => `<li>${esc({ 'data/library.js': 'Sách và trạng thái đọc', 'posts.js': 'Bài blog', 'data/plants.js': 'Danh sách cây' }[path] || path)}</li>`).join('') || '<li>Thay đổi đã lưu từ lần trước nhưng chưa gửi được</li>';
    publishDialog.showModal();
  } catch (error) { toast(error.message, true); }
});
document.querySelector('#publish-cancel').addEventListener('click', () => publishDialog.close());
document.querySelector('#publish-confirm').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = 'Đang đăng…';
  try { toast((await (await request('/api/publish', { method: 'POST' })).json()).message); }
  catch (error) { toast(error.message, true); }
  publishDialog.close();
  button.disabled = false;
  button.textContent = 'Đăng lên web';
  refreshPending().catch(() => {});
});

const loadScript = src => new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = src;
  script.onload = resolve;
  script.onerror = () => reject(new Error(`Không đọc được ${src}`));
  document.head.append(script);
});
(async () => {
  try {
    hashes = (await refreshPending()).hashes;
    for (const src of ['../data/library.js', '../books-data.js', '../posts.js', '../data/plants.js']) await loadScript(src);
    const publishing = location.hash === '#dang';
    if (publishing) history.replaceState(null, '', '#sach');
    route();
    if (publishing) document.querySelector('#publish').click();
  } catch {
    view.innerHTML = '<h1>Chưa mở được trang quản lý</h1><p>Trang này chỉ chạy trên máy của chủ thư viện. Bấm đúp vào file <b>Quan ly Literati.command</b> trong thư mục web để mở.</p>';
  }
})();
