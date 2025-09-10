// ========== JSON読込 ==========
let COMPONENTS = [];
(async function load(){
  try{
    const res = await fetch('./kanji.json',{cache:'no-cache'});
    const data = await res.json();          // { "一": {...}, "丁": {...}, ... }
    // キー(文字)を部品IDとして利用。今回は字形パスが無いので文字そのものを簡易パスで代用。
    COMPONENTS = Object.keys(data).slice(0,120).map(k => ({
      id: k, path: null, bbox:[0,0,100,100] // pathは後でKanjiVG対応に差し替え
    }));
  }catch(e){
    console.warn('kanji.json 読み込み失敗', e);
    COMPONENTS = [{id:'一',path:null,bbox:[0,0,100,100]},{id:'丁',path:null,bbox:[0,0,100,100]}];
  }
  buildPalette(); initGrid(); addNode(COMPONENTS[0]); addNode(COMPONENTS[1]);
})();

// ========== SVG util ==========
const $=s=>document.querySelector(s);
function create(tag,attrs={}){const el=document.createElementNS('http://www.w3.org/2000/svg',tag); for(const[k,v]of Object.entries(attrs))el.setAttribute(k,v); return el;}
function mul(a,b){return{a:a.a*b.a+a.c*b.b,b:a.b*b.a+a.d*b.b,c:a.a*b.c+a.c*b.d,d:a.b*b.c+a.d*b.d,e:a.a*b.e+a.c*b.f+a.e,f:a.b*b.e+a.d*b.f+a.f};}
const I={a:1,b:0,c:0,d:1,e:0,f:0}, translate=(x,y)=>({a:1,b:0,c:0,d:1,e:x,f:y}), rotate=(deg)=>{const r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return{a:c,b:s,c:-s,d:c,e:0,f:0}}, scale=(s)=>({a:s,b:0,c:0,d:s,e:0,f:0});
const m2s=m=>`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`, s2m=str=>{const m=str?.startsWith('matrix')?str.match(/-?\d+(\.\d+)?/g).map(Number):[1,0,0,1,0,0]; return{a:m[0],b:m[1],c:m[2],d:m[3],e:m[4],f:m[5]}};

// ========== グリッド ==========
function initGrid(){ const g=$('#grid'); const step=40; for(let x=0;x<=1024;x+=step) g.appendChild(create('line',{x1:x,y1:0,x2:x,y2:1024})); for(let y=0;y<=1024;y+=step) g.appendChild(create('line',{x1:0,y1:y,x2:1024,y2:y})); }

// ========== パレット ==========
function buildPalette(){ const pal=$('#palette'); pal.innerHTML='';
  COMPONENTS.forEach(c=>{ const btn=document.createElement('button'); btn.textContent=c.id; btn.onclick=()=>addNode(c); pal.appendChild(btn); });
}

// ========== ノード ==========
const layer=$('#layer'); let selected=null;
function addNode(comp){
  if(!comp) return;
  // path が無い間は文字を <text> で表示（後でSVGパスへ差し替え）
  let el;
  if(comp.path){
    el=create('path',{d:comp.path,class:'node'});
  }else{
    el=create('text',{class:'node', 'font-size':'100', x:0, y:80}); el.textContent=comp.id;
  }
  const m=mul(translate(120+Math.random()*360,120+Math.random()*360), I);
  el.setAttribute('transform', m2s(m)); el.dataset.id=comp.id; layer.appendChild(el); selectNode(el);
}
function selectNode(el){ [...layer.children].forEach(n=>n.classList.remove('selected')); selected=el||null; if(selected) selected.classList.add('selected'); }

// ========== ドラッグ ==========
let dragging=false, grab={x:0,y:0}, startM=I;
$('#stage').addEventListener('pointerdown', e=>{
  const isNode = e.target.tagName==='path' || e.target.tagName==='text';
  if(isNode){ selectNode(e.target); dragging=true; $('#stage').setPointerCapture(e.pointerId); startM=s2m(selected.getAttribute('transform')); grab.x=e.clientX; grab.y=e.clientY; }
});
$('#stage').addEventListener('pointermove', e=>{
  if(!dragging||!selected) return; const dx=e.clientX-grab.x, dy=e.clientY-grab.y; selected.setAttribute('transform', m2s(mul(translate(dx,dy), startM)));
});
window.addEventListener('pointerup', ()=> dragging=false);

