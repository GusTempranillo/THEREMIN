import { OneEuroFilter } from "../../../src/oneEuro.js";
import { writeFileSync } from "node:fs";
const cfgs = { actual: { minCutoff: 1.8, beta: 0.32, dCutoff: 1.2 }, propuesta: { minCutoff: 1.0, beta: 40, dCutoff: 3 } };
const out = { freqs: [], actual: [], propuesta: [], lag_actual: [], lag_propuesta: [] };
for (let f = 0.5; f <= 12.01; f += 0.5) {
  out.freqs.push(f);
  for (const [k, p] of Object.entries(cfgs)) {
    const g = new OneEuroFilter(p); const fps = 30; let sc=0,ss=0,cc=0,sy=0,cy=0;
    for (let i = 0; i < 10 * fps; i++) { const t = i / fps; const y = g.filter(0.5 + 0.01 * Math.sin(2*Math.PI*f*t), t) - 0.5;
      if (t > 3) { const w=2*Math.PI*f*t, c=Math.cos(w), s=Math.sin(w); sc+=s*c; ss+=s*s; cc+=c*c; sy+=s*y; cy+=c*y; } }
    const det=ss*cc-sc*sc, a=(sy*cc-cy*sc)/det, b=(cy*ss-sy*sc)/det;
    out[k].push(+(20*Math.log10(Math.hypot(a,b)/0.01)).toFixed(2));
    out["lag_"+k].push(+((-Math.atan2(b,a))/(2*Math.PI*f)*1000).toFixed(1));
  }
}
writeFileSync("./out/vib_curves.json", JSON.stringify(out));
console.log(out.freqs.map((f,i)=>`${f}Hz ${out.actual[i]} / ${out.propuesta[i]} dB · lag ${out.lag_actual[i]} / ${out.lag_propuesta[i]} ms`).filter((_,i)=>[1,3,7,9,11,13,15].includes(i)).join("\n"));
