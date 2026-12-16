import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const source=fs.readFileSync(new URL('../google-apps-script/Code.gs',import.meta.url),'utf8');
const data={tipo:'nuevo',estudiantes:[{nombre:'=FORMULA()',dni:'00123456',grado:'1.º',nivel:'Primaria'}],contactos:[{parentesco:'Madre',nombre:'Contacto',dni:'00012345',celular:'900000000'}],correo:'prueba@example.com',direccion:'Dirección',ocupacion:'Docente'};
function setup(){
  const sheets=new Map();
  let failWrite=false;
  function makeSheet(name){
    const values=[],notes=[];
    const sheet={values,notes,setFrozenRows(){},getLastRow:()=>name==='REGISTROS WEB'?values.length:Math.max(values.length,25),appendRow(row){values.push(row);},getDataRange(){return {getValues:()=>Array.from({length:values.length},(_,i)=>values[i]?[...values[i]]:[])};},getRange(r,c,n=1,m=1){return {
      getDisplayValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>String(values[r+i-1]?.[c+j-1]??''))),
      getNotes:()=>Array.from({length:n},(_,i)=>[notes[r+i-1]||'']),
      setNote(value){notes[r-1]=value;return this;},setNumberFormat(){return this;},
      setValues(rows){if(failWrite&&name!=='REGISTROS WEB'){failWrite=false;throw new Error('Fallo simulado');}rows.forEach((row,i)=>row.forEach((v,j)=>{values[r+i-1]??=[];values[r+i-1][c+j-1]=v;}));return this;},
      setValue(value){return this.setValues([[value]]);}
    };}};
    sheets.set(name,sheet);return sheet;
  }
  const target=makeSheet('1ro PRIM');
  target.values[5]=Array(16).fill('');target.values[5][12]='PAGO EXISTENTE';
  const context=vm.createContext({ContentService:{MimeType:{JSON:'json'},createTextOutput:JSON.parse},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'secret'})},LockService:{getScriptLock:()=>({waitLock(){},hasLock:()=>true,releaseLock(){}})},SpreadsheetApp:{openById:()=>({getSheetByName:name=>sheets.get(name),insertSheet:makeSheet}),flush(){}},Date,Set,JSON});
  // El mock conserva el encadenamiento de ContentService.
  context.ContentService.createTextOutput=value=>({setMimeType:()=>JSON.parse(value)});
  vm.runInContext(source,context);
  const send=(payload=data,id='10000000-0000-4000-8000-000000000001',secret='secret')=>context.doPost({postData:{contents:JSON.stringify({secret,id,data:payload})}});
  return {send,target,sheets,failNext:()=>{failWrite=true;}};
}
test('Google bridge: mapeo de columnas, ceros, fórmulas neutralizadas, pagos intactos y reintento sin duplicados',()=>{
  const {send,target,sheets}=setup();
  assert.equal(send().ok,true);
  assert.equal(target.values[5][2],"'=FORMULA()");
  assert.equal(target.values[5][4],'00123456');
  assert.equal(target.values[5][12],'PAGO EXISTENTE');
  assert.equal(send().ok,true);
  assert.equal(target.values.filter(row=>row?.[4]==='00123456').length,1);
  assert.equal(sheets.get('REGISTROS WEB').values[1][2],'COMPLETO');
  assert.equal(send(data,'20000000-0000-4000-8000-000000000001').status,409);
});
test('Google bridge: recuperar envío interrumpido y rechazar clave incorrecta',()=>{
  const {send,failNext,sheets}=setup();
  assert.equal(send(data,undefined,'incorrecta').ok,false);
  assert.equal(sheets.has('REGISTROS WEB'),false);
  failNext();
  assert.equal(send().ok,false);
  assert.equal(send().ok,true);
  assert.equal(sheets.get('REGISTROS WEB').values[1][2],'COMPLETO');
});
test('Google bridge: cada grado va a su pestaña del Sheet',()=>{
  const tabs={Kinder:['3 AÑOS','4 AÑOS','5 AÑOS'],Primaria:['1ro PRIM','2do PRIM','3ro PRIM','4to PRIM','5to PRIM','6to PRIM'],Secundaria:['1ro SEC','2do SEC','3ro SEC','4to SEC','5to SEC']};
  for(const [nivel,names] of Object.entries(tabs)) names.forEach((name,i)=>{
    const {send,sheets}=setup();
    if(!sheets.has(name)) sheets.set(name,sheets.get('1ro PRIM'));
    if(name!=='1ro PRIM') sheets.delete('1ro PRIM');
    const result=send({...data,estudiantes:[{...data.estudiantes[0],grado:nivel==='Kinder'?['I','II','III'][i]:`${i+1}.º`,nivel}]});
    assert.equal(result.ok,true,`${name}: ${result.error}`);
  });
});
test('Google bridge: Kinder va a su pestaña',()=>{
  for(const grado of ['I','II','III']){
    const {send,sheets}=setup();
    const sheet=sheets.get('1ro PRIM');
    sheets.delete('1ro PRIM');sheets.set({I:'3 AÑOS',II:'4 AÑOS',III:'5 AÑOS'}[grado],sheet);
    const result=send({...data,estudiantes:[{...data.estudiantes[0],nivel:'Kinder',grado}]});
    assert.equal(result.ok,true,result.error);
    assert.equal(sheet.values[5][3],grado);
  }
});
