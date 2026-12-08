// Katalog BlackSnowX: tampilan, lembar produk, keranjang. Logika harga/promo/ongkir ada di shop.js.
const S = window.Shop;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = f => 'img/' + encodeURIComponent(f);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* mode privat */ } },
};

let D, byId, cart, ship, buyer, moments = [], filter = null, typeFilter = null, query = '';

const photo = p => (p.images && p.images[0]) || p.preview || '';

async function init() {
  try {
    D = await (await fetch('data.json', { cache: 'no-cache' })).json();
  } catch {
    $('#grid').innerHTML = '<p class="empty">Katalog gagal dimuat. Periksa koneksi lalu muat ulang halaman.</p>';
    return;
  }
  byId = Object.fromEntries(D.products.map(p => [p.id, p]));
  cart = store.get('bsx-cart', []).filter(l => byId[l.id] && l.qty > 0); // produk yang sudah dihapus dibuang
  ship = store.get('bsx-ship', { method: 'reguler', zone: null });
  buyer = { name: '', address: '', ...store.get('bsx-buyer', {}) };
  moments = S.activeMoments(D.shop.moments, D.products);
  renderHero(); renderBatch(); renderMoments(); renderPromo(); renderOccasions(); renderLists(); renderTesti(); renderBar();
  $('#origin').textContent = D.shop.origin || 'Cibubur';
  openFromHash();
  checkFresh(D);
}

