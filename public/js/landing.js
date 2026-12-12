'use strict';
// Interacciones de la página: selector de grado, línea de trayectoria, comparador, cabecera y apariciones.
// El formulario de reserva vive en reserva.js; se comunican con el evento «lc:etapa».
(() => {
  const {ETAPAS, NIVELES, porId, siguiente} = globalThis.LC;
  const $ = selector => document.querySelector(selector);
  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const TOTAL = ETAPAS.length;
  root.classList.add('js');

  // Cambio de contenido: un desenfoque breve une los dos estados en lugar de mostrar un salto.
  const swap = element => {
    if (reduceMotion.matches || !element.animate) return;
    element.animate([{opacity: .35, filter: 'blur(3px)'}, {opacity: 1, filter: 'blur(0)'}], {duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)'});
  };

  /* ---------- Cabecera: transparente sobre la portada, blanca al bajar ---------- */
  // En cuanto algo pasa por debajo, la cabecera se vuelve sólida para que el texto no se cruce.
  const header = $('#site-header');
  const paintHeader = () => header?.classList.toggle('is-scrolled', scrollY > 24);
  addEventListener('scroll', paintHeader, {passive: true});
  paintHeader();

  /* ---------- Botón flotante: se aparta mientras se llena el formulario ---------- */
  const fab = $('.fab');
  const reserveSection = $('#reserva');
  if (fab && reserveSection && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => fab.classList.toggle('is-away', entry.isIntersecting), {rootMargin: '-20% 0px -20% 0px'})
      .observe(reserveSection);
  }

  /* ---------- Apariciones al hacer scroll (una sola vez) ---------- */
  const revealed = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      }
    }, {rootMargin: '0px 0px -60px 0px', threshold: .12});
    revealed.forEach(element => observer.observe(element));
  } else {
    revealed.forEach(element => element.classList.add('is-in'));
  }

  /* ---------- Cuenta regresiva al 1 de enero de 2027 ---------- */
  const countdown = $('#countdown');
  const days = Math.ceil((new Date(2027, 0, 1) - new Date()) / 86400000);
  if (countdown && days > 0) {
    $('#countdown-days').textContent = days === 1 ? 'Falta 1 día' : `Faltan ${days} días`;
    countdown.hidden = false;
  }

  /* ---------- Línea de trayectoria ---------- */
  const nodes = $('#track-nodes');
  let current = null;   // grado que cursa hoy (id)
  let viewing = 'i3';   // grado que se muestra en el detalle

  ETAPAS.forEach(etapa => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'node';
    node.dataset.id = etapa.id;
    node.textContent = etapa.corto;
    node.setAttribute('aria-label', etapa.largo);
    node.setAttribute('aria-pressed', 'false');
    node.addEventListener('click', () => showStage(etapa.id));
    nodes?.append(node);
  });

  function showStage(id, {animate = true} = {}) {
    const etapa = porId(id);
    const nivel = NIVELES[etapa.etapa];
    viewing = id;
    nodes?.querySelectorAll('.node').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.id === id)));
    $('#stage-eyebrow').textContent = `Etapa ${etapa.indice + 1} de ${TOTAL} · ${etapa.etapa}`;
    $('#stage-title').textContent = etapa.largo;
    $('#stage-focus').textContent = nivel.foco;
    $('#stage-horario').textContent = `Horario de ${nivel.horario}`;
    $('#stage-horas').textContent = nivel.horas;
    $('#stage-aula').textContent = nivel.aula;
    if (animate) swap($('#stage'));
  }

  function paintTrack() {
    const actual = current ? porId(current) : null;
    const proximo = current ? siguiente(current) : null;
    nodes?.querySelectorAll('.node').forEach(node => {
      const etapa = porId(node.dataset.id);
      node.classList.toggle('is-done', Boolean(actual) && etapa.indice < actual.indice);
      node.classList.toggle('is-current', Boolean(actual) && etapa.indice === actual.indice);
      node.classList.toggle('is-next', Boolean(proximo) && etapa.indice === proximo.indice);
      node.querySelector('.node-tag')?.remove();
      const tag = actual && etapa.indice === actual.indice ? 'Hoy' : proximo && etapa.indice === proximo.indice ? '2027' : '';
      if (tag) {
        const label = document.createElement('span');
        label.className = 'node-tag';
        label.textContent = tag;
        node.append(label);
      }
    });
    // En pantallas angostas la línea se desplaza: se centra el grado actual para que se vea sin buscarlo.
    const scroller = $('.track-scroll');
    const here = nodes?.querySelector('.is-current');
    if (scroller && here && scroller.scrollWidth > scroller.clientWidth) {
      const left = here.offsetLeft + here.offsetWidth / 2 - scroller.clientWidth / 2;
      scroller.scrollTo({left, behavior: reduceMotion.matches ? 'auto' : 'smooth'});
    }
    const fill = $('#track-fill');
    if (fill) fill.style.transform = `scaleX(${actual ? actual.indice / (TOTAL - 1) : 0})`;
    const summary = $('#track-summary');
    if (!summary) return;
    if (!actual) {
      summary.textContent = 'Elija el grado de su hijo en la portada y verá aquí cuánto camino le queda.';
    } else if (!proximo) {
      summary.textContent = 'Su hijo completa este año los 14 grados de La Católica. Felicitaciones a toda la familia.';
    } else {
      const restantes = TOTAL - 1 - actual.indice;
      summary.replaceChildren(
        'Su hijo lleva ', bold(`${actual.indice + 1} de ${TOTAL}`), ' grados aquí. Le quedan ',
        bold(restantes === 1 ? '1 año' : `${restantes} años`), ' para terminar 5.º de Secundaria con el mismo currículo.'
      );
    }
    swap(summary);
  }
  const bold = text => Object.assign(document.createElement('b'), {textContent: text});

  /* ---------- Selector de grado de la portada ---------- */
  const chips = {Inicial: $('[data-etapa-grupo="Inicial"]'), Primaria: $('[data-etapa-grupo="Primaria"]'), Secundaria: $('[data-etapa-grupo="Secundaria"]')};
  ETAPAS.forEach(etapa => {
    const label = document.createElement('label');
    label.className = 'chip';
    const input = Object.assign(document.createElement('input'), {type: 'radio', name: 'etapa-hoy', value: etapa.id});
    input.setAttribute('aria-label', etapa.largo);
    const text = Object.assign(document.createElement('span'), {textContent: etapa.etapa === 'Inicial' ? etapa.nombre : etapa.corto + '.º'});
    label.append(input, text);
    chips[etapa.etapa]?.append(label);
  });

  const NOTAS = {
    i5: 'El gran paso a Primaria, con lo aprendido en Inicial como base y un equipo que ya lo conoce.',
    p6: 'El paso a Secundaria sin empezar de cero: su historial y sus compañeros lo acompañan.'
  };
  const cta = $('#picker-cta');

  function choose(id, {fromPicker = false} = {}) {
    const actual = porId(id);
    if (!actual) return;
    current = id;
    const proximo = siguiente(id);
    if (!fromPicker) {
      const radio = document.querySelector(`input[name="etapa-hoy"][value="${id}"]`);
      if (radio) radio.checked = true;
    }
    if (proximo) {
      $('#picker-kicker').textContent = 'En 2027 pasa a';
      $('#picker-value').textContent = proximo.largo;
      $('#picker-note').textContent = NOTAS[id] || `Sigue en ${proximo.etapa} con el mismo plan de estudios, sus profesores y sus amigos.`;
      $('#picker-caption').textContent = `Grado ${proximo.indice + 1} de ${TOTAL} de su trayectoria en La Católica`;
      $('#picker-progress').style.transform = `scaleX(${(proximo.indice + 1) / TOTAL})`;
      $('#picker-cta-label').textContent = `Reservar vacante para ${proximo.etapa === 'Secundaria' ? `${proximo.grado} de Secundaria` : proximo.nombre}`;
      cta.disabled = false;
      cta.hidden = false;
    } else {
      $('#picker-kicker').textContent = 'Este año egresa';
      $('#picker-value').textContent = 'Completó su trayectoria';
      $('#picker-note').textContent = 'Felicitaciones: terminó los 14 grados en La Católica. Si tiene hermanos en el colegio, reserve aquí su vacante.';
      $('#picker-caption').textContent = `${TOTAL} de ${TOTAL} grados`;
      $('#picker-progress').style.transform = 'scaleX(1)';
      cta.disabled = true;
      cta.hidden = true;
    }
    swap($('#picker-result'));
    paintTrack();
    showStage(proximo ? proximo.id : id, {animate: false});
  }

  document.addEventListener('change', event => {
    if (event.target.name === 'etapa-hoy') choose(event.target.value, {fromPicker: true});
  });

  // Ir al formulario con el grado ya elegido.
  function reserve(id) {
    if (siguiente(id)) document.dispatchEvent(new CustomEvent('lc:etapa', {detail: {id}}));
    const target = $('#reserva-form');
    target?.scrollIntoView({behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start'});
    const focusName = () => target?.querySelector('#students [data-key=nombre]')?.focus({preventScroll: true});
    if ('onscrollend' in window && !reduceMotion.matches) window.addEventListener('scrollend', focusName, {once: true});
    else setTimeout(focusName, 400);
  }
  cta?.addEventListener('click', () => current && reserve(current));
  document.querySelectorAll('[data-etapa]').forEach(button => button.addEventListener('click', () => {
    choose(button.dataset.etapa);
    reserve(button.dataset.etapa);
  }));

  showStage(viewing, {animate: false});

  /* ---------- Comparador «Si se queda / Si cambia» ---------- */
  const seg = $('#seg');
  const tabs = seg ? [...seg.querySelectorAll('[role=tab]')] : [];
  function selectTab(tab, {focus = false} = {}) {
    const name = tab.dataset.tab;
    seg.dataset.active = name;
    tabs.forEach(other => {
      const active = other === tab;
      other.setAttribute('aria-selected', String(active));
      other.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(other.getAttribute('aria-controls'));
      panel.hidden = !active;
      if (active) swap(panel);
    });
    if (focus) tab.focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      selectTab(tabs[next], {focus: true});
    });
  });
})();
