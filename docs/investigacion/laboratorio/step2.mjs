import { HandMapper } from "../../../src/mapping.js";
import { OneEuroFilter } from "../../../src/oneEuro.js";
import { continuousPitchTransition } from "../../../src/pitchTrajectory.js";
const hand=(y)=>{const lm=Array.from({length:21},()=>({x:.5,y}));lm[0]={x:.5,y:y+.075};lm[9]={x:.5,y:y-.075};lm[8]={x:.62,y};return{landmarks:lm,palm:{x:.5,y}}};
const cents=(f)=>1200*Math.log2(f/261.6256);
const rows=[];
for(const [name,p] of [["actual",null],["propuestaA",{minCutoff:1.0,beta:40,dCutoff:3}]])
for(const fps of [30,60]) for(const [lbl,y0,y1] of [["semitono",0.5,0.5-1/36],["octava",0.6,0.6-1/3]]){
  const m=new HandMapper("classic"); m.setPitchConfig({minHz:130.81,maxHz:1046.5,inputLow:0,inputHigh:1});
  if(p) m.yFilter=new OneEuroFilter(p);
  const frame=1/fps, tau=Math.max(0.003,continuousPitchTransition(0.024,frame)/3), dtA=1/48000;
  let a=null,tgt=null,next=0,t50=null,t90=null; const c0=cents(130.81*Math.pow(8,1-y0)), c1=cents(130.81*Math.pow(8,1-y1));
  for(let t=0;t<2;t+=dtA){ if(t>=next-1e-12){tgt=m.process(hand(t>=1?y1:y0),next).frequency; next+=frame; if(a==null)a=tgt;}
    a=tgt+(a-tgt)*Math.exp(-dtA/tau); const pr=(cents(a)-c0)/(c1-c0);
    if(t>=1){ if(t50==null&&pr>=.5)t50=t-1; if(t90==null&&pr>=.9)t90=t-1; } }
  rows.push({filtro:name,fps,salto:lbl,t50ms:Math.round(t50*1000),t90ms:Math.round(t90*1000)});
}
console.table(rows);
