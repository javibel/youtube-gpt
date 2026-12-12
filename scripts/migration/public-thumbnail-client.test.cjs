'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const file=path.resolve(__dirname,'../../app/seo-score/SeoScoreClient.tsx'),entry={exports:{}};
// Render the actual existing VideoCard, exporting it only inside this test VM.
const code=ts.transpileModule(fs.readFileSync(file,'utf8')+'\nexport { VideoCard };',{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
vm.runInNewContext(code,{module:entry,exports:entry.exports,require:n=>{
 if(n==='react'||n==='react/jsx-runtime')return require(n);
 if(n==='next-auth/react')return{useSession:()=>assert.fail('VideoCard needs no session')};
 if(n==='@/components/LangProvider')return{useLang:()=>assert.fail('VideoCard receives language')};
 if(n==='@/components/icons')return{ImageIcon:()=>null,LinkIcon:()=>null,VideoIcon:()=>null};
 if(n==='@/lib/i18n'||n==='@/lib/i18n/tools')return{t:(_lang,key)=>key,toolText:(_lang,key)=>key};
 if(n==='@/lib/i18n/tools/check-labels')return{toolCheckLabel:(lang,_key,fallback)=>fallback[lang]};
 if(n==='@/lib/language')return{legacyLang:lang=>lang==='es'?'es':'en'};
 if(n.startsWith('@/components/'))return{default:()=>null};throw Error(n);
}},{filename:file});
const detail={es:'Aumenta el contraste del texto para que destaque en pantallas pequeñas. Conserva un único mensaje claro.',en:'Increase text contrast so it stands out on small screens. Keep one clear message.'};
const complete={key:'thumbnail_quality',label:{es:'Calidad del thumbnail (IA)',en:'Thumbnail quality (AI)'},passed:true,detail,weight:0};
const render=(checklist,lang='es',expanded=true)=>renderToStaticMarkup(React.createElement(entry.exports.VideoCard,{video:{videoId:'synthetic01',score:50,checklist},lang,expanded,onToggle(){}}));
for(const lang of ['es','en'])test('actual expanded card displays complete thumbnail review in '+lang,()=>{const html=render([complete],lang);assert(html.includes(detail[lang]));assert(!html.includes(detail[lang==='es'?'en':'es']));});
test('omitted incomplete review produces neither a partial review nor a thumbnail error card',()=>{const html=render([]);assert(!html.includes('Calidad del thumbnail'));assert(!html.includes('truncated'));assert(!html.includes('Error'));});
test('collapsed card retains the existing expandable review behavior',()=>assert(!render([complete],'es',false).includes(detail.es)));
