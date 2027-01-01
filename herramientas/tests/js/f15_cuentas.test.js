// Usuarios locales: alta, contraseña inicial de un solo uso, sesión, progreso aislado y herencia del progreso anterior.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { pbkdf2Sync } = require("node:crypto");
const { cargarWeb, datosMini } = require("./_sandbox.js");

const PROGRESO = "academia-abierta-policia-v1";
const OFICIALES = "academia-abierta-oficiales-v1";
const USUARIOS = "academia-abierta-usuarios-v1";

/* Abre la web como lo haría una pestaña: `disco` es localStorage y `pestana`, sessionStorage. */
function abrir(disco, pestana, mas) {
  const { meta, temas } = datosMini();
  return cargarWeb(Object.assign({ meta, temas, storage: disco, sesion: pestana || {}, cuentas: true, oficiales: true }, mas));
}
/* Alta y primer acceso completos. Devuelve {u, codigo}. */
async function estrenar(web, nombre, clave, heredar, recordar) {
  const C = web.AA.cuentas;
  const u = C.crear(nombre, heredar);
  const codigo = await C.cambiarClave(u.id, C.CLAVE_INICIAL, clave);
  C.abrirSesion(u.id, recordar);
  web.AA.store.abrir();
  return { u, codigo };
}
const progresoAntiguo = () => JSON.stringify({ v: 1, ids: 2, leidos: { 1: 5 }, preg: { q_01_01: { n: 3, ok: 2, last: 1, ts: 9 } }, tarj: {}, sims: [] });

test("sin haber entrado nadie no se muestra ni se guarda progreso", () => {
  const disco = { [PROGRESO]: progresoAntiguo() };
  const { AA } = abrir(disco);
  assert.equal(AA.cuentas.activo(), null);
  assert.equal(AA.store.totalLeidos(), 0);
  AA.store.marcarLeido(2, true);
  assert.deepEqual(Object.keys(disco), [PROGRESO]);
  assert.equal(disco[PROGRESO], progresoAntiguo());
});

test("la contraseña inicial obliga a cambiarla antes de abrir la sesión", async () => {
  const { AA } = abrir({});
  const C = AA.cuentas;
  const u = C.crear("  Ana   María ");
  assert.equal(u.nombre, "Ana María");
  await assert.rejects(C.comprobar(u.id, "otra"), /no es correcta/);
  assert.equal((await C.comprobar(u.id, C.CLAVE_INICIAL)).inicial, true);
  assert.throws(() => C.abrirSesion(u.id, true), /cambiar la contraseña/);
  assert.equal(C.activo(), null);
  await assert.rejects(C.cambiarClave(u.id, C.CLAVE_INICIAL, "corta"), /al menos 6/);
  await assert.rejects(C.cambiarClave(u.id, C.CLAVE_INICIAL, "Academia"), /distinta de la inicial/);
  await assert.rejects(C.cambiarClave(u.id, C.CLAVE_INICIAL, "ana maria"), /tu nombre/);
  await C.cambiarClave(u.id, C.CLAVE_INICIAL, "tricornio7");
  await assert.rejects(C.comprobar(u.id, C.CLAVE_INICIAL), /no es correcta/);
  assert.equal((await C.comprobar(u.id, "tricornio7")).inicial, false);
  C.abrirSesion(u.id, true);
  assert.equal(C.activo().nombre, "Ana María");
});

test("se guarda el PBKDF2 de la contraseña, nunca la contraseña ni el código", async () => {
  const disco = {};
  const { codigo } = await estrenar(abrir(disco), "Ana", "contraseña-ñ");
  const todo = JSON.stringify(disco);
  assert.ok(!todo.includes("contraseña-ñ") && !todo.includes(codigo) && !todo.includes(codigo.replace("-", "")));
  const { clave } = JSON.parse(disco[USUARIOS]).usuarios[0];
  assert.ok(clave.it >= 200000);
  assert.equal(clave.r, pbkdf2Sync("contraseña-ñ", clave.sal, clave.it, 32, "sha256").toString("hex"));
});

