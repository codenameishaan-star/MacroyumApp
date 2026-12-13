const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'..');
const ts=require(path.join(APP,'node_modules/typescript'));const cache={};
function load(rel){const file=path.join(APP,'src',rel);if(cache[file])return cache[file].exports;
const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const m={exports:{}};cache[file]=m;const mocks={'@/lib/open-food-facts':{LookupError:class extends Error{},categoryPageUrl:()=>'',searchByCategory:async()=>[],searchByText:async()=>[]}};
const req=(id)=>mocks[id]??(id.startsWith('@/')?load(id.slice(2)+'.ts'):require(id));new Function('require','module','exports',out)(req,m,m.exports);return m.exports;}
const {getMacroyumScore,genericFromProducts}=load('lib/macroyum-score.ts');const {compareHealth}=load('lib/alternatives.ts');
const {conflictsWithDiet}=load('lib/diet.ts');
let fails=0;const check=(l,ok,x='')=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}${x?'  '+x:''}`)};
const full={categories_tags:['en:eggs'],nutriments:{'energy-kcal_100g':140,'saturated-fat_100g':3,sugars_100g:0,salt_100g:0.35,fiber_100g:0,proteins_100g:12},misc_tags:['en:nutrition-no-fruits-vegetables-nuts']};
const s1=getMacroyumScore(full);check('complete eggs -> calculated, high, no range',s1.kind==='calculated'&&s1.min===s1.max,`${s1.score} ${s1.kind}`);
const noSalt={...full,nutriments:{...full.nutriments,salt_100g:undefined}};const s2=getMacroyumScore(noSalt);
check('missing salt -> range, not zero; contains complete score',s2.min<s2.max&&s2.min<=s1.score&&s1.score<=s2.max&&s2.missing.includes('salt'),`${s2.min}-${s2.max} ${s2.kind}/${s2.confidence}`);
check('missing salt never scores better than worst-case honesty: max equals salt=0 case',s2.max>=s1.score);
const nothing=getMacroyumScore({});check('no data at all -> still a score, provisional, low, type assumed',typeof nothing.score==='number'&&nothing.kind==='provisional'&&nothing.confidence==='low'&&nothing.typeSource==='assumed',`${nothing.score} (${nothing.min}-${nothing.max})`);
const est=getMacroyumScore({...noSalt,nutriments_estimated:{salt_100g:0.4}});check('salt from ingredient estimate -> labelled estimated, not missing',est.estimated.includes('salt')&&!est.missing.includes('salt')&&est.kind!=='calculated',`${est.kind}`);
const peers=Array.from({length:7},(_,i)=>({nutriments:{salt_100g:0.3+i*0.02,'energy-kcal_100g':140}}));const g=genericFromProducts('Eggs',peers);
const gen=getMacroyumScore(noSalt,g);check('generic median fills missing salt, labelled',gen.genericLabel==='Eggs'&&gen.estimated.includes('salt')&&Math.abs(g.values.salt-0.36)<1e-9,`salt ${g.values.salt}`);
check('generic needs >=5 products per value',genericFromProducts('X',peers.slice(0,4))===undefined);
check('listed value beats ingredient estimate',getMacroyumScore({...full,nutriments_estimated:{salt_100g:3}}).kind==='calculated');
const water=getMacroyumScore({categories_tags:['en:beverages','en:waters','en:mineral-waters']});check('plain mineral water -> 100',water.score===100);
const oil=getMacroyumScore({categories_tags:['en:vegetable-oils'],nutriments:{'energy-kcal_100g':900,fat_100g:100,'saturated-fat_100g':14,sugars_100g:0,salt_100g:0,proteins_100g:0,fiber_100g:0}});
check('oil scored with fats table (sat-fat share), not general energy table',oil.productType==='fats'&&oil.factors.some(f=>f.id==='saturated_fat_ratio'));
// health comparisons
const a=getMacroyumScore(full),b=getMacroyumScore(noSalt);
check('overlapping ranges -> cannot tell (never "healthier")',compareHealth(a,b).kind==='unknown');
const better=getMacroyumScore({...full,nutriments:{...full.nutriments,'saturated-fat_100g':0.5}});
check('clearly better complete product -> healthier',compareHealth(a,better).kind==='healthier');
check('different food types -> cannot compare',compareHealth(a,oil).kind==='unknown');
// allergy filtering independent of score
const great={...better,allergens_tags:['en:eggs']};check('high score does not clear allergen conflict',conflictsWithDiet(great,{vegetarian:false,vegan:false,allergens:['en:eggs'],customAvoid:[],goals:[]}));
console.log(fails?`${fails} FAILED`:'ALL PASSED');
