import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {validate} from '../backend/validation.js';

const CHAT = /^https:\/\/wa\.me\/51944795791\?text=/;
const REGISTERED = /Vacante registrada\. Confirme por WhatsApp para terminar/;
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../public/index.html');
const ETAPAS_JS = read('../public/js/etapas.js');
const LANDING_JS = read('../public/js/landing.js');
const RESERVA_JS = read('../public/js/reserva.js');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function setup({saveSucceeds = true, url = 'http://localhost:3000', beforeSave, landing = false} = {}) {
  const dom = new JSDOM(html, {url, runScripts: 'outside-only', pretendToBeVisual: true});
  const {window} = dom, doc = window.document;
  window.scrollTo = () => {};
  window.Element.prototype.scrollIntoView = () => {};
  window.matchMedia = () => ({matches: false, addEventListener() {}});
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const submissions = [];
  const chats = [];
  window.fetch = async (path, options) => {
    const body = JSON.parse(options.body);
    if (path === '/api/dni') return new Response(JSON.stringify({dni: body.dni, nombre: 'CONTACTO ' + body.dni, direccion: ''}));
    if (path === '/api/matriculas') {
      submissions.push({body, headers: options.headers});
      await beforeSave?.();
      if (!saveSucceeds) return new Response(JSON.stringify({error: 'Google Sheets no confirmó el registro.'}), {status: 502});
      return new Response(JSON.stringify({ok: true}), {headers: {'Content-Type': 'application/json'}});
    }
    throw new Error('Ruta inesperada: ' + path);
  };
  window.eval(ETAPAS_JS);
  if (landing) window.eval(LANDING_JS);
  // reserva.js es 'use strict': se expone el generador del mensaje desde el mismo eval para probarlo.
  window.eval(RESERVA_JS + '\nwindow.whatsappMessage=whatsappMessage;');
  for (const id of ['#whatsapp-open', '#whatsapp-chat']) {
    doc.querySelector(id).addEventListener('click', e => { e.preventDefault(); chats.push({href: e.currentTarget.href, target: e.currentTarget.target}); });
  }
  const fill = (target, value, event = 'input') => {
    const el = typeof target === 'string' ? doc.querySelector(target) : target;
    el.value = value;
    el.dispatchEvent(new window.Event(event, {bubbles: true}));
  };
  return {dom, window, doc, fill, submissions, chats};
}

const step = doc => doc.querySelector('#reserva-form').dataset.step;
const status = doc => doc.querySelector('#status').textContent;
const label = doc => doc.querySelector('#submit-label').textContent;
const dialog = doc => doc.querySelector('#whatsapp');
const messageOf = href => decodeURIComponent(href.replace(CHAT, ''));
const next = doc => doc.querySelector(`.step[data-step="${step(doc)}"] [data-next]`).click();
async function until(check, what) {
  for (let i = 0; i < 200 && !check(); i++) await sleep(5);
  assert.ok(check(), what);
}

function fillStudents({doc, fill}, list = [{nombre: 'ESTUDIANTE UNO', dni: '70000001', actual: 'i5'}]) {
  list.forEach((student, index) => {
    if (index > 0) doc.querySelector('#add-student').click();
    const group = doc.querySelectorAll('#students .student')[index];
    fill(group.querySelector('[data-key=nombre]'), student.nombre);
    fill(group.querySelector('[data-key=dni]'), student.dni);
    if (student.actual) fill(group.querySelector('[data-key=actual]'), student.actual, 'change');
  });
}
function fillFamily({fill}, {fatherDni = '00054321'} = {}) {
  fill('#primary [data-key=dni]', '00012345'); fill('#primary [data-key=celular]', '900000000');
  if (fatherDni) { fill('#secondary [data-key=dni]', fatherDni); fill('#secondary [data-key=celular]', '911111111'); }
  fill('[name=correo]', 'prueba@example.com'); fill('[name=direccion]', 'Dirección de demostración');
}
// Recorre los tres pasos con datos válidos.
async function reachConfirm(ctx, {students, consent = true} = {}) {
  fillStudents(ctx, students);
  next(ctx.doc);
  assert.equal(step(ctx.doc), '2');
  fillFamily(ctx);
  next(ctx.doc);
  await until(() => step(ctx.doc) === '3', 'llega al paso de confirmación');
  ctx.doc.querySelector('[name=consentimiento]').checked = consent;
}
async function submit(doc, expected) {
  doc.querySelector('.action-area [type=submit]').click();
  await until(() => expected.test(status(doc)), `estado esperado ${expected}, recibido «${status(doc)}»`);
}

