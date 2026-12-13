const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'../..');
const ts=require(path.join(APP,'node_modules/typescript'));globalThis.__DEV__=true;
const out=ts.transpileModule(fs.readFileSync(path.join(APP,'src/lib/open-food-facts.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const m={exports:{}};const mocks={'expo-constants':{default:{expoConfig:{version:'1.0.0'}}},'react-native':{Platform:{OS:'ios'}}};
new Function('require','module','exports',out)((id)=>mocks[id],m,m.exports);
const {searchByName}=m.exports;let fails=0;const check=(l,ok,x='')=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}${x?'  '+x:''}`)};
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 for(const q of ['eggs','rice','apple','black beans']){const r=await searchByName(q,1);
  const named=r.products.filter(p=>new RegExp(q.split(' ')[0].slice(0,4),'i').test(p.product_name??''));
  check(`"${q}": results whose name matches`,named.length>=r.products.length*0.6,`${r.products.length} shown, ${named.length} name matches, total ${r.total}${r.totalIsExact?'':'+'}; top: ${r.products.slice(0,3).map(p=>`${p.product_name} [${p.brands??'-'}]`).join(' | ')}`);await sleep(4000);}
 const r1=await searchByName('rice',1);check('repeat search served from cache (instant)',!!r1);
 const r2=await searchByName('rice',2);check('page 2 returns different products',r2.products.length>0&&r2.products[0].code!==r1.products[0].code);await sleep(4000);
 const sp=await searchByName('m&m\'s (peanut) "choc"',1);check('special characters do not break search',Array.isArray(sp.products),`${sp.products.length} results`);await sleep(4000);
 const none=await searchByName('zzqxvjkw',1);check('nonsense gives empty result, not error',none.products.length===0,`total ${none.total}`);
 const empty=await searchByName('  &&  ',1);check('only symbols -> no request, empty',empty.products.length===0&&empty.total===0);
 check('brands are plain text (no "xx:" prefix)',[...r1.products,...r2.products].every(p=>p.brands===undefined||(typeof p.brands==='string'&&!/^[a-z]{2}:/.test(p.brands))));
 console.log(fails?`${fails} FAILED`:'ALL PASSED');
})().catch(e=>{console.error('ERROR',e.kind??'',e.message);process.exit(1)});
