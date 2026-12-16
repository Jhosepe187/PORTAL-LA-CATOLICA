'use strict';
// Formulario de reserva de vacante 2027 (continuidad de alumnos del colegio).
// Usa el mismo servidor que las matrículas: POST /api/dni y POST /api/matriculas con tipo «promovido»,
// así cada estudiante se registra en la pestaña de su grado 2027 del Google Sheet.

const {ETAPAS, porId, siguiente} = globalThis.LC;
const $ = selector => document.querySelector(selector);
const form = $('#reserva-form');
const students = $('#students');
const MAX_STUDENTS = 6;
const TOTAL_STEPS = 3;

function fields(template, prefix) {
  const fragment = $(template).content.cloneNode(true);
  for (const input of fragment.querySelectorAll('[data-key]')) {
    input.name = prefix + '[' + input.dataset.key + ']';
  }
  return fragment.firstElementChild;
}

/* ---------- Estudiantes ---------- */
// 5.º de Secundaria no aparece: ese año egresa y no tiene grado 2027.
function gradeOptions(select) {
  const groups = {};
  for (const etapa of ETAPAS) {
    if (!siguiente(etapa.id)) continue;
    groups[etapa.etapa] ||= Object.assign(document.createElement('optgroup'), {label: etapa.etapa});
    groups[etapa.etapa].append(new Option(etapa.etapa === 'Inicial' ? `Inicial ${etapa.nombre}` : `${etapa.nombre} de ${etapa.etapa}`, etapa.id));
  }
  select.append(...Object.values(groups));
}

function createStudent() {
  const group = fields('#student-template', 'estudiantes[]');
  const select = group.querySelector('[data-key=actual]');
  const next = group.querySelector('.next-grade');
  gradeOptions(select);
  select.addEventListener('change', () => {
    const proximo = siguiente(select.value);
    next.hidden = !proximo;
    if (proximo) next.querySelector('b').textContent = proximo.largo;
  });
  group.querySelector('.remove').addEventListener('click', () => {
    group.remove();
    renumber();
    resetDelivery();
    students.querySelector('[data-key=nombre]')?.focus();
  });
  return group;
}
function renumber() {
  const groups = [...students.children];
  groups.forEach((group, index) => {
    group.querySelector('legend').textContent = groups.length > 1 ? `Hijo o hija ${index + 1}` : 'Datos del estudiante';
    group.querySelector('.remove').hidden = groups.length === 1;
    group.querySelectorAll('[data-key]').forEach(input => { input.name = `estudiantes[${index}][${input.dataset.key}]`; });
  });
  $('#add-student').hidden = groups.length >= MAX_STUDENTS;
}
function addStudent() {
  const group = createStudent();
  students.append(group);
  renumber();
  return group;
}
addStudent();
$('#add-student').addEventListener('click', () => {
  addStudent().querySelector('[data-key=nombre]').focus();
  resetDelivery();
});

// Desde la portada: el grado elegido llega ya marcado en el primer estudiante.
document.addEventListener('lc:etapa', event => {
  const select = students.firstElementChild?.querySelector('[data-key=actual]');
  if (!select || !siguiente(event.detail?.id)) return;
  select.value = event.detail.id;
  select.dispatchEvent(new Event('change', {bubbles: true}));
  if (step !== 1) goToStep(1, {focus: false});
});

/* ---------- Pasos ---------- */
let step = 1;
function goToStep(number, {focus = true} = {}) {
  step = number;
  form.dataset.step = String(number);
  form.querySelectorAll('.step').forEach(panel => { panel.hidden = Number(panel.dataset.step) !== number; });
  form.querySelectorAll('.stepper li').forEach(item => {
    const n = Number(item.dataset.step);
    if (n === number) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
    item.classList.toggle('is-done', n < number);
  });
  $('#stepper-fill').style.transform = `scaleX(${number / TOTAL_STEPS})`;
  if (number === 3) renderSummary();
  if (focus) {
    form.querySelector(`.step[data-step="${number}"] .step-title`).focus({preventScroll: true});
    if (form.getBoundingClientRect().top < 0) form.scrollIntoView({block: 'start'});
  }
}
const stepPanel = number => form.querySelector(`.step[data-step="${number}"]`);

