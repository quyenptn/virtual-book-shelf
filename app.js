const state = { category: 'all', genre: 'all', country: 'all', query: '', savedOnly: false, saved: new Set(), currentBook: null, statuses: { ...defaultStatuses } };
try {
  const stored = JSON.parse(localStorage.getItem('mot-goc-sach-saved') || '[]');
  if (Array.isArray(stored)) state.saved = new Set(stored.filter(id => books.some(book => book.id === id)));
} catch {}
const grid = document.querySelector('#book-grid');
const searchInput = document.querySelector('#search-input');
const dialog = document.querySelector('#book-dialog');
const addBookDialog = document.querySelector('#add-book-dialog');
let toastTimer;

function icons() { if (globalThis.lucide) globalThis.lucide.createIcons(); }
function normalize(value) { return value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd'); }
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}
function coverMarkup(book) {
  const cover = book.cover || (book.isbn ? `https://covers.openlibrary.org/b/isbn/${book.isbn}-M.jpg?default=false` : '');
  const image = cover ? `<img src="${escapeHTML(cover)}" alt="${ui('Bìa sách')} ${escapeHTML(book.title)}" loading="lazy" />` : '';
  return `<div class="book-cover" style="--book-color:${book.color}"><div class="fallback-cover" lang="vi"><strong>${escapeHTML(book.title)}</strong><i></i><small>${escapeHTML(book.author)}</small></div>${image}</div>`;
}
function handleCoverErrors(container) {
  container.querySelectorAll('.book-cover img').forEach(image => {
    image.addEventListener('error', () => image.remove(), { once: true });
    if (image.complete && !image.naturalWidth) image.remove();
  });
}
function showToast(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = ui(message);
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
}
function toggleSave(id) {
  const wasSaved = state.saved.has(id);
  if (wasSaved) state.saved.delete(id); else state.saved.add(id);
  try { localStorage.setItem('mot-goc-sach-saved', JSON.stringify([...state.saved])); }
  catch { showToast('Đã cập nhật trong phiên này. Trình duyệt chưa cho phép lưu lâu dài.'); }
  renderCollection();
  if (dialog.open) updateDialogSave();
  showToast(wasSaved ? 'Đã bỏ sách khỏi góc riêng của bạn.' : 'Đã lưu vào góc sách của bạn.');
}
let mobileShelf = 'reading';
const flowerPrint = document.querySelector('#flower-print');
flowerPrint.addEventListener('click', () => {
  flowerPrint.classList.remove('flower-swaying');
  void flowerPrint.offsetWidth;
  flowerPrint.classList.add('flower-swaying');
});
flowerPrint.addEventListener('animationend', () => flowerPrint.classList.remove('flower-swaying'));
const shelfPages = {};
function renderRoom() {
  const container = document.querySelector('#room-shelves');
  document.querySelector('#mobile-shelf-tabs').innerHTML = Object.keys(readingStatuses).map(status => `<button type="button" data-mobile-shelf="${status}" aria-pressed="${status === mobileShelf}">${ui(status === 'wishlist' ? 'Muốn đọc' : readingStatuses[status].name)}</button>`).join('');
  document.querySelector('.cover-room').dataset.mobileShelf = mobileShelf;
  container.innerHTML = Object.entries(readingStatuses).map(([status, info], index) => {
    const shelfBooks = books.filter(book => state.statuses[book.id] === status);
    const paged = shelfBooks.length >= 9;
    const pageCount = Math.ceil(shelfBooks.length / 4);
    const pageIndex = Math.min(shelfPages[status] || 0, Math.max(0, pageCount - 1));
    shelfPages[status] = pageIndex;
    const previewBooks = paged ? shelfBooks.slice(pageIndex * 4, pageIndex * 4 + 4) : shelfBooks.slice(0, 6);
    const hasMore = shelfBooks.length > previewBooks.length;
    const dense = !paged && shelfBooks.length > 4;
    const columns = dense ? 3 : 2;
    const rowCount = 2;
    const rows = Array.from({ length: rowCount }, (_, rowIndex) => `<div class="shelf-row cover-row">${previewBooks.slice(rowIndex * columns, (rowIndex + 1) * columns).map(book => `<button class="shelf-book" data-book="${book.id}" title="${escapeHTML(book.title)} · ${escapeHTML(book.author)}" aria-label="${ui('Xem')} ${escapeHTML(book.title)}">${coverMarkup(book)}</button>`).join('')}</div>`).join('');
    const decor = dense || paged ? '' : '<div class="shelf-row decor-row" aria-hidden="true"><div class="stack"><span></span><span></span><span></span></div><div class="little-vase"><span></span></div></div>';
    const more = hasMore && !paged ? `<button class="shelf-more" data-filter="${status}">${ui('Xem thêm')} (${shelfBooks.length - previewBooks.length})<i data-lucide="arrow-right"></i></button>` : '';
    const previousLabel = uiLanguage === 'en' ? 'Previous group' : 'Nhóm trước';
    const nextLabel = uiLanguage === 'en' ? 'Next group' : 'Nhóm sau';
    const pager = paged ? `<div class="shelf-pager"><button data-shelf-page="-1" aria-label="${previousLabel}" title="${previousLabel}" ${pageIndex === 0 ? 'disabled' : ''}><i data-lucide="chevron-left"></i></button><span class="shelf-page-paper"><span aria-live="polite">${pageIndex + 1} / ${pageCount}</span><span class="shelf-page-dots" aria-hidden="true">${Array.from({ length: pageCount }, (_, dotIndex) => `<i class="${dotIndex === pageIndex ? 'current' : ''}"></i>`).join('')}</span></span><button data-shelf-page="1" aria-label="${nextLabel}" title="${nextLabel}" ${pageIndex === pageCount - 1 ? 'disabled' : ''}><i data-lucide="chevron-right"></i></button></div>` : '';
    const lights = `<div class="shelf-lights" aria-hidden="true"><span class="light-wire"></span>${[9, 18, 23, 25, 23, 18, 9].map((drop, bulbIndex) => `<span class="shelf-bulb" style="--bulb-left:${8 + bulbIndex * 14}%;--bulb-drop:${drop}px"></span>`).join('')}</div>`;
    return `<div class="bookcase bookcase-${info.color}${dense ? ' dense-shelf' : ''}${hasMore ? ' has-more' : ''}${paged ? ' paged-shelf' : ''}" style="--shelf-rows:${rowCount}" data-category="${status}"><div class="case-top"></div><div class="case-side"></div>${lights}<div class="case-content">${rows}${decor}${more}${pager}</div><button class="shelf-label" data-filter="${status}"><span class="shelf-number">0${index + 1}</span><span>${ui(info.name)}<small>${uiBookCount(shelfBooks.length)}</small></span><i data-lucide="arrow-up-right"></i></button><div class="case-feet"></div></div>`;
  }).join('');
  handleCoverErrors(container);
  icons();
}
function changeShelfPage(status, direction) {
  const count = books.filter(book => state.statuses[book.id] === status).length;
  if (count < 9) return;
  const next = Math.max(0, Math.min(Math.ceil(count / 4) - 1, (shelfPages[status] || 0) + direction));
  if (next === shelfPages[status]) return;
  shelfPages[status] = next;
  renderRoom();
}
let shelfTouch = null;
document.querySelector('#room-shelves').addEventListener('touchstart', event => {
  const shelf = event.target.closest('.paged-shelf');
  shelfTouch = shelf && event.touches.length === 1 ? { status: shelf.dataset.category, horizontal: event.touches[0].clientX, vertical: event.touches[0].clientY } : null;
}, { passive: true });
document.querySelector('#room-shelves').addEventListener('touchend', event => {
  if (!shelfTouch) return;
  const horizontal = event.changedTouches[0].clientX - shelfTouch.horizontal;
  const vertical = event.changedTouches[0].clientY - shelfTouch.vertical;
  if (Math.abs(horizontal) > 50 && Math.abs(horizontal) > Math.abs(vertical)) {
    if (event.cancelable) event.preventDefault();
    changeShelfPage(shelfTouch.status, horizontal < 0 ? 1 : -1);
  }
  shelfTouch = null;
}, { passive: false });
document.querySelector('#room-shelves').addEventListener('touchcancel', () => { shelfTouch = null; });
function renderCollection() {
  const query = normalize(state.query.trim());
  const filters = document.querySelector('#shelf-filters');
  const genreFilter = document.querySelector('#genre-filter');
  const countryFilter = document.querySelector('#country-filter');
  filters.setAttribute('aria-label', ui('Lọc theo kệ sách'));
  filters.innerHTML = [['all', { name: 'Tất cả' }], ...Object.entries(readingStatuses)].map(([status, info]) => {
    const count = status === 'all' ? books.length : books.filter(book => state.statuses[book.id] === status).length;
    return `<button class="shelf-filter" data-filter="${status}" aria-pressed="${!state.savedOnly && state.category === status}">${ui(info.name)}<span class="filter-count">${count}</span></button>`;
  }).join('');
  const countries = [...new Set(books.map(book => book.authorCountry).filter(Boolean))].sort((left, right) => ui(left).localeCompare(ui(right), uiLanguage));
  genreFilter.setAttribute('aria-label', ui('Lọc theo thể loại'));
  genreFilter.innerHTML = `<option value="all">${ui('Mọi thể loại')}</option><option value="fiction">${ui('Hư cấu')}</option><option value="nonfiction">${ui('Phi hư cấu')}</option>`;
  genreFilter.value = state.genre;
  countryFilter.setAttribute('aria-label', ui('Lọc theo quốc gia của tác giả'));
  countryFilter.innerHTML = `<option value="all">${ui('Mọi quốc gia')}</option>${countries.map(country => `<option value="${escapeHTML(country)}">${escapeHTML(ui(country))}</option>`).join('')}`;
  countryFilter.value = state.country;
  const visibleBooks = books.filter(book => (state.category === 'all' || state.statuses[book.id] === state.category) && (!state.savedOnly || state.saved.has(book.id)) && (state.genre === 'all' || book.kind === state.genre) && (state.country === 'all' || book.authorCountry === state.country) && normalize(`${book.title} ${book.author} ${book.tags.join(' ')} ${(book.genres || []).join(' ')} ${book.authorCountry}`).includes(query));
  document.querySelector('#saved-count').textContent = state.saved.size;
  document.querySelector('#result-count').textContent = uiBookCount(visibleBooks.length);
  document.querySelector('#collection-title').textContent = ui(state.savedOnly ? 'Góc sách của riêng bạn.' : state.category === 'all' ? 'Chọn một cuốn, mở một thế giới.' : readingStatuses[state.category].name);
  document.querySelector('#collection-eyebrow').textContent = ui(state.savedOnly ? 'NHỮNG CÂU CHUYỆN BẠN MUỐN GIỮ LẠI' : state.category === 'all' ? 'NHỮNG NGƯỜI BẠN TRÊN KỆ' : readingStatuses[state.category].subtitle).toLocaleUpperCase(uiLanguage);
  document.querySelector('#room-nav').classList.toggle('active', !state.savedOnly);
  document.querySelector('#saved-nav').classList.toggle('active', state.savedOnly);
  document.querySelector('#clear-search').hidden = !state.query;
  document.querySelectorAll('.category-tab').forEach(tab => {
    const selected = tab.dataset.filter === state.category;
    tab.classList.toggle('selected', selected);
    tab.setAttribute('aria-pressed', String(selected));
  });
  grid.innerHTML = visibleBooks.map(book => `<article class="book-card"><button class="book-open" data-book="${book.id}" aria-label="${ui('Xem chi tiết')} ${escapeHTML(book.title)}"><div class="cover-stage" style="--cover-bg:${categories[book.category].background}">${coverMarkup(book)}</div><p class="category-name">${ui(categories[book.category].name)}</p><h3 lang="vi">${escapeHTML(book.title)}</h3><p class="book-author">${escapeHTML(book.author)}</p></button><button class="icon-button save-book ${state.saved.has(book.id) ? 'saved' : ''}" data-save="${book.id}" aria-label="${ui(state.saved.has(book.id) ? 'Bỏ lưu' : 'Lưu')} ${escapeHTML(book.title)}" aria-pressed="${state.saved.has(book.id)}" title="${ui(state.saved.has(book.id) ? 'Bỏ lưu' : 'Lưu sách')}"><i data-lucide="bookmark"></i></button></article>`).join('');
  document.querySelector('#empty-state').hidden = visibleBooks.length > 0;
  const emptySaved = state.savedOnly && !state.query;
  document.querySelector('#empty-title').textContent = ui(emptySaved ? 'Góc sách đang chờ bạn.' : 'Chưa tìm thấy cuốn sách nào.');
  document.querySelector('#empty-copy').textContent = ui(emptySaved ? 'Những cuốn bạn lưu sẽ ở đây, chờ lần ghé thăm tiếp theo.' : 'Thử một tên sách hoặc tác giả khác nhé.');
  handleCoverErrors(grid);
  icons();
}
function selectCategory(category, scroll = true) {
  state.category = category;
  state.genre = 'all';
  state.country = 'all';
  state.savedOnly = false;
  state.query = '';
  searchInput.value = '';
  renderCollection();
  if (scroll) document.querySelector('#collection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function updateDialogSave() {
  const saved = state.saved.has(state.currentBook);
  const button = document.querySelector('#dialog-save');
  button.classList.toggle('saved', saved);
  button.setAttribute('aria-pressed', String(saved));
  button.innerHTML = `<i data-lucide="${saved ? 'bookmark-check' : 'bookmark'}"></i> ${ui(saved ? 'Đã lưu vào góc sách' : 'Lưu vào góc sách')}`;
  icons();
}
function openBook(id) {
  const book = books.find(item => item.id === id);
  if (!book) return;
  state.currentBook = id;
  const expandedSummary = expandedBookSummaries[book.id];
  const summaryLanguage = uiLanguage === 'en' && (expandedSummary?.en || book.summaryEn) ? 'en' : 'vi';
  const summary = summaryLanguage === 'en' ? expandedSummary?.en || book.summaryEn : expandedSummary?.vi || book.summary;
  const summaryText = (book.added ? escapeHTML(summary).replace(/\n+/g, '<br><br>') : summary) || ui('Chưa có tóm tắt cho cuốn sách này.');
  const yearMarkup = book.year ? `<span>${ui('Xuất bản lần đầu')}: ${escapeHTML(book.year)}</span>` : '';
  document.querySelector('#dialog-content').innerHTML = `<div class="dialog-top"><div class="dialog-cover" style="--cover-bg:${categories[book.category].background}">${coverMarkup(book)}</div><div class="dialog-info"><p class="category-name">${ui(categories[book.category].name)}</p><h2 id="dialog-title">${escapeHTML(book.title)}</h2><p class="book-author">${escapeHTML(book.author)}</p><div class="metadata">${yearMarkup}</div><button class="primary-button" id="dialog-save" data-save="${id}"></button></div></div><div class="dialog-section"><h3>${ui('Câu chuyện bên trong')}</h3><p lang="${summaryLanguage}">${summaryText}</p></div>`;
  if (book.yearLabel) document.querySelector('.metadata span').textContent = `${ui(book.yearLabel)}: ${ui(book.year)}`;
  if (book.genres?.length) document.querySelector('.metadata').insertAdjacentHTML('beforeend', `<span>${ui('Thể loại')}: ${book.genres.map(genre => escapeHTML(ui(genre))).join(' · ')}</span>`);
  if (book.movement) document.querySelector('.metadata').insertAdjacentHTML('beforeend', `<span>${ui('Trường phái')}: ${ui(book.movement)}</span>`);
  document.querySelector('.dialog-info').insertAdjacentHTML('beforeend', `<p class="shelf-status">${ui('Trên kệ')}: <strong>${ui(readingStatuses[state.statuses[id]].name)}</strong></p>`);
  handleCoverErrors(document.querySelector('#dialog-content'));
  updateDialogSave();
  if (!dialog.open) dialog.showModal();
  document.body.style.overflow = 'hidden';
}
document.addEventListener('click', event => {
  const pageButton = event.target.closest('[data-shelf-page]');
  if (pageButton) {
    const status = pageButton.closest('.bookcase').dataset.category;
    const direction = pageButton.dataset.shelfPage;
    changeShelfPage(status, Number(direction));
    const replacement = document.querySelector(`.bookcase[data-category="${status}"] [data-shelf-page="${direction}"]`);
    if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
    else document.querySelector(`.bookcase[data-category="${status}"] [data-shelf-page="${-Number(direction)}"]`)?.focus({ preventScroll: true });
    return;
  }
  const shelfTab = event.target.closest('button[data-mobile-shelf]');
  if (shelfTab) {
    mobileShelf = shelfTab.dataset.mobileShelf;
    document.querySelector('.cover-room').dataset.mobileShelf = mobileShelf;
    document.querySelectorAll('button[data-mobile-shelf]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mobileShelf === mobileShelf)));
    return;
  }
  const bookButton = event.target.closest('[data-book]');
  const saveButton = event.target.closest('[data-save]');
  const categoryButton = event.target.closest('[data-filter]');
  if (bookButton) openBook(bookButton.dataset.book);
  else if (saveButton) toggleSave(saveButton.dataset.save);
  else if (categoryButton) {
    if (categoryButton.classList.contains('shelf-filter')) {
      state.category = categoryButton.dataset.filter;
      state.savedOnly = false;
      renderCollection();
    } else selectCategory(categoryButton.dataset.filter);
  }
});
searchInput.addEventListener('input', () => { state.query = searchInput.value; renderCollection(); });
document.querySelector('#genre-filter').addEventListener('change', event => { state.genre = event.target.value; state.savedOnly = false; renderCollection(); });
document.querySelector('#country-filter').addEventListener('change', event => { state.country = event.target.value; state.savedOnly = false; renderCollection(); });
document.querySelector('#clear-search').addEventListener('click', () => { state.query = ''; searchInput.value = ''; renderCollection(); searchInput.focus(); });
document.querySelector('#search-toggle').addEventListener('click', () => { document.querySelector('#collection').scrollIntoView({ behavior: 'smooth' }); searchInput.focus({ preventScroll: true }); });
document.querySelector('#saved-nav').addEventListener('click', () => { state.savedOnly = true; state.category = 'all'; state.query = ''; searchInput.value = ''; renderCollection(); document.querySelector('#collection').scrollIntoView({ behavior: 'smooth' }); });
document.querySelector('#room-nav').addEventListener('click', () => { selectCategory('all', false); window.scrollTo({ top: 0, behavior: 'smooth' }); });
document.querySelector('#reset-filters').addEventListener('click', () => selectCategory('all', false));
document.querySelector('#daily-book').addEventListener('click', () => openBook('alchemist'));
document.querySelector('#close-dialog').addEventListener('click', () => dialog.close());
document.querySelector('#add-book-toggle').addEventListener('click', () => addBookDialog.showModal());
document.querySelector('#close-add-book').addEventListener('click', () => addBookDialog.close());
document.querySelector('#room-lamp').addEventListener('click', event => {
  event.currentTarget.closest('.reading-room').classList.toggle('lamp-on');
  updateRoomLabels();
});
document.querySelector('#room-window').addEventListener('click', event => {
  const windowButton = event.currentTarget;
  windowButton.closest('.reading-room').classList.toggle('window-open');
  updateRoomLabels();
});
document.querySelector('#room-cat').addEventListener('click', () => {
  const cat = document.querySelector('#room-cat');
  cat.classList.remove('sleeping');
  cat.classList.remove('petted');
  void cat.offsetWidth;
  cat.classList.add('petted');
  updateRoomLabels();
  playCatMeow();
  showToast('Miu thích được đọc sách cùng bạn.');
});
dialog.addEventListener('click', event => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close(); } });
dialog.addEventListener('close', () => { document.body.style.overflow = ''; state.currentBook = null; });

