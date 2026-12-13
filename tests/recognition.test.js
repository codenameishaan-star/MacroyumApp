const path=require('path'),fs=require('fs');const APP=require('path').resolve(__dirname,'..');const ts=require(path.join(APP,'node_modules/typescript'));
let calls=[];let reply=null,failCode=null;
const mocks={'expo-file-system':{File:class{constructor(u){this.u=u}async base64(){return 'BASE64:'+this.u}}},
 'firebase/functions':{getFunctions:(app,region)=>({region}),httpsCallable:(fns,name,opts)=>async(payload)=>{calls.push({region:fns.region,name,opts,payload});if(failCode){const e=new Error('x');e.code=failCode;throw e}return{data:reply}}},
 '@/lib/firebase':{getFirebaseApp:()=>({})}};
function load(configured){let src=fs.readFileSync(path.join(APP,'src/lib/food-recognition.ts'),'utf8');if(configured)src=src.replace('PHOTO_RECOGNITION_CONFIGURED = false','PHOTO_RECOGNITION_CONFIGURED = true');
 const out=ts.transpileModule(src,{compilerOptions:{module:1,target:9}}).outputText;const m={exports:{}};new Function('require','module','exports',out)((id)=>mocks[id]??require(id),m,m.exports);return m.exports;}
let fails=0;const check=(l,ok,x='')=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${l}${x?'  '+x:''}`)};
(async()=>{
 const off=load(false);
 check('setup required: shipped flag is off',off.PHOTO_RECOGNITION_CONFIGURED===false);
 const r0=await off.recognizeFood('file:///cache/a.jpg');check('not configured -> nothing sent',r0.status==='not_configured'&&calls.length===0);
 check('empty reply -> could not identify',off.toResult({foods:[]}).status==='uncertain');
 check('only low-confidence guesses -> could not identify',off.toResult({foods:[{name:'apple',confidence:0.3}]}).status==='uncertain');
 const multi=off.toResult({foods:[{name:'rice',confidence:0.6},{name:'  grilled   chicken ',confidence:0.9},{name:'',confidence:0.99},{name:'cake',confidence:0.2}]});
 check('several foods: sorted, cleaned, unclear ones dropped',multi.status==='suggestions'&&multi.items.map(i=>i.name).join('|')==='grilled chicken|rice',JSON.stringify(multi));
 check('malformed reply -> could not identify',off.toResult('nonsense').status==='uncertain'&&off.toResult({foods:'x'}).status==='uncertain');
 const on=load(true);reply={foods:[{name:'banana',confidence:0.95}]};
 const r1=await on.recognizeFood('file:///cache/b.jpg');
 check('configured: calls your own recognizeFood function with the photo',r1.status==='suggestions'&&calls[0].name==='recognizeFood'&&calls[0].payload.image==='BASE64:file:///cache/b.jpg'&&calls[0].opts.timeout===20000);
 for(const [code,word] of [['functions/unauthenticated','Sign in'],['functions/deadline-exceeded','too long'],['functions/resource-exhausted','usage limit'],['functions/not-found','deployed'],['functions/internal','didn’t work']]){
  failCode=code;const r=await on.recognizeFood('file:///cache/c.jpg');check(`error ${code} -> clear message`,r.status==='failed'&&r.message.includes(word),r.message);}
 console.log(fails?`${fails} FAILED`:'ALL PASSED');
})();