function explain(field) {
  const label = field.labels?.[0]?.firstChild?.textContent.trim();
  // Indica de quién es el campo (estudiante, madre o padre) cuando hay varios iguales.
  const owner = field.closest('fieldset')?.querySelector('legend')?.textContent;
  $('#status').textContent = field.name === 'consentimiento'
    ? 'Marque la aceptación de los términos y la autorización de datos personales (Ley N.° 29733) para enviar la reserva.'
    : label
    ? `Revise el campo «${label}»${owner ? ` (${owner})` : ''}. ${field.validationMessage}`
    : 'Revise los campos obligatorios del formulario.';
  // Solo el campo señalado se marca en rojo, y deja de estarlo al corregirlo.
  field.setAttribute('aria-invalid', 'true');
  field.addEventListener('input', () => field.removeAttribute('aria-invalid'), {once: true});
  field.addEventListener('change', () => field.removeAttribute('aria-invalid'), {once: true});
  field.focus();
}
function validatePanel(panel) {
  const field = [...panel.querySelectorAll('input,select')].find(el => el.willValidate && !el.checkValidity());
  if (!field) return true;
  explain(field);
  return false;
}
function validateStudents() {
  if (!validatePanel(stepPanel(1))) return false;
  const dnis = [...students.querySelectorAll('[data-key=dni]')];
  const repeated = dnis.find((input, index) => dnis.findIndex(other => other.value === input.value) !== index);
  if (repeated) {
    $('#status').textContent = 'Hay dos estudiantes con el mismo DNI. Revise los datos.';
    repeated.focus();
    return false;
  }
  return true;
}

let moving = false;
form.addEventListener('click', async event => {
  const back = event.target.closest('[data-back]');
  const next = event.target.closest('[data-next]');
  if (back) { $('#status').textContent = ''; goToStep(step - 1); return; }
  if (!next || moving) return;
  moving = true;
  try {
    $('#status').textContent = '';
    if (step === 1 && validateStudents()) goToStep(2);
    else if (step === 2 && validatePanel(stepPanel(2)) && await ensureFamily()) goToStep(3);
  } finally {
    moving = false;
  }
});

function renderSummary() {
  const data = readReservation();
  const block = (title, items) => {
    const section = document.createElement('div');
    section.className = 'summary-block';
    const heading = Object.assign(document.createElement('h4'), {textContent: title});
    const list = document.createElement('ul');
    for (const [main, detail, highlight] of items) {
      const item = document.createElement('li');
      item.append(Object.assign(document.createElement('b'), {textContent: main}), Object.assign(document.createElement('span'), {textContent: detail, className: highlight ? 'to' : ''}));
      list.append(item);
    }
    section.append(heading, list);
    return section;
  };
  $('#summary').replaceChildren(
    block(data.estudiantes.length > 1 ? 'Estudiantes' : 'Estudiante', data.estudiantes.map(student => [student.nombre, `Pasa a ${gradeLabel(student)}`, true])),
    block('Familia', [
      ...data.contactos.map(contact => [`${contact.parentesco}: ${contact.nombre}`, `cel. ${contact.celular}`]),
      [data.correo, data.direccion]
    ])
  );
}

/* ---------- Madre y padre: consulta de DNI desde el servidor ---------- */
// El token del servicio de DNI nunca llega al navegador.
$('#primary').append(fields('#contact-template', 'contactos[0]'));
$('#secondary').append(fields('#contact-template', 'contactos[1]'));
const dniCache = new Map();
const lookupTasks = new Map();
function setupContact(group, role, title) {
  const dni = group.querySelector('[data-key=dni]');
  const name = group.querySelector('[data-key=nombre]');
  const output = group.querySelector('.lookup-name');
  const status = group.querySelector('.lookup-status');
  const manual = group.querySelector('.manual-contact');
  group.querySelector('legend').textContent = title;
  group.querySelector('[data-key=parentesco]').value = role;
  group.dataset.persona = role === 'Madre' ? 'de la madre' : 'del padre';
  let timer, sequence = 0;
  async function lookup(value, version) {
    status.textContent = 'Consultando DNI…';
    const task = (async () => {
      try {
        const person = dniCache.get(value) || await (await request('/api/dni', {dni: value})).json();
        dniCache.set(value, person);
        if (sequence !== version || dni.value !== value) return;
        name.value = person.nombre;
        output.textContent = person.nombre; output.hidden = false;
        manual.hidden = true; manual.open = false; name.required = false;
        status.textContent = 'Nombres completados.';
        if (person.direccion && !form.elements.direccion.value) form.elements.direccion.value = person.direccion;
      } catch (error) {
        if (sequence !== version || dni.value !== value) return;
        status.textContent = error.message;
        manual.hidden = false; manual.open = true; name.required = true;
      }
    })();
    lookupTasks.set(group, task);
    await task;
    if (lookupTasks.get(group) === task) lookupTasks.delete(group);
  }
  dni.addEventListener('input', () => {
    clearTimeout(timer); sequence++;
    name.value = ''; name.required = false; output.hidden = true; manual.hidden = true; manual.open = false;
    status.textContent = 'Los nombres se completan al ingresar los 8 dígitos del DNI.';
    if (/^\d{8}$/.test(dni.value)) {
      const value = dni.value, version = sequence;
      timer = setTimeout(() => lookup(value, version), 450);
    }
  });
  group.lookupNow = () => {
    clearTimeout(timer);
    if (!name.value && /^\d{8}$/.test(dni.value) && !lookupTasks.has(group)) return lookup(dni.value, sequence);
    return lookupTasks.get(group);
  };
}
setupContact($('#primary'), 'Madre', 'Datos de la madre');
setupContact($('#secondary'), 'Padre', 'Datos del padre');