for (const url of ['http://localhost:3000', 'https://reserva.example']) {
  test(`(${url}) tres pasos: guarda como alumno promovido con el grado 2027 y abre WhatsApp`, async t => {
    const ctx = setup({url});
    const {dom, doc, submissions, chats} = ctx;
    t.after(() => dom.window.close());
    await reachConfirm(ctx, {students: [
      {nombre: 'HIJA DE INICIAL', dni: '70000001', actual: 'i5'},
      {nombre: 'HIJO DE PRIMARIA', dni: '70000002', actual: 'p6'}
    ]});
    // El resumen muestra a qué grado pasa cada uno.
    assert.match(doc.querySelector('#summary').textContent, /HIJA DE INICIAL.*Pasa a 1\.º grado de Primaria/);
    assert.match(doc.querySelector('#summary').textContent, /HIJO DE PRIMARIA.*Pasa a 1\.º año de Secundaria/);
    await submit(doc, REGISTERED);
    assert.equal(submissions.length, 1);
    const {body, headers} = submissions[0];
    assert.match(headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
    assert.equal(body.tipo, 'promovido');
    assert.deepEqual(body.estudiantes.map(s => [s.nombre, s.dni, s.nivel, s.grado]), [
      ['HIJA DE INICIAL', '70000001', 'Primaria', '1.º'],
      ['HIJO DE PRIMARIA', '70000002', 'Secundaria', '1.º']
    ]);
    assert.deepEqual(body.contactos.map(c => [c.parentesco, c.nombre, c.dni, c.celular]), [
      ['Madre', 'CONTACTO 00012345', '00012345', '900000000'],
      ['Padre', 'CONTACTO 00054321', '00054321', '911111111']
    ]);
    assert.doesNotThrow(() => validate(body), 'el servidor acepta los datos tal como salen del formulario');
    assert.equal(label(doc), 'Confirmar por WhatsApp');
    assert.equal(doc.querySelector('#delivery').hidden, false);
    assert.equal(dialog(doc).open, true);
    const href = doc.querySelector('#whatsapp-open').href;
    assert.match(href, CHAT);
    const message = messageOf(href);
    assert.equal(doc.querySelector('#whatsapp-message').textContent, message);
    assert.match(message, /^Hola, colegio La Católica\. Acabo de reservar en el portal la vacante 2027 para que mis hijos continúen/);
    assert.ok(message.includes('Nombre del estudiante: HIJA DE INICIAL\nDNI del estudiante: 70000001\nGrado actual: Inicial 5 años\nPasa a: 1.º grado de Primaria'));
    assert.ok(message.includes('Nombre del estudiante: HIJO DE PRIMARIA\nDNI del estudiante: 70000002\nGrado actual: 6.º grado de Primaria\nPasa a: 1.º año de Secundaria'));
    // Solo el saludo y los datos de cada estudiante: sin contactos ni códigos.
    assert.doesNotMatch(message, /Madre|Padre|CONTACTO|900000000|Código/);
    doc.querySelector('#whatsapp-open').click();
    assert.equal(chats.length, 1);
    assert.equal(chats[0].target, '_blank');
    assert.equal(dialog(doc).open, false);
    assert.match(status(doc), /Se abrió WhatsApp con su mensaje para el colegio \(\+51 944 795 791\)/);
    // El botón principal vuelve a mostrar el cuadro sin repetir la reserva.
    await submit(doc, /Se abrió WhatsApp/);
    assert.equal(dialog(doc).open, true);
    assert.equal(submissions.length, 1, 'no repite la reserva');
  });
}

test('etapas: cada grado pasa al siguiente y el servidor acepta todos los grados 2027', () => {
  const {dom, window} = setup();
  const {ETAPAS, siguiente} = window.LC;
  dom.window.close();
  assert.equal(ETAPAS.length, 14);
  assert.deepEqual([siguiente('i3').largo, siguiente('i5').largo, siguiente('p6').largo, siguiente('s4').largo], ['Inicial 4 años', '1.º grado de Primaria', '1.º año de Secundaria', '5.º año de Secundaria']);
  assert.equal(siguiente('s5'), null, '5.º de Secundaria egresa');
  for (const etapa of ETAPAS.slice(1)) {
    const data = {tipo: 'promovido', estudiantes: [{nombre: 'A', dni: '70000001', nivel: etapa.nivel, grado: etapa.grado}], contactos: [{parentesco: 'Madre', nombre: 'M', dni: '00000001', celular: '900000000'}, {parentesco: 'Padre', nombre: 'P', dni: '00000002', celular: '900000001'}], correo: 'a@b.pe', direccion: 'Dirección'};
    assert.doesNotThrow(() => validate(data), etapa.largo);
  }
});

test('portada: el selector muestra el grado 2027 y lleva al formulario con el grado ya elegido', async t => {
  const {dom, doc, window} = setup({landing: true});
  t.after(() => dom.window.close());
  const radio = doc.querySelector('input[name="etapa-hoy"][value="p6"]');
  radio.checked = true;
  radio.dispatchEvent(new window.Event('change', {bubbles: true}));
  assert.equal(doc.querySelector('#picker-value').textContent, '1.º año de Secundaria');
  assert.equal(doc.querySelector('#picker-cta').disabled, false);
  assert.equal(doc.querySelector('#picker-cta-label').textContent, 'Reservar vacante para 1.º de Secundaria');
  assert.match(doc.querySelector('#track-summary').textContent, /Le quedan 5 años/);
  assert.ok(doc.querySelector('.node[data-id="p6"]').classList.contains('is-current'));
  doc.querySelector('#picker-cta').click();
  const select = doc.querySelector('#students [data-key=actual]');
  assert.equal(select.value, 'p6');
  assert.equal(doc.querySelector('#students .next-grade').hidden, false);
  assert.match(doc.querySelector('#students .next-grade').textContent, /1\.º año de Secundaria/);
  // Los botones de «grandes cambios» hacen lo mismo.
  doc.querySelector('[data-etapa="i5"]').click();
  assert.equal(select.value, 'i5');
});

test('quien termina 5.º de Secundaria no tiene grado 2027: el selector lo felicita y el formulario no lo ofrece', async t => {
  const {dom, doc, window} = setup({landing: true});
  t.after(() => dom.window.close());
  const radio = doc.querySelector('input[name="etapa-hoy"][value="s5"]');
  radio.checked = true;
  radio.dispatchEvent(new window.Event('change', {bubbles: true}));
  assert.equal(doc.querySelector('#picker-value').textContent, 'Completó su trayectoria');
  assert.equal(doc.querySelector('#picker-cta').hidden, true);
  const options = [...doc.querySelectorAll('#students [data-key=actual] option')].map(option => option.value);
  assert.equal(options.includes('s5'), false);
  assert.equal(options.filter(Boolean).length, 13);
});

test('paso 1: sin grado o con DNI repetidos no avanza', t => {
  const ctx = setup();
  const {dom, doc} = ctx;
  t.after(() => dom.window.close());
  fillStudents(ctx, [{nombre: 'SIN GRADO', dni: '70000001'}]);
  next(doc);
  assert.equal(step(doc), '1');
  assert.match(status(doc), /Revise el campo «Grado que cursa en 2026»/);
  assert.equal(doc.querySelector('#students [data-key=actual]').getAttribute('aria-invalid'), 'true');
  ctx.fill('#students [data-key=actual]', 'p2', 'change');
  doc.querySelector('#add-student').click();
  const second = doc.querySelectorAll('#students .student')[1];
  ctx.fill(second.querySelector('[data-key=nombre]'), 'HERMANO');
  ctx.fill(second.querySelector('[data-key=dni]'), '70000001');
  ctx.fill(second.querySelector('[data-key=actual]'), 'p4', 'change');
  next(doc);
  assert.equal(step(doc), '1');
  assert.match(status(doc), /mismo DNI/);
  // Quitar al hermano repetido permite seguir.
  second.querySelector('.remove').click();
  next(doc);
  assert.equal(step(doc), '2');
});

test('se pueden agregar hasta seis hijos y quitar los que sobran', t => {
  const {dom, doc} = setup();
  t.after(() => dom.window.close());
  const add = doc.querySelector('#add-student');
  assert.equal(doc.querySelector('#students .remove').hidden, true, 'con un solo estudiante no se puede quitar');
  for (let i = 0; i < 5; i++) add.click();
  assert.equal(doc.querySelectorAll('#students .student').length, 6);
  assert.equal(add.hidden, true);
  assert.deepEqual([...doc.querySelectorAll('#students legend')].slice(0, 2).map(l => l.textContent), ['Hijo o hija 1', 'Hijo o hija 2']);
  doc.querySelectorAll('#students .remove')[0].click();
  assert.equal(add.hidden, false);
  assert.equal(doc.querySelectorAll('#students [name="estudiantes[4][nombre]"]').length, 1, 'renumera los campos');
});

test('espera la confirmación de Google y bloquea envíos repetidos mientras guarda', async t => {
  const saved = Promise.withResolvers();
  const ctx = setup({beforeSave: () => saved.promise});
  const {dom, doc, submissions} = ctx;
  t.after(() => { saved.resolve(); dom.window.close(); });
  await reachConfirm(ctx);
  await submit(doc, /Guardando la reserva/);
  const form = doc.querySelector('#reserva-form');
  const button = doc.querySelector('.action-area [type=submit]');
  assert.equal(button.disabled, true);
  form.dispatchEvent(new dom.window.Event('submit', {bubbles: true, cancelable: true}));
  assert.equal(submissions.length, 1);
  assert.equal(dialog(doc).open, false, 'no ofrece WhatsApp antes de que Google confirme');
  saved.resolve();
  await until(() => !button.disabled, 'libera el botón');
  assert.equal(form.getAttribute('aria-busy'), 'false');
  assert.match(status(doc), REGISTERED);
  assert.equal(submissions.length, 1);
});

test('editar después de enviar vuelve a «Reservar vacante 2027» y el siguiente envío es nuevo', async t => {
  const ctx = setup();
  const {dom, doc, submissions} = ctx;
  t.after(() => dom.window.close());
  await reachConfirm(ctx);
  await submit(doc, REGISTERED);
  ctx.fill('[name=correo]', 'otro@example.com');
  assert.equal(label(doc), 'Reservar vacante 2027');
  assert.equal(dialog(doc).open, false);
  assert.equal(doc.querySelector('#delivery').hidden, true);
  await submit(doc, REGISTERED);
  assert.equal(submissions.length, 2);
  assert.notEqual(submissions[0].headers['Idempotency-Key'], submissions[1].headers['Idempotency-Key']);
});

test('sin aceptar términos y la Ley 29733 no se envía la reserva', async t => {
  const ctx = setup();
  const {dom, doc, submissions} = ctx;
  t.after(() => dom.window.close());
  await reachConfirm(ctx, {consent: false});
  await submit(doc, /autorización de datos personales \(Ley N\.° 29733\)/);
  assert.equal(submissions.length, 0);
  doc.querySelector('[name=consentimiento]').checked = true;
  await submit(doc, REGISTERED);
  assert.equal(submissions.length, 1);
});

test('si falla el registro no se abre WhatsApp y el reintento usa la misma clave', async t => {
  const ctx = setup({saveSucceeds: false});
  const {dom, doc, submissions, chats} = ctx;
  t.after(() => dom.window.close());
  await reachConfirm(ctx);
  await submit(doc, /Google Sheets no confirmó/);
  doc.querySelector('#status').textContent = '';
  await submit(doc, /Google Sheets no confirmó/);
  assert.equal(submissions.length, 2);
  assert.equal(submissions[0].headers['Idempotency-Key'], submissions[1].headers['Idempotency-Key']);
  assert.equal(doc.querySelector('#delivery').hidden, true);
  assert.equal(label(doc), 'Reservar vacante 2027');
  assert.equal(chats.length, 0);
});

test('paso 2: madre y padre obligatorios y con DNI distintos', async t => {
  const ctx = setup();
  const {dom, doc} = ctx;
  t.after(() => dom.window.close());
  assert.deepEqual([...doc.querySelectorAll('.contact legend')].map(l => l.textContent), ['Datos de la madre', 'Datos del padre']);
  fillStudents(ctx);
  next(doc);
  fillFamily(ctx, {fatherDni: ''});
  next(doc);
  assert.match(status(doc), /Revise el campo «DNI» \(Datos del padre\)/);
  assert.equal(step(doc), '2');
  ctx.fill('#secondary [data-key=dni]', '00012345');
  ctx.fill('#secondary [data-key=celular]', '911111111');
  next(doc);
  await until(() => /no pueden tener el mismo DNI/.test(status(doc)), 'rechaza el mismo DNI');
  assert.equal(step(doc), '2');
});

test('con muchos hermanos el mensaje lista cinco y el enlace sigue siendo corto', t => {
  const {dom, window} = setup();
  t.after(() => dom.window.close());
  const make = total => ({tipo: 'promovido', estudiantes: Array.from({length: total}, (_, i) => ({nombre: 'ESTUDIANTE CON NOMBRE LARGO DE PRUEBA ' + (i + 1), dni: String(i).padStart(8, '0'), nivel: 'Kinder', grado: 'II'})), contactos: [{parentesco: 'Madre', nombre: 'MADRE CON NOMBRE MUY LARGO DE PRUEBA', celular: '900000000'}, {parentesco: 'Padre', nombre: 'PADRE CON NOMBRE MUY LARGO DE PRUEBA', celular: '911111111'}]});
  const id = 'abcdef12-0000-4000-8000-000000000000';
  const seven = window.whatsappMessage(make(7), id);
  assert.equal((seven.match(/^Nombre del estudiante: /gm) || []).length, 5);
  assert.match(seven, /Grado actual: Inicial 3 años\nPasa a: Inicial 4 años/);
  assert.match(seven, /^y 2 estudiantes más$/m);
  assert.match(window.whatsappMessage(make(6), id), /^y 1 estudiante más$/m);
  assert.match(window.whatsappMessage(make(1), id), /mi hijo o hija continúe/);
  const fifty = `https://wa.me/51944795791?text=${encodeURIComponent(window.whatsappMessage(make(50), id))}`;
  assert.ok(fifty.length < 2000, `el enlace tiene ${fifty.length} caracteres`);
});

test('marca: La Católica, WhatsApp 944 795 791, trato de usted y ningún rastro de PDF ni del proveedor de DNI', () => {
  const page = new JSDOM(html).window.document;
  assert.match(html, /<title>Continuidad 2027 · La Católica<\/title>/);
  assert.match(page.body.textContent, /\+51 944 795 791/);
  assert.doesNotMatch(html + RESERVA_JS, /994 ?384 ?050|51994384050/);
  assert.doesNotMatch(html, /humboldt|pdf/i);
  assert.doesNotMatch(page.body.textContent, /apis\s*per/i);
  // Trato de usted en los textos de la página (sin tuteo en llamados a la acción).
  assert.doesNotMatch(page.body.textContent, /\b(inscribe|completa tus|revisa|confirma tu|tus datos|tu hijo)\b/i);
});