// Halaman dari cache (GitHub Pages: 10 menit; WhatsApp juga suka membuka tab lama) dimuat ulang sekali
// bila katalog sudah diterbitkan ulang. Nomor versi ditulis saat terbit (admin.py stamp_build).
const BUILD = document.querySelector('meta[name="build"]')?.content;
async function checkFresh(d) {
  if (!BUILD) return; // pratinjau lokal
  try { d ??= await (await fetch('data.json', { cache: 'no-store' })).json(); } catch { return; }
  if (!d.build || d.build === BUILD || sessionStorage.getItem('bsx-build') === d.build) return;
  sessionStorage.setItem('bsx-build', d.build); // jaga-jaga: paling banyak sekali per versi
  location.replace(location.pathname + '?v=' + d.build + location.hash); // alamat baru = pasti tidak dari cache
}
addEventListener('pageshow', e => { if (e.persisted) checkFresh(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkFresh(); });

function renderHero() {
  const sh = D.shop;
  // satu kalimat = satu baris, tidak dipotong di tengah (mis. di tanda hubung "Satu-satunya")
  $('#heroTitle').innerHTML = (sh.headline || 'Print it. Name it. Love it.').split(/(?<=\.)\s+/).map(l => `<span class="ln${l.length <= 14 ? ' nw' : ''}">${esc(l)}</span>`).join('');
  $('#heroSub').textContent = sh.sub || '';
  const hero = byId[sh.hero] && photo(byId[sh.hero]) ? byId[sh.hero]
    : D.products.find(p => p.bestseller && photo(p)) || D.products.find(p => p.images && p.images.length) || D.products.find(photo);
  if (sh.heroImage) { $('#heroImg').src = img(sh.heroImage); $('#heroImg').alt = 'Koleksi gantungan kunci dan mainan 3D ' + (sh.name || ''); $('#heroStage').classList.add('full'); }
  else if (hero) { $('#heroImg').src = img(photo(hero)); $('#heroImg').alt = hero.name; } else $('#heroImg').remove();
  const prices = D.products.map(p => p.price).filter(Boolean);
  if (prices.length) $('#heroFrom').innerHTML = `mulai<b>${S.rp(Math.min(...prices))}</b>`;
}

function renderBatch() {
  const b = D.shop.batch;
  const close = b && b.closeAt ? new Date(b.closeAt + 'T23:59:59') : null;
  if (!close || close < new Date()) return;
  $('#batch').hidden = false;
  $('#batchName').textContent = b.name || 'PO dibuka';
  const fmt = close.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
  $('#batchInfo').textContent = `Tutup ${fmt}` + (b.shipNote ? `, ${b.shipNote}` : '') + (b.slots ? `. Sisa ${b.slots} slot.` : '');
  const tick = () => {
    const ms = Math.max(0, close - new Date());
    const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
    $('#countdown').innerHTML = [[d, 'hari'], [h, 'jam'], [String(m).padStart(2, '0'), 'mnt']]
      .map(([v, l]) => `<span>${v}<small>${l}</small></span>`).join('');
  };
  tick(); setInterval(tick, 30000);
}

// Semua kategori dari admin tampil (yang kosong juga), jadi produk baru langsung masuk ke tempatnya.
function renderOccasions() {
  const promos = D.products.filter(onSale).length;
  const cats = [{ id: '', name: 'Semua' }, ...(promos ? [{ id: PROMO, name: 'Promo' }] : []), ...(D.shop.categories || [])];
  $('#cats').innerHTML = cats.map(c => {
    const n = c.id === PROMO ? promos : c.id ? D.products.filter(p => p.category === c.id).length : D.products.length;
    return `<button class="cat" data-cat="${esc(c.id)}" aria-pressed="false">${esc(c.name)}<small>${n}</small></button>`;
  }).join('');
  $('#cats').onclick = e => {
    const b = e.target.closest('.cat'); if (!b) return;
    filter = b.dataset.cat || null; renderLists();
  };
  const types = (D.shop.types || []).map(t => [t, D.products.filter(p => p.type === t.id).length]).filter(([, n]) => n);
  $('#types').hidden = !types.length;
  $('#types').innerHTML = types.map(([t, n]) => `<button class="cat" data-type="${esc(t.id)}" aria-pressed="false">${esc(t.name)}<small>${n}</small></button>`).join('');
  $('#types').onclick = e => {
    const b = e.target.closest('.cat'); if (!b) return;
    typeFilter = typeFilter === b.dataset.type ? null : b.dataset.type; renderLists(); // klik lagi = batal
  };
  $('#sort').onchange = $('#band').onchange = renderLists;
}

const PROMO = '__promo';
const onSale = p => p.priceNormal > p.price;
const priceHtml = p => (onSale(p) ? `<s>${S.rp(p.priceNormal)}</s> ` : '') + S.rp(p.price);

// produk berdiskon + promo belanja aktif; tersembunyi bila belum ada
function renderPromo() {
  const sale = D.products.filter(onSale);
  const now = new Date().toISOString().slice(0, 10);
  const deals = (D.shop.promos || []).filter(pr => !(pr.start && now < pr.start) && !(pr.end && now > pr.end));
  if (!sale.length && !deals.length) return;
  $('#promoWrap').hidden = false;
  $('#deals').innerHTML = deals.map(pr => `<li><b>${esc(pr.name || 'Promo belanja')}</b>
    ${pr.cond.type === 'pcs' ? `beli ${pr.cond.value} pcs` : `belanja ${S.rp(pr.cond.value)}`}, ${esc(S.describeReward(pr, D.products))}</li>`).join('');
  $('#promo').innerHTML = sale.map(card).join('');
}

const SORTS = {
  new: (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
  cheap: (a, b) => a.price - b.price,
  pricey: (a, b) => b.price - a.price,
  best: (a, b) => (b.bestseller | 0) - (a.bestseller | 0) || a.price - b.price,
};

function renderMoments() {
  if (!moments.length) return;
  document.documentElement.style.setProperty('--pastel', moments[0].tint || '#E4DDF3'); // warna batch ikut momen
  $('#heroMoment').hidden = false;
  $('#heroMoment').textContent = 'Spesial ' + moments.map(m => m.name).join(' & ');
  $('#moments').innerHTML = moments.map(m => `<section class="moment" style="--tint:${esc(m.tint || '#E4DDF3')}">
    <h2 class="sec">Spesial ${esc(m.name)}</h2>${m.tagline ? `<p class="mtag">${esc(m.tagline)}</p>` : ''}
    <div class="grid">${D.products.filter(p => (p.moments || []).includes(m.id)).map(card).join('')}</div></section>`).join('');
}

function card(p) {
  const mo = moments.find(m => (p.moments || []).includes(m.id));
  const badges = [onSale(p) && `<span class="badge sale">-${Math.round(100 - p.price / p.priceNormal * 100)}%</span>`, mo &&`<span class="badge mo">${esc(mo.name)}</span>`,p.bestseller && '<span class="badge hot">Terlaris</span>', S.isNew(p) && '<span class="badge new">Baru</span>',
    p.customName && '<span class="badge">Bisa nama</span>'].filter(Boolean).slice(0, 2).join(''); // maks. 2 label supaya foto tidak tertutup
  const size = p.size ? `${p.size.map(v => +(v / 10).toFixed(1)).join('×')} cm` : '';
  return `<button class="card" data-id="${esc(p.id)}" aria-label="${esc(p.name)}, ${S.rp(p.price)}">
    <div class="ph">${photo(p) ? `<img src="${img(photo(p))}" alt="" loading="lazy">` : '<span class="noimg">Foto menyusul</span>'}
      <div class="badges">${badges}</div><span class="price">${priceHtml(p)}</span>
      <span class="addbtn" aria-hidden="true"><svg class="i"><use href="#i-plus"/></svg></span></div>
    <div class="name">${esc(p.name)}<small>${[size, p.grams ? `${Math.round(p.grams)} g` : ''].filter(Boolean).join(', ')}</small></div></button>`;
}

function renderLists() {
  const best = D.products.filter(p => p.bestseller).slice(0, 4);
  $('#bestWrap').hidden = !best.length || !!filter || !!typeFilter || !!query || !!$('#band').value;
  $('#best').innerHTML = best.map(card).join('');
  const q = query.toLowerCase();
  const [lo, hi] = ($('#band').value || '0-').split('-').map(v => (v === '' ? Infinity : +v));
  const list = D.products.filter(p => (!filter || (filter === PROMO ? onSale(p) : p.category === filter)) && (!typeFilter || p.type === typeFilter) && (!q || p.name.toLowerCase().includes(q))
    && p.price >= lo && p.price < hi).sort(SORTS[$('#sort').value] || SORTS.new);
  $('#grid').innerHTML = list.map(card).join('');
  $('#empty').hidden = list.length > 0;
  const cat = (D.shop.categories || []).find(c => c.id === filter);
  $('#empty').textContent = cat && !D.products.some(p => p.category === filter)
    ? `Produk ${cat.name.toLowerCase()} segera hadir. Mau pesan duluan? Tanya kami lewat WhatsApp.`
    : 'Belum ada produk yang cocok. Coba kata lain atau tanya kami lewat WhatsApp.';
  const type = (D.shop.types || []).find(t => t.id === typeFilter);
  $('#allTitle').textContent = [filter === PROMO ? 'Lagi promo' : cat ? cat.name : !type && 'Semua produk', type && type.name].filter(Boolean).join(', ');
  $('#clearFilter').hidden = !filter && !typeFilter && !$('#band').value;
  document.querySelectorAll('#cats .cat').forEach(b => b.setAttribute('aria-pressed', (b.dataset.cat || null) === filter));
  document.querySelectorAll('#types .cat').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === typeFilter));
}