async function ensureFamily() {
  const groups = [$('#primary'), $('#secondary')];
  const [motherDni, fatherDni] = groups.map(group => group.querySelector('[data-key=dni]'));
  if (motherDni.value && motherDni.value === fatherDni.value) {
    $('#status').textContent = 'La madre y el padre no pueden tener el mismo DNI. Revise los datos del padre.';
    fatherDni.focus();
    return false;
  }
  $('#status').textContent = 'Verificando los datos de contacto…';
  await Promise.all(groups.map(group => group.lookupNow()));
  for (const group of groups) {
    if (!group.querySelector('[data-key=nombre]').value.trim()) {
      $('#status').textContent = `Consulte el DNI ${group.dataset.persona} o complete sus nombres manualmente.`;
      const manual = group.querySelector('.manual-contact');
      if (!manual.hidden) {
        manual.open = true;
        group.querySelector('[data-key=nombre]').focus();
      } else {
        group.querySelector('[data-key=dni]').focus();
      }
      return false;
    }
  }
  $('#status').textContent = '';
  return true;
}

/* ---------- Datos que se envían ---------- */
function readReservation() {
  const value = (group, key) => group.querySelector(`[data-key=${key}]`).value.trim();
  return {
    tipo: 'promovido',
    estudiantes: [...students.children].map(group => {
      const proximo = siguiente(value(group, 'actual'));
      return {nombre: value(group, 'nombre'), dni: value(group, 'dni'), nivel: proximo?.nivel || '', grado: proximo?.grado || '', procedencia: ''};
    }),
    contactos: [$('#primary'), $('#secondary')].map(group => ({parentesco: value(group, 'parentesco'), nombre: value(group, 'nombre'), dni: value(group, 'dni'), celular: value(group, 'celular')})),
    correo: form.elements.correo.value.trim(),
    direccion: form.elements.direccion.value.trim(),
    ocupacion: ''
  };
}
function setBusy(busyNow) {
  form.setAttribute('aria-busy', String(busyNow));
  form.querySelectorAll('input,select,button').forEach(el => {
    if (busyNow) { el.dataset.wasDisabled = String(el.disabled); el.disabled = true; }
    else { el.disabled = el.dataset.wasDisabled === 'true'; delete el.dataset.wasDisabled; }
  });
}
async function request(path, data, headers = {}) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...headers},
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(path === '/api/dni' ? 18000 : 65000)
    });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError'
      ? 'El servidor tardó demasiado en responder. Puede volver a intentar con los datos del formulario.'
      : 'No se pudo contactar al servidor del colegio. Revise su conexión a internet y vuelva a intentar.');
  }
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'No se pudo completar la operación. Intente nuevamente.');
  }
  return response;
}

/* ---------- Confirmación por WhatsApp ---------- */
// No se generan archivos: los datos quedan en Google Sheets y, cuando Google confirma el registro,
// se abre WhatsApp con un mensaje ya escrito para el colegio. WhatsApp nunca envía nada solo:
// la familia confirma pulsando «Enviar» en su aplicación.
const SCHOOL_PHONE = '51944795791';
const SCHOOL_PHONE_LABEL = '+51 944 795 791';
const LABEL_SUBMIT = 'Reservar vacante 2027';
const LABEL_CONFIRM = 'Confirmar por WhatsApp';
const MAX_LISTED_STUDENTS = 5; // mantiene corto el enlace de WhatsApp
const whatsappDialog = $('#whatsapp');

// Datos en memoria: nunca guardar DNI o contactos en localStorage.
let submission = null;   // {fingerprint, id, saved}
let confirmation = null; // {message, url}
let busy = false;

