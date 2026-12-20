/* stores.js - tiendas y sucursales (los datos; las pantallas están en ui-stores.js y ui-form.js)

   Una tienda  = { key, name, logo, branches:[ { id, name, addr, maps, note } ] }
   Un registro de precio guarda su tienda (texto) y, si tiene, la sucursal:
       { ..., store:'Soriana', branch:'<id de la sucursal>', addr:'Lincoln' }
   "addr" es una copia del nombre de la sucursal (para copias de seguridad viejas y como respaldo).

   Las ubicaciones que ya habías escrito a mano en tus registros se convierten solas en sucursales
   (ensure), sin borrar ni cambiar nada de lo que escribiste. */
(function (global) {
  'use strict';
  const PT = (global.PT = global.PT || {});
  const { uid, norm } = PT.u;
  const skey = (s) => norm(s);
  const state = () => PT.state;
  const trim = (s) => String(s == null ? '' : s).trim();

  const rec = (name) => state().stores.get(skey(name)) || null;
  const branchesOf = (r) => (r && Array.isArray(r.branches) ? r.branches : []);

  // Solo enlaces http(s): nunca se usa algo como "javascript:..." que alguien haya pegado
  const safeUrl = (u) => { const t = trim(u); return /^https?:\/\/\S+$/i.test(t) ? t : ''; };

  // Busca una sucursal por su nombre o por su dirección (sin importar mayúsculas, acentos ni apóstrofes)
  function findBranch(r, text) {
    const n = norm(text);
    if (!n) return null;
    const list = branchesOf(r);
    return list.find((b) => norm(b.name) === n) || list.find((b) => b.addr && norm(b.addr) === n) || null;
  }

  function mapsUrl(b, storeName) {
    const own = safeUrl(b.maps);
    if (own) return own;
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(trim(storeName) + ' ' + b.name + (b.addr ? ', ' + b.addr : ''));
  }

  // Dónde se compró un registro: { branch, label, addr, note, url } o null si no hay ubicación
  function where(e) {
    if (!e) return null;
    const r = rec(e.store);
    const b = r && e.branch ? branchesOf(r).find((x) => x.id === e.branch) : null;
    if (b) return { branch: b, label: b.name, addr: b.addr || '', note: b.note || '', url: mapsUrl(b, e.store) };
    const t = trim(e.addr);
    if (!t) return null;
    return { branch: null, label: t, addr: '', note: '', url: mapsUrl({ name: t, addr: '', maps: '' }, e.store) };
  }

  // Crea la tienda si no existe (sin guardarla todavía) y se asegura de que tenga su lista de sucursales
  function ensureRec(name) {
    const key = skey(name);
    let r = state().stores.get(key);
    if (!r) { r = { key, name: trim(name), logo: null, branches: [] }; state().stores.set(key, r); }
    if (!Array.isArray(r.branches)) r.branches = [];
    return r;
  }

  // La sucursal que se sugiere al escribir una tienda: la última donde compraste; si no hay, la primera
  function defaultBranch(storeName) {
    const r = rec(storeName);
    const list = branchesOf(r);
    if (!list.length) return null;
    const key = skey(storeName);
    let best = null, t = -1;
    state().products.forEach((p) => p.entries.forEach((e) => {
      if (!e.branch || skey(e.store) !== key) return;
      const b = list.find((x) => x.id === e.branch);
      const d = new Date(e.date).getTime();
      if (b && d > t) { best = b; t = d; }
    }));
    return best || list[0];
  }

  // Todas las sucursales de todas las tiendas (para sugerir cuando aún no se escribe la tienda)
  function allBranches() {
    const out = [];
    state().stores.forEach((r) => branchesOf(r).forEach((b) => out.push({ store: r.name, b })));
    const c = new Intl.Collator('es', { sensitivity: 'base' });
    return out.sort((a, b) => c.compare(a.b.name, b.b.name) || c.compare(a.store, b.store));
  }

  // Cuántos registros de precio usan una sucursal
  function usage(key, id) {
    let n = 0;
    state().products.forEach((p) => p.entries.forEach((e) => { if (e.branch === id && skey(e.store) === key) n++; }));
    return n;
  }

  // Al guardar un precio: encuentra la sucursal que escribiste o la crea. Devuelve la sucursal (o null si no escribiste nada)
  async function link(storeName, text) {
    const t = trim(text);
    if (!t) return null;
    const r = ensureRec(storeName);
    let b = findBranch(r, t);
    if (!b) { b = { id: uid(), name: t, addr: '', maps: '', note: '' }; r.branches.push(b); }
    await PT.db.saveStore(r);
    return b;
  }

  const cleanBranch = (d) => ({ name: trim(d.name), addr: trim(d.addr), maps: trim(d.maps), note: trim(d.note) });

  async function addBranch(storeName, data) {
    const r = ensureRec(storeName);
    const b = Object.assign({ id: uid() }, cleanBranch(data));
    r.branches.push(b);
    await PT.db.saveStore(r);
    return b;
  }

  async function updateBranch(key, id, data) {
    const r = state().stores.get(key);
    const b = branchesOf(r).find((x) => x.id === id);
    if (!b) return null;
    Object.assign(b, cleanBranch(data));
    await PT.db.saveStore(r);
    // La copia del nombre en los registros se mantiene al día
    const touched = new Set();
    state().products.forEach((p) => p.entries.forEach((e) => { if (e.branch === id && e.addr !== b.name) { e.addr = b.name; touched.add(p); } }));
    if (touched.size) await PT.db.saveProducts([...touched]);
    return b;
  }

  // Borra una sucursal. Los precios se quedan, pero sin sucursal. Devuelve una función para deshacer.
  async function removeBranch(key, id) {
    const r = state().stores.get(key);
    const i = branchesOf(r).findIndex((b) => b.id === id);
    if (i < 0) return null;
    const [b] = r.branches.splice(i, 1);
    const touched = new Set(), was = [];
    state().products.forEach((p) => p.entries.forEach((e) => {
      if (e.branch === id) { was.push({ e, addr: e.addr }); delete e.branch; e.addr = ''; touched.add(p); }
    }));
    await PT.db.saveStore(r);
    if (touched.size) await PT.db.saveProducts([...touched]);
    return async () => {
      r.branches.splice(Math.min(i, r.branches.length), 0, b);
      was.forEach((w) => { w.e.branch = id; w.e.addr = w.addr; });
      await PT.db.saveStore(r);
      if (touched.size) await PT.db.saveProducts([...touched]);
    };
  }

  async function createStore(name) {
    const existed = !!rec(name);
    const r = ensureRec(name);
    await PT.db.saveStore(r);
    return { rec: r, existed };
  }

  // Cambia el nombre de una tienda en todos sus registros. Si ya existe otra con ese nombre, se juntan.
  async function renameStore(oldKey, newName) {
    const name = trim(newName);
    if (!name) throw new Error('Escribe el nombre de la tienda.');
    const newKey = skey(name);
    let src = state().stores.get(oldKey);
    if (!src) {
      let found = null;
      state().products.forEach((p) => p.entries.forEach((e) => { if (!found && skey(e.store) === oldKey) found = e.store; }));
      src = { key: oldKey, name: found || name, logo: null, branches: [] };
    }
    if (!Array.isArray(src.branches)) src.branches = [];
    const idMap = new Map();
    let dst, merged = false;
    if (newKey === oldKey) {
      src.name = name; dst = src;
      await PT.db.saveStore(dst);
    } else {
      const other = state().stores.get(newKey);
      if (other) {
        merged = true;
        dst = ensureRec(other.name);
        src.branches.forEach((b) => {
          const same = findBranch(dst, b.name) || (b.addr ? findBranch(dst, b.addr) : null);
          if (same) idMap.set(b.id, same.id); else dst.branches.push(b);
        });
        if (!dst.logo && src.logo) dst.logo = src.logo;
        dst.name = other.name;
      } else {
        dst = { key: newKey, name, logo: src.logo || null, branches: src.branches };
      }
      await PT.db.saveStore(dst);
      await PT.db.removeStore(oldKey);
    }
    const touched = new Set();
    state().products.forEach((p) => p.entries.forEach((e) => {
      if (skey(e.store) !== oldKey) return;
      e.store = dst.name;
      if (e.branch && idMap.has(e.branch)) e.branch = idMap.get(e.branch);
      touched.add(p);
    }));
    if (touched.size) await PT.db.saveProducts([...touched]);
    return { key: dst.key, name: dst.name, merged };
  }

  // Solo se puede borrar una tienda que no tenga precios
  async function deleteStore(key) {
    const used = state().products.some((p) => p.entries.some((e) => skey(e.store) === key));
    if (used) return false;
    await PT.db.removeStore(key);
    return true;
  }

  // Convierte en sucursales las ubicaciones que ya estaban escritas en los registros y arregla enlaces rotos.
  // Se puede ejecutar las veces que sea: si todo está en orden no cambia nada.
  async function ensure() {
    const prods = new Set(), stores = new Set();
    // De los más nuevos a los más viejos: si una ubicación se escribió de varias formas, el nombre de la sucursal es la forma más reciente
    const all = [];
    state().products.forEach((p) => p.entries.forEach((e) => all.push({ p, e })));
    all.sort((a, b) => new Date(b.e.date) - new Date(a.e.date));
    all.forEach(({ p, e }) => {
      const key = skey(e.store);
      let r = state().stores.get(key);
      if (e.branch) {
        if (r && branchesOf(r).some((b) => b.id === e.branch)) return;
        delete e.branch; prods.add(p);                       // la sucursal ya no existe
      }
      const text = trim(e.addr);
      if (!text) return;
      if (!r) r = ensureRec(e.store);
      if (!Array.isArray(r.branches)) r.branches = [];
      let b = findBranch(r, text);
      if (!b) { b = { id: uid(), name: text, addr: '', maps: '', note: '' }; r.branches.push(b); }
      e.branch = b.id;
      stores.add(r); prods.add(p);
    });
    if (stores.size) await PT.db.saveStores([...stores]);
    if (prods.size) await PT.db.saveProducts([...prods]);
    return { products: prods.size, stores: stores.size };
  }

  PT.stores = { rec, branchesOf, safeUrl, findBranch, mapsUrl, where, ensureRec, defaultBranch, allBranches, usage, link, addBranch, updateBranch, removeBranch, createStore, renameStore, deleteStore, ensure };
})(window);
