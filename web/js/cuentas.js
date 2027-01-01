/* Usuarios de este navegador: alta, contraseña, sesión y qué clave de localStorage usa cada uno. Sin DOM (las pantallas
   están en acceso.js).

   Todo es local: sirve para que varias personas compartan un navegador sin mezclar su progreso, no para proteger datos
   de alguien con acceso al dispositivo (el progreso no va cifrado). Las contraseñas no se guardan, solo su resumen
   PBKDF2. Lo que comprueba una contraseña devuelve una promesa. */
(function () {
  var AA = window.AA;
  var K_USUARIOS = "academia-abierta-usuarios-v1";
  var K_SESION = "academia-abierta-sesion-v1";
  var K_PROGRESO = "academia-abierta-policia-v1";
  var K_OFICIALES = "academia-abierta-oficiales-v1";
  var CLAVE_INICIAL = "academia"; // pública a propósito: solo sirve hasta el primer acceso, que obliga a cambiarla
  var CLAVE_MIN = 6;
  var NOMBRE_MIN = 2, NOMBRE_MAX = 24;
  var ITERACIONES = 210000;
  var COLORES = ["a", "b", "c", "accent"];
  var LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I/L

  /* ---------- Almacenamiento ---------- */
  function leer(almacen, k) {
    try { return JSON.parse(window[almacen].getItem(k) || "null"); } catch (e) { return null; }
  }
  function borrar(almacen, k) {
    try { window[almacen].removeItem(k); } catch (e) {}
  }
  function cargar() {
    var o = leer("localStorage", K_USUARIOS);
    return o && Array.isArray(o.usuarios) ? o : { v: 1, usuarios: [] };
  }
  function guardar(o) {
    try { localStorage.setItem(K_USUARIOS, JSON.stringify(o)); }
    catch (e) { throw new Error("No se ha podido guardar en este navegador (almacenamiento lleno o bloqueado)."); }
  }
  function buscar(o, id) {
    return o.usuarios.filter(function (u) { return u.id === id; })[0] || null;
  }
  /* Lee la lista, aplica `cambio` al usuario y la guarda: siempre sobre lo último, por si hay otra pestaña abierta. */
  function modificar(id, cambio) {
    var o = cargar();
    var u = buscar(o, id);
    if (!u) throw new Error("Ese usuario ya no existe en este navegador.");
    cambio(u, o);
    guardar(o);
    return publico(u);
  }
  function publico(u) {
    return { id: u.id, nombre: u.nombre, color: u.color, creado: u.creado, ultimo: u.ultimo || 0, inicial: !!u.inicial };
  }

  /* Sin almacenamiento o sin Web Crypto (p. ej. http:// en una red local) no hay usuarios: la web funciona como si
     fuera de una sola persona, con la clave de progreso de siempre. Si ya hay usuarios, un almacenamiento lleno no
     puede abrir el progreso de nadie sin contraseña. */
  var disponible = null;
  function disponibles() {
    if (disponible === null) {
      disponible = !!(window.crypto && window.crypto.subtle && window.crypto.getRandomValues && window.TextEncoder);
      if (disponible && !cargar().usuarios.length) {
        try {
          localStorage.setItem(K_USUARIOS + ":prueba", "1");
          localStorage.removeItem(K_USUARIOS + ":prueba");
        } catch (e) { disponible = false; }
      }
    }
    return disponible;
  }

  /* ---------- Contraseñas ---------- */
  function hex(bytes) {
    return Array.prototype.map.call(bytes, function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join("");
  }
  function azar(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
  function resumen(texto, sal, iteraciones) {
    var enc = new TextEncoder();
    var subtle = window.crypto.subtle;
    return subtle.importKey("raw", enc.encode(texto.normalize("NFC")), "PBKDF2", false, ["deriveBits"]).then(function (k) {
      return subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(sal), iterations: iteraciones }, k, 256);
    }).then(function (bits) { return hex(new Uint8Array(bits)); });
  }
  function sellar(texto) {
    var sal = hex(azar(16));
    return resumen(texto, sal, ITERACIONES).then(function (r) { return { sal: sal, it: ITERACIONES, r: r }; });
  }
  function coincide(texto, sello) {
    if (!sello) return Promise.resolve(false);
    return resumen(texto, sello.sal, sello.it).then(function (r) { return r === sello.r; });
  }
  function codigoNuevo() {
    var s = "";
    while (s.length < 8) {
      var b = azar(1)[0];
      if (b < LETRAS.length * 8) s += LETRAS.charAt(b % LETRAS.length); // descarta el resto para no sesgar
    }
    return s.slice(0, 4) + "-" + s.slice(4);
  }
  function normCodigo(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  /* Motivo por el que una contraseña nueva no vale, o "" si vale. */
  function validarClave(nueva, nombre) {
    var s = String(nueva || "");
    if (s.length < CLAVE_MIN) return "La contraseña debe tener al menos " + CLAVE_MIN + " caracteres.";
    if (AA.norm(s) === CLAVE_INICIAL) return "Elige una contraseña distinta de la inicial.";
    if (nombre && AA.norm(s) === AA.norm(nombre)) return "La contraseña no puede ser tu nombre.";
    return "";
  }
  function limpiarNombre(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function validarNombre(o, nombre, salvo) {
    if (nombre.length < NOMBRE_MIN || nombre.length > NOMBRE_MAX) return "Escribe un nombre de " + NOMBRE_MIN + " a " + NOMBRE_MAX + " caracteres.";
    var repetido = o.usuarios.some(function (u) { return u.id !== salvo && AA.norm(u.nombre) === AA.norm(nombre); });
    return repetido ? "Ya hay un usuario con ese nombre en este navegador." : "";
  }

  function comprobar(id, clave) {
    var u = buscar(cargar(), id);
    if (!u) return Promise.reject(new Error("Ese usuario ya no existe en este navegador."));
    var ok = u.inicial ? Promise.resolve(clave === CLAVE_INICIAL) : coincide(String(clave || ""), u.clave);
    return ok.then(function (bien) {
      if (!bien) throw new Error("La contraseña no es correcta.");
      return u;
    });
  }
  /* Guarda la contraseña nueva y devuelve un código de recuperación nuevo (el anterior deja de valer). */
  function ponerClave(id, nueva) {
    var codigo = codigoNuevo();
    return Promise.all([sellar(String(nueva)), sellar(normCodigo(codigo))]).then(function (s) {
      modificar(id, function (u) {
        u.clave = s[0];
        u.codigo = s[1];
        delete u.inicial;
      });
      return codigo;
    });
  }

  /* ---------- Sesión ----------
     Recordada (localStorage) o solo de esta pestaña (sessionStorage). El usuario de una página no cambia mientras está
     abierta: al salir se recarga, para que no quede en memoria nada del anterior. */
  var actual = null; // {id, recordada}
  function leerSesion() {
    var s = leer("sessionStorage", K_SESION);
    var l = leer("localStorage", K_SESION);
    var o = cargar();
    function vale(x) { var u = x && buscar(o, x.id); return !!u && !u.inicial; }
    if (vale(s)) return { id: s.id, recordada: false };
    if (vale(l)) return { id: l.id, recordada: true };
    return null;
  }
  if (disponibles()) actual = leerSesion();

  AA.cuentas = {
    CLAVE_INICIAL: CLAVE_INICIAL,
    NOMBRE_MAX: NOMBRE_MAX,
    disponibles: disponibles,
    validarClave: validarClave,
    /* Usuarios de este navegador, el último que entró primero. */
    listar: function () {
      return cargar().usuarios.map(publico).sort(function (a, b) { return b.ultimo - a.ultimo || a.creado - b.creado; });
    },
    activo: function () {
      var u = actual && buscar(cargar(), actual.id);
      return u ? publico(u) : null;
    },
    /* Clave de localStorage de `base` para el usuario activo, o null si nadie ha entrado. Quien heredó el progreso
       anterior a los usuarios sigue usando la clave original: no se copia ni se mueve nada. */
    clave: function (base) {
      if (!disponibles()) return base;
      var u = actual && buscar(cargar(), actual.id);
      if (!u) return null;
      return u.heredado ? base : base + ":" + u.id;
    },
    /* Progreso guardado antes de que hubiera usuarios y todavía sin dueño: {preguntas, temas, examenes} o null. */
    sinAsignar: function () {
      if (cargar().usuarios.some(function (u) { return u.heredado; })) return null;
      var p = leer("localStorage", K_PROGRESO);
      var of = leer("localStorage", K_OFICIALES);
      var hayProgreso = !!p && p.v === 1;
      var examenes = Object.keys((of && of.examenes) || {}).length;
      if (!hayProgreso && !examenes) return null;
      return {
        preguntas: hayProgreso ? Object.keys(p.preg || {}).length : 0,
        temas: hayProgreso ? Object.keys(p.leidos || {}).length : 0,
        examenes: examenes,
      };
    },
    /* Alta con la contraseña inicial. Con `heredar`, el progreso sin dueño pasa a ser suyo. */
    crear: function (nombre, heredar) {
      var o = cargar();
      nombre = limpiarNombre(nombre);
      var err = validarNombre(o, nombre);
      if (err) throw new Error(err);
      var u = { id: "u" + hex(azar(6)), nombre: nombre, color: COLORES[o.usuarios.length % COLORES.length], creado: Date.now(), inicial: true };
      if (heredar && this.sinAsignar()) u.heredado = true;
      o.usuarios.push(u);
      guardar(o);
      return publico(u);
    },
    /* Comprueba la contraseña → usuario. Si `inicial`, hay que cambiarla antes de poder abrir la sesión. */
    comprobar: function (id, clave) { return comprobar(id, clave).then(publico); },
    abrirSesion: function (id, recordar) {
      var u = buscar(cargar(), id);
      if (!u) throw new Error("Ese usuario ya no existe en este navegador.");
      if (u.inicial) throw new Error("Antes de entrar tienes que cambiar la contraseña inicial.");
      actual = { id: id, recordada: false };
      // con el almacenamiento lleno se puede entrar igual: la sesión dura hasta que se cierre la página
      try {
        window[recordar ? "localStorage" : "sessionStorage"].setItem(K_SESION, JSON.stringify({ id: id }));
        actual.recordada = !!recordar;
        if (recordar) borrar("sessionStorage", K_SESION);
        modificar(id, function (x) { x.ultimo = Date.now(); });
      } catch (e) {}
    },
    /* Cierra la sesión del usuario activo (quien llama recarga la página). */
    salir: function () {
      if (!actual) return;
      borrar("sessionStorage", K_SESION);
      var l = leer("localStorage", K_SESION);
      if (l && l.id === actual.id) borrar("localStorage", K_SESION);
      actual = null;
    },
    /* false si en otra pestaña se ha borrado este usuario o se ha cerrado su sesión recordada. */
    sesionVigente: function () {
      if (!actual) return true;
      if (!buscar(cargar(), actual.id)) return false;
      var l = leer("localStorage", K_SESION);
      return !actual.recordada || (!!l && l.id === actual.id);
    },
    /* → promesa con el código de recuperación nuevo */
    cambiarClave: function (id, vieja, nueva) {
      return comprobar(id, vieja).then(function (u) {
        var err = validarClave(nueva, u.nombre);
        if (err) throw new Error(err);
        return ponerClave(id, nueva);
      });
    },
    recuperar: function (id, codigo, nueva) {
      var u = buscar(cargar(), id);
      if (!u) return Promise.reject(new Error("Ese usuario ya no existe en este navegador."));
      return coincide(normCodigo(codigo), u.codigo).then(function (bien) {
        if (!bien) throw new Error("El código de recuperación no es correcto.");
        var err = validarClave(nueva, u.nombre);
        if (err) throw new Error(err);
        return ponerClave(id, nueva);
      });
    },
    renombrar: function (id, nombre) {
      nombre = limpiarNombre(nombre);
      return modificar(id, function (u, o) {
        var err = validarNombre(o, nombre, id);
        if (err) throw new Error(err);
        u.nombre = nombre;
      });
    },
    /* Borra el usuario, su progreso y sus exámenes importados. */
    eliminar: function (id, clave) {
      return comprobar(id, clave).then(function (u) {
        var o = cargar();
        o.usuarios = o.usuarios.filter(function (x) { return x.id !== id; });
        guardar(o);
        [K_PROGRESO, K_OFICIALES].forEach(function (base) { borrar("localStorage", u.heredado ? base : base + ":" + id); });
        if (actual && actual.id === id) AA.cuentas.salir();
      });
    },
  };
})();
