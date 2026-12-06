// Rekap pesanan dari link di pesan WhatsApp (order.html#o=...). Data pemesan hanya ada di link, tidak pernah dikirim ke server.
const S = window.Shop;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ADMIN = 'http://127.0.0.1:5000/';

async function show() {
  const box = $('#order');
  const raw = (location.hash.match(/^#o=([\w-]+)$/) || [])[1];
  let D;
  try { D = await (await fetch('data.json', { cache: 'no-cache' })).json(); } catch { box.innerHTML = '<p class="note">Data katalog gagal dimuat. Periksa koneksi lalu muat ulang.</p>'; return; }
  const o = raw && S.decodeOrder(raw, D.products);
  if (!o) { box.innerHTML = '<h1 class="otitle">Link pesanan tidak bisa dibaca</h1><p class="note">Pastikan link disalin utuh dari pesan WhatsApp.</p>'; return; }
  const byId = Object.fromEntries(D.products.map(p => [p.id, p]));
  const sum = S.cartSummary(o.l, D.products, D.shop, new Date(o.t), o.s);
  const zone = ((D.shop.shipping || {}).zones || [])[o.s.zone];
  const shipText = o.s.method === 'ambil' ? `Ambil sendiri di ${D.shop.origin || 'Cibubur'}` : o.s.method === 'instan' ? 'Kurir instan (ongkir saat chat)' : zone ? `Kurir reguler, ${zone.name}` : 'Kurir reguler, wilayah belum dipilih';
  const when = new Date(o.t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  document.title = `${o.k} | Rekap pesanan`;
  box.innerHTML = `<p class="note">Rekap pesanan</p><h1 class="otitle">${esc(o.k)}</h1><p class="note">${esc(when)}</p>
    <div class="ship"><p class="lab">Pemesan</p><p class="who"><b>${esc(o.n) || '(tanpa nama)'}</b>${o.a ? `<br>${esc(o.a)}` : ''}</p><p class="note">${esc(shipText)}</p></div>
    ${o.l.map(l => { const p = byId[l.id]; return `<div class="line">${p.images && p.images[0] ? `<img src="img/${encodeURIComponent(p.images[0])}" alt="">` : '<span class="thumb"></span>'}
      <div class="x">${l.qty}× ${esc(p.name)}<small>${[l.color && 'warna ' + esc(l.color), l.name && `nama "${esc(l.name)}"`].filter(Boolean).join(', ')}</small></div><b>${S.rp(S.lineTotal(p, l))}</b></div>`; }).join('')}
    <div class="sum" style="margin-top:10px"><span>Subtotal (${sum.pcs} pcs)</span><span>${S.rp(sum.subtotal)}</span></div>
    ${sum.discount ? `<div class="sum disc"><span>${esc(sum.promo.name)}</span><span>-${S.rp(sum.discount)}</span></div>` : ''}
    <div class="sum"><span>Perkiraan ongkir</span><span>${sum.shipping === null ? 'saat chat' : S.rp(sum.shipping)}</span></div>
    <div class="sum tot"><span>Total perkiraan</span><span>${S.rp(sum.total)}</span></div>
    <p class="note">Harga dihitung dari katalog saat ini, bukan dari isi pesan.</p>
    <div class="obtns"><button class="btn dark" id="copy">Salin rekap</button>
    <a class="btn ghost" href="${ADMIN}#order=${raw}">Simpan ke daftar pesanan (PC admin)</a></div>
    <p class="note">Tombol simpan hanya berfungsi di laptop yang sedang menjalankan admin BlackSnowX.</p>`;
  const text = S.buildWaMessage(sum, o.l, D.products, D.shop, o.s, { code: o.k, name: o.n, address: o.a });
  $('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText(text); toast('Rekap disalin'); } catch { prompt('Salin rekap ini:', text); }
  };
}
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200); }
window.addEventListener('hashchange', show);
show();