test("nombres: longitud y repetidos sin distinguir tildes ni mayúsculas", () => {
  const { AA } = abrir({});
  const C = AA.cuentas;
  const a = C.crear("Lucía");
  assert.throws(() => C.crear("lucia"), /Ya hay un usuario/);
  assert.throws(() => C.crear(" x "), /2 a 24/);
  assert.throws(() => C.crear("x".repeat(25)), /2 a 24/);
  const b = C.crear("Pablo");
  assert.throws(() => C.renombrar(b.id, "LUCÍA"), /Ya hay un usuario/);
  assert.equal(C.renombrar(a.id, "LUCÍA").nombre, "LUCÍA");
});

test("cada usuario tiene su propio progreso y sus propios exámenes", async () => {
  const disco = {};
  const ana = abrir(disco);
  await estrenar(ana, "Ana", "clave-de-ana");
  ana.AA.store.responder("q_01_01", true);
  ana.AA.store.commit();
  const examen = { formato: "academia-abierta-examen-v1", codigo: "P43", preguntas: [{ n: 1, enunciado: "¿?", opciones: ["a", "b", "c"], correcta: 0 }] };
  assert.equal(ana.AA.oficiales.importar(examen).length, 0);

  const pablo = abrir(disco); // otra pestaña, sin sesión
  assert.equal(pablo.AA.cuentas.activo(), null);
  await estrenar(pablo, "Pablo", "clave-de-pablo");
  assert.equal(pablo.AA.store.regPregunta("q_01_01"), null);
  assert.equal(pablo.AA.oficiales.listar().length, 0);
  pablo.AA.store.marcarLeido(2, true);

  // las dos pestañas siguen escribiendo cada una en lo suyo
  ana.AA.store.marcarLeido(1, true);
  assert.equal(pablo.AA.store.leido(1), false);
  const de = (web) => JSON.parse(disco[web.AA.cuentas.clave(PROGRESO)]);
  assert.deepEqual(Object.keys(de(ana).leidos), ["1"]);
  assert.deepEqual(Object.keys(de(pablo).leidos), ["2"]);
  pablo.AA.store.reiniciar();
  assert.equal(de(ana).preg.q_01_01.n, 1);
});

test("el progreso anterior a los usuarios pasa intacto a quien lo reclama y a nadie más", async () => {
  const oficiales = JSON.stringify({ examenes: { P43: { codigo: "P43", fecha: "2026-09-26", preguntas: [] } } });
  const disco = { [PROGRESO]: progresoAntiguo(), [OFICIALES]: oficiales };
  const web = abrir(disco);
  const C = web.AA.cuentas;
  assert.equal(JSON.stringify(C.sinAsignar()), JSON.stringify({ preguntas: 1, temas: 1, examenes: 1 }));

  await estrenar(web, "Amigo", "clave-amigo", false);
  assert.equal(web.AA.store.totalLeidos(), 0);
  assert.equal(disco[PROGRESO], progresoAntiguo()); // sigue esperando dueño
  assert.ok(C.sinAsignar());

  const dueno = abrir(disco);
  await estrenar(dueno, "Dueña", "clave-duena", true);
  assert.equal(dueno.AA.store.leido(1), true);
  assert.equal(dueno.AA.store.regPregunta("q_01_01").n, 3);
  assert.equal(dueno.AA.oficiales.listar().length, 1);
  assert.equal(dueno.AA.cuentas.sinAsignar(), null);
  await estrenar(abrir(disco), "Tercero", "clave-tercero", true); // ya tiene dueña: no se hereda dos veces
  assert.equal(JSON.parse(disco[USUARIOS]).usuarios.filter((u) => u.heredado).length, 1);
});

test("al heredar se migran los ids antiguos y una copia antigua se sigue importando", async () => {
  const { meta, temas } = datosMini();
  const hash = cargarWeb({ meta, temas }).AA.hash;
  const antiguo = JSON.stringify({ v: 1, leidos: {}, preg: { ["1." + hash("Pregunta uno")]: { n: 4, ok: 4, last: 1, ts: 7 } }, tarj: {}, sims: [] });
  const web = abrir({ [PROGRESO]: antiguo });
  await estrenar(web, "Ana", "clave-de-ana", true);
  assert.equal(web.AA.store.regPregunta("q_01_01").n, 4);
  const otra = abrir({});
  await estrenar(otra, "Ana", "clave-de-ana");
  otra.AA.store.importar(antiguo);
  assert.equal(otra.AA.store.regPregunta("q_01_01").n, 4);
});

