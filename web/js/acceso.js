/* Pantallas de acceso (selector de usuario, alta, contraseña) y vista «Mi cuenta». La lógica está en cuentas.js. */
(function () {
  var AA = window.AA;
  var h = AA.h;
  var V = (AA.vistas = AA.vistas || {});
  var C = AA.cuentas;

  /* Círculo con la inicial del usuario. */
  AA.avatar = function (u, clase) {
    return h("span", { class: "avatar avatar--" + u.color + (clase ? " " + clase : ""), "aria-hidden": "true" }, u.nombre.charAt(0).toUpperCase());
  };

  /* ---------- Piezas de formulario ---------- */
  var serie = 0;
  function campo(etiqueta, attrs, ayuda) {
    var id = "acceso-" + ++serie;
    var input = h("input", Object.assign({ id: id, class: "field", type: "text", "aria-describedby": ayuda ? id + "-ayuda" : null }, attrs));
    var caja = h("div", { class: "campo-fila" }, input);
    if (attrs.type === "password") {
      var ver = h("button", { type: "button", class: "btn btn--ghost", "aria-pressed": "false", "aria-label": "Mostrar la contraseña", onclick: function () {
        var oculta = input.type === "password";
        input.type = oculta ? "text" : "password";
        ver.textContent = oculta ? "Ocultar" : "Mostrar";
        ver.setAttribute("aria-pressed", oculta ? "true" : "false");
      } }, "Mostrar");
      caja.appendChild(ver);
    }
    return { input: input, nodo: h("div", { class: "campo" }, h("label", { for: id }, etiqueta), caja,
      ayuda ? h("small", { class: "muted", id: id + "-ayuda" }, ayuda) : null) };
  }
  /* Nombre de usuario oculto: lo usan los gestores de contraseñas para saber de quién es la contraseña. */
  function campoUsuario(u) {
    return h("input", { type: "text", autocomplete: "username", value: u.nombre, class: "sr", tabindex: "-1", "aria-hidden": "true", readonly: true });
  }
  /* Formulario: `enviar` devuelve un valor o una promesa; si falla, muestra el motivo y deja volver a intentarlo. */
  function formulario(hijos, boton, enviar, clase) {
    var error = h("p", { class: "form-error", role: "alert", hidden: true });
    var btn = h("button", { type: "submit", class: "btn " + (clase || "btn--primary") }, boton);
    var ocupado = false;
    function fallo(e) {
      ocupado = false;
      btn.disabled = false;
      error.textContent = (e && e.message) || "Algo ha fallado. Inténtalo de nuevo.";
      error.hidden = false;
    }
    return h("form", { class: "stack", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      if (ocupado) return;
      ocupado = true;
      btn.disabled = true;
      error.hidden = true;
      var r;
      try { r = enviar(); } catch (err) { fallo(err); return; }
      Promise.resolve(r).then(function () { ocupado = false; btn.disabled = false; }, fallo);
    } }, hijos, error, btn);
  }
  /* Contraseña nueva repetida, con las comprobaciones que no necesitan leer nada guardado. */
  function camposNueva(u) {
    var n = campo("Contraseña nueva", { type: "password", autocomplete: "new-password" }, "Al menos 6 caracteres. No uses una que ya tengas en otro sitio.");
    var r = campo("Repite la contraseña nueva", { type: "password", autocomplete: "new-password" });
    return { nodos: [n.nodo, r.nodo], primero: n.input, valor: function () {
      var err = C.validarClave(n.input.value, u.nombre);
      if (!err && n.input.value !== r.input.value) err = "Las dos contraseñas no coinciden.";
      if (err) throw new Error(err);
      return n.input.value;
    } };
  }
  function cajaCodigo(codigo) {
    return h("div", { class: "codigo-caja" }, h("strong", { class: "codigo mono" }, codigo),
      h("button", { type: "button", class: "btn btn--sm", onclick: function () { AA.copy(codigo, "Código copiado"); } }, "Copiar"));
  }

  /* ---------- Pantallas de acceso ---------- */
  var raiz = null, alEntrar = null;

  function pantalla(titulo, texto, cuerpo, foco) {
    raiz.textContent = "";
    var t = h("h1", { class: "page-title", tabindex: "-1" }, titulo);
    raiz.appendChild(h("div", { class: "acceso" },
      h("div", { class: "acceso-marca" },
        h("div", { class: "brand" }, h("b", {}, "Academia Abierta"), h("small", {}, "Policía Nacional · Escala Básica")),
        AA.botonTema()),
      h("main", { class: "card card--raised acceso-caja" }, t, texto ? h("p", { class: "lead" }, texto) : null, cuerpo),
      h("p", { class: "acceso-pie muted" }, "Los usuarios y su progreso se guardan solo en este navegador: no se envían a ningún servidor ni aparecen en tus otros dispositivos.")));
    (foco || t).focus();
    window.scrollTo(0, 0);
  }
  function enlaceVolver(texto, fn) {
    return h("button", { type: "button", class: "btn btn--ghost", onclick: fn }, texto);
  }
  function ultimoAcceso(u) {
    if (u.inicial) return "Pendiente del primer acceso";
    var n = AA.diasEntre(AA.isoDia(u.ultimo), AA.isoDia(Date.now()));
    return "Último acceso: " + (n <= 0 ? "hoy" : n === 1 ? "ayer" : AA.fecha(AA.isoDia(u.ultimo)));
  }

  function elegir() {
    var lista = C.listar();
    if (!lista.length) { alta(); return; }
    pantalla("¿Quién va a estudiar?", "Elige tu usuario para seguir donde lo dejaste.", [
      h("ul", { class: "usuarios" }, lista.map(function (u) {
        return h("li", {}, h("button", { type: "button", class: "usuario", onclick: function () { entrar(u); } },
          AA.avatar(u), h("span", { class: "usuario-txt" }, h("strong", {}, u.nombre), h("small", {}, ultimoAcceso(u)))));
      })),
      h("button", { type: "button", class: "btn", onclick: alta }, "Añadir usuario"),
    ]);
  }

  function describir(p) {
    var partes = [];
    if (p.preguntas) partes.push(AA.plural(p.preguntas, "pregunta respondida", "preguntas respondidas"));
    if (p.temas) partes.push(AA.plural(p.temas, "tema leído", "temas leídos"));
    if (p.examenes) partes.push(AA.plural(p.examenes, "examen importado", "exámenes importados"));
    return partes.length ? " (" + partes.join(", ") + ")" : "";
  }
  function alta() {
    var primero = !C.listar().length;
    var previo = C.sinAsignar();
    var nombre = campo("Tu nombre", { autocomplete: "nickname", maxlength: C.NOMBRE_MAX }, "Es el que aparecerá al entrar. Puedes usar un apodo.");
    var mio = previo ? h("input", { type: "checkbox", checked: primero }) : null;
    pantalla(primero ? "Crea tu usuario" : "Añadir usuario",
      "Cada usuario tiene su contraseña y su propio progreso: tests, tarjetas, guía, racha y marcas.", [
        formulario([
          nombre.nodo,
          previo ? h("label", { class: "acceso-check acceso-previo" }, mio,
            h("span", {}, h("strong", {}, "El progreso guardado en este navegador es mío"), h("small", {},
              "Hay progreso de antes de que existieran los usuarios" + describir(previo) + ". Si lo marcas, pasa a tu usuario; si no, se conserva hasta que alguien lo reclame al crear el suyo."))) : null,
        ], "Crear usuario", function () { entrar(C.crear(nombre.input.value, !!mio && mio.checked)); }),
        primero ? null : enlaceVolver("Volver", elegir),
      ], nombre.input);
  }

  function entrar(u) {
    var clave = campo("Contraseña", { type: "password", autocomplete: u.inicial ? "off" : "current-password" });
    // en un navegador con varios usuarios, recordar la sesión dejaría entrar a los demás sin contraseña
    var recordar = h("input", { type: "checkbox", checked: C.listar().length === 1 });
    pantalla("Hola, " + u.nombre, null, [
      u.inicial ? h("p", { class: "notice" }, "Es tu primer acceso. Tu contraseña inicial es ", h("strong", { class: "mono" }, C.CLAVE_INICIAL),
        "; al entrar te pediremos que la cambies por una tuya.") : null,
      formulario([
        campoUsuario(u), clave.nodo,
        h("label", { class: "acceso-check" }, recordar, h("span", {}, "Mantener la sesión iniciada en este navegador")),
      ], "Entrar", function () {
        return C.comprobar(u.id, clave.input.value).then(function (x) {
          if (x.inicial) estrenar(x, clave.input.value, recordar.checked);
          else dentro(x, recordar.checked);
        }, function (e) { clave.input.select(); throw e; });
      }),
      h("div", { class: "row" }, enlaceVolver("Cambiar de usuario", elegir),
        u.inicial ? null : enlaceVolver("He olvidado la contraseña", function () { olvidada(u); })),
    ], clave.input);
  }

  function estrenar(u, inicial, recordar) {
    var nueva = camposNueva(u);
    pantalla("Elige tu contraseña", "Sustituye a la inicial y la usarás a partir de ahora para entrar.", [
      formulario([campoUsuario(u), nueva.nodos], "Guardar y continuar", function () {
        return C.cambiarClave(u.id, inicial, nueva.valor()).then(function (codigo) { mostrarCodigo(u, codigo, recordar); });
      }),
    ], nueva.primero);
  }
  function olvidada(u) {
    var codigo = campo("Código de recuperación", { autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "XXXX-XXXX" },
      "El que te dimos al elegir la contraseña.");
    var nueva = camposNueva(u);
    pantalla("Recuperar el acceso", "Con tu código puedes poner una contraseña nueva sin perder el progreso.", [
      formulario([campoUsuario(u), codigo.nodo, nueva.nodos], "Cambiar la contraseña", function () {
        return C.recuperar(u.id, codigo.input.value, nueva.valor()).then(function (c) { mostrarCodigo(u, c, false); });
      }),
      enlaceVolver("Volver", function () { entrar(u); }),
    ], codigo.input);
  }
  function mostrarCodigo(u, codigo, recordar) {
    pantalla("Guarda tu código de recuperación", "Si olvidas la contraseña, es la única forma de volver a entrar en tu usuario. Apúntalo o cópialo: no se vuelve a mostrar.", [
      cajaCodigo(codigo),
      h("button", { type: "button", class: "btn btn--primary", onclick: function () { dentro(u, recordar); } }, "Lo he guardado, entrar"),
    ]);
  }
  function dentro(u, recordar) {
    C.abrirSesion(u.id, recordar);
    raiz.textContent = "";
    alEntrar();
  }

  /* Muestra el selector en `app` y llama a `fn` cuando alguien entra. */
  AA.acceso = {
    montar: function (app, fn) {
      raiz = app;
      alEntrar = fn;
      elegir();
    },
    /* Se recarga la página para que no quede en memoria nada del usuario anterior (un test a medias, filtros…). */
    salir: function () {
      C.salir();
      try { location.hash = ""; } catch (e) {}
      location.reload();
    },
  };

  /* ---------- Vista «Mi cuenta» ---------- */
  V.cuenta = function () {
    var u = C.activo();
    var root = h("div");
    if (!u) {
      root.appendChild(h("h1", { class: "page-title" }, "Mi cuenta"));
      root.appendChild(h("p", { class: "notice section" }, "Este navegador no permite tener usuarios: la web funciona con un único progreso."));
      return root;
    }
    root.appendChild(h("div", { class: "cuenta-cab" }, AA.avatar(u, "avatar--grande"),
      h("div", {}, h("div", { class: "eyebrow" }, "Mi cuenta"), h("h1", { class: "page-title" }, u.nombre))));
    root.appendChild(h("section", { class: "section card stack" },
      h("h2", { class: "sec-title" }, "Sesión"),
      h("p", {}, "Al salir vuelves al selector de usuario. Tu progreso ya está guardado."),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn btn--primary", onclick: AA.acceso.salir }, "Cerrar sesión o cambiar de usuario"))));

    var nombre = campo("Nombre", { autocomplete: "nickname", maxlength: C.NOMBRE_MAX, value: u.nombre });
    root.appendChild(h("section", { class: "section card cuenta-form" },
      h("h2", { class: "sec-title" }, "Nombre"),
      formulario([nombre.nodo], "Guardar nombre", function () {
        C.renombrar(u.id, nombre.input.value);
        AA.actualizarUsuario();
        AA.go("cuenta");
        AA.toast("Nombre guardado");
      }, "btn--normal")));

    var vieja = campo("Contraseña actual", { type: "password", autocomplete: "current-password" });
    var nueva = camposNueva(u);
    var secClave = h("section", { class: "section card cuenta-form" },
      h("h2", { class: "sec-title" }, "Contraseña"),
      formulario([campoUsuario(u), vieja.nodo, nueva.nodos], "Cambiar contraseña", function () {
        return C.cambiarClave(u.id, vieja.input.value, nueva.valor()).then(function (codigo) {
          secClave.textContent = "";
          var aviso = h("p", { tabindex: "-1" }, h("strong", {}, "Contraseña cambiada. "), "Este es tu código de recuperación nuevo; el anterior ya no vale y este no se vuelve a mostrar.");
          AA.append(secClave, [h("h2", { class: "sec-title" }, "Contraseña"), h("div", { class: "stack" }, aviso, cajaCodigo(codigo))]);
          aviso.focus();
        });
      }, "btn--normal"));
    root.appendChild(secClave);

    root.appendChild(h("section", { class: "section card stack" },
      h("h2", { class: "sec-title" }, "Dónde está tu progreso"),
      h("p", {}, "Solo en este navegador. Para seguir en otro dispositivo, crea allí tu usuario y restaura la copia de seguridad que encontrarás en Progreso."),
      h("p", { class: "muted" }, "La contraseña evita mezclar el progreso entre quienes comparten este navegador, pero no lo cifra: alguien con acceso al dispositivo y conocimientos técnicos podría leerlo."),
      h("div", { class: "row" }, h("a", { class: "btn btn--sm", href: "#progreso" }, "Ir a Progreso"))));

    var conf = campo("Contraseña, para confirmar", { type: "password", autocomplete: "off" });
    root.appendChild(h("section", { class: "section card cuenta-form" },
      h("h2", { class: "sec-title" }, "Eliminar usuario"),
      h("p", { class: "muted", style: "margin-bottom:12px" }, "Borra de este navegador tu usuario, tu progreso y tus exámenes importados. No se puede deshacer: si dudas, guarda antes una copia de seguridad."),
      formulario([conf.nodo], "Eliminar mi usuario y su progreso", function () {
        return C.eliminar(u.id, conf.input.value).then(AA.acceso.salir);
      }, "btn--danger")));
    return root;
  };
})();