function renderTesti() {
  const t = D.shop.testimonials || [];
  if (!t.length) return;
  $('#testiWrap').hidden = false;
  $('#testi').innerHTML = t.map(f => `<img src="${img(f)}" alt="Testimoni pembeli" loading="lazy">`).join('');
}

/* ---------- lembar produk ---------- */
function openProduct(id) {
  const p = byId[id]; if (!p) return;
  const colors = D.shop.colors || [];
  const pics = (p.images && p.images.length ? p.images : [p.preview]).filter(Boolean);
  const size = p.size ? `${p.size.map(v => +(v / 10).toFixed(1)).join(' × ')} cm` : '';
  const facts = [size, p.grams ? `${Math.round(p.grams)} g` : '', p.poDays ? `jadi ± ${p.poDays} hari setelah batch tutup` : ''].filter(Boolean).join(', ');
  const dlg = $('#productDlg');
  dlg.innerHTML = `<form class="sheet" method="dialog">
    <div class="galwrap"><div class="gal">${pics.map((f, i) => `<img src="${img(f)}" alt="${esc(p.name)} foto ${i + 1}">`).join('') || '<div class="ph"><span class="noimg">Foto menyusul</span></div>'}</div>
      ${pics.length > 1 ? `<span class="galcount">geser, ${pics.length} foto</span>` : ''}
      <button type="button" class="btn light share" id="shareBtn"><svg class="i" aria-hidden="true"><use href="#i-share"/></svg>Kirim ke grup</button></div>
    <div class="ptitle"><h2 id="pTitle">${esc(p.name)}</h2><b>${priceHtml(p)}</b></div>
    <p class="facts">${esc(facts)}</p>
    ${colors.length ? `<fieldset><legend>Pilih warna</legend><div class="colors">${colors.map((c, i) => `<label>
      <input type="radio" name="color" value="${esc(c.name)}" ${i ? '' : 'checked'}><span class="spool" style="--c:${esc(c.hex)}"></span><span>${esc(c.name)}</span></label>`).join('')}</div></fieldset>` : ''}
    ${p.customName ? `<label class="field"><span class="lab">Tulis nama di produk (+${S.rp(p.customNamePrice || 0)}, boleh kosong)</span>
      <input name="custom" maxlength="12" autocomplete="off" placeholder="mis. Dinda"><span class="hint">Maks. 12 huruf. Cocok untuk kado.</span></label>` : ''}
    <div class="buyrow"><div class="qty"><button type="button" data-q="-1" aria-label="Kurangi"><svg class="i"><use href="#i-minus"/></svg></button>
      <output name="qty">1</output><button type="button" data-q="1" aria-label="Tambah"><svg class="i"><use href="#i-plus"/></svg></button></div>
      <button type="submit" class="btn dark" id="addBtn"></button></div>
    <p class="runtotal" id="runTotal" aria-live="polite"></p>
    <button type="button" class="link ask" id="askProduct">Tanya dulu soal produk ini lewat WhatsApp</button>
    <button type="button" class="close" id="pClose" aria-label="Tutup" style="position:absolute;top:12px;left:12px"><svg class="i"><use href="#i-x"/></svg></button>
  </form>`;
  const f = dlg.querySelector('form');
  let qty = 1;
  const price = () => S.unitPrice(p, { name: (f.custom && f.custom.value.trim()) || '' }) * qty;
  const have = summary().subtotal;
  const upd = () => {
    f.qty.value = qty; $('#addBtn').textContent = `Tambah · ${S.rp(price())}`;
    $('#runTotal').innerHTML = `Total belanja jadi <b>${S.rp(have + price())}</b>` + (have ? ` (sudah ada ${S.rp(have)} di pesanan)` : '');
  };
  f.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { qty = Math.min(99, Math.max(1, qty + +b.dataset.q)); upd(); });
  if (f.custom) f.custom.oninput = upd;
  $('#pClose').onclick = () => dlg.close();
  $('#shareBtn').onclick = () => shareProduct(p);
  $('#askProduct').onclick = () => openWa(`Halo ${D.shop.name}, saya mau tanya soal ${p.name} (${p.id}).`);
  f.onsubmit = e => {
    e.preventDefault();
    addToCart({ id: p.id, qty, color: f.color ? f.color.value : '', name: (f.custom && f.custom.value.trim()) || '' });
    dlg.close();
  };
  upd();
  dlg.showModal();
  history.replaceState(null, '', '#p=' + encodeURIComponent(p.id));
  dlg.onclose = () => history.replaceState(null, '', location.pathname + location.search);
}