test("sesión recordada, de pestaña y cierre de sesión", async () => {
  const disco = {}, p1 = {};
  const a = abrir(disco, p1);
  const { u } = await estrenar(a, "Ana", "clave-de-ana", false, false);
  assert.equal(abrir(disco, p1).AA.cuentas.activo().id, u.id); // al recargar la pestaña
  assert.equal(abrir(disco, {}).AA.cuentas.activo(), null); // en otra pestaña
  a.AA.cuentas.salir();
  assert.equal(abrir(disco, p1).AA.cuentas.activo(), null);

  a.AA.cuentas.abrirSesion(u.id, true);
  const b = abrir(disco, {});
  assert.equal(b.AA.cuentas.activo().id, u.id);
  assert.equal(b.AA.cuentas.sesionVigente(), true);
  a.AA.cuentas.salir();
  assert.equal(b.AA.cuentas.sesionVigente(), false);
});

test("el código de recuperación permite cambiar la contraseña y se renueva", async () => {
  const web = abrir({});
  const C = web.AA.cuentas;
  const { u, codigo } = await estrenar(web, "Ana", "clave-de-ana");
  assert.match(codigo, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await assert.rejects(C.recuperar(u.id, "AAAA-AAAA", "clave-nueva"), /código/);
  const nuevo = await C.recuperar(u.id, " " + codigo.toLowerCase().replace("-", " "), "clave-nueva");
  await C.comprobar(u.id, "clave-nueva");
  await assert.rejects(C.comprobar(u.id, "clave-de-ana"), /no es correcta/);
  await assert.rejects(C.recuperar(u.id, codigo, "clave-tercera"), /código/);
  assert.notEqual(nuevo, codigo);
});

test("eliminar un usuario exige su contraseña y no toca el progreso de los demás", async () => {
  const disco = { [PROGRESO]: progresoAntiguo() };
  const ana = abrir(disco);
  const { u } = await estrenar(ana, "Ana", "clave-de-ana", true);
  const pablo = abrir(disco);
  const p = await estrenar(pablo, "Pablo", "clave-de-pablo");
  pablo.AA.store.marcarLeido(2, true);
  const deAna = disco[PROGRESO];
  await assert.rejects(ana.AA.cuentas.eliminar(p.u.id, "clave-de-ana"), /no es correcta/);
  await ana.AA.cuentas.eliminar(p.u.id, "clave-de-pablo");
  assert.equal(pablo.AA.cuentas.sesionVigente(), false);
  assert.ok(!Object.keys(disco).some((k) => k.includes(p.u.id)));
  assert.equal(disco[PROGRESO], deAna);
  assert.equal(ana.AA.store.leido(1), true);
  await ana.AA.cuentas.eliminar(u.id, "clave-de-ana");
  assert.deepEqual(Object.keys(disco), [USUARIOS]);
});

test("sin Web Crypto no hay usuarios y se usa el progreso de siempre", () => {
  const disco = { [PROGRESO]: progresoAntiguo() };
  const { AA } = abrir(disco, {}, { cuentas: false });
  assert.equal(AA.cuentas.disponibles(), false);
  assert.equal(AA.store.leido(1), true);
  AA.store.marcarLeido(2, true);
  assert.deepEqual(Object.keys(JSON.parse(disco[PROGRESO]).leidos), ["1", "2"]);
});

test("con usuarios creados, un almacenamiento lleno no abre el progreso sin contraseña", async () => {
  const disco = { [PROGRESO]: progresoAntiguo() };
  await estrenar(abrir(disco), "Ana", "clave-de-ana", true);
  const lleno = new Proxy(disco, { set() { throw new Error("QuotaExceededError"); } });
  const { AA } = abrir(lleno);
  assert.equal(AA.cuentas.disponibles(), true);
  assert.equal(AA.store.leido(1), false);
  const { id } = AA.cuentas.listar()[0];
  await AA.cuentas.comprobar(id, "clave-de-ana");
  AA.cuentas.abrirSesion(id, true); // se puede entrar aunque no quepa nada más
  AA.store.abrir();
  assert.equal(AA.store.leido(1), true);
});
