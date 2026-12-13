const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'..');
const ts=require(path.join(APP,'node_modules/typescript'));
const disk=new Map();let crashOnWrite=false;
class File{constructor(_d,name){this.name=name}get exists(){return disk.has(this.name)}async text(){return disk.get(this.name)}
 create(){disk.set(this.name,'')}async write(s){if(crashOnWrite)throw new Error('crash');await new Promise(r=>setTimeout(r,20));if(!disk.has(this.name))throw new Error('gone');disk.set(this.name,s)}
 async move(dest){await new Promise(r=>setTimeout(r,5));if(!disk.has(this.name))throw new Error('no temp');disk.set(dest.name,disk.get(this.name));disk.delete(this.name)}}
function load(){const out=ts.transpileModule(fs.readFileSync(path.join(APP,'src/lib/app-prefs.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};const mocks={'expo-file-system':{File,Paths:{document:'doc'}},react:{useEffect(){},useSyncExternalStore(){}},'react-native':{Platform:{OS:'ios'}}};
 new Function('require','module','exports',out)((id)=>mocks[id],m,m.exports);return m.exports;}
let fails=0;const check=(l,ok,x='')=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}${x?'  '+x:''}`)};
(async()=>{
 let p=load();const diet={vegetarian:true,vegan:false,allergens:['en:milk'],goals:['salt']};
 await p.setDiet(diet);
 check('saved to real file, no temp left',JSON.parse(disk.get('app-prefs.json')).diet.allergens[0]==='en:milk'&&!disk.has('app-prefs.json.tmp'));
 crashOnWrite=true;p=load();await p.setDiet({...diet,allergens:[]});crashOnWrite=false;
 check('crash mid-write keeps previous settings',JSON.parse(disk.get('app-prefs.json')).diet.allergens[0]==='en:milk');
 p=load();await p.markWelcomeSeen();const saved=JSON.parse(disk.get('app-prefs.json'));
 check('reload keeps diet and adds welcomeSeen',saved.welcomeSeen===true&&saved.diet.goals[0]==='salt',JSON.stringify(saved));
  p=load();const a=p.setDiet({...diet,goals:['sugars']});await new Promise(r=>setTimeout(r,22));const b=p.setDiet({...diet,goals:['fiber']});await Promise.all([a,b]);
 const last=disk.get('app-prefs.json');check('two overlapping saves leave the newest settings, not an empty file',!!last&&JSON.parse(last).diet.goals[0]==='fiber',last);
 console.log(fails?`${fails} FAILED`:'ALL PASSED');
})();
