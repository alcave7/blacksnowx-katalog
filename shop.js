// Logika toko tanpa DOM: harga keranjang, promo, ongkir, pesan WhatsApp. Dipakai app.js dan tes node.
(function (root) {
  const rp = n => 'Rp' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const today = now => now.toLocaleDateString('sv-SE'); // YYYY-MM-DD waktu lokal

  function normalizeWa(s) {
    let d = String(s || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return /^62\d{8,13}$/.test(d) ? d : null;
  }
  const b64 = s => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s).toString('base64'));
  const unb64 = s => (typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString());
  // Samaran ringan: robot pengumpul nomor tidak menemukan angka utuh di halaman.
  const encodeWa = n => b64(String(n).split('').reverse().join(''));
  const decodeWa = s => unb64(s).split('').reverse().join('');

  const unitPrice = (p, line) => p.price + (p.customName && line.name ? (p.customNamePrice || 0) : 0);
  const lineTotal = (p, line) => unitPrice(p, line) * line.qty;

  function promoValid(pr, now) {
    if (!pr.active) return false;
    const d = today(now);
    return !(pr.start && d < pr.start) && !(pr.end && d > pr.end);
  }
  function rewardValue(pr, subtotal, byId) {
    const r = pr.reward;
    if (r.type === 'pct') return Math.min(Math.round(subtotal * r.value / 100), r.max || Infinity);
    if (r.type === 'rp') return Math.min(r.value, subtotal);
    if (r.type === 'item') return byId[r.productId] ? byId[r.productId].price : 0;
    return 0;
  }
  function describeReward(pr, products) {
    const r = pr.reward;
    if (r.type === 'pct') return `diskon ${r.value}%`;
    if (r.type === 'rp') return `potongan ${rp(r.value)}`;
    const p = products.find(x => x.id === r.productId);
    return `gratis 1 ${p ? p.name : 'hadiah'}`;
  }

  function cartSummary(cart, products, shop, now = new Date(), ship = {}) {
    const byId = Object.fromEntries(products.map(p => [p.id, p]));
    const lines = cart.filter(l => byId[l.id] && l.qty > 0);
    const pcs = lines.reduce((a, l) => a + l.qty, 0);
    const subtotal = lines.reduce((a, l) => a + lineTotal(byId[l.id], l), 0);
    const have = c => (c.type === 'pcs' ? pcs : subtotal);

    let promo = null, best = 0, nextPromo = null;
    for (const pr of (shop.promos || []).filter(p => promoValid(p, now))) {
      if (pcs && have(pr.cond) >= pr.cond.value) {
        const v = rewardValue(pr, subtotal, byId);
        if (v > best) { best = v; promo = pr; }
      } else {
        const gap = pr.cond.value - have(pr.cond);
        if (!nextPromo || gap / pr.cond.value < nextPromo.gap / nextPromo.promo.cond.value) nextPromo = { promo: pr, gap };
      }
    }
    const discount = promo && promo.reward.type !== 'item' ? best : 0;
    const bonus = promo && promo.reward.type === 'item' ? byId[promo.reward.productId] : null;

    const sh = shop.shipping || {};
    const weightG = pcs ? lines.reduce((a, l) => a + (byId[l.id].grams || 0) * l.qty, 0) + (sh.packagingGrams || 0) : 0;
    const shipKg = Math.max(1, Math.ceil(weightG / 1000));
    const zone = (sh.zones || [])[ship.zone];
    const shipping = ship.method === 'ambil' ? 0 : ship.method === 'reguler' && zone ? shipKg * zone.perKg : null;

    const minOrder = shop.minOrder || 0;
    return {
      lines, pcs, subtotal, promo, discount, bonus, nextPromo,
      minOk: subtotal >= minOrder, minGap: Math.max(0, minOrder - subtotal),
      weightG, shipKg, shipping, total: subtotal - discount + (shipping || 0),
    };
  }

  function buildWaMessage(sum, cart, products, shop, ship = {}, buyer = {}) {
    const byId = Object.fromEntries(products.map(p => [p.id, p]));
    const out = [`Halo ${shop.name}, saya mau pesan${shop.batch && shop.batch.name ? ` (${shop.batch.name})` : ''}:`, ''];
    if (buyer.code) out.splice(1, 0, `Kode pesanan: ${buyer.code}`);
    for (const l of sum.lines) {
      const p = byId[l.id];
      let s = `${l.qty}× ${p.name} (${p.id})`;
      if (l.color) s += `, warna ${l.color}`;
      if (p.customName && l.name) s += `, nama "${l.name}"`;
      out.push(`${s} = ${rp(lineTotal(p, l))}`);
    }
    out.push('', `Subtotal: ${rp(sum.subtotal)}`);
    if (sum.promo && sum.discount) out.push(`Promo: ${sum.promo.name} (-${rp(sum.discount)})`);
    if (sum.bonus) out.push(`Bonus: 1× ${sum.bonus.name} (${sum.promo.name}), warna dipilih saat chat`);
    const zone = ((shop.shipping || {}).zones || [])[ship.zone];
    if (ship.method === 'ambil') out.push(`Pengiriman: ambil sendiri di ${shop.origin || 'lokasi penjual'}`);
    else if (ship.method === 'instan') out.push('Pengiriman: kurir instan (GoSend/Grab), ongkir dihitung saat chat');
    else if (zone) out.push(`Kirim ke: ${zone.name}, kurir reguler`, `Perkiraan ongkir: ${rp(sum.shipping)} (paket ± ${sum.shipKg} kg), mohon cek dulu`);
    out.push(`Total perkiraan: ${rp(sum.total)}`, '', `Nama: ${buyer.name || ''}`);
    if (ship.method !== 'ambil') out.push(`Alamat: ${buyer.address || ''}`);
    if (buyer.link) out.push('', `Rekap pesanan: ${buyer.link}`);
    return out.join('\n');
  }

  // Pesanan dalam link (tanpa server): {k kode, t waktu, n nama, a alamat, s pengiriman, l isi keranjang}.
  // Isi link datang dari pembeli: selalu diperiksa ulang; harga dihitung dari katalog, bukan dari link.
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const orderCode = (now = new Date(), rnd = Math.random) => 'BSX-' + String(now.getDate()).padStart(2, '0')
    + String(now.getMonth() + 1).padStart(2, '0') + '-' + Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)]).join('');
  const toB64u = s => (typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromB64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); return typeof atob === 'function' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8'); };
  const encodeOrder = o => toB64u(JSON.stringify(o));
  function decodeOrder(str, products) {
    let o;
    try { o = JSON.parse(fromB64u(String(str))); } catch { return null; }
    if (!o || typeof o !== 'object' || !/^BSX-\d{4}-[A-Z0-9]{4}$/.test(o.k) || !Array.isArray(o.l)) return null;
    const ids = new Set(products.map(p => p.id));
    const txt = (v, n) => String(v ?? '').slice(0, n);
    const l = o.l.filter(x => x && ids.has(x.id) && Number.isInteger(x.qty) && x.qty > 0 && x.qty < 1000)
      .map(x => ({ id: x.id, qty: x.qty, ...(x.color ? { color: txt(x.color, 30) } : {}), ...(x.name ? { name: txt(x.name, 40) } : {}) }));
    const s = o.s || {};
    const method = ['reguler', 'ambil', 'instan'].includes(s.method) ? s.method : 'reguler';
    const t = isNaN(new Date(o.t)) ? new Date().toISOString() : new Date(o.t).toISOString();
    return l.length ? { k: o.k, t, n: txt(o.n, 60), a: txt(o.a, 300), s: { method, zone: Number.isInteger(s.zone) ? s.zone : null }, l } : null;
  }

  const isNew = (p, now = new Date()) => !!p.createdAt && (now - new Date(p.createdAt)) / 864e5 <= 14;

  // Momen (Natal, Ramadhan, …) yang berjalan hari ini dan punya produk, urut tanggal mulai.
  const activeMoments = (moments, products, now = new Date()) => (moments || [])
    .filter(m => m.start && m.end && m.start <= today(now) && today(now) <= m.end && products.some(p => (p.moments || []).includes(m.id)))
    .sort((a, b) => a.start.localeCompare(b.start));

  const api = { activeMoments, rp, normalizeWa, encodeWa, decodeWa, unitPrice, lineTotal, cartSummary, describeReward, buildWaMessage, isNew, orderCode, encodeOrder, decodeOrder };
  if (typeof module !== 'undefined') module.exports = api; else root.Shop = api;
})(this);
