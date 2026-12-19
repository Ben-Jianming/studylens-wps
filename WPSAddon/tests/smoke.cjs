'use strict';
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');

function getContext(){
  const c=vm.createContext({console,setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,Blob,performance,crypto:globalThis.crypto});
  c.window=c.self=c;
  c.location={href:'file:///test/panel.html'};
  c.load=name=>{
    if(process.env.STUDYLENS_ADDINS){
      const dir=process.env.STUDYLENS_ADDINS;
      const packageName=fs.readdirSync(dir).find(f=>/^StudyLensWPP_[\d.]+$/.test(f));
      return vm.runInContext(fs.readFileSync(path.join(dir,packageName,name),'utf8'),c,{filename:name});
    }
    if(name==='terms.js'){
      c.StudyTerms=fs.readFileSync(path.join(root,'../Resources/Terms.txt'),'utf8').split(/\r?\n/)
        .filter(s=>s&&!s.startsWith('#')).map(s=>s.split('|'));
      return;
    }
    return vm.runInContext(fs.readFileSync(path.join(root,'src',name),'utf8'),c,{filename:name});
  };
  return c;
}

function translate(requests){
  const app=process.env.STUDYLENS_OUTPUT;
  if(!app)throw Error('Run make verify to test the bundled model');
  const r=path.resolve(app,'Contents/Resources');
  const input=requests.map(v=>JSON.stringify(v)+'\n').join('');
  const result=execFileSync(path.join(r,'python/bin/python3.12'),['-IBS',path.join(r,'Offline/engine.py')],{input,encoding:'utf8'});
  return result.trim().split('\n').map(s=>{
    const reply=JSON.parse(s);
    if(!Array.isArray(reply.texts))throw Error(reply.error||'no translation');
    return reply.texts;
  });
}
module.exports={getContext,translate};
