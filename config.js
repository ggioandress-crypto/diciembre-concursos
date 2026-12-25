window.DATA_URL='https://script.google.com/macros/s/AKfycbzOWQha6YGtD6wQJlz4KaE-wZ0HgkrCfG9Ni7dwlnm4PMq4b1bB-JhdSHssCLrRgCNQaw/exec';
// true = el ranking se ve en vivo hasta el cierre (sin congelar a las 8 p. m. y sin muro). false = congelamiento + muro.
window.NO_FREEZE=true;
// Corrige cortes mal leídos: tiendas cuyo nombre termina en número y van en $0 en el día
// (el lector tomaba la venta del MES como venta del día). La venta del día es acumulativa.
window.fixLive=function(j){try{const ds=Object.keys(j.days).map(Number).sort((a,b)=>a-b);const acc={};
for(const d of ds){const cs=j.days[d].cuts;
 for(let i=0;i<cs.length;i++){const s=cs[i].s;
  for(const k in s){const v=+s[k];if(!(v>2e6))continue;
   const m=acc[k]||0;if(d>=8&&m>0&&Math.abs(v-m)<=m*0.03&&!cs.slice(i+1).some(c=>+c.s[k]>v*1.001)){s[k]=0;continue}
   let later=null;for(let n=i+1;n<cs.length;n++){const x=+cs[n].s[k];if(x>0)later=later==null?x:Math.min(later,x)}
   if(later!=null&&v>later*1.5&&v>later+1e6)s[k]=0}}
 const fin={};cs.forEach(c=>{for(const k in c.s)if(+c.s[k]>(fin[k]||0))fin[k]=+c.s[k]});for(const k in fin)acc[k]=(acc[k]||0)+fin[k]}}catch(e){}return j};
