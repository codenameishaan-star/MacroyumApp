const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'../..');
const ts=require(path.join(APP,'node_modules/typescript'));const cache={};
function load(rel){const file=path.join(APP,'src',rel);if(cache[file])return cache[file].exports;
const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const m={exports:{}};cache[file]=m;const req=(id)=>id.startsWith('@/')?load(id.slice(2)+'.ts'):require(id);new Function('require','module','exports',out)(req,m,m.exports);return m.exports;}
const {dietFlags,conflictsWithDiet,hasDiet}=load('lib/diet.ts');
let fails=0;const check=(l,ok,x='')=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}${x?'  '+x:''}`)};
const D=(o)=>({vegetarian:false,vegan:false,allergens:[],customAvoid:[],goals:[],...o});
(async()=>{
 const r=await fetch('https://world.openfoodfacts.net/api/v3/product/0860008097699?fields=nutriscore.2023.data.components,ingredients_analysis_tags,allergens_tags,traces_tags,ingredients_tags,nutriments,categories_tags,nutrition_data_per',{headers:{'User-Agent':'Macroyum/1.0 (development testing)',Authorization:'Basic b2ZmOm9mZg=='}});
 const p=(await r.json()).product;
 check('real edamame: vegan user ok',!conflictsWithDiet(p,D({vegan:true}))&&dietFlags(p,D({vegan:true}))[0].level==='ok');
 check('real edamame: soy allergy -> conflict',conflictsWithDiet(p,D({allergens:['en:soybeans']})));
 check('real edamame: milk allergy -> ok, not "safe"',dietFlags(p,D({allergens:['en:milk']}))[0].text.includes('still check'));
 // fixtures
 check('non-vegan conflicts for vegetarian? no -> only vegan',!conflictsWithDiet({ingredients_analysis_tags:['en:non-vegan','en:vegetarian']},D({vegetarian:true}))&&conflictsWithDiet({ingredients_analysis_tags:['en:non-vegan']},D({vegan:true})));
 check('no analysis -> unknown, not conflict',dietFlags({},D({vegan:true}))[0].level==='unknown'&&!conflictsWithDiet({},D({vegan:true})));
 check('traces -> caution',dietFlags({traces_tags:['en:nuts'],ingredients_tags:['x']},D({allergens:['en:nuts']}))[0].level==='caution');
 check('no ingredients/allergens listed -> unknown',dietFlags({},D({allergens:['en:milk']}))[0].level==='unknown');
 check('hasDiet',!hasDiet(D({}))&&hasDiet(D({goals:['salt']})));
 console.log(fails?`${fails} FAILED`:'ALL PASSED');
})().catch(e=>{console.error('ERROR',e.message);process.exit(1)});
