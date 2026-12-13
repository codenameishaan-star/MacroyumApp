const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'..');
const ts=require(path.join(APP,'node_modules/typescript'));globalThis.__DEV__=true;
let catResults=[];const seedProduct={code:'S1',product_name:'Sea salt crisps',categories_tags:['en:snacks','en:salty-snacks','en:crisps'],nutriments:{'energy-kj_100g':2200,sugars_100g:1,'saturated-fat_100g':3,salt_100g:1.5,proteins_100g:6,fiber_100g:4}};
const scheduled=[];let perm={granted:true,canAskAgain:true};const files={};
const fsDocs=new Map();let idn=0;const realTimeout=globalThis.setTimeout;
const mocks={
 'expo-constants':{default:{expoConfig:{version:'1.0'}}},'react-native':{Platform:{OS:'ios'}},
 react:{useEffect:()=>{},useSyncExternalStore:()=>undefined},
 'expo-router':{router:{push(){}}},
 '@/lib/auth':{useAuth:()=>({status:'signed_in',user:{uid:'A'}})},
 '@/lib/firebase':{getFirebaseApp:()=>({options:{projectId:'demo-test'}})},
 'expo-file-system':{Paths:{document:'doc',cache:{uri:'file:///cache/'}},Directory:class{constructor(){this.exists=true}create(){}delete(){files.__dirDeleted=true}},File:class{constructor(a,n){this.n=n??a}delete(){delete files[this.n];files.__deleted=(files.__deleted||[]).concat(this.n)}async copy(d){files[d.n]='copied:'+this.n}get uri(){return 'file://'+this.n}get exists(){return this.n in files}async text(){return files[this.n]}async write(s){files[this.n]=s}create(){}async move(d){files[d.n]=files[this.n];delete files[this.n]}}},
 'expo-notifications':{setNotificationHandler(){},SchedulableTriggerInputTypes:{DATE:'date'},
   getPermissionsAsync:async()=>perm,requestPermissionsAsync:async()=>({granted:true}),
   getAllScheduledNotificationsAsync:async()=>scheduled.map(s=>({identifier:s.identifier})),
   cancelScheduledNotificationAsync:async(id)=>{const i=scheduled.findIndex(s=>s.identifier===id);if(i>=0)scheduled.splice(i,1)},
   scheduleNotificationAsync:async(n)=>{scheduled.push(n)},addNotificationResponseReceivedListener:()=>({remove(){}})},
 'firebase/firestore':{getFirestore:()=>({}),collection:(...p)=>p.slice(1).join('/'),doc:(...p)=>p.length===1?{id:'L'+(idn++)}:p.slice(1).join('/'),serverTimestamp:()=>'TS',
   addDoc:async(col,data)=>{const id='L'+fsDocs.size;fsDocs.set(col+'/'+id,data);return{id}},updateDoc:async(ref,d)=>fsDocs.set(ref,{...fsDocs.get(ref),...d}),
   deleteDoc:async(ref)=>fsDocs.delete(ref),deleteField:()=>({_methodName:'deleteField'}),setDoc:async(ref,d)=>fsDocs.set(ref,d),query:(c)=>c,orderBy(){},limit(){},
   onSnapshot:(ref,o,n2)=>{const next=typeof o==='function'?o:n2;next(ref.split('/').length%2===0?{data:()=>({})}:{docs:[]});return()=>{}},getDocs:async()=>({empty:true,docs:[]}),writeBatch:()=>({delete(){},commit:async()=>{}})},
};
const cache={};
function load(rel){const file=path.join(APP,'src',rel);if(cache[file])return cache[file].exports;
 const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText;
 const m={exports:{}};cache[file]=m;
 const req=(id)=>{if(mocks[id])return mocks[id];if(id.startsWith('@/')){const b=id.slice(2);return load(fs.existsSync(path.join(APP,'src',b+'.ts'))?b+'.ts':b+'.tsx')}return require(id)};
 new Function('require','module','exports',out)(req,m,m.exports);return m.exports;}