// ========== 変形 ==========
function apply(op){ if(!selected) return; const m=s2m(selected.getAttribute('transform')); selected.setAttribute('transform', m2s(mul(op,m))); }
$('#rotMinus').onclick=()=>apply(rotate(-15)); $('#rotPlus').onclick=()=>apply(rotate(15));
$('#scaleDown').onclick=()=>apply(scale(.9));  $('#scaleUp').onclick=()=>apply(scale(1.1));

// ========== エクスポート（レイヤーSVG） ==========
$('#exportSvg').onclick=()=>{
  const out=create('svg',{xmlns:"http://www.w3.org/2000/svg", viewBox:"0 0 1024 1024"});
  [...layer.children].forEach(n=>{
    if(n.tagName==='path'){
      out.appendChild(create('path',{d:n.getAttribute('d'), transform:n.getAttribute('transform'), fill:"none", stroke:"black", 'stroke-width':2}));
    }else if(n.tagName==='text'){
      const t=create('text',{transform:n.getAttribute('transform'), 'font-size': n.getAttribute('font-size')||'100', x:n.getAttribute('x')||0, y:n.getAttribute('y')||80});
      t.textContent=n.textContent; out.appendChild(t);
    }
  });
  downloadText('export_layered.svg', serializeSvg(out));
};

// ========== エクスポート（Union SVG：pathのみ対象） ==========
$('#exportUnion').onclick=()=>{
  const paths=[...layer.querySelectorAll('path')]; if(!paths.length){ alert('pathがありません（文字は対象外）'); return; }
  paper.setup(document.createElement('canvas')); let u=null;
  for(const p of paths){ const m=s2m(p.getAttribute('transform')); const item=new paper.CompoundPath(p.getAttribute('d')); item.applyMatrix=true; item.matrix=new paper.Matrix(m.a,m.b,m.c,m.d,m.e,m.f); u=u?u.unite(item):item.clone(); }
  const svgNode=u.exportSVG({asString:false}); const d=[...svgNode.querySelectorAll('path')].map(n=>n.getAttribute('d')).join(' ');
  const out=create('svg',{xmlns:"http://www.w3.org/2000/svg", viewBox:"0 0 1024 1024"}); out.appendChild(create('path',{d,fill:"black",stroke:"black",'stroke-width':1}));
  downloadText('export_union.svg', serializeSvg(out));
};

// ========== エクスポート（PNG） ==========
$('#exportPng').onclick=async()=>{
  const svg=create('svg',{xmlns:"http://www.w3.org/2000/svg", viewBox:"0 0 1024 1024", width:1024, height:1024});
  [...layer.children].forEach(n=>{
    if(n.tagName==='path'){
      svg.appendChild(create('path',{d:n.getAttribute('d'), transform:n.getAttribute('transform'), fill:"none", stroke:"black", 'stroke-width':2}));
    }else if(n.tagName==='text'){
      const t=create('text',{transform:n.getAttribute('transform'), 'font-size': n.getAttribute('font-size')||'100', x:n.getAttribute('x')||0, y:n.getAttribute('y')||80});
      t.textContent=n.textContent; svg.appendChild(t);
    }
  });
  const s=serializeSvg(svg), blob=new Blob([s],{type:'image/svg+xml'}), url=URL.createObjectURL(blob);
  const img=new Image(); await new Promise(res=>{img.onload=()=>res(); img.src=url;});
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=1024; const ctx=canvas.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,1024,1024); ctx.drawImage(img,0,0); URL.revokeObjectURL(url);
  canvas.toBlob(b=>{const u=URL.createObjectURL(b); const a=document.createElement('a'); a.href=u; a.download='export.png'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(u);},'image/png',0.95);
};

// ========== 共有ユーティリティ ==========
function serializeSvg(el){ const s=new XMLSerializer().serializeToString(el); return s.replace(/^<svg/,'<svg xmlns="http://www.w3.org/2000/svg"'); }
function downloadText(name,text){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:'image/svg+xml'})); a.download=name; document.body.appendChild(a); a.click(); a.remove(); }
