// Capa de datos. Dos versiones con las mismas funciones:
//   almacenFirebase: Firestore + Authentication, con caché para trabajar sin señal
//   almacenDemo:     datos locales del equipo (IndexedDB), para probar
//
// guardar(ops): cada op es {col, id, data} (reemplaza), {col, id, parcial, evento}
// (actualiza campos y agrega un evento al historial) o {col, id, borrar:true}.

const nuevoId = () => {
  const b = crypto.getRandomValues(new Uint8Array(15));
  return [...b].map(x => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"[x % 56]).join("");
};

const idDispositivo = (() => {
  let id;
  try {
    id = localStorage.getItem("insp-dispositivo");
    if (!id) localStorage.setItem("insp-dispositivo", (id = "D-" + nuevoId().slice(0, 8)));
  } catch { id = "D-" + nuevoId().slice(0, 8); }
  return id;
})();

const quitarVacios = o => JSON.parse(JSON.stringify(o));

/* ---------- Firebase ---------- */
async function almacenFirebase(cfg, alError) {
  const base = "https://www.gstatic.com/firebasejs/10.14.1/";
  const [A, U, F] = await Promise.all(["app", "auth", "firestore"].map(m => import(`${base}firebase-${m}.js`)));
  const app = A.initializeApp(cfg);
  const auth = U.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    });
  } catch { db = F.getFirestore(app); }

  return {
    modo: "firebase",
    sesion: cb => U.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null)),
    entrar: (email, clave) => U.signInWithEmailAndPassword(auth, email, clave),
    salir: () => U.signOut(auth),
    recuperar: email => U.sendPasswordResetEmail(auth, email),
    // Crea la cuenta con una app secundaria para no cerrar la sesión del administrador.
    // La clave inicial es aleatoria: la persona define la suya con el correo que recibe.
    async crearCuenta(email) {
      const otra = A.initializeApp(cfg, "alta-" + Date.now());
      try {
        const c = await U.createUserWithEmailAndPassword(U.getAuth(otra), email, nuevoId() + nuevoId() + "a1!");
        return c.user.uid;
      } finally { await A.deleteApp(otra); }
    },
    oirDoc: (col, id, cb) => F.onSnapshot(F.doc(db, col, id),
      s => cb(s.exists() ? { id: s.id, ...s.data() } : null, s.metadata.fromCache), alError),
    oir(col, cb) {
      let q = F.collection(db, col);
      if (col === "inspecciones") q = F.query(q, F.orderBy("fecha", "desc"), F.limit(1000));
      // En áreas y checklists se avisa también cuando el servidor confirma lo que había en caché
      const op = { includeMetadataChanges: col === "areas" || col === "checklists" };
      return F.onSnapshot(q, op, s => cb(s.docs.map(d => ({ ...d.data(), id: d.id })), s.metadata.fromCache), alError);
    },
    // Sin señal la promesa queda pendiente hasta reconectar: por eso no se espera.
    guardar(ops) {
      const b = F.writeBatch(db);
      for (const o of ops) {
        const r = F.doc(db, o.col, o.id);
        if (o.borrar) b.delete(r);
        else if (o.parcial) b.update(r, { ...quitarVacios(o.parcial), ...(o.evento ? { historial: F.arrayUnion(quitarVacios(o.evento)) } : {}) });
        else b.set(r, quitarVacios(o.data));
      }
      b.commit().catch(alError);
    },
    async foto(id) {
      const s = await F.getDoc(F.doc(db, "fotos", id));
      return s.exists() ? s.data().data : null;
    },
  };
}

/* ---------- Demostración ---------- */
async function almacenDemo() {
  const mem = new Map(); // "col/id" -> registro
  let idb = null;
  try {
    idb = await new Promise((ok, mal) => {
      const r = indexedDB.open("inspecciones-packing", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("datos");
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => mal(r.error);
      setTimeout(() => mal(new Error("tiempo")), 2500);
    });
    await new Promise((ok, mal) => {
      const c = idb.transaction("datos").objectStore("datos").openCursor();
      c.onsuccess = () => { const k = c.result; if (!k) return ok(); mem.set(k.key, k.value); k.continue(); };
      c.onerror = () => mal(c.error);
    });
  } catch { idb = null; }

  const oyentes = [];
  const lista = col => [...mem].filter(([k]) => k.startsWith(col + "/")).map(([, v]) => v);
  const api = {
    modo: "demo",
    nuevo: mem.size === 0,
    sesion: cb => cb({ uid: "demo", email: "demo" }),
    oirDoc: (col, id, cb) => cb(mem.get(col + "/" + id) || null, false),
    oir(col, cb) {
      const o = { col, cb };
      oyentes.push(o);
      cb(lista(col), false);
      return () => oyentes.splice(oyentes.indexOf(o), 1);
    },
    guardar(ops) {
      let tienda = null;
      try { tienda = idb?.transaction("datos", "readwrite").objectStore("datos"); } catch { /* solo memoria */ }
      for (const o of ops) {
        const k = o.col + "/" + o.id;
        if (o.borrar) { mem.delete(k); tienda?.delete(k); continue; }
        const v = o.parcial ? { ...mem.get(k), ...quitarVacios(o.parcial) } : { ...quitarVacios(o.data), id: o.id };
        if (o.evento) v.historial = [...(v.historial || []), quitarVacios(o.evento)];
        mem.set(k, v);
        tienda?.put(v, k);
      }
      const cols = new Set(ops.map(o => o.col));
      oyentes.filter(o => cols.has(o.col)).forEach(o => o.cb(lista(o.col), false));
    },
    foto: async id => mem.get("fotos/" + id)?.data || null,
    vaciar() {
      api.guardar([...mem.keys()].map(k => ({ col: k.split("/")[0], id: k.split("/")[1], borrar: true })));
    },
  };
  return api;
}