const chillTracks = [
  { title: 'Nắng trên trang sách', bpm: 64, chords: [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 53, 59]], melody: [72, 76, 79, 76, 74, 72, 71, 67, 69, 72, 76, 72, 71, 69, 67, null] },
  { title: 'Mưa bên cửa sổ', bpm: 58, chords: [[50, 57, 60, 65], [43, 50, 53, 57], [48, 55, 59, 64], [45, 52, 55, 60]], melody: [77, 76, 72, null, 74, 72, 69, 67, 76, 74, 71, null, 72, 71, 69, null] },
  { title: 'Chiều lặng cùng Miu', bpm: 68, chords: [[53, 60, 64, 69], [48, 55, 59, 64], [50, 57, 60, 65], [43, 50, 53, 59]], melody: [69, 72, 76, 79, 76, null, 72, 71, 74, 77, 76, 72, 71, 69, 67, null] },
];
const music = { context: null, gain: null, voices: new Set(), timer: null, track: -1, step: 0, nextTime: 0, playing: false, busy: false };
const catMeow = new Audio('./cat-meow.mp3');
catMeow.preload = 'auto';
catMeow.volume = 0.65;

async function playCatMeow() {
  try {
    catMeow.pause();
    catMeow.currentTime = 0;
    await catMeow.play();
  } catch (error) {
    if (error.name === 'AbortError') return;
    showToast('Chưa phát được tiếng Miu. Bạn thử bấm lại nhé.');
  }
}

