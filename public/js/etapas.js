'use strict';
// Trayectoria completa de La Católica: 14 grados, de Inicial 3 años a 5.º de Secundaria.
// La usan el selector de la portada, la línea de tiempo y el formulario de reserva.
// nivel y grado son los valores que espera el servidor (y las pestañas del Google Sheet):
// Inicial 3, 4 y 5 años = Kinder I, II y III.
(() => {
  const ordinal = n => `${n}.º`;
  const inicial = ['I', 'II', 'III'].map((grado, i) => ({
    id: `i${i + 3}`, nivel: 'Kinder', grado, etapa: 'Inicial', corto: String(i + 3),
    nombre: `${i + 3} años`, largo: `Inicial ${i + 3} años`
  }));
  const primaria = Array.from({length: 6}, (_, i) => ({
    id: `p${i + 1}`, nivel: 'Primaria', grado: ordinal(i + 1), etapa: 'Primaria', corto: String(i + 1),
    nombre: `${ordinal(i + 1)} grado`, largo: `${ordinal(i + 1)} grado de Primaria`
  }));
  const secundaria = Array.from({length: 5}, (_, i) => ({
    id: `s${i + 1}`, nivel: 'Secundaria', grado: ordinal(i + 1), etapa: 'Secundaria', corto: String(i + 1),
    nombre: `${ordinal(i + 1)} año`, largo: `${ordinal(i + 1)} año de Secundaria`
  }));
  const ETAPAS = Object.freeze([...inicial, ...primaria, ...secundaria].map((etapa, indice) => Object.freeze({...etapa, indice})));

  // Datos de cada nivel tomados de la landing oficial del colegio.
  const NIVELES = Object.freeze({
    Inicial: {edades: '3, 4 y 5 años', horario: '8:15 a.m. – 1:00 p.m.', horas: '25 horas semanales', aula: 'Aulas de 14 a 18 niños',
      foco: 'Aprenden jugando y explorando, en dos locales: Jr. Tarapacá y Católica Kids, en Pasaje San Martín.'},
    Primaria: {edades: '1.º a 6.º grado', horario: '8:00 a.m. – 1:40 p.m.', horas: '36 a 37 horas semanales', aula: 'Aulas de 24 estudiantes',
      foco: 'Matemática, comunicación, ciencias, inglés y tecnología con formación en fe y valores.'},
    Secundaria: {edades: '1.º a 5.º año', horario: '7:15 a.m. – 1:40 p.m.', horas: '41 horas semanales', aula: 'Aulas de 24 estudiantes',
      foco: 'Pensamiento científico, inglés, emprendimiento y tecnología, con formación en fe y servicio.'}
  });

  const porId = id => ETAPAS.find(etapa => etapa.id === id);
  // null si egresa (5.º de Secundaria); undefined si el id no existe.
  const siguiente = id => {
    const actual = porId(id);
    return actual ? ETAPAS[actual.indice + 1] || null : undefined;
  };

  globalThis.LC = Object.freeze({ETAPAS, NIVELES, porId, siguiente});
})();
