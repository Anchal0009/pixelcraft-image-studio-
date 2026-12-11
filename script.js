(function(){
var $=function(i){return document.getElementById(i)};
var items=[],timer=null,ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
var drop=$("drop"),file=$("file");

drop.onclick=function(){file.click()};
drop.onkeydown=function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();file.click()}};
["dragenter","dragover"].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.add("over")})});
["dragleave","drop"].forEach(function(t){drop.addEventListener(t,function(e){e.preventDefault();drop.classList.remove("over")})});
drop.addEventListener("drop",function(e){add(e.dataTransfer.files)});
file.onchange=function(){add(file.files);file.value=""};
window.addEventListener("paste",function(e){if(e.clipboardData)add(e.clipboardData.files)});

function add(fl){
  Array.prototype.forEach.call(fl,function(f){
    if(!f.type.startsWith("image/"))return;
    var url=URL.createObjectURL(f),img=new Image();
    var it={f:f,url:url,img:img,out:null,outUrl:null,err:null};
    items.push(it);
    img.onload=function(){it.w=img.naturalWidth;it.h=img.naturalHeight;schedule()};
    img.onerror=function(){it.err="Browser can’t read this file";render()};
    img.src=url;
  });
  render();
}

function ui(){
  var m=$("mode").value,s=$("shape").value,f=$("fmt").value;
  $("custom").classList.toggle("hide",m!=="custom");
  $("pctbox").classList.toggle("hide",m!=="pct");
  $("rbox").classList.toggle("hide",s!=="round"&&s!=="custom");
  $("ratbox").classList.toggle("hide",s!=="custom");
  $("qbox").classList.toggle("hide",f==="image/png");
  var needBg=f==="image/jpeg";
  $("bgbox").classList.toggle("hide",!needBg);
  $("bgnote").textContent=needBg?"JPG has no transparency, so this fills empty corners.":"";
  $("qv").textContent=$("q").value;$("pv").textContent=$("pct").value;$("rv").textContent=$("rad").value;
  var bm=$("bgm").value,bt=$("bt").value,nm=bm!=="keep"||bt==="bg",pl=$("meth").value==="plain";
  $("methbox").classList.toggle("hide",!nm);
  ["tolbox","kcbox"].forEach(function(i){$(i).classList.toggle("hide",!nm||!pl)});
  $("softbox").classList.toggle("hide",!nm);
  $("ncbox").classList.toggle("hide",bm!=="color");
  $("nibox").classList.toggle("hide",bm!=="image");
  $("blbox").classList.toggle("hide",bt==="none");
  $("kc").disabled=$("auto").checked;
  $("tv").textContent=$("tol").value;$("sv").textContent=$("soft").value;$("bv").textContent=$("bl").value;
}
["fmt","q","mode","w","h","lock","pct","shape","rad","bg","fit","rw","rh","bgm","meth","tol","soft","kc","auto","nc","bt","bl"].forEach(function(id){
  $(id).addEventListener("input",function(){ui();schedule()});
});
ui();

function schedule(){clearTimeout(timer);timer=setTimeout(run,200)}

// ---- Background remove / change / blur ----
var bgImg=null,aiBad=false;
$("ni").onchange=function(){var f=this.files[0];if(!f)return;var i=new Image();i.onload=function(){bgImg=i;schedule()};i.src=URL.createObjectURL(f)};
function cnv(w,h){var c=document.createElement("canvas");c.width=w;c.height=h;return c}
function hex(v){return [parseInt(v.substr(1,2),16),parseInt(v.substr(3,2),16),parseInt(v.substr(5,2),16)]}
function med(a){a.sort(function(u,v){return u-v});return a[a.length>>1]}