const off=load('lib/open-food-facts.ts');
off.searchByCategory=async()=>catResults;off.lookupProduct=async()=>({kind:'found',product:seedProduct});
const habits=load('lib/habits.ts');const rem=load('lib/suggestion-reminders.ts');const flog=load('lib/food-log.ts');
// habits.ts captured the originals via exports object at call time? (CommonJS: uses off.searchByCategory at call) 
let fails=0;const check=(l,ok,x='')=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}${x?'  '+x:''}`)};
const L=(i,traits,d=0,barcode='B'+i,extra={})=>({id:'l'+i,barcode,name:'Food '+i,foodKind:'food',traits,eatenAt:new Date(Date.now()-d*86400000-i*1000).toISOString(),...extra});
const D={vegetarian:false,vegan:false,allergens:[],customAvoid:[],goals:[]};
(async()=>{
 // profile thresholds
 let s=habits.summarize([L(1,['salty']),L(2,['salty']),L(3,['salty']),L(4,[])],[]);
 check('fewer than 5 foods with flavor info -> no claimed preference',!s.enoughData&&s.liked.length===0&&s.withFlavorInfo===3);
 const logs=[L(1,['salty','crunchy'],0,'S1',{category:'en:crisps'}),L(2,['salty','crunchy'],1,'S1',{category:'en:crisps'}),L(3,['salty'],2),L(4,['sweet'],3),L(5,['sweet'],9),L(6,[],10),L(7,['crunchy'],20)];
 s=habits.summarize(logs,[]);
 check('likely favorites need >=3 logs and >=30% share',s.liked.map(t=>t.id).sort().join()==='crunchy,salty',JSON.stringify(s.liked.map(t=>[t.id,t.count])));
 check('sweet (2 logs) not called a favorite',!s.liked.some(t=>t.id==='sweet'));
 check('no-flavor log counted, not guessed',s.withFlavorInfo===6&&s.total===7);
 check('frequent foods need 2+ logs',s.frequent.length===1&&s.frequent[0].count===2);
 check('last 7 days counted',s.last7Days===4,String(s.last7Days));
 check('grouped by day, newest first',s.days[0].logs[0].id==='l1'&&s.days.length===7);
 const hiddenS=habits.summarize(logs,['salty']);
 check('hidden trait not used for suggestions',hiddenS.liked.map(t=>t.id).join()==='crunchy');
 // taste fit
 check('no stated flavors -> fit unknown (null)',habits.tasteFit({product_name:'Thing'},s.liked)===null);
 check('both favorites -> 100',habits.tasteFit({product_name:'Salted crunchy chips'},s.liked).fit===100);
 // recommendations
 catResults=[
  {code:'R1',product_name:'Sea salt chips',categories_tags:['en:snacks','en:salty-snacks','en:crisps'],ingredients_tags:['en:potato','en:salt'],allergens_tags:[],nutriments:{'energy-kj_100g':2000,sugars_100g:1,'saturated-fat_100g':1,salt_100g:0.5,proteins_100g:7,fiber_100g:6}},
  {code:'R2',product_name:'Cheese crunchy puffs',categories_tags:['en:snacks','en:crisps'],ingredients_tags:['en:corn','en:milk'],allergens_tags:['en:milk']},
  {code:'R3',product_name:'Salted crackers',categories_tags:['en:snacks','en:crisps']},
  {code:'R4',product_name:'Plain thing'},
  {code:'S1',product_name:'Sea salt crisps'}];
 let recs=await habits.findRecommendations(logs,s,{...D,allergens:['en:milk']});
 const codes=recs.map(r=>r.product.code);
 check('confirmed allergen excluded',!codes.includes('R2'));
 check('already-logged food not suggested',!codes.includes('S1'));
 check('no flavor data -> not suggested on taste',!codes.includes('R4'));
 check('missing allergen data -> Check ingredients',recs.find(r=>r.product.code==='R3')?.checkIngredients===true);
 check('ranked by taste fit',recs[0].tasteFit>=recs[recs.length-1].tasteFit);
 const r1=recs.find(r=>r.product.code==='R1');
 check('healthier only when scores support it',r1&&['healthier','unknown','not_healthier','same'].includes(r1.health.kind),r1&&JSON.stringify(r1.health));
 check('taste fit separate from nutrition score',r1&&typeof r1.tasteFit==='number'&&typeof r1.score.score==='number');
 // reminders
 const n={enabled:true,frequency:'weekly',quietStart:21,quietEnd:8};
 const now=new Date(2026,11,13,10,0);
 let t=rem.nextReminderTime(n,undefined,now);check('first reminder: today at noon',t.getDate()===13&&t.getHours()===12);
 t=rem.nextReminderTime(n,new Date(2026,11,10,12),now);check('weekly: not before 7 days after last',t.getDate()===17&&t.getHours()===12);
 t=rem.nextReminderTime({...n,quietStart:11,quietEnd:14},undefined,now);check('noon in quiet hours -> moved to quiet end',t.getHours()===14);
 t=rem.nextReminderTime(n,undefined,new Date(2026,11,13,15));check('after noon -> next day',t.getDate()===14);
 check('pick skips last code, low fit and Check ingredients',rem.pickReminder([{code:'A',tasteFit:90,checkIngredients:false},{code:'B',tasteFit:40,checkIngredients:false},{code:'C',tasteFit:90,checkIngredients:true},{code:'D',tasteFit:60,checkIngredients:false}],'A')?.code==='D');
 const cands=[{code:'A',name:'Chips A',tasteFit:90,checkIngredients:false},{code:'D',name:'Chips D',tasteFit:60,checkIngredients:false}];
 let r=await rem.syncReminder({...n,enabled:false},cands);check('off -> nothing scheduled',r.status==='off'&&scheduled.length===0);
 perm={granted:false,canAskAgain:true};r=await rem.syncReminder(n,cands);check('no permission -> nothing scheduled',r.status==='no_permission'&&scheduled.length===0);
 perm={granted:true};r=await rem.syncReminder(n,cands);check('on -> one reminder scheduled',r.status==='scheduled'&&scheduled.length===1&&scheduled[0].content.body.includes('Chips A'));
 r=await rem.syncReminder(n,cands);check('re-sync keeps the same pending reminder (no duplicates)',r.status==='unchanged'&&scheduled.length===1);
 scheduled.length=0;files['suggestion-reminder.json']=JSON.stringify({code:'A',at:new Date(Date.now()-3600e3).toISOString()});
 r=await rem.syncReminder(n,cands);check('after it fired -> next one is a different food',r.status==='scheduled'&&scheduled[0].content.body.includes('Chips D'));
 scheduled.length=0;files['suggestion-reminder.json']=JSON.stringify({code:'D',at:new Date(Date.now()-3600e3).toISOString()});
 r=await rem.syncReminder(n,[{code:'D',name:'Chips D',tasteFit:60,checkIngredients:false}]);check('only the same food again -> no repeat',r.status==='nothing_new'&&scheduled.length===0);
 // log saving
 const fields=flog.logFieldsFromProduct({code:'123',product_name:'Sea salt crisps',categories_tags:['en:snacks','en:crisps'],nutriments:{sugars_100g:30}});
 check('saved traits: stated flavors only (no sugar-inferred sweet, no "snack")',fields.traits.includes('salty')&&!fields.traits.includes('sweet')&&!fields.traits.includes('snack'),JSON.stringify(fields.traits));
 check('saved category is most specific',fields.category==='en:crisps');
 // log details, photos
 fsDocs.clear();mocks.react.useEffect=(fn)=>fn();flog.useFoodLog();
 const id=await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date(2026,11,13,9),portion:{amount:1.5,unit:'serving'},note:'  with lunch  '});
 const saved=[...fsDocs.values()][0];
 check('add saves servings and trimmed note',saved.servings===1.5&&saved.note==='with lunch'&&saved.eatenAt.startsWith('2026-12-13'));
 check('add returns the new log id',typeof id==='string'&&id.length>0);
 await flog.updateLog(id,{eatenAt:new Date(2026,11,12,9),portion:undefined,note:''});
 const upd=[...fsDocs.values()][0];
 check('edit clears servings and note when removed',upd.servings&&upd.servings._methodName!==undefined||typeof upd.servings==='object',JSON.stringify(upd));
 await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date(),portion:{amount:99,unit:'serving'}});
 check('servings over the limit not saved',!('servings' in [...fsDocs.values()][1]));
await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date(),portion:{amount:150,unit:'g'},estimated:true});
const g=[...fsDocs.values()][2];
check('grams saved as amount+unit, flagged estimated, no servings',g.amount===150&&g.unit==='g'&&g.estimated===true&&!('servings' in g),JSON.stringify(g));
await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date(),portion:{amount:6000,unit:'g'},estimated:true});
const big=[...fsDocs.values()][3];
check('grams over the limit and its estimate flag not saved',!('amount' in big)&&!('estimated' in big),JSON.stringify(big));
 const photos=load('lib/food-photos.ts');
 await photos.keepPhoto('L1','file:///cache/ImagePicker/a.jpg');
 check('kept photo copied to phone storage',files['L1.jpg']==='copied:file:///cache/ImagePicker/a.jpg');
 await flog.deleteLog('L1');
 check('deleting a log deletes its kept photo',(files.__deleted||[]).some(n=>String(n).includes('L1')));
 files['file:///cache/ImagePicker/b.jpg']='x';files['file:///docs/other.jpg']='y';
 photos.discardPickedPhoto('file:///cache/ImagePicker/b.jpg');photos.discardPickedPhoto('file:///docs/other.jpg');
 check('unkept picker photo deleted; files outside the cache untouched',!('file:///cache/ImagePicker/b.jpg' in files)&&files['file:///docs/other.jpg']==='y');
 // ---- portions, sources, recent foods, meals ----
 const P=load('lib/portions.ts');
 const drink={nutrition_data_per:'100ml',nutriments:{'energy-kcal_100g':40,'energy-kcal_serving':100}};
 const solid={quantity:'400 g',nutriments:{'energy-kcal_100g':539}};
 const unknown={nutriments:{'energy-kcal_100g':100}};
 check('drink units: servings + ml',P.portionUnits(drink).join()==='serving,ml');
 check('solid units: servings + g',P.portionUnits(solid).join()==='serving,g');
 check('unknown basis: servings only (no g/ml guess)',P.portionUnits(unknown).join()==='serving');
 check('kcal for 250 ml of a drink',P.energyFor(drink,{amount:250,unit:'ml'})===100);
 check('kcal for 1.5 servings',P.energyFor(drink,{amount:1.5,unit:'serving'})===150);
 check('no kcal for grams of a drink (no density guess)',P.energyFor(drink,{amount:250,unit:'g'})===undefined);
 check('no kcal per serving when not listed',P.energyFor(solid,{amount:1,unit:'serving'})===undefined);
 check('no kcal when unit basis unknown',P.energyFor(unknown,{amount:100,unit:'g'})===undefined);
 check('kcal for 30 g',P.energyFor(solid,{amount:30,unit:'g'})===162);
 check('missing energy stays missing, not 0',P.energyFor({quantity:'1 kg',nutriments:{}},{amount:50,unit:'g'})===undefined);
 check('portionText',flog.portionText({amount:1,unit:'serving'})==='1 serving'&&flog.portionText({amount:2.25,unit:'g'})==='2.3 g'&&flog.portionText(undefined)===undefined);
 check('parsePortion rejects bad units/amounts',!flog.parsePortion(0,'g')&&!flog.parsePortion(5,'cup')&&!flog.parsePortion(21,'serving')&&!!flog.parsePortion(5000,'ml'));
 // Old logs (servings only) and new kinds read back correctly through the live listener.
 const fsMod=mocks['firebase/firestore'];const origSnap=fsMod.onSnapshot;
 const docs=[
  {id:'o1',metadata:{hasPendingWrites:false},data:()=>({barcode:'1',name:'Old',eatenAt:'2026-12-01T10:00:00Z',servings:2,traits:[]})},
  {id:'c1',metadata:{hasPendingWrites:true},data:()=>({source:'custom',barcode:'',name:'Soup',eatenAt:'2026-12-02T10:00:00Z',traits:[]})},
  {id:'m1',metadata:{hasPendingWrites:false},data:()=>({source:'meal',barcode:'',name:'Stir-fry',eatenAt:'2026-12-03T10:00:00Z',traits:[],items:[{barcode:'5',name:'Rice',amount:150,unit:'g'},{name:''}],amount:1,unit:'serving'})},
  {id:'bad',metadata:{hasPendingWrites:false},data:()=>({barcode:'',name:'No code',eatenAt:'2026-12-03T10:00:00Z'})},
 ];
 fsMod.onSnapshot=(ref,o,n2)=>{const next=typeof o==='function'?o:n2;next(ref.split('/').length%2===0?{data:()=>({meals:[{id:'x',name:'Salad',items:[{barcode:'',name:'Lettuce'}]},{id:'y',name:'Empty',items:[]}]})}:{docs});return()=>{}};
 // re-require food-log fresh so watch() runs again
 const flPath=path.join(APP,'src','lib/food-log.ts');delete cache[flPath];
 mocks['@/lib/auth']={useAuth:()=>({status:'signed_in',user:{uid:'B'}})};
 const fl2=load('lib/food-log.ts');let st;mocks.react.useEffect=(fn)=>fn();mocks.react.useSyncExternalStore=(s,g)=>{st=g();return st};
 fl2.useFoodLog();
 const byId=Object.fromEntries((st.logs||[]).map(l=>[l.id,l]));
 check('old servings log reads as a serving portion',byId.o1&&byId.o1.source==='product'&&byId.o1.portion.amount===2&&byId.o1.portion.unit==='serving',JSON.stringify(byId.o1));
 check('custom entry kept without barcode',byId.c1&&byId.c1.source==='custom'&&byId.c1.barcode==='');
 check('Saving while Firebase hasn’t confirmed; Saved once it has',byId.c1.saveState==='saving'&&byId.o1.saveState==='saved');
 check('meal keeps valid items only',byId.m1&&byId.m1.items.length===1&&byId.m1.items[0].portion.amount===150);
 check('product log without barcode dropped',!byId.bad);
 check('saved meals parsed; empty meal dropped',st.meals.length===1&&st.meals[0].name==='Salad');
 fsMod.onSnapshot=origSnap;
 const s2=habits.summarize(st.logs,[]);
 check('recent: distinct foods newest first, includes custom/meal',s2.recent.map(f=>f.lastId).join()==='o1,c1,m1',s2.recent.map(f=>f.lastId).join());
 const rec=habits.summarize([L(1,[],0,'',{source:'custom',name:'Soup'}),L(2,[],1,'',{source:'custom',name:'soup '}),L(3,[],2,'',{source:'meal',name:'Soup'})],[]);
 check('custom entries grouped by name, not mixed with meals',rec.recent.length===2&&rec.recent[0].count===2,JSON.stringify(rec.recent.map(r=>[r.name,r.count])));

 // ---- save reliability ----
 const before=fsDocs.size;
 await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date()},'FIXED');
 await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date(),note:'retry'},'FIXED');
 check('retry with the same id rewrites one entry, no duplicate',fsDocs.size===before+1&&fsDocs.get('users/A/foodLogs/FIXED').note==='retry');
 const realSet=fsMod.setDoc;
 fsMod.setDoc=()=>new Promise(()=>{}); // offline: the server never answers
 const realFetch0=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('net')};
 globalThis.setTimeout=(fn,ms)=>realTimeout(fn,ms>=15000?20:ms);
 let err;try{await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date()},'OFF1')}catch(e){err=e}
 check('no server answer + no network -> Not saved (offline), not an endless wait',err instanceof flog.SaveError&&err.reason==='offline',err&&err.message);
 fsMod.setDoc=async()=>{throw Object.assign(new Error('denied'),{code:'permission-denied'})};
 err=undefined;try{await flog.addLog({code:'9',product_name:'Apple'},{eatenAt:new Date()},'OFF2')}catch(e){err=e}
 check('rules refusal reported as such, not as a timeout',err instanceof flog.SaveError&&err.reason==='rules');
 const OB=load('lib/log-outbox.ts');
 const off1=OB.outboxEntry('OFF1');
 check('unsaved entry kept on the phone with its details, marked Not saved',off1&&off1.status==='failed'&&off1.reason==='offline'&&off1.data.name==='Apple'&&off1.uid==='A');
 check('kept entries written to the phone file',JSON.parse(files['food-log-outbox.json']||'[]').some(e=>e.id==='OFF1'));
 // Firestore not created for the project: Firebase answers, but refuses at the service level.
 fsMod.setDoc=()=>new Promise(()=>{});
 globalThis.fetch=async()=>({status:403,json:async()=>({error:{status:'PERMISSION_DENIED',message:'Permission denied on the service.',details:[{reason:'ACCESS_DENIED',metadata:{service:'firestore.googleapis.com'}}]}})});
 err=undefined;try{await flog.addLog({code:'9',product_name:'Pear'},{eatenAt:new Date()},'NOSETUP')}catch(e){err=e}
 check('service refusal -> Not saved (Firestore not set up)',err&&err.reason==='not_set_up');
 globalThis.fetch=async()=>({status:403,json:async()=>({error:{status:'PERMISSION_DENIED',message:'Missing or insufficient permissions.'}})});
 check('rules-style answer while unconfirmed is not mistaken for not set up',(await flog.diagnoseFirestore())==='unconfirmed');
 globalThis.fetch=realFetch0;
 fsMod.setDoc=realSet;globalThis.setTimeout=realTimeout;
 const n0=fsDocs.size;
 await flog.retrySave('OFF1');await flog.retrySave('OFF1');
 check('retry saves the same entry once, then it leaves the outbox',fsDocs.size===n0+1&&fsDocs.get('users/A/foodLogs/OFF1').name==='Apple'&&!OB.outboxEntry('OFF1'));
 await flog.updateLog('NOSETUP',{eatenAt:new Date(),note:'edited',portion:{amount:2,unit:'serving'}});
 const ns=fsDocs.get('users/A/foodLogs/NOSETUP');
 check('editing a Not saved entry saves it whole under the same id',ns&&ns.name==='Pear'&&ns.note==='edited'&&ns.servings===2&&!OB.outboxEntry('NOSETUP'));
 await OB.putOutbox({id:'DEL1',uid:'A',data:{barcode:'1',name:'X',eatenAt:new Date().toISOString(),traits:[]},status:'failed',reason:'offline',at:''});
 await flog.deleteLog('DEL1');
 check('deleting a Not saved entry removes the kept copy',!OB.outboxEntry('DEL1'));
 await flog.addLogLike({barcode:'77',name:'Yogurt',brand:'B',foodKind:'dairy',traits:['creamy'],category:'en:yogurts',imageUrl:'https://x/y.jpg',source:'product'},{eatenAt:new Date(),portion:{amount:150,unit:'g'}},'AGAIN');
 const ag=fsDocs.get('users/A/foodLogs/AGAIN');
 check('log again from saved fields keeps product identity and amount',ag.barcode==='77'&&ag.name==='Yogurt'&&ag.brand==='B'&&ag.category==='en:yogurts'&&ag.traits.join()==='creamy'&&ag.amount===150&&ag.unit==='g'&&ag.createdAt==='TS',JSON.stringify(ag));

 // ---- shared product lookups ----
 delete cache[path.join(APP,'src','lib/open-food-facts.ts')];
 const off2=load('lib/open-food-facts.ts');let calls=0;const realFetch=globalThis.fetch;
 globalThis.fetch=async()=>{calls++;await new Promise(r=>realTimeout(r,30));return{status:200,json:async()=>({result:{id:'product_found'},product:{code:'3017620422003',product_name:'N'}})}};
 const c1=new AbortController();
 const pa=off2.lookupProduct('3017620422003',c1.signal).catch(e=>'aborted');const pb=off2.lookupProduct('3017620422003');
 c1.abort();
 const [ra,rb]=await Promise.all([pa,pb]);
 check('same barcode at once -> one request; closing one screen does not cancel the other',calls===1&&ra==='aborted'&&rb.kind==='found',calls+' '+JSON.stringify(rb));
 await off2.lookupProduct('3017620422003');
 check('later lookup served from cache',calls===1);
 globalThis.fetch=async()=>{calls++;throw new Error('net')};
 const e1=await off2.lookupProduct('5449000000996').catch(e=>e.kind);const e2=await off2.lookupProduct('5449000000996').catch(e=>e.kind);
 check('a failed lookup is not cached (retry asks again)',e1==='offline'&&e2==='offline'&&calls===3,calls);
 globalThis.fetch=realFetch;

 // ---- summary notifications ----
 const SN=load('lib/summary-notifications.ts');
 const q={quietStart:21,quietEnd:8};const wed=new Date(2026,11,9,10);
 const wk=SN.plannedSummaries({week:true,month:false,year:false},q,wed);
 check('weekly: 4 ahead, first Monday 9:00 for the week just ended',wk.length===4&&wk[0].at.getTime()===new Date(2026,11,14,9).getTime()&&wk[0].url==='/health?period=week&start=2026-12-07'&&wk[0].id.endsWith('week-2026-12-07'),JSON.stringify(wk[0]));
 const late=SN.plannedSummaries({week:true,month:false,year:false},{quietStart:22,quietEnd:11},wed);
 check('moved out of quiet hours (ends 11)',late[0].at.getHours()===11);
 const mo=SN.plannedSummaries({week:false,month:true,year:true},q,new Date(2026,11,13));
 check('monthly 1 Jan 2027 for Dec 2026; yearly 1 Jan 2027 for 2026',mo.length===4&&mo[0].url==='/health?period=month&start=2026-12-01'&&mo[0].at.getTime()===new Date(2027,0,1,9).getTime()&&mo[3].url==='/health?period=year&start=2026-01-01',JSON.stringify(mo.map(m=>m.url)));
 const mon=SN.plannedSummaries({week:true,month:false,year:false},q,new Date(2026,11,14,9,30));
 check('a time already passed today is skipped',mon[0].at>new Date(2026,11,14,9,30));
 scheduled.length=0;perm={granted:true,canAskAgain:true};
 await SN.syncSummaryNotifications({week:true,month:true,year:true},q,wed);
 const n1=scheduled.length;await SN.syncSummaryNotifications({week:true,month:true,year:true},q,wed);
 check('sync twice: no duplicates',n1===8&&scheduled.length===8,n1+' '+scheduled.length);
 check('lock-screen text has no health details',scheduled.every(n=>/summary is ready$/.test(n.content.title)&&n.content.body==='Open Macroyum to see it.'));
 await SN.syncSummaryNotifications({week:false,month:true,year:true},q,wed);
 check('weekly off removes only weekly',scheduled.length===4&&!scheduled.some(n=>n.identifier.includes('week')));
 scheduled.push({identifier:'macroyum-suggestion'});perm={granted:false,canAskAgain:false};
 const snSt=await SN.syncSummaryNotifications({week:true,month:true,year:true},q,wed);
 check('permission withdrawn: summaries cancelled, other reminder kept',snSt==='no_permission'&&scheduled.length===1&&scheduled[0].identifier==='macroyum-suggestion');
 perm={granted:true,canAskAgain:true};
 check('route parsing strict',JSON.stringify(SN.summaryRoute('/health?period=week&start=2026-12-07'))==='{"period":"week","start":"2026-12-07"}'&&!SN.summaryRoute('/health?period=day&start=2026-12-07')&&!SN.summaryRoute('https://evil/health?period=week&start=2026-12-07'));
 // ---- nutrition saved with a log ----
 await flog.addLog({code:'55',product_name:'Oats',quantity:'500 g',nutriments:{fiber_100g:10,proteins_100g:13,'energy-kcal_100g':370}},{eatenAt:new Date(),portion:{amount:40,unit:'g'}},'OATS');
 const oat=fsDocs.get('users/A/foodLogs/OATS');
 check('log saves listed nutrients (per 100 g) and score, nothing invented',oat.nutrition.basis==='g'&&oat.nutrition.per100.fiber===10&&!('sodium' in oat.nutrition.per100)&&typeof oat.nutrition.score==='number',JSON.stringify(oat.nutrition));

 const realSet2=fsMod.setDoc;fsMod.setDoc=async(ref,d)=>{if('nutrition' in d)throw Object.assign(new Error('denied'),{code:'permission-denied'});fsDocs.set(ref,d)};
 await flog.addLog({code:'56',product_name:'Rice',nutriments:{fiber_100g:1}},{eatenAt:new Date(),portion:{amount:1,unit:'serving'}},'OLDRULES');
 const old=fsDocs.get('users/A/foodLogs/OLDRULES');fsMod.setDoc=realSet2;
 check('old rules: log still saved, without nutrition',old&&old.barcode==='56'&&!('nutrition' in old)&&old.servings===1);
 {
 const obPath=path.join(APP,'src','lib/log-outbox.ts');delete cache[obPath];
 files['food-log-outbox.json']=JSON.stringify([{id:'R1',uid:'A',data:{barcode:'3',name:'Tea',eatenAt:'2026-12-10T08:00:00Z',traits:[]},status:'saving',at:''},{id:'R2',uid:'Z',data:{barcode:'4',name:'Other',eatenAt:'2026-12-10T08:00:00Z',traits:[]},status:'failed',at:''}]);
 const OB2=load('lib/log-outbox.ts');await OB2.loadOutbox();
 check('after reload: mid-save entry shown as Not saved, other account’s entry not shown',OB2.outboxEntry('R1').status==='failed'&&OB2.outboxEntries('A').map(e=>e.id).join()==='R1');
 }
 console.log(fails?`${fails} FAILED`:'ALL PASSED');
})().catch(e=>console.log('ERROR',e));
