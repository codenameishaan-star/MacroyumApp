const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'..');
const ts=require(path.join(APP,'node_modules/typescript'));globalThis.__DEV__=true;
const mocks={'expo-constants':{default:{expoConfig:{version:'1.0'}}},'react-native':{Platform:{OS:'ios'},StyleSheet:{create:(s)=>s,absoluteFill:{}},View:'View',Text:'Text',ActivityIndicator:'AI'},'expo-image':{Image:'Image'},'expo-symbols':{SymbolView:'S'},react:{useState:()=>[]}};
const cache={};
function load(rel){const file=path.join(APP,'src',rel);if(cache[file])return cache[file].exports;
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9,jsx:4}}).outputText;
 const m={exports:{}};cache[file]=m;const req=(id)=>mocks[id]??(id==='react/jsx-runtime'?{jsx:()=>null,jsxs:()=>null,Fragment:'F'}:id.startsWith('@/')?load(fs.existsSync(path.join(APP,'src',id.slice(2)+'.ts'))?id.slice(2)+'.ts':id.slice(2)+'.tsx'):require(id));new Function('require','module','exports',out)(req,m,m.exports);return m.exports;}
const off=load('lib/open-food-facts.ts');const img=load('lib/product-photo.ts');
let fails=0;const check=(l,ok)=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}`)};
check('http link rejected',img.productPhotoUrl({image_front_small_url:'http://x/a.jpg'},'small')===undefined);
check('junk link rejected',img.productPhotoUrl({image_front_small_url:'not a url'},'small')===undefined);
check('large prefers full size',img.productPhotoUrl({image_front_url:'https://a/big.jpg',image_front_small_url:'https://a/s.jpg'},'large')==='https://a/big.jpg');
check('small falls back to full size',img.productPhotoUrl({image_front_url:'https://a/big.jpg'},'small')==='https://a/big.jpg');
check('water before drinks',img.foodKind({categories_tags:['en:beverages','en:waters']})==='water');
check('cheese -> dairy',img.foodKind({categories_tags:['en:dairies','en:cheeses']})==='dairy');
check('no category, name "Large Eggs" -> eggs',img.foodKind({product_name:'Large Eggs'})==='eggs');
check('"eggplant" is not eggs',img.foodKind({product_name:'Eggplant'})!=='eggs');
check('unknown -> generic food',img.foodKind({product_name:'Mystery'})==='food');
check('saved unknown kind -> food',img.parseFoodKind('robot')==='food'&&img.parseFoodKind('eggs')==='eggs');
(async()=>{
 for(const q of ['egg','apple','chocolate','rice']){
  const page=await off.searchByName(q,1);const full=await off.lookupProducts(page.products.map(p=>p.code));
  let photo=0;const kinds={};const urls=[];
  for(const h of page.products){const p=full.get(h.code)??h;const u=img.productPhotoUrl(p,'small');if(u){photo++;urls.push(u)}else{const k=img.foodKind(p);kinds[k]=(kinds[k]||0)+1}}
  let ok=0;for(const u of urls.slice(0,5)){const r=await fetch(u,{method:'HEAD',headers:{'User-Agent':'Macroyum/1.0 (development testing)'}});if(r.ok&&/image/.test(r.headers.get('content-type')))ok++}
  console.log(`${q}: ${page.products.length} results, photo ${photo} (first ${Math.min(5,urls.length)} load: ${ok}), illustration ${JSON.stringify(kinds)}`);
 }
 console.log(fails?`${fails} FAILED`:'ALL PASSED');
})();
