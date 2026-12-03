import { OneEuroFilter } from "../../../src/oneEuro.js";
let seed=99; const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
const gauss=()=>Math.sqrt(-2*Math.log(rnd()+1e-12))*Math.cos(2*Math.PI*rnd());
function ev(p,fps,sigma){const C=3600;let f=new OneEuroFilter(p),v=[];for(let i=0;i<30*fps;i++){const t=i/fps,y=f.filter(0.5+sigma*gauss(),t);if(t>1)v.push(y)}
const m=v.reduce((a,b)=>a+b)/v.length,J=Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)*C;
const g=new OneEuroFilter(p);let sc=0,ss=0,cc=0,sy=0,cy=0;for(let i=0;i<8*fps;i++){const t=i/fps,y=g.filter(0.5+0.01*Math.sin(2*Math.PI*6*t)+sigma*gauss(),t)-0.5;if(t>2){const w=2*Math.PI*6*t,c=Math.cos(w),s=Math.sin(w);sc+=s*c;ss+=s*s;cc+=c*c;sy+=s*y;cy+=c*y}}
const d=ss*cc-sc*sc,a=(sy*cc-cy*sc)/d,b=(cy*ss-sy*sc)/d;
const h=new OneEuroFilter(p);let L=null;for(let i=0;i<3*fps;i++){const t=i/fps,y=h.filter(t>=1?0.45:0.5,t);if(t>=1&&L==null&&(0.5-y)/0.05>=0.9)L=t-1}
return {J:+J.toFixed(2),G6:+(20*Math.log10(Math.hypot(a,b)/0.01)).toFixed(1),L90_semitono:Math.round(L*1000)}}
const cfg={actual:{minCutoff:1.8,beta:0.32,dCutoff:1.2},propuestaA:{minCutoff:1.0,beta:40,dCutoff:3},propuestaB:{minCutoff:1.5,beta:40,dCutoff:6}};
const rows=[];for(const s of [0.0003,0.0006,0.0015])for(const fps of [30,60])for(const[k,p]of Object.entries(cfg))rows.push({sigma:s,fps,cfg:k,...ev(p,fps,s)});
console.table(rows);