function shareProduct(p) {
  const url = shopUrl() + '#p=' + encodeURIComponent(p.id);
  const text = `${p.name} dari ${D.shop.name}, ${S.rp(p.price)}. Bisa pre-order:`;
  if (navigator.share) navigator.share({ title: p.name, text, url }).catch(() => {});
  else window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener');
}

// selalu alamat katalog online (og:url), juga saat dibuka dari pratinjau admin di laptop
const shopUrl = () => document.querySelector('meta[property="og:url"]')?.content || location.origin + location.pathname;
function shareShop() {
  const text = `Lihat deh, gantungan kunci 3D yang bisa pakai nama sendiri 🔑 Cocok buat kado atau barengan satu geng. Katalog ${D.shop.name}:`;
  if (navigator.share) navigator.share({ title: D.shop.name, text, url: shopUrl() }).catch(() => {});
  else window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + shopUrl()), '_blank', 'noopener');
}
async function copyLink() {
  try { await navigator.clipboard.writeText(shopUrl()); toast('Link katalog disalin'); }
  catch { prompt('Salin link katalog ini:', shopUrl()); }
}

function openFromHash() {
  const m = location.hash.match(/^#p=(.+)$/);
  if (m && byId[decodeURIComponent(m[1])]) openProduct(decodeURIComponent(m[1]));
}

/* ---------- keranjang ---------- */
function addToCart(line) {
  const same = cart.find(l => l.id === line.id && l.color === line.color && l.name === line.name);
  if (same) same.qty = Math.min(99, same.qty + line.qty); else cart.push(line);
  save(); toast('Masuk ke pesanan');
}
function save() { store.set('bsx-cart', cart); store.set('bsx-ship', ship); renderBar(); if ($('#cartDlg').open) renderCart(); }
function summary() { return S.cartSummary(cart, D.products, D.shop, new Date(), ship); }

function progressText(s) {
  if (!s.minOk) return { text: `Tambah <b>${S.rp(s.minGap)}</b> lagi untuk bisa pesan (min. ${S.rp(D.shop.minOrder)}).`, pct: s.subtotal / D.shop.minOrder };
  if (s.nextPromo) {
    const { promo, gap } = s.nextPromo;
    const need = promo.cond.type === 'pcs' ? `${gap} pcs` : S.rp(gap);
    const have = promo.cond.type === 'pcs' ? s.pcs : s.subtotal;
    return { text: `Tambah <b>${need}</b> lagi, dapat ${esc(S.describeReward(promo, D.products))}.`, pct: have / promo.cond.value };
  }
  return null;
}

function renderBar() {
  const s = summary();
  $('#cartbar').hidden = !s.pcs;
  $('#barCount').textContent = s.pcs;
  $('#barTotal').textContent = S.rp(s.subtotal - s.discount);
  $('#barHint').textContent = s.minOk ? `${s.pcs} barang dipilih` : `kurang ${S.rp(s.minGap)} lagi`;
}

function renderCart() {
  const s = summary();
  const dlg = $('#cartDlg');
  if (!s.pcs) { dlg.close(); return; }
  const prog = progressText(s);
  const inCart = new Set(cart.map(l => l.id));
  const cats = new Set(s.lines.map(l => byId[l.id].category));
  const ups = D.products.filter(p => !inCart.has(p.id) && cats.has(p.category))
    .sort((a, b) => (b.bestseller | 0) - (a.bestseller | 0)).slice(0, 4);
  const zones = (D.shop.shipping || {}).zones || [];
  dlg.innerHTML = `<div class="sheet">
    <div class="sheet-head"><h2 id="cTitle">Pesananmu</h2><button class="close" id="cClose" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>
    ${prog ? `<div class="prog"><p>${prog.text}</p><div class="bar"><i style="width:${Math.min(100, prog.pct * 100).toFixed(0)}%"></i></div></div>` : ''}
    ${s.promo ? `<div class="prog"><p class="ok">Promo dipakai: ${esc(s.promo.name)}${s.bonus ? ` (bonus 1 ${esc(s.bonus.name)})` : ''}</p></div>` : ''}
    ${cart.map((l, i) => { const p = byId[l.id]; if (!p) return ''; return `<div class="line">
      ${photo(p) ? `<img src="${img(photo(p))}" alt="">` : '<span class="thumb"></span>'}
      <div class="x">${esc(p.name)}<small>${[l.color && esc(l.color), l.name && `nama "${esc(l.name)}"`].filter(Boolean).join(', ')}${l.color || l.name ? '. ' : ''}${S.rp(S.lineTotal(p, l))}</small></div>
      <div class="qty"><button data-i="${i}" data-d="-1" aria-label="Kurangi ${esc(p.name)}"><svg class="i"><use href="#i-minus"/></svg></button>
      <output>${l.qty}</output><button data-i="${i}" data-d="1" aria-label="Tambah ${esc(p.name)}"><svg class="i"><use href="#i-plus"/></svg></button></div></div>`; }).join('')}
    ${ups.length ? `<p class="lab" style="margin-top:14px">Sering dibeli bersama</p><div class="ups">${ups.map(p => `<button class="up" data-up="${esc(p.id)}">
      ${photo(p) ? `<img src="${img(photo(p))}" alt="">` : ''}<span>${esc(p.name)}<small>${S.rp(p.price)}</small></span><i aria-hidden="true">+</i></button>`).join('')}</div>` : ''}
    <div class="ship"><p class="lab">Pengiriman</p>
      <div class="methods">
        <label><input type="radio" name="m" value="reguler" ${ship.method === 'reguler' ? 'checked' : ''}><span>Kurir reguler<small>Pilih wilayah tujuan untuk perkiraan ongkir</small></span></label>
        ${ship.method === 'reguler' ? `<select id="zone" aria-label="Wilayah tujuan"><option value="">Pilih wilayah tujuan…</option>
          ${zones.map((z, i) => `<option value="${i}" ${+ship.zone === i && ship.zone !== null ? 'selected' : ''}>${esc(z.name)}</option>`).join('')}</select>` : ''}
        <label><input type="radio" name="m" value="ambil" ${ship.method === 'ambil' ? 'checked' : ''}><span>Ambil sendiri di ${esc(D.shop.origin || 'Cibubur')}<small>Gratis. Lokasi dikirim lewat chat.</small></span></label>
        <label><input type="radio" name="m" value="instan" ${ship.method === 'instan' ? 'checked' : ''}><span>Kurir instan (GoSend/Grab)<small>Ongkir dihitung saat chat</small></span></label>
      </div>
      <p class="note warn">Ongkir di sini hanya perkiraan. Cek dulu: ongkir pasti kami konfirmasi lewat chat.</p></div>
    <div class="ship buyer"><p class="lab">Data pemesan</p>
      <label for="bName">Nama</label><input id="bName" autocomplete="name" maxlength="60" value="${esc(buyer.name)}">
      ${ship.method === 'ambil' ? '' : `<label for="bAddr">Alamat lengkap pengiriman</label><textarea id="bAddr" autocomplete="street-address" rows="3" maxlength="300" placeholder="Jalan, nomor rumah, RT/RW, kelurahan, kecamatan, kota, kode pos">${esc(buyer.address)}</textarea>`}
      <p class="note warn" id="bErr" role="alert" hidden></p></div>
    <div class="sum"><span>Subtotal (${s.pcs} pcs)</span><span>${S.rp(s.subtotal)}</span></div>
    ${s.discount ? `<div class="sum disc"><span>${esc(s.promo.name)}</span><span>-${S.rp(s.discount)}</span></div>` : ''}
    <div class="sum"><span>Perkiraan ongkir${s.shipping ? ` (± ${s.shipKg} kg)` : ''}</span><span>${s.shipping === null ? (ship.method === 'instan' ? 'saat chat' : 'pilih wilayah') : S.rp(s.shipping)}</span></div>
    <div class="sum tot"><span>Total perkiraan</span><span>${S.rp(s.total)}</span></div>
    <button class="btn wa sendbtn" id="send" ${s.minOk ? '' : 'disabled'}><svg class="i" aria-hidden="true"><use href="#i-wa"/></svg>${s.minOk ? 'Kirim pesanan lewat WhatsApp' : `Tambah ${S.rp(s.minGap)} lagi untuk pesan`}</button>
    <p class="note" style="text-align:center">Bayar DP setelah chat. Tidak perlu daftar akun.</p>
  </div>`;
  $('#cClose').onclick = () => dlg.close();
  dlg.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    const l = cart[+b.dataset.i]; l.qty += +b.dataset.d;
    if (l.qty <= 0) cart.splice(+b.dataset.i, 1);
    save();
  });
  dlg.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { dlg.close(); openProduct(b.dataset.up); });
  dlg.querySelectorAll('input[name=m]').forEach(r => r.onchange = () => { ship.method = r.value; save(); });
  const z = $('#zone'); if (z) z.onchange = () => { ship.zone = z.value === '' ? null : +z.value; save(); };
  // ketik tidak menggambar ulang keranjang (kursor tidak lompat); cukup disimpan
  $('#bName').oninput = e => { buyer.name = e.target.value; store.set('bsx-buyer', buyer); };
  if ($('#bAddr')) $('#bAddr').oninput = e => { buyer.address = e.target.value; store.set('bsx-buyer', buyer); };
  $('#send').onclick = sendOrder;
}