function createMusicContext() {
  if (music.context) return;
  const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioContextClass) throw new Error('Audio not supported');
  music.context = new AudioContextClass();
  music.gain = music.context.createGain();
  music.gain.gain.value = Number(document.querySelector('#music-volume').value) / 100 * 0.5;
  const compressor = music.context.createDynamicsCompressor();
  compressor.threshold.value = -20;
  compressor.ratio.value = 4;
  music.gain.connect(compressor);
  compressor.connect(music.context.destination);
}

function playSoftNote(note, start, duration, strength, type = 'sine') {
  const oscillator = music.context.createOscillator();
  const envelope = music.context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = 440 * 2 ** ((note - 69) / 12);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(strength, start + 0.06);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(envelope);
  envelope.connect(music.gain);
  music.voices.add(oscillator);
  oscillator.onended = () => { music.voices.delete(oscillator); oscillator.disconnect(); envelope.disconnect(); };
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

function scheduleMusic() {
  if (!music.playing || music.context.state !== 'running') return;
  const track = chillTracks[music.track];
  const beat = 60 / track.bpm;
  if (music.nextTime < music.context.currentTime) music.nextTime = music.context.currentTime + 0.05;
  while (music.nextTime < music.context.currentTime + 0.4) {
    const chord = track.chords[Math.floor(music.step / 8) % track.chords.length];
    if (music.step % 8 === 0) chord.forEach((note, index) => playSoftNote(note, music.nextTime + index * 0.035, beat * 4.8, 0.055));
    if (music.step % 2 === 0) playSoftNote(chord[(music.step / 2) % chord.length] + 12, music.nextTime, beat * 1.7, 0.065, 'triangle');
    if (music.step % 2 === 1) {
      const melody = track.melody[Math.floor(music.step / 2) % track.melody.length];
      if (melody !== null) playSoftNote(melody, music.nextTime, beat * 2, 0.085);
    }
    music.nextTime += beat / 2;
    music.step = (music.step + 1) % 64;
  }
}

function stopMusicVoices() {
  clearInterval(music.timer);
  music.timer = null;
  for (const voice of music.voices) voice.stop();
}

function updateMusicUI() {
  const title = music.track >= 0 ? ui(chillTracks[music.track].title) : '';
  const speaker = document.querySelector('#room-speaker');
  speaker.classList.toggle('playing', music.playing);
  speaker.setAttribute('aria-pressed', String(music.playing));
  speaker.setAttribute('aria-label', music.playing ? `${ui('Tạm dừng')} ${title}` : ui('Phát nhạc đọc sách'));
  speaker.title = ui(music.playing ? 'Tạm dừng nhạc' : 'Phát nhạc đọc sách');
  speaker.querySelector('.speaker-control').innerHTML = `<i data-lucide="${music.playing ? 'pause' : 'play'}"></i>`;
  document.querySelector('#music-title').textContent = title;
  document.querySelector('#music-state').textContent = ui(music.playing ? 'ĐANG PHÁT' : 'ĐÃ TẠM DỪNG');
  const toggle = document.querySelector('#music-toggle');
  toggle.innerHTML = `<i data-lucide="${music.playing ? 'pause' : 'play'}"></i>`;
  toggle.setAttribute('aria-label', ui(music.playing ? 'Tạm dừng nhạc' : 'Tiếp tục phát nhạc'));
  toggle.title = ui(music.playing ? 'Tạm dừng nhạc' : 'Tiếp tục phát nhạc');
  document.querySelector('#music-player').hidden = music.track < 0;
  icons();
}

async function startMusic(random = false) {
  if (music.busy) return;
  music.busy = true;
  try {
    createMusicContext();
    await music.context.resume();
    if (music.context.state !== 'running') throw new Error('Audio could not start');
    stopMusicVoices();
    if (random || music.track < 0) {
      const choices = chillTracks.map((track, index) => index).filter(index => index !== music.track);
      music.track = choices[Math.floor(Math.random() * choices.length)];
      music.step = 0;
    }
    music.nextTime = music.context.currentTime + 0.08;
    music.playing = true;
    scheduleMusic();
    music.timer = setInterval(scheduleMusic, 120);
    updateMusicUI();
  } catch {
    music.playing = false;
    stopMusicVoices();
    updateMusicUI();
    showToast('Chưa bật được âm thanh. Bạn thử bấm loa lại nhé.');
  } finally { music.busy = false; }
}

function toggleMusic() {
  if (music.busy) return;
  if (!music.playing) { startMusic(); return; }
  music.playing = false;
  stopMusicVoices();
  updateMusicUI();
}
document.querySelector('#room-speaker').addEventListener('click', toggleMusic);
document.querySelector('#music-toggle').addEventListener('click', toggleMusic);
document.querySelector('#music-next').addEventListener('click', () => startMusic(true));
document.querySelector('#music-volume').addEventListener('input', event => {
  if (music.gain) music.gain.gain.setTargetAtTime(Number(event.target.value) / 100 * 0.5, music.context.currentTime, 0.05);
});

function updateRoomLabels() {
  const windowButton = document.querySelector('#room-window');
  const isOpen = windowButton.closest('.reading-room').classList.contains('window-open');
  windowButton.setAttribute('aria-pressed', String(isOpen));
  const windowLabel = ui(isOpen ? 'Đóng cửa sổ' : 'Mở cửa sổ đón nắng');
  windowButton.setAttribute('aria-label', windowLabel);
  windowButton.title = windowLabel;
  const lamp = document.querySelector('#room-lamp');
  const lampOn = lamp.closest('.reading-room').classList.contains('lamp-on');
  const lampLabel = ui(lampOn ? 'Tắt đèn đứng' : 'Bật đèn đứng');
  lamp.setAttribute('aria-pressed', String(lampOn));
  lamp.setAttribute('aria-label', lampLabel);
  lamp.title = lampLabel;
  const cat = document.querySelector('#room-cat');
  const sleeping = cat.classList.contains('sleeping');
  cat.setAttribute('aria-label', ui(sleeping ? 'Miu đang nằm ngủ, bấm để vuốt ve' : 'Miu đang cười, bấm để vuốt ve thêm'));
  cat.title = ui(sleeping ? 'Miu đang ngủ · Bấm để vuốt ve' : 'Miu vui quá · Meow meow!');
}

function refreshLanguage() {
  renderRoom();
  renderCollection();
  updateRoomLabels();
  updateMusicUI();
  if (dialog.open && state.currentBook) openBook(state.currentBook);
}
document.addEventListener('languagechange', refreshLanguage);
refreshLanguage();
const linkedBook = new URLSearchParams(location.search).get('book');
if (linkedBook) openBook(linkedBook);

// Trên máy của chủ thư viện: cho chuyển kệ ngay trong căn phòng. Khách xem web không nạp phần này.
if (location.hostname === 'localhost') {
  const owner = document.createElement('script');
  owner.src = 'quanly/owner.js';
  document.head.append(owner);
}
