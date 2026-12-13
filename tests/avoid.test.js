const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'..');
const ts=require(path.join(APP,'node_modules/typescript'));globalThis.__DEV__=true;
// ---- mocks ----
const firestore=new Map();let firestoreFails=false;
let authState={status:'loading'};let effect=null;
const mocks={
 'firebase/firestore':{getFirestore:()=>({}),doc:(_db,col,id)=>`${col}/${id}`,serverTimestamp:()=>'TS',
  getDoc:async(ref)=>{if(firestoreFails)throw new Error('offline');const d=firestore.get(ref);return{exists:()=>!!d,data:()=>d}},
  setDoc:async(ref,data,opts)=>{if(firestoreFails)throw new Error('permission-denied');firestore.set(ref,{...(opts?.merge?firestore.get(ref):{}),...data})}},
 react:{useEffect:(fn)=>{effect=fn},useSyncExternalStore:()=>undefined},
 'react-native':{Platform:{OS:'web'}},'expo-file-system':{},'expo-constants':{default:{expoConfig:{}}},
 '@/lib/auth':{useAuth:()=>authState},'@/lib/firebase':{getFirebaseApp:()=>({})},
};
const cache={};
function load(rel){const file=path.join(APP,'src',rel);if(cache[file])return cache[file].exports;
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};cache[file]=m;const req=(id)=>mocks[id]??(id.startsWith('@/')?load(id.slice(2)+'.ts'):require(id));new Function('require','module','exports',out)(req,m,m.exports);return m.exports;}
const prefs=load('lib/app-prefs.ts');const avoid=load('lib/avoid-list.ts');const diet=load('lib/diet.ts');
let fails=0;const check=(l,ok,x='')=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}${x?'  '+x:''}`)};
const tick=()=>new Promise(r=>setTimeout(r,5));
const runSync=async()=>{avoid.useAvoidListSync();effect&&effect();await tick();};
const D=(o)=>({vegetarian:false,vegan:false,allergens:[],customAvoid:[],goals:[],...o});
(async()=>{
 // --- matching ---
 const ham={ingredients_tags:['en:cooked-ham','en:salt'],allergens_tags:[]};
 check('"Pork" matches ham ingredient',diet.conflictsWithDiet(ham,D({customAvoid:['Pork']})));
 check('custom plural/singular: "peanuts" matches en:peanut',diet.conflictsWithDiet({ingredients_tags:['en:roasted-peanut']},D({customAvoid:['peanuts']})));
 check('whole words only: "ham" does not match hamburger-bun',!diet.conflictsWithDiet({ingredients_tags:['en:hamburger-bun']},D({customAvoid:['ham']})));
 check('custom in traces -> Check ingredients, not hidden',!diet.conflictsWithDiet({ingredients_tags:['en:x'],traces_tags:['en:sesame-seeds']},D({customAvoid:['sesame seeds']}))&&diet.needsIngredientCheck({ingredients_tags:['en:x'],traces_tags:['en:sesame-seeds']},D({customAvoid:['sesame seeds']})));
 check('no ingredients listed -> Check ingredients, never ok',diet.needsIngredientCheck({},D({customAvoid:['cilantro']}))&&diet.dietFlags({},D({customAvoid:['cilantro']}))[0].text.startsWith('Check ingredients'));
 check('allergen missing data -> Check ingredients',diet.needsIngredientCheck({},D({allergens:['en:milk']})));
 check('allergen confirmed -> excluded',diet.conflictsWithDiet({allergens_tags:['en:milk']},D({allergens:['en:milk']})));
 check('ingredients listed, no match -> ok but says check package',diet.dietFlags({ingredients_tags:['en:rice']},D({customAvoid:['cilantro']}))[0].text.includes('check the package'));
 // --- account storage ---
 await prefs.setDiet(D({allergens:['en:milk']}));
 authState={status:'signed_out'};await runSync();
 check('signed out: local list kept',prefs.getDiet().allergens.join()==='en:milk');
 check('save while signed out -> phone only',await avoid.saveAvoidList({allergens:['en:eggs'],custom:['Pork']},null)==='phone'&&firestore.size===0);
 authState={status:'signed_in',user:{uid:'A'}};await runSync();
 check('sign in, no saved list -> phone copy kept, nothing uploaded',prefs.getDiet().allergens.join()==='en:eggs'&&firestore.size===0);
 check('save while signed in -> users/A',await avoid.saveAvoidList({allergens:['en:peanuts'],custom:['cilantro']},'A')==='account'&&JSON.stringify(firestore.get('users/A').avoid)==='{"allergens":["en:peanuts"],"custom":["cilantro"]}');
 authState={status:'signed_out'};await runSync();
 check('sign out clears the account list from the phone',prefs.getDiet().allergens.length===0&&prefs.getDiet().customAvoid.length===0);
 firestore.set('users/B',{avoid:{allergens:['en:fish'],custom:[]}});
 authState={status:'signed_in',user:{uid:'B'}};await runSync();
 check('another account signs in -> loads only its own list',prefs.getDiet().allergens.join()==='en:fish');
 authState={status:'signed_out'};await runSync();authState={status:'signed_in',user:{uid:'A'}};await runSync();
 check('sign in again -> saved list loaded',prefs.getDiet().allergens.join()==='en:peanuts'&&prefs.getDiet().customAvoid.join()==='cilantro');
 firestoreFails=true;let threw=false;try{await avoid.saveAvoidList({allergens:['en:milk'],custom:[]},'A')}catch{threw=true}
 check('account save fails -> error shown, phone copy still applied',threw&&prefs.getDiet().allergens.join()==='en:milk');
 firestoreFails=false;
 check('other settings (vegan, goals) never uploaded',!('goals' in firestore.get('users/A'))&&!('vegan' in firestore.get('users/A').avoid));
 console.log(fails?`${fails} FAILED`:'ALL PASSED');
})();