function sendOrder() {
  const name = buyer.name.trim(), address = ship.method === 'ambil' ? '' : buyer.address.trim();
  const bad = !name ? ['#bName', 'Isi nama dulu, supaya pesanan mudah dicari.'] : ship.method !== 'ambil' && !address ? ['#bAddr', 'Isi alamat pengiriman dulu.'] : null;
  if (bad) { const e = $('#bErr'); e.textContent = bad[1]; e.hidden = false; $(bad[0]).focus(); return; }
  const code = S.orderCode();
  const order = { k: code, t: new Date().toISOString(), n: name, a: address, s: { method: ship.method, zone: ship.zone }, l: cart };
  const link = new URL('order.html', shopUrl()).href + '#o=' + S.encodeOrder(order);
  openWa(S.buildWaMessage(summary(), cart, D.products, D.shop, ship, { code, name, address, link }));
}

function openWa(text) {
  const n = D.shop.wa ? S.decodeWa(D.shop.wa) : '';
  location.href = `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200); }

/* ---------- event ---------- */
document.addEventListener('click', e => {
  const c = e.target.closest('.card'); if (c) openProduct(c.dataset.id);
});
$('#openCart').onclick = () => { renderCart(); $('#cartDlg').showModal(); };
$('#clearFilter').onclick = () => { filter = typeFilter = null; $('#band').value = ''; renderLists(); };
$('#openSearch').onclick = () => { $('#searchBox').hidden = false; $('#semua').scrollIntoView(); $('#q').focus({ preventScroll: true }); };
$('#q').oninput = e => { query = e.target.value.trim(); renderLists(); };
$('#shareTop').onclick = $('#shareBottom').onclick = shareShop;
$('#copyLink').onclick = copyLink;
$('#askWa').onclick = () => openWa(`Halo ${D.shop.name}, saya mau tanya soal produk pre-order.`);
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); })); // ketuk latar = tutup
window.addEventListener('hashchange', openFromHash);
init();
