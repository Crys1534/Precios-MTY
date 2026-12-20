/* ui-stores.js - pestaña Tiendas: lista, editar una tienda y sus sucursales */
(function (global) {
  'use strict';
  const PT = (global.PT = global.PT || {});
  const ui = PT.ui;
  const { el, icon, clear, ago, plural, norm, uid } = PT.u;
  const calc = PT.calc;
  const S = PT.stores;
  const state = () => PT.state;

  const field = (label, input, id, hint) => el('div', { class: 'field' }, el('label', { for: id, text: label }), input, hint ? el('div', { class: 'hint', text: hint }) : null);

  // ---------- Sucursal: crear o editar ----------
  function openBranch(key, storeName, id) {
    const cur = id ? S.branchesOf(state().stores.get(key)).find((b) => b.id === id) : null;
    if (id && !cur) return;
    const fid = 'b' + uid();
    const f = {
      name: el('input', { id: fid + 'n', type: 'text', autocomplete: 'off', autocapitalize: 'words', maxlength: 200, placeholder: 'Ej. Lincoln' }),
      addr: el('input', { id: fid + 'a', type: 'text', autocomplete: 'off', autocapitalize: 'words', maxlength: 200, placeholder: 'Calle, número, colonia' }),
      maps: el('input', { id: fid + 'm', type: 'text', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none', maxlength: 500, placeholder: 'https://maps.app.goo.gl/…' }),
      note: el('textarea', { id: fid + 't', rows: 3, maxlength: 300, placeholder: 'Ej. Abre hasta las 10 pm. Entrada por el estacionamiento.' })
    };
    if (cur) { f.name.value = cur.name; f.addr.value = cur.addr || ''; f.maps.value = cur.maps || ''; f.note.value = cur.note || ''; }
    const err = el('div', { class: 'err', role: 'alert', hidden: true });
    const showErr = (msg, input) => { err.textContent = msg; err.hidden = false; if (input) { input.focus(); input.closest('.field').classList.add('bad'); } };

    const form = el('form', { id: fid, novalidate: true, autocomplete: 'off' },
      el('div', { class: 'fine', style: { marginBottom: '14px' }, text: 'Sucursal de ' + storeName }),
      field('Nombre de la sucursal', f.name, fid + 'n', 'Como la reconozcas: la colonia, la calle o el centro comercial.'),
      field('Dirección (opcional)', f.addr, fid + 'a'),
      field('Enlace de Google Maps (opcional)', f.maps, fid + 'm', 'Si lo pegas, «Cómo llegar» abre justo ese lugar.'),
      field('Notas (opcional)', f.note, fid + 't'),
      err);
    if (cur) {
      form.append(el('a', { class: 'btn ghost block', href: S.mapsUrl(cur, storeName), target: '_blank', rel: 'noopener' }, icon('location-dot'), 'Ver en Maps'));
    }

    const handle = ui.openSheet({
      title: cur ? 'Editar sucursal' : 'Nueva sucursal', closeIcon: 'xmark', foot: true,
      focus: cur ? null : '#' + fid + 'n',
      actions: cur ? [{ icon: 'trash', label: 'Borrar sucursal', onClick: removeIt }] : [],
      build: (h) => {
        h.body.append(form);
        h.foot.append(el('button', { class: 'btn grow', type: 'submit', form: fid, text: 'Guardar sucursal' }));
      }
    });

    async function removeIt() {
      try {
        const undo = await S.removeBranch(key, id);
        if (!undo) return;
        handle.close();
        ui.changed();
        ui.toast('Sucursal borrada', { action: 'Deshacer', onAction: () => undo().then(() => ui.changed()) });
      } catch (ex) { console.error(ex); ui.toast('No se pudo borrar. Intenta de nuevo.'); }
    }

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.hidden = true;
      form.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
      const data = { name: f.name.value, addr: f.addr.value, maps: f.maps.value, note: f.note.value };
      if (!data.name.trim()) return showErr('Ponle un nombre a la sucursal, por ejemplo la colonia o la calle.', f.name);
      const dup = S.branchesOf(state().stores.get(key)).find((b) => b.id !== id && norm(b.name) === norm(data.name));
      if (dup) return showErr('Ya tienes una sucursal con ese nombre en esta tienda.', f.name);
      if (data.maps.trim() && !S.safeUrl(data.maps)) return showErr('El enlace debe empezar con https://', f.maps);
      const btn = handle.foot.querySelector('button');
      btn.disabled = true;
      try {
        if (cur) await S.updateBranch(key, id, data); else await S.addBranch(storeName, data);
        handle.close();
        ui.changed();
        ui.toast('Sucursal guardada');
      } catch (ex) {
        console.error(ex);
        btn.disabled = false;
        showErr('No se pudo guardar. Revisa que haya espacio en el teléfono e intenta de nuevo.');
      }
    });
  }

  // ---------- Tienda: crear o cambiar el nombre ----------
  function openStoreForm(key, done) {
    const idx = key ? calc.storeIndex().get(key) : null;
    const fid = 's' + uid();
    const input = el('input', { id: fid + 'n', type: 'text', autocomplete: 'off', autocapitalize: 'words', maxlength: 80, placeholder: 'Ej. Soriana' });
    input.value = idx ? idx.name : '';
    const hint = el('div', { class: 'hint', hidden: true });
    const err = el('div', { class: 'err', role: 'alert', hidden: true });
    const wrap = el('div', { class: 'field' }, el('label', { for: fid + 'n', text: 'Nombre de la tienda' }), input, hint);
    const showErr = (msg) => { err.textContent = msg; err.hidden = false; input.focus(); wrap.classList.add('bad'); };
    const clash = () => { const k = norm(input.value); return k && k !== key && calc.storeIndex().has(k); };
    input.addEventListener('input', () => {
      err.hidden = true; wrap.classList.remove('bad');
      hint.hidden = !(key && clash());
      hint.textContent = 'Ya tienes una tienda con ese nombre: al guardar se juntarán sus precios y sucursales.';
    });
    const form = el('form', { id: fid, novalidate: true, autocomplete: 'off' }, wrap, err);
    const handle = ui.openSheet({
      title: key ? 'Editar tienda' : 'Nueva tienda', closeIcon: 'xmark', foot: true,
      focus: key ? null : '#' + fid + 'n',
      build: (h) => {
        h.body.append(form);
        h.foot.append(el('button', { class: 'btn grow', type: 'submit', form: fid, text: key ? 'Guardar cambios' : 'Guardar tienda' }));
      }
    });
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.hidden = true;
      const name = input.value.trim();
      if (!name) return showErr('Escribe el nombre de la tienda.');
      const btn = handle.foot.querySelector('button');
      btn.disabled = true;
      try {
        if (key) {
          const r = await S.renameStore(key, name);
          if (done) done(r.key);
          handle.close(); ui.changed();
          ui.toast(r.merged ? 'Se juntaron las dos tiendas' : 'Guardado');
        } else {
          const r = await S.createStore(name);
          // La hoja nueva se abre cuando esta termine de cerrarse (en web, cerrar y abrir a la vez cierra la equivocada)
          handle.onClose = () => setTimeout(() => {
            ui.changed();
            openStore(r.rec.key);
            if (r.existed) ui.toast('Ya tenías esa tienda');
          }, 0);
          handle.close();
        }
      } catch (ex) {
        console.error(ex);
        btn.disabled = false;
        showErr('No se pudo guardar. Intenta de nuevo.');
      }
    });
  }

  // ---------- Tienda: logo, sucursales y datos ----------
  function openStore(startKey) {
    let key = startKey;
    const logoInput = el('input', { type: 'file', accept: 'image/*', hidden: true });
    logoInput.addEventListener('change', async () => {
      const file = logoInput.files && logoInput.files[0];
      logoInput.value = '';
      if (!file) return;
      try { setLogo(await PT.img.store(file, PT.img.LOGO)); }
      catch (ex) { ui.toast('No pude leer esa imagen. Prueba con otra.'); }
    });
    async function setLogo(ref) {
      const idx = calc.storeIndex().get(key);
      const rec = S.ensureRec(idx ? idx.name : key);
      rec.logo = ref;
      await PT.db.saveStore(rec);
      ui.changed();
    }

    function render(h) {
      const idx = calc.storeIndex().get(key);
      if (!idx) { h.close(); return; }
      h.setTitle(idx.name);
      clear(h.body);
      let cheapest = 0;
      state().products.forEach((p) => { if (calc.summarize(p).rows.some((r) => r.cheapest && r.key === key)) cheapest++; });
      const fileName = el('input', { type: 'text', placeholder: 'soriana.png', autocomplete: 'off', autocapitalize: 'none', id: 'logoFile' });
      fileName.value = idx.logo && idx.logo.t === 'file' ? idx.logo.name : '';

      // Sucursales
      const branches = S.branchesOf(state().stores.get(key));
      const list = el('ul', { class: 'rows card' });
      branches.forEach((b) => {
        const used = S.usage(key, b.id);
        const sub = (b.addr || (S.safeUrl(b.maps) ? 'Ubicación con enlace de Maps' : 'Sin dirección todavía')) + (used ? ' · ' + plural(used, 'precio', 'precios') : '');
        list.append(el('li', null, el('button', { class: 'row', type: 'button', dataset: { branch: b.id } },
          el('span', { class: 'ico' }, icon('location-dot')),
          el('div', { class: 'txt' }, el('b', { text: b.name }), el('span', { text: sub })),
          icon('chevron-right', 'go'))));
      });
      list.addEventListener('click', (ev) => { const b = ev.target.closest('.row'); if (b) openBranch(key, idx.name, b.dataset.branch); });

      h.body.append(
        el('div', { style: { display: 'grid', justifyItems: 'center', gap: '14px', marginBottom: '20px' } },
          PT.img.node(idx.logo, idx.name, 'rd lg'),
          el('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' } },
            el('button', { class: 'btn ghost', type: 'button', onclick: () => logoInput.click() }, icon('image'), idx.logo ? 'Cambiar logo' : 'Elegir logo'),
            idx.logo ? el('button', { class: 'btn ghost', type: 'button', onclick: () => setLogo(null) }, 'Quitar logo') : null)),
        logoInput,
        el('section', { class: 'sec', style: { marginTop: 0 } },
          el('h3', { text: 'Sucursales' }),
          el('p', { class: 'cap', text: branches.length ? 'Al escribir esta tienda en un producto se llena su sucursal; la más reciente sale primero.' : 'Agrega dónde compras. Al escribir esta tienda en un producto se llenará la sucursal sola.' }),
          branches.length ? list : null,
          el('button', { class: 'btn ghost block', type: 'button', style: { marginTop: branches.length ? '10px' : '0' }, onclick: () => openBranch(key, idx.name, null) }, icon('plus'), 'Agregar sucursal')),
        el('div', { class: 'sect', text: 'Resumen' }),
        el('div', { class: 'card' },
          el('div', { class: 'stat' }, el('span', { text: 'Productos con precio aquí' }), el('b', { text: String(idx.products) })),
          el('div', { class: 'stat' }, el('span', { text: 'Precios registrados' }), el('b', { text: String(idx.entries) })),
          el('div', { class: 'stat' }, el('span', { text: 'Es la más barata en' }), el('b', { text: plural(cheapest, 'producto', 'productos') })),
          el('div', { class: 'stat' }, el('span', { text: 'Último precio' }), el('b', { text: idx.last ? ago(new Date(idx.last).toISOString()) : '-' }))),
        el('div', { class: 'sect', text: 'Usar un archivo del proyecto' }),
        el('form', { class: 'field', onsubmit: (ev) => { ev.preventDefault(); const v = fileName.value.trim(); if (v) setLogo({ t: 'file', name: v }); } },
          el('label', { for: 'logoFile', text: 'Nombre del archivo en la carpeta images/' }), fileName,
          el('div', { class: 'hint', text: 'Para logos que agregues al proyecto, por ejemplo soriana.png.' }),
          el('button', { class: 'btn ghost', type: 'submit', style: { marginTop: '10px' }, text: 'Usar este archivo' })));
    }

    const idx0 = calc.storeIndex().get(key);
    const actions = [{ icon: 'pen', label: 'Editar tienda', onClick: () => openStoreForm(key, (nk) => { key = nk; }) }];
    if (idx0 && idx0.entries === 0) {
      actions.push({ icon: 'trash', label: 'Borrar tienda', onClick: async () => {
        const copy = state().stores.get(key);
        const ok = await S.deleteStore(key);
        if (!ok) { ui.toast('No se puede borrar: tiene precios registrados.'); return; }
        handle.close();
        ui.changed();
        ui.toast('Tienda borrada', { action: 'Deshacer', onAction: () => { if (copy) PT.db.saveStore(copy).then(() => ui.changed()); } });
      } });
    }
    const handle = ui.openSheet({ title: '', actions, refresh: (h) => render(h), build: (h) => render(h) });
  }

  // ---------- Pestaña Tiendas ----------
  ui.views.stores = {
    mount(top, view) {
      const idx = calc.storeIndex();
      const list = [...idx.values()].filter((s) => s.entries > 0 || s.branches > 0);
      top.append(el('div', { class: 'top-row' }, el('h1', { text: 'Tiendas' }),
        el('div', { class: 'top-tools' },
          el('span', { class: 'sub', text: list.length ? plural(list.length, 'tienda', 'tiendas') : '' }),
          el('button', { class: 'icon-btn top-btn', type: 'button', 'aria-label': 'Agregar tienda', title: 'Agregar tienda', onclick: () => openStoreForm(null) }, icon('plus')))));
      const wrap = el('div', { class: 'wrap' });
      if (!list.length) {
        wrap.append(el('div', { class: 'empty' }, el('div', { class: 'big' }, icon('store')), el('h2', { text: 'Aún no hay tiendas' }),
          el('p', { text: 'Aparecen aquí cuando guardas un precio. También puedes agregarlas tú, con su logo y sus sucursales.' }),
          el('button', { class: 'btn', type: 'button', onclick: () => openStoreForm(null) }, icon('plus'), 'Agregar tienda')));
      } else {
        list.sort((a, b) => b.last - a.last);
        const ul = el('ul', { class: 'rows card' });
        list.forEach((s) => {
          const bits = [s.entries ? plural(s.products, 'producto', 'productos') : 'Sin precios todavía'];
          if (s.branches) bits.push(plural(s.branches, 'sucursal', 'sucursales'));
          if (s.last) bits.push(ago(new Date(s.last).toISOString()));
          ul.append(el('li', null, el('button', { class: 'row', type: 'button', dataset: { key: s.key } },
            PT.img.node(s.logo, s.name, 'rd'),
            el('div', { class: 'txt' }, el('b', { text: s.name }), el('span', { text: bits.join(' · ') })),
            icon('chevron-right', 'go'))));
        });
        ul.addEventListener('click', (ev) => { const b = ev.target.closest('.row'); if (b) openStore(b.dataset.key); });
        wrap.append(ul);
      }
      view.append(wrap);
    },
    refresh() { const v = ui.viewEl(); const t = document.querySelector('.top'); clear(t); clear(v); this.mount(t, v); }
  };

  ui.stores = { open: openStore };
})(window);
