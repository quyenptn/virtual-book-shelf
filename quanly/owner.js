// Chỉ được nạp khi mở web bằng "Quan ly Literati" trên máy: chuyển kệ ngay trong căn phòng sách.
(async () => {
  let hash;
  try {
    const info = await (await fetch('/api/state')).json();
    if (info.app !== 'literati') return;
    hash = info.hashes.library;
  } catch { return; }

  const style = document.createElement('style');
  style.textContent = `.owner-bar{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:20;display:flex;gap:4px;padding:6px;background:#fdfbf6;border:1px solid #dcd6c6;border-radius:8px;box-shadow:0 6px 20px #2d3a4726;white-space:nowrap}
.owner-bar a{padding:8px 14px;border-radius:5px;font-size:12px;font-weight:500;color:var(--green)}.owner-bar a:hover{background:#f0f3e9}.owner-bar a:last-child{background:var(--green);color:#fff}
.owner-shelves{margin-top:17px}.owner-shelves p{font-size:11px;color:var(--muted);margin-bottom:6px}.owner-shelves div{display:flex;flex-wrap:wrap;gap:6px}
.owner-shelves button,.owner-shelves a{padding:7px 12px;border:1px solid #d7dfcf;border-radius:4px;font-size:12px;color:var(--green)}.owner-shelves button[aria-pressed=true]{background:var(--green);color:#fff}
body{padding-bottom:70px}.toast{bottom:84px}@media(max-width:600px){.owner-bar a{padding:8px 9px;font-size:11px}}`;
  document.head.append(style);
  document.body.insertAdjacentHTML('beforeend', '<nav class="owner-bar" aria-label="Quản lý"><a href="/quanly/#sach/moi">Thêm sách</a><a href="/quanly/#blog">Blog</a><a href="/quanly/#cay">Cây</a><a href="/quanly/#dang">Đăng lên web</a></nav>');

  const openForVisitor = openBook;
  openBook = id => {
    openForVisitor(id);
    const book = books.find(item => item.id === id);
    const line = document.querySelector('#dialog-content .shelf-status');
    if (!book || !line) return;
    line.outerHTML = `<div class="owner-shelves"><p>${ui('Trên kệ')}</p><div>${Object.entries(readingStatuses).map(([key, info]) => `<button type="button" data-owner-status="${key}" aria-pressed="${state.statuses[id] === key}">${ui(info.name)}</button>`).join('')}${book.added ? `<a href="/quanly/#sach/${encodeURIComponent(id)}">Sửa sách</a>` : ''}</div></div>`;
  };
  let saving = false;
  document.querySelector('#dialog-content').addEventListener('click', async event => {
    const status = event.target.dataset.ownerStatus;
    const id = state.currentBook;
    if (!status || !id || saving) return;
    saving = true;
    try {
      const statuses = { ...library.statuses, [id]: status };
      const response = await fetch('/api/save', { method: 'POST', body: JSON.stringify({ file: 'library', data: { ...library, statuses }, base: hash }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      hash = result.hash;
      library.statuses = statuses;
      state.statuses[id] = status;
      renderRoom();
      renderCollection();
      document.querySelectorAll('[data-owner-status]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.ownerStatus === status)));
    } catch (error) {
      alert(error instanceof TypeError ? 'Trang quản lý đã tắt. Mở lại "Quan ly Literati" rồi thử lại.' : error.message);
    }
    saving = false;
  });
  if (dialog.open && state.currentBook) openBook(state.currentBook);
})();
