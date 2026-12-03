import { chromium } from 'playwright';
const D='/workspace/ludo-shots/v2/', URL=process.env.URL||'http://localhost:4190/';
const b=await chromium.launch();
for (const [w,h] of [[390,844],[360,740]]) {
  const m=await b.newContext({viewport:{width:w,height:h},hasTouch:true,isMobile:true,deviceScaleFactor:2});const p=await m.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));
  await p.goto(URL);await p.waitForSelector('#mAI');await p.waitForTimeout(1200);await p.screenshot({path:D+`m${w}-menu.png`});
  await p.click('#mAI');await p.click('#go');await p.waitForSelector('#cv');await p.evaluate(()=>__ludo.setSpeed(0.2));
  let shot=false;
  for(let i=0,t=0;i<1200&&!shot;i++){const st=await p.evaluate(()=>{const g=__ludo.game(),s=g.shown;return{m:g.mine.has(s.turn),ph:s.phase,pe:g.pending}});
   if(st.m&&!st.pe&&st.ph==='roll'){await p.tap('.pcard.turn .diceholder',{force:true});t++}
   else if(st.m&&!st.pe&&st.ph==='move'){const q=await p.evaluate(()=>__ludo.legalPositions());if(t>=16&&q.length>=2){await p.waitForTimeout(400);await p.screenshot({path:D+`m${w}-game.png`});shot=true;break}if(q.length)await p.touchscreen.tap(q[0].x,q[0].y)}
   await p.waitForTimeout(100)}
  const geo=await p.evaluate(()=>{const r=document.querySelector('.boardwrap').getBoundingClientRect();return{board:[Math.round(r.left),Math.round(r.width),Math.round(r.top),Math.round(r.bottom)],vh:innerHeight,vw:innerWidth,scrollH:document.documentElement.scrollHeight}});
  console.log(w+'x'+h,JSON.stringify(geo),'shot',shot,'errs',errs);await m.close();
}
await b.close();
