/* cart.js - el carrito: qué productos quieres comprar y en qué tienda sale más barato cada uno.
   Aquí solo van las cuentas y el guardado; las pantallas están en ui-cart.js.

   Cómo decide:
   - Para cada producto mira el último precio de cada tienda y compara por kilo / litro / pieza
     (así 500 g contra 1 kg es justo).
   - El precio que muestra es el de la cantidad de tu última compra de ese producto
     (si siempre compras 1 kg, el precio es el de 1 kg en cada tienda).
   - Si dos tiendas empatan, elige la que ya está en tu ruta (así vas a menos lugares). */
(function (global) {
  'use strict';
  const PT = (global.PT = global.PT || {});
  const { UNITS, safeUnit, daysAgo } = PT.u;
  const calc = PT.calc;

  const STALE_DAYS = 90;                    // un precio más viejo que esto se marca para revisarlo
  const listeners = new Set();
  const byId = (id) => PT.state.products.find((p) => p.id === id);
  const raw = () => { const v = PT.db.getMeta('cart'); return Array.isArray(v) ? v : []; };
  const cents = (n) => Math.round(n * 100) / 100;

  // Solo cuentan los productos que todavía existen (si borras uno, sale solo del carrito)
  const ids = () => raw().filter((id) => byId(id));
  const has = (id) => raw().indexOf(id) >= 0 && !!byId(id);
  const count = () => ids().length;

  function notify() { listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); }
  function save(list) {
    const done = PT.db.setMeta('cart', list);      // la lista en memoria cambia al instante; el guardado termina después
    notify();
    done.catch(() => { if (PT.ui && PT.ui.toast) PT.ui.toast('No pude guardar el carrito.'); });
  }
  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // Agrega o quita un producto. Devuelve true si quedó dentro del carrito.
  function toggle(id) {
    const list = ids();
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
    save(list);
    return i < 0;
  }
  function clear() { const before = ids(); save([]); return before; }
  function restore(list) { save(list.filter((id) => byId(id))); }

  // El plan de compra: dónde conviene comprar cada producto
  function plan() {
    const lines = ids().map((id) => {
      const p = byId(id);
      const s = calc.summarize(p);
      const ref = s.latest;                                              // tu última compra de este producto
      const refBase = ref.qty * UNITS[safeUnit(ref.unit)].f;
      const rows = s.rows.map((r) => Object.assign({}, r, { cost: cents(r.unit * refBase) }));   // ya vienen de más barato a más caro
      const min = rows[0].unit;
      const tied = rows.filter((r) => r.unit <= min * 1.0005);
      return { p, ref, rows, tied, single: rows.length === 1, pick: null, stale: false, lastCost: ref.price };
    });

    // Primero los que tienen una sola tienda ganadora; los empates se van a la tienda que ya llevas más veces
    const visits = new Map();
    const choose = (l, r) => { l.pick = r; visits.set(r.key, (visits.get(r.key) || 0) + 1); };
    lines.filter((l) => l.tied.length === 1).forEach((l) => choose(l, l.tied[0]));
    lines.filter((l) => l.tied.length > 1).forEach((l) => {
      let best = l.tied[0];
      l.tied.forEach((r) => { if ((visits.get(r.key) || 0) > (visits.get(best.key) || 0)) best = r; });
      choose(l, best);
    });
    lines.forEach((l) => {
      l.stale = daysAgo(l.pick.entry.date) > STALE_DAYS;
      l.others = l.tied.filter((r) => r !== l.pick);                     // tiendas igual de baratas
    });

    // Agrupa por tienda
    const byStore = new Map();
    lines.forEach((l) => {
      const r = l.pick;
      if (!byStore.has(r.key)) byStore.set(r.key, { key: r.key, name: r.name, lines: [], subtotal: 0, loc: null, locDate: 0 });
      const g = byStore.get(r.key);
      g.lines.push(l);
      g.subtotal += r.cost;
      const t = new Date(r.entry.date).getTime();
      const loc = PT.stores.where(r.entry);
      if (loc && t >= g.locDate) { g.loc = loc; g.locDate = t; }          // la sucursal del precio más reciente
    });
    const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
    const stores = [...byStore.values()];
    stores.forEach((g) => { g.subtotal = cents(g.subtotal); g.lines.sort((a, b) => collator.compare(a.p.name, b.p.name)); });
    stores.sort((a, b) => (b.lines.length - a.lines.length) || (b.subtotal - a.subtotal) || collator.compare(a.name, b.name));

    const total = cents(lines.reduce((t, l) => t + l.pick.cost, 0));
    const savings = cents(lines.reduce((t, l) => t + Math.max(0, l.lastCost - l.pick.cost), 0));   // contra donde lo compraste la última vez

    // Si prefieres una sola tienda: cuánto pagarías en cada una
    const names = new Map();
    lines.forEach((l) => l.rows.forEach((r) => names.set(r.key, r.name)));
    const singles = [...names].map(([key, name]) => {
      let sum = 0;
      const missing = [];
      lines.forEach((l) => {
        const r = l.rows.find((x) => x.key === key);
        if (r) sum += r.cost; else missing.push(l.p);
      });
      const t = cents(sum);
      const complete = missing.length === 0;
      return { key, name, total: t, missing, covered: lines.length - missing.length, complete, extra: complete ? Math.max(0, cents(t - total)) : null };
    });
    singles.sort((a, b) => (b.covered - a.covered) || (a.total - b.total) || collator.compare(a.name, b.name));

    return { lines, stores, total, savings, singles };
  }

  PT.cart = { ids, has, count, toggle, clear, restore, subscribe, plan, STALE_DAYS };
})(window);