// Plain-background mask: flood-fill from the edges over pixels close to the background colour
function plainMask(img,sc,w,h){
  var c=cnv(w,h),x=c.getContext("2d",{willReadFrequently:true});
  x.drawImage(img,sc.x,sc.y,sc.w,sc.h,0,0,w,h);
  var d=x.getImageData(0,0,w,h),p=d.data,N=w*h,i,j,key;
  if($("auto").checked){
    var R=[],G=[],B=[];
    var smp=function(n){R.push(p[n*4]);G.push(p[n*4+1]);B.push(p[n*4+2])};
    for(i=0;i<w;i++){smp(i);smp((h-1)*w+i)}
    for(j=0;j<h;j++){smp(j*w);smp(j*w+w-1)}
    key=[med(R),med(G),med(B)];
  }else key=hex($("kc").value);
  var t=$("tol").value*4.41,t2=t*t,seen=new Uint8Array(N),st=new Int32Array(N),sp=0;
  function push(n){
    if(seen[n])return;var o=n*4,dr=p[o]-key[0],dg=p[o+1]-key[1],db=p[o+2]-key[2];
    if(p[o+3]<10||dr*dr+dg*dg+db*db<=t2){seen[n]=1;st[sp++]=n}
  }
  for(i=0;i<w;i++){push(i);push((h-1)*w+i)}
  for(j=0;j<h;j++){push(j*w);push(j*w+w-1)}
  while(sp){var q=st[--sp],qx=q%w;if(qx>0)push(q-1);if(qx<w-1)push(q+1);if(q>=w)push(q-w);if(q<N-w)push(q+w)}
  for(i=0;i<N;i++){p[i*4]=p[i*4+1]=p[i*4+2]=0;p[i*4+3]=seen[i]?0:255}
  x.putImageData(d,0,0);return c;
}
// Smart AI mask (needs internet access to the model host; usually works when you open the files yourself)
async function aiMask(it,sc,w,h){
  if(!it.cut){
    var m=await import("https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm");
    var b=await m.removeBackground(it.f);
    it.cut=await new Promise(function(ok,no){var i=new Image();i.onload=function(){ok(i)};i.onerror=no;i.src=URL.createObjectURL(b)});
  }
  var c=cnv(w,h);c.getContext("2d").drawImage(it.cut,sc.x,sc.y,sc.w,sc.h,0,0,w,h);return c;
}
function soften(c,px){if(!px)return c;var o=cnv(c.width,c.height),x=o.getContext("2d");x.filter="blur("+px+"px)";x.drawImage(c,0,0);return o}
function blurred(c,r){var o=cnv(c.width,c.height),x=o.getContext("2d");x.filter="blur("+r+"px)";x.drawImage(c,-r,-r,c.width+2*r,c.height+2*r);return o}

// Builds the picture that goes into the shape: crop + background change + blur
async function compose(it){
  var sc=src(it),bm=$("bgm").value,bt=$("bt").value;
  it.warn=null;
  if(bm==="keep"&&bt==="none")return {el:it.img,x:sc.x,y:sc.y,w:sc.w,h:sc.h};
  var W=sc.w,H=sc.h,out=cnv(W,H),x=out.getContext("2d"),r=$("bl").value/100*0.05*Math.max(W,H),mask=null;
  if(bm!=="keep"||bt==="bg"){
    var k=Math.min(1,1400/Math.max(W,H)),mw=Math.max(1,Math.round(W*k)),mh=Math.max(1,Math.round(H*k));
    if($("meth").value==="ai"&&!aiBad){try{mask=await aiMask(it,sc,mw,mh)}catch(e){aiBad=true}}
    if($("meth").value==="ai"&&aiBad)it.warn="Smart AI could not load here, plain-background method used";
    if(!mask)mask=plainMask(it.img,sc,mw,mh);
    mask=soften(mask,+$("soft").value*k);
  }
  var bgc=cnv(W,H),b=bgc.getContext("2d");
  if(bm==="color"){b.fillStyle=$("nc").value;b.fillRect(0,0,W,H)}
  else if(bm==="image"&&bgImg){var cs=Math.max(W/bgImg.naturalWidth,H/bgImg.naturalHeight),bw=bgImg.naturalWidth*cs,bh=bgImg.naturalHeight*cs;b.drawImage(bgImg,(W-bw)/2,(H-bh)/2,bw,bh)}
  else if(bm==="keep")b.drawImage(it.img,sc.x,sc.y,sc.w,sc.h,0,0,W,H);
  if(bt==="bg"&&r>0)bgc=blurred(bgc,r);
  x.drawImage(bgc,0,0);
  if(mask){
    var s2=cnv(W,H),sx=s2.getContext("2d");
    sx.drawImage(it.img,sc.x,sc.y,sc.w,sc.h,0,0,W,H);
    sx.globalCompositeOperation="destination-in";sx.drawImage(mask,0,0,W,H);
    x.drawImage(s2,0,0);
  }
  if(bt==="all"&&r>0)out=blurred(out,r);
  return {el:out,x:0,y:0,w:W,h:H};
}

