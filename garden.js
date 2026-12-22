const plantGrid = document.querySelector('#plant-grid');
const bookFilter = document.querySelector('#garden-book');
const plantDialog = document.querySelector('#plant-dialog');
let openPlant = null;

function safe(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
}
const inLanguage = (vi, en) => (uiLanguage === 'en' && en ? en : vi);

// "book" là mã sách trong thư viện, hoặc tên sách tự gõ nếu sách chưa có trên kệ.
const bookOf = value => books.find(book => book.id === value);
const bookTitle = value => bookOf(value)?.title ?? value;
const plantBooks = plant => [...new Set([plant.book, ...plant.quotes.map(quote => quote.book)].filter(Boolean))];
function bookLink(value, withAuthor = false) {
  const book = bookOf(value);
  return book ? `<a href="index.html?book=${encodeURIComponent(book.id)}">${safe(book.title)}</a>${withAuthor === true ? ` — ${safe(book.author)}` : ''}` : safe(value);
}

function cardText(plant) {
  const [quote] = plant.quotes;
  if (!quote) return inLanguage(plant.note, plant.noteEn);
  return quote.scene ? quote.text : `“${quote.text}”`;
}

function renderGarden() {
  const chosen = bookFilter.value || 'all';
  const available = [...new Set(plants.flatMap(plantBooks))].sort((a, b) => bookTitle(a).localeCompare(bookTitle(b), uiLanguage));
  bookFilter.innerHTML = `<option value="all">${inLanguage('Mọi cuốn sách', 'All books')}</option>${available.map(value => `<option value="${safe(value)}">${safe(bookTitle(value))}</option>`).join('')}`;
  bookFilter.value = chosen;
  const visible = plants.filter(plant => chosen === 'all' || plantBooks(plant).includes(chosen));
  plantGrid.innerHTML = visible.map(plant => {
    const name = safe(inLanguage(plant.name, plant.nameEn));
    const picture = plant.photos.length
      ? `<img src="${safe(plant.photos[0])}" alt="${name}" loading="lazy" />`
      : `<span class="plant-blank"><i data-lucide="sprout"></i><em>${safe(cardText(plant))}</em></span>`;
    return `<button class="plant-card" data-plant="${safe(plant.id)}" aria-haspopup="dialog">${picture}<strong>${name}</strong><span>${plantBooks(plant).map(value => safe(bookTitle(value))).join(', ')}</span></button>`;
  }).join('');
  document.querySelector('#garden-empty').hidden = visible.length > 0;
  globalThis.lucide?.createIcons();
}

function showPlant(id) {
  const plant = plants.find(item => item.id === id);
  if (!plant) return;
  openPlant = id;
  const name = safe(inLanguage(plant.name, plant.nameEn));
  const photos = plant.photos.map((photo, index) => `<img src="${safe(photo)}" alt="${name}${plant.photos.length > 1 ? ` ${index + 1}` : ''}" />`).join('');
  const quotes = plant.quotes.map(quote => {
    // Chỉ thêm chữ "trang" khi ô trang là số; "Chapter 7 (~tr. 73)" thì giữ nguyên.
    const page = quote.page ? `, ${/^[\d\s,–-]+$/.test(quote.page) ? `${inLanguage('trang', 'p.')} ` : ''}${safe(quote.page)}` : '';
    return `<figure><blockquote${quote.scene ? ' class="scene"' : ''}>${safe(quote.text)}</blockquote>${quote.book || page ? `<figcaption>${quote.book ? bookLink(quote.book, true) : ''}${quote.book ? page : page.slice(2)}</figcaption>` : ''}</figure>`;
  }).join('');
  const note = inLanguage(plant.note, plant.noteEn);
  document.querySelector('#plant-content').innerHTML = `${photos ? `<div class="plant-photos">${photos}</div>` : ''}<div class="plant-copy"><h2 id="plant-name">${name}</h2>${plantBooks(plant).length ? `<p class="plant-source">${plantBooks(plant).map(value => bookLink(value)).join(', ')}</p>` : ''}${note ? `<p class="plant-note">${safe(note)}</p>` : ''}${quotes}</div>`;
  if (!plantDialog.open) plantDialog.showModal();
}

plantGrid.addEventListener('click', event => {
  const card = event.target.closest('[data-plant]');
  if (card) showPlant(card.dataset.plant);
});
bookFilter.addEventListener('change', renderGarden);
document.querySelector('#close-plant').addEventListener('click', () => plantDialog.close());
plantDialog.addEventListener('click', event => { if (event.target === plantDialog) plantDialog.close(); });
plantDialog.addEventListener('close', () => { openPlant = null; });
document.addEventListener('languagechange', () => { renderGarden(); if (openPlant) showPlant(openPlant); });

renderGarden();
const linkedPlant = new URLSearchParams(location.search).get('plant');
if (linkedPlant) showPlant(linkedPlant);
