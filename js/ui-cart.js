/* ui-cart.js - la pantalla del carrito: en qué tienda comprar cada producto */
(function (global) {
  'use strict';
  const PT = (global.PT = global.PT || {});
  const ui = PT.ui;
  const { el, icon, clear, money, num, plural, daysAgo, ago } = PT.u;

  // "hace 3 días", "hace 4 meses"
  function since(iso) {
    const d = daysAgo(iso);
    if (d <= 30) return ago(iso);
    if (d < 345) { const m = Math.max(1, Math.round(d / 30)); return 'hace ' + (m === 1 ? '1 mes' : m + ' meses'); }
    return 'hace más de un año';
  }
  const joinNames = (list) => list.length <= 2 ? list.join(' y ') : list.slice(0, -1).join(', ') + ' y ' + list[list.length - 1];

  // Una línea del carrito: producto, cuánto, y avisos si hace falta
  function lineNode(l) {
    const r = l.pick, e = r.entry;
    const ref = l.ref;
    const same = Math.abs(e.qty * PT.u.UNITS[PT.u.safeUnit(e.unit)].f - ref.qty * PT.u.UNITS[PT.u.safeUnit(ref.unit)].f) < 1e-9;
    const meta = [num(ref.qty) + ' ' + ref.unit];
    if (!same) meta.push('ahí venden ' + num(e.qty) + ' ' + e.unit + ' a ' + money(e.price));
    meta.push(since(e.date));
    const flags = [];
    if (l.stale) flags.push(el('div', { class: 'fl warn' }, icon('clock'), 'Precio viejo: revísalo antes de ir'));
    if (l.single) flags.push(el('div', { class: 'fl' }, icon('circle-info'), 'Solo tienes precio de esta tienda'));
    else if (l.others.length) flags.push(el('div', { class: 'fl' }, icon('equals'), 'Igual de barato en ' + joinNames(l.others.map((o) => o.name))));
    return el('li', null,
      el('div', { class: 'n', text: l.p.name }),
      el('div', { class: 'pr', text: money(r.cost) }),
      el('button', { class: 'rm', type: 'button', 'aria-label': 'Quitar «' + l.p.name + '» del carrito', onclick: () => PT.cart.toggle(l.p.id) }, icon('xmark')),
      el('div', { class: 'm' }, el('div', { text: meta.join(' · ') }), flags));
  }

  function storeNode(g) {
    const head = el('div', { class: 'sg-head' },
      PT.img.node(PT.calc.storeLogo(g.name), g.name, 'rd sm'),
      el('div', { class: 'who' }, el('b', { text: g.name }),
        el('div', { class: 'sub' },
          el('span', { class: 't', text: plural(g.lines.length, 'producto', 'productos') + (g.loc ? ' · ' + g.loc.label : '') }),
          g.loc ? el('a', { href: g.loc.url, target: '_blank', rel: 'noopener', text: 'Cómo llegar' }) : null)),
      el('div', { class: 'amt', text: money(g.subtotal) }));
    return el('section', { class: 'sg' }, head, el('ul', { class: 'cl card' }, g.lines.map(lineNode)));
  }

  // Comprar todo en una sola tienda: solo se muestran las tiendas que tienen todos tus productos
  function singlesNode(plan) {
    const rows = plan.singles.filter((s) => s.complete).slice(0, 3);
    const sec = el('section', { class: 'sec' }, el('h3', { text: '¿Prefieres ir a una sola tienda?' }));
    if (!rows.length) {
      sec.append(el('p', { class: 'cap', text: 'Ninguna tienda tiene todos tus productos registrados, así que conviene dividir la compra.' }));
      return sec;
    }
    sec.append(el('p', { class: 'cap', text: 'Lo que pagarías comprando todo en la misma tienda, y cuánto más es que dividir.' }));
    const ul = el('ul', { class: 'cmp card' });
    rows.forEach((s) => {
      ul.append(el('li', null,
        PT.img.node(PT.calc.storeLogo(s.name), s.name, 'rd sm'),
        el('div', { class: 'who' }, el('b', { text: s.name }), el('span', { text: 'Tiene todos tus productos' })),
        el('div', { class: 'amt' }, el('b', { text: money(s.total) }),
          el('span', { class: 'tag more', text: s.extra > 0 ? '+' + money(s.extra) + ' más' : 'Igual que dividir' }))));
    });
    sec.append(ul);
    return sec;
  }

  function render(h) {
    if (h.closing) return;
    const y = h.body.scrollTop;
    const body = h.body;
    clear(body);
    const plan = PT.cart.plan();
    if (!plan.lines.length) {
      body.append(el('div', { class: 'empty' },
        el('div', { class: 'big' }, icon('cart-shopping')),
        el('h2', { text: 'Tu carrito está vacío' }),
        el('p', { text: 'Toca el carrito en un producto para sumarlo. Aquí verás en qué tienda sale más barato cada uno.' }),
        el('button', { class: 'btn', type: 'button', onclick: () => h.close() }, 'Ver productos')));
      return;
    }
    const sum = el('div', { class: 'card pad cart-sum' },
      el('div', { class: 'd-sub', text: plural(plan.lines.length, 'producto', 'productos') + ' en ' + plural(plan.stores.length, 'tienda', 'tiendas') }),
      el('div', { class: 'd-price', text: money(plan.total) }),
      el('div', { class: 'd-sub', text: 'Total estimado si compras cada producto donde sale más barato.' }));
    if (plan.savings >= 0.01) {
      sum.append(el('div', { class: 'save' }, icon('circle-check'), 'Ahorras ' + money(plan.savings) + ' frente a donde los compraste la última vez.'));
    }
    body.append(sum);

    body.append(el('section', { class: 'sec' }, el('h3', { text: 'Dónde comprar' }),
      el('p', { class: 'cap', text: 'Cada producto, en la tienda donde sale más barato. Los precios son de tus registros.' })));
    plan.stores.forEach((g) => body.append(storeNode(g)));
    if (plan.stores.length > 1) body.append(singlesNode(plan));
    body.scrollTop = y;
  }

  function open() {
    let unsub = null;
    ui.openSheet({
      title: 'Carrito',
      actions: [{
        icon: 'trash', label: 'Vaciar el carrito',
        onClick: () => {
          if (!PT.cart.count()) { ui.toast('El carrito ya está vacío.'); return; }
          const before = PT.cart.clear();
          ui.toast('Carrito vacío', { action: 'Deshacer', onAction: () => PT.cart.restore(before) });
        }
      }],
      refresh: (h) => render(h),
      onClose: () => { if (unsub) unsub(); },
      build: (h) => { render(h); unsub = PT.cart.subscribe(() => render(h)); }
    });
  }

  ui.cart = { open };
})(window);