function src(it){return it.crop||{x:0,y:0,w:it.w,h:it.h}}
function inside(s,a,b,A,B,r){
  if(s==="circle"||s==="ellipse")return (a/A)*(a/A)+(b/B)*(b/B)<=1;
  if(s==="round"||s==="custom"){var dx=a-(A-r),dy=b-(B-r);return dx<=0||dy<=0||dx*dx+dy*dy<=r*r}
  return true;
}
function radius(W,H){return Math.min(W,H)/2*($("rad").value/50)}
// largest scale (<=1) that keeps the whole image inside the shape
function fitK(s,iw,ih,W,H){
  var r=radius(W,H),lo=0,hi=1;
  if(inside(s,iw/2,ih/2,W/2,H/2,r))return 1;
  for(var i=0;i<30;i++){var m=(lo+hi)/2;if(inside(s,iw*m/2,ih*m/2,W/2,H/2,r))lo=m;else hi=m}
  return lo;
}
// output canvas size for a (cropped) source of sw x sh
function plan(sw,sh){
  var m=$("mode").value,s=$("shape").value,whole=$("fit").value==="whole";
  var w=+$("w").value||0,h=+$("h").value||0,lock=$("lock").checked;
  var R=(s==="square"||s==="circle")?1:s==="custom"?(+$("rw").value||1)/(+$("rh").value||1):sw/sh;
  var W,H;
  if(m==="custom"&&(w||h)){
    if(w&&h){if(lock){W=Math.min(w,h*R);H=W/R}else{W=w;H=h}}
    else if(w){W=w;H=w/R}else{H=h;W=h*R}
  }else{
    var f=m==="pct"?$("pct").value/100:1,iw=sw*f,ih=sh*f;
    if(whole){W=Math.max(iw,ih*R);H=W/R;var k=fitK(s,iw,ih,W,H);W/=k;H/=k}
    else{W=Math.min(iw,ih*R);H=W/R}
  }
  return [Math.max(1,Math.round(W)),Math.max(1,Math.round(H))];
}

async function draw(it){
  var B=await compose(it);
  var sc=src(it),sw=sc.w,sh=sc.h,P=plan(sw,sh),W=P[0],H=P[1];
  var c=document.createElement("canvas");c.width=W;c.height=H;
  var x=c.getContext("2d"),s=$("shape").value,f=$("fmt").value,whole=$("fit").value==="whole";
  if(f==="image/jpeg"){x.fillStyle=$("bg").value;x.fillRect(0,0,W,H)}
  x.save();x.beginPath();
  if(s==="circle"||s==="ellipse")x.ellipse(W/2,H/2,W/2,H/2,0,0,Math.PI*2);
  else if(s==="round"||s==="custom")x.roundRect(0,0,W,H,radius(W,H));
  else x.rect(0,0,W,H);
  x.clip();
  var cs=whole?Math.min(W/sw,H/sh):Math.max(W/sw,H/sh);
  if(whole)cs*=fitK(s,sw*cs,sh*cs,W,H);
  var dw=sw*cs,dh=sh*cs;
  x.imageSmoothingQuality="high";
  x.drawImage(B.el,B.x,B.y,B.w,B.h,(W-dw)/2,(H-dh)/2,dw,dh);
  x.restore();
  return new Promise(function(res){c.toBlob(function(b){res({b:b,W:W,H:H})},f,$("q").value/100)});
}

async function run(){
  var f=$("fmt").value;
  for(var i=0;i<items.length;i++){
    var it=items[i];
    if(it.err||!it.w)continue;
    try{
      var r=await draw(it);
      if(it.outUrl)URL.revokeObjectURL(it.outUrl);
      it.out=r.b;it.ow=r.W;it.oh=r.H;it.outUrl=URL.createObjectURL(r.b);it.ext=ext[f];
      if(r.b.type!==f){it.err="This browser can’t export "+ext[f].toUpperCase()+". Try PNG or JPG.";it.out=null}
      else it.err=null;
    }catch(e){it.err="Conversion failed"}
  }
  render();
}

function kb(n){return n>1048576?(n/1048576).toFixed(2)+" MB":(n/1024).toFixed(1)+" KB"}
function base(n){return n.replace(/\.[^.]+$/,"")}

function render(){
  var list=$("list");list.innerHTML="";
  $("bar").hidden=!items.length;
  $("count").textContent=items.length+(items.length===1?" image":" images");
  items.forEach(function(it,i){
    var d=document.createElement("div");d.className="it";
    var x=document.createElement("button");x.className="x";x.textContent="Remove";x.onclick=function(){
      URL.revokeObjectURL(it.url);if(it.outUrl)URL.revokeObjectURL(it.outUrl);items.splice(i,1);render()};
    var th=document.createElement("div");th.className="th";
    var im=document.createElement("img");im.alt="";im.src=it.outUrl||it.url;th.appendChild(im);
    var nm=document.createElement("div");nm.className="nm";nm.textContent=it.f.name;
    var mt=document.createElement("div");mt.className="meta";
    if(it.err){mt.className+=" err";mt.textContent=it.err}
    else if(it.out){mt.textContent=src(it).w+"×"+src(it).h+(it.crop?" (cropped)":"")+" ("+kb(it.f.size)+") → "+it.ow+"×"+it.oh+" ("+kb(it.out.size)+")"+(it.warn?" — "+it.warn:"")}
    else mt.textContent="Working…";
    d.append(x,th,nm,mt);
    var cb=document.createElement("button");cb.className="ghost";cb.textContent=it.crop?"Edit crop":"Crop";cb.onclick=function(){openCrop(it)};d.appendChild(cb);
    if(it.out){var a=document.createElement("a");a.className="dl";a.href=it.outUrl;a.download=base(it.f.name)+"."+it.ext;a.textContent="Download "+it.ext.toUpperCase();d.appendChild(a)}
    list.appendChild(d);
  });
}