function gradeLabel(student) {
  const etapa = ETAPAS.find(item => item.nivel === student.nivel && item.grado === student.grado);
  return etapa ? etapa.largo : `${student.grado} ${student.nivel}`;
}
// Grado 2026: el anterior al grado al que pasa (el formulario guarda solo el grado 2027).
function currentGradeLabel(student) {
  const proximo = ETAPAS.find(item => item.nivel === student.nivel && item.grado === student.grado);
  return proximo && proximo.indice > 0 ? ETAPAS[proximo.indice - 1].largo : '';
}
// Solo el saludo y, por estudiante, nombre, DNI, grado actual y grado al que pasa.
function whatsappMessage(data) {
  const many = data.estudiantes.length > 1;
  const blocks = data.estudiantes.slice(0, MAX_LISTED_STUDENTS).map(student => [
    `Nombre del estudiante: ${student.nombre}`,
    `DNI del estudiante: ${student.dni}`,
    `Grado actual: ${currentGradeLabel(student)}`,
    `Pasa a: ${gradeLabel(student)}`
  ].join('\n'));
  const hidden = data.estudiantes.length - blocks.length;
  if (hidden > 0) blocks.push(`y ${hidden} estudiante${hidden > 1 ? 's' : ''} más`);
  return [
    `Hola, colegio La Católica. Acabo de reservar en el portal la vacante 2027 para que ${many ? 'mis hijos continúen' : 'mi hijo o hija continúe'} en el colegio.`,
    ...blocks
  ].join('\n\n');
}
function showConfirmation(message) {
  $('#submit-label').textContent = LABEL_CONFIRM;
  $('#status').textContent = message;
}
function resetDelivery() {
  confirmation = null;
  if (whatsappDialog.open) whatsappDialog.close();
  $('#delivery').hidden = true;
  $('#submit-label').textContent = LABEL_SUBMIT;
  $('#status').textContent = '';
}
form.addEventListener('input', resetDelivery);
form.addEventListener('change', resetDelivery);

function prepareConfirmation(data, id) {
  const message = whatsappMessage(data);
  const url = `https://wa.me/${SCHOOL_PHONE}?text=${encodeURIComponent(message)}`;
  confirmation = {message, url};
  $('#whatsapp-chat').href = url;
  $('#whatsapp-open').href = url;
  $('#whatsapp-message').textContent = message;
  $('#delivery').hidden = false;
}
function openConfirmDialog() {
  if (!whatsappDialog.open) whatsappDialog.showModal();
}

// Son enlaces normales: el navegador abre WhatsApp en otra pestaña sin bloquearlo.
const OPENED = `Se abrió WhatsApp con su mensaje para el colegio (${SCHOOL_PHONE_LABEL}). Pulse Enviar para terminar.`;
$('#whatsapp-open').addEventListener('click', () => {
  whatsappDialog.close();
  showConfirmation(OPENED);
});
$('#whatsapp-chat').addEventListener('click', () => showConfirmation(OPENED));

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  // Enter en los pasos 1 y 2 equivale a «Continuar».
  if (step !== TOTAL_STEPS) { stepPanel(step).querySelector('[data-next]').click(); return; }
  if (confirmation) {
    openConfirmDialog();
    return;
  }
  $('#status').textContent = '';
  // Revisa todo antes de enviar: si algo falta en un paso anterior, vuelve a ese paso.
  if (!validateStudents()) { goToStep(1, {focus: false}); validateStudents(); return; }
  if (!validatePanel(stepPanel(2))) { goToStep(2, {focus: false}); validatePanel(stepPanel(2)); return; }
  if (!validatePanel(stepPanel(3))) return;
  busy = true;
  let locked = false;
  try {
    if (!await ensureFamily()) { goToStep(2, {focus: false}); await ensureFamily(); return; }
    setBusy(true);
    locked = true;
    const data = readReservation();
    const fingerprint = JSON.stringify(data);
    // La misma clave en cada reintento evita registros duplicados si Google tardó en responder.
    if (submission?.fingerprint !== fingerprint) submission = {fingerprint, id: crypto.randomUUID(), saved: false};
    if (!submission.saved) {
      $('#status').textContent = 'Guardando la reserva…';
      await request('/api/matriculas', data, {'Idempotency-Key': submission.id});
      submission.saved = true;
    }
    prepareConfirmation(data, submission.id);
    showConfirmation('Vacante registrada. Confirme por WhatsApp para terminar.');
    openConfirmDialog();
  } catch (error) {
    $('#status').textContent = error.message;
  } finally {
    if (locked) setBusy(false);
    busy = false;
  }
});

/* ---------- Textos legales ---------- */
document.querySelectorAll('[data-open]').forEach(button => {
  button.addEventListener('click', () => {
    const dialog = document.getElementById(button.dataset.open);
    if (dialog && !dialog.open) dialog.showModal();
  });
});