$("clear").onclick=function(){items.forEach(function(it){URL.revokeObjectURL(it.url);if(it.outUrl)URL.revokeObjectURL(it.outUrl)});items=[];render()};

$("zip").onclick=async function(){
  var ready=items.filter(function(it){return it.out});
  if(!ready.length)return;
  if(ready.length===1||typeof JSZip==="undefined"){ready.forEach(function(it){var a=document.createElement("a");a.href=it.outUrl;a.download=base(it.f.name)+"."+it.ext;a.click()});return}
  var z=new JSZip(),used={};
  ready.forEach(function(it){
    var n=base(it.f.name),k=n;
    used[n]=(used[n]||0)+1;if(used[n]>1)k=n+"-"+used[n];
    z.file(k+"."+it.ext,it.out);
  });
  var blob=await z.generateAsync({type:"blob"}),a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download="images.zip";a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
};

// ---- Crop tool ----
var cm=$("modal"),ci=$("cimg"),cbx=$("cbox"),cur=null,cr=null,ar=0,dW=0,dH=0,drag=null;
function paint(){cbx.style.cssText="left:"+cr.x+"px;top:"+cr.y+"px;width:"+cr.w+"px;height:"+cr.h+"px"}
function fitAr(){
  if(!ar)cr={x:0,y:0,w:dW,h:dH};
  else{var w=Math.min(dW,dH*ar)*.9,h=w/ar;cr={x:(dW-w)/2,y:(dH-h)/2,w:w,h:h}}
  paint();
}
function openCrop(it){
  cur=it;$("car").value="free";ar=0;
  ci.onload=function(){
    dW=ci.clientWidth;dH=ci.clientHeight;
    if(it.crop){var k=dW/ci.naturalWidth;cr={x:it.crop.x*k,y:it.crop.y*k,w:it.crop.w*k,h:it.crop.h*k};paint()}else fitAr();
  };
  ci.src=it.url;cm.classList.remove("hide");
  if(ci.complete&&ci.naturalWidth)ci.onload();
}
function closeCrop(){cm.classList.add("hide");cur=null}
$("car").onchange=function(){var v=$("car").value;ar=v==="free"?0:+v;fitAr()};
$("creset").onclick=function(){$("car").value="free";ar=0;fitAr()};
$("ccancel").onclick=closeCrop;
$("capply").onclick=function(){
  var k=ci.naturalWidth/dW,full=cr.w>=dW-1&&cr.h>=dH-1;
  cur.crop=full?null:{x:Math.round(cr.x*k),y:Math.round(cr.y*k),w:Math.max(1,Math.round(cr.w*k)),h:Math.max(1,Math.round(cr.h*k))};
  closeCrop();render();schedule();
};
cbx.addEventListener("pointerdown",function(e){
  e.preventDefault();cbx.setPointerCapture(e.pointerId);
  var r=ci.getBoundingClientRect();
  drag={h:e.target.dataset.h||"m",ox:e.clientX,oy:e.clientY,c:{x:cr.x,y:cr.y,w:cr.w,h:cr.h},l:r.left,t:r.top};
});
cbx.addEventListener("pointermove",function(e){
  if(!drag)return;
  var d=drag,c=d.c;
  if(d.h==="m"){
    cr.x=Math.min(Math.max(0,c.x+e.clientX-d.ox),dW-c.w);
    cr.y=Math.min(Math.max(0,c.y+e.clientY-d.oy),dH-c.h);
  }else{
    var px=Math.min(Math.max(0,e.clientX-d.l),dW),py=Math.min(Math.max(0,e.clientY-d.t),dH);
    var ax=d.h.indexOf("w")>-1?c.x+c.w:c.x,ay=d.h.indexOf("n")>-1?c.y+c.h:c.y;
    var nw=Math.max(24,Math.abs(px-ax)),nh=Math.max(24,Math.abs(py-ay)),rx=px<ax,ry=py<ay;
    if(ar){
      nh=nw/ar;var mh=ry?ay:dH-ay;if(nh>mh){nh=mh;nw=nh*ar}
      var mw=rx?ax:dW-ax;if(nw>mw){nw=mw;nh=nw/ar}
    }
    cr={x:rx?ax-nw:ax,y:ry?ay-nh:ay,w:nw,h:nh};
  }
  paint();
});
cbx.addEventListener("pointerup",function(){drag=null});
})();
