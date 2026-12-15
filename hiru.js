/* ===== 昼ナビ(β0.35) =====
   昼休みの場所への行き(コース → 行き先)と、戻り(行き先 → 入った地点)を公道でナビする。
   ・ルートは openrouteservice(ORS)で計算し、端末に保存して使い回す(2回目からは電波なしで使える)
   ・ORSに送るのは「コース上の入った地点」と「行き先」の2点の座標だけ(コースの線や現在地は送らない)
   ・時間は固定の速さ: 公道50km/h、道までのつなぎ(堤防など)20km/h
   ・昼ナビ中は休憩モードの一種(RST.h)。進み具合・通過の判定は止まる。日報は動けば走行、止まれば休憩
   ・ph: go=行き / stay=着いて休憩中 / back=戻り。戻りはコースの入った地点の前後300mに着いたら終わる */
const HR={ROAD:50,DIKE:20,ARRIVE:50,OFF:100,ON:60,STOP_MIN:5,RUN:1000,PASS_LOG:150};
const ORS_URLS=['https://api.openrouteservice.org/v2/directions/driving-car/geojson','https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson'];
const ORS_ATTR='© openrouteservice by HeiGIT | Data from OpenStreetMap';
let hrOn=LS.get('cn_hron')===true,HV=null,hrRun=null,hrRunNo=false,hrOffN=0,hrStopAsk=0,hrBusy=false,hrLogV='cur';
const HRM=new Map(); // ルートを地図・計算用に組み立てたもの(キーごと)
const hiruOn=()=>hrOn;
const hrKey=()=>LS.get('cn_orskey')||'';
const hrLL=p=>({la:+(p.y/KY+43.22).toFixed(5),lo:+(p.x/KX+141.78).toFixed(5)});
const hrXY=a=>({x:X(a.lo),y:Y(a.la)});
const hrPt=s=>hrLL(ptAt(s));
const hrK=(a,b)=>a.la.toFixed(5)+','+a.lo.toFixed(5)+'>'+b.la.toFixed(5)+','+b.lo.toFixed(5);
const hrAll=()=>LS.get('cn_hr')||{};
const hrC=k=>hrAll()[k]||null;
const hrMin=t=>Math.max(1,Math.round(t/60))+'分';
const hiruDone=()=>LS.get('cn_hdone')===dkey();

/* ===== 記録(デバッグ用) ===== 今日と前の日の分だけ残す */
function hlog(m,p){let L=LS.get('cn_hlog');if(!L||L.d!==dkey()){if(L&&L.e&&L.e.length)LS.set('cn_hlog_prev',L);L={d:dkey(),e:[]}}
 const e={t:Date.now(),m};if(p){e.la=+(p.y/KY+43.22).toFixed(5);e.lo=+(p.x/KX+141.78).toFixed(5)}
 L.e.push(e);if(L.e.length>300)L.e.shift();LS.set('cn_hlog',L);if(dbg)hlRender()}

/* ===== 行き先 ===== β0.36: メモの中から選ぶ(コースごとに cfg.dm にメモのIDを覚える)。初期値は持たない */
function hrSpot(c){c=c||curC();if(!c||!c.cfg||!c.cfg.dm)return null;const m=MEMO.find(x=>x.id===c.cfg.dm);return m?{n:m.t,la:m.la,lo:m.lo,id:m.id}:null}
const hrMemoNear=p=>MEMO.map(m=>({m,d:p?Math.hypot(m.x-p.x,m.y-p.y):0})).sort((a,b)=>a.d-b.d);
/* 行き先が決まっていないとき: メモを近い順に並べて聞き、選んだものをこのコースの行き先として覚える */
function hrAskDest(s,cb){const c=curC(),p=s!=null?ptAt(s):pos;const L=hrMemoNear(p).slice(0,8);
 if(!L.length){$('msg').textContent='行き先にするメモがありません。地図を長押しして「メモを追加」で場所を登録してください';return}
 hqAsk('どこへ行きますか?','選んだ場所を、このコースの行き先として覚えます',L.map(o=>[o.m.t+(p?'('+fm(o.d)+')':''),()=>{c.cfg={...c.cfg,dm:o.m.id};saveIdx();vis('hq',0);hpRender();cb()}]).concat([['やめる',()=>vis('hq',0)]]))}
/* ===== ルートの計算(ORS) ===== */
function hrErr(st,m){const e=new Error(st===401||st===403?'キーが違うか、今日の回数を使い切りました':st===429?'1分あたりの回数を超えました。少し待ってください':/2010|could not find/i.test(m)?'近くに車の通れる道が見つかりません':/2009|route could not be found/i.test(m)?'ルートが見つかりません':'計算できませんでした('+st+(m?' '+m:'')+')');e.http=st;return e}
async function orsRoute(a,b){const key=hrKey();if(!key)throw new Error('ルート計算のキーが入っていません(メニュー → 設定)');
 if(!navigator.onLine)throw new Error('電波がありません');
 const body=JSON.stringify({coordinates:[[a.lo,a.la],[b.lo,b.la]],radiuses:[2000,2000],instructions:false});let last=null;
 for(const u of ORS_URLS){let r;try{r=await fetch(u,{method:'POST',headers:{'Authorization':key,'Content-Type':'application/json','Accept':'application/geo+json, application/json'},body})}catch(e){last=new Error('通信できませんでした');continue}
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok){if(j&&j.error)throw hrErr(r.status,String(j.error.message||j.error.code||j.error));last=hrErr(r.status,'');continue}
  const f=j&&j.features&&j.features[0];if(!f||!f.geometry||!f.geometry.coordinates||f.geometry.coordinates.length<2)throw new Error('ルートが見つかりません');
  return{c:f.geometry.coordinates,rem:r.headers.get('x-ratelimit-remaining')}}
 throw last||new Error('通信できませんでした')}
/* 2点のルート(保存してあればそれ、なければ計算して保存)。lab=一覧に出す名前 */
async function hrGet(a,b,lab,force){const k=hrK(a,b);if(!force){const o=hrC(k);if(o)return o}
 try{const r=await orsRoute(a,b),c=[];for(const q of r.c)c.push(+(+q[1]).toFixed(5),+(+q[0]).toFixed(5));
  const o={k,d:dkey(),t:Date.now(),cid:idx.cur,lab,a,b,c};const B=hrBuild(o);o.km=+(B.L/1000).toFixed(2);o.sec=Math.round(B.Tt);o.dk=Math.round(B.dk);
  const all=hrAll();all[k]=o;if(!LS.set('cn_hr',all)){delete all[k];hlog('ルートを保存できませんでした(端末の保存場所がいっぱい)')}HRM.delete(k);
  hlog('ルートを計算: '+lab+' '+fm(B.L)+' '+hrMin(B.Tt)+(r.rem!=null?'(今日の残り'+r.rem+'回)':''));return o}
 catch(e){hlog('ルートを計算できませんでした: '+lab+'('+(e.message||e)+')');throw e}}
/* ルートを点の列にする。最初と最後は、コースの地点・行き先から道までの「つなぎ」(点線・20km/h) */
function hrBuild(o){if(HRM.has(o.k))return HRM.get(o.k);const P=[],push=(p,g)=>{const l=P[P.length-1];if(l){const d=Math.hypot(p.x-l.x,p.y-l.y);p.s=l.s+d;p.t=l.t+d/((g?HR.DIKE:HR.ROAD)/3.6);p.g=g}else{p.s=0;p.t=0;p.g=g}P.push(p)};
 const A=hrXY(o.a),B=hrXY(o.b),R=[];for(let i=0;i+1<o.c.length;i+=2)R.push({x:X(o.c[i+1]),y:Y(o.c[i])});
 push({...A},false);R.forEach((p,i)=>push({...p},i===0));push({...B},true);
 let dk=0;for(let i=1;i<P.length;i++)if(P[i].g)dk+=P[i].s-P[i-1].s;
 const L=P[P.length-1].s,Tt=P[P.length-1].t,out={P,L,Tt,dk,turns:hrTurns(P,L)};HRM.set(o.k,out);return out}
function hrAt(B,s){const P=B.P;let lo=0,hi=P.length-1;if(s<=0)return P[0];if(s>=B.L)return P[hi];while(hi-lo>1){const m=(lo+hi)>>1;if(P[m].s<=s)lo=m;else hi=m}
 const a=P[lo],b=P[hi],u=b.s>a.s?(s-a.s)/(b.s-a.s):0;return{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,s,t:a.t+(b.t-a.t)*u}}
/* ルートの曲がり(45°以上)。コースの曲がり案内と同じ形で返す(c=45/90/135/u、r=右) */
function hrTurns(P,L){const Q=[],out=[];if(L<30)return out;const tmp={P,L};for(let s=0;s<=L;s+=5)Q.push(hrAt(tmp,s));
 const hd=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y),cand=[];
 for(let i=5;i+5<Q.length;i++){const a=Q[i-5],c=Q[i],b=Q[i+5];if(Math.hypot(c.x-a.x,c.y-a.y)<10||Math.hypot(b.x-c.x,b.y-c.y)<10)continue;
  const d=((hd(c,b)-hd(a,c))*180/Math.PI+540)%360-180;if(Math.abs(d)>=45)cand.push({s:c.s,t:d})}
 for(let i=0;i<cand.length;){let best=cand[i],k=i+1;while(k<cand.length&&cand[k].s-cand[k-1].s<=20){if(Math.abs(cand[k].t)>Math.abs(best.t))best=cand[k];k++}out.push(best);i=k}
 out.forEach(o=>{const a=Math.abs(o.t);o.c=a>=150?'u':a>=113?135:a>=68?90:45;o.r=o.t>0});return out}
/* 今の位置をルートに当てはめる(ルートからの距離 d と、ルート上の位置 s) */
function hrTrack(B,x,y){let m={d:1e9,s:0};const P=B.P;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],dx=b.x-a.x,dy=b.y-a.y,L2=dx*dx+dy*dy;let u=L2?((x-a.x)*dx+(y-a.y)*dy)/L2:0;u=Math.max(0,Math.min(1,u));
 const qx=a.x+u*dx,qy=a.y+u*dy,d=Math.hypot(x-qx,y-qy);if(d<m.d)m={d,s:a.s+u*(b.s-a.s)}}return m}

/* ===== 定刻への反映(案ア) =====
   いつもの入り方(コース設定の昼ナビ地点)の行き・戻りのルートが保存してあれば、その時間を昼の休憩に足す(毎日同じ表)。
   ほかの地点から昼ナビに入った日は、その日のルートの時間で午後の定刻だけ引き直す(倍率kは変えない) */
function hiruPlan(rs){const c=curC();if(!hrOn||!c)return{g:0,b:0,ov:null};const sp=hrSpot(c);let g=0,b=0;
 if(sp&&rs!=null){const e=hrPt(rs),G=hrC(hrK(e,sp)),B=hrC(hrK(sp,e));if(G&&B){g=G.sec;b=B.sec}}
 const o=LS.get('cn_hday'),ov=o&&o.d===dkey()&&o.cid===c.id&&(rs==null||Math.abs(o.s-rs)>300)?o:null;return{g,b,ov}}

/* ===== 昼ナビを始める ===== how: pass=昼ナビ地点を通った / pause=⏸ / press=地図の長押し */
function hiruStart(s,how,n){if(sim)return;if(s==null){$('msg').textContent='コース上の位置がまだ分かりません(コースに乗ってから、または地図の長押しで地点を選んで)';return}
 const c=curC();if(!c)return;
 const dest=()=>{if(hrSpot(c))hrGo(s,how,n);else hrAskDest(s,()=>hrGo(s,how,n))};
 /* 昼ナビ開始地点が未定なら、近くの橋・樋門の通過を「いつもの昼ナビ開始地点」にするか聞く */
 const nr=!c.cfg.rest?RC.reduce((a,o)=>!a||Math.abs(o.s-s)<Math.abs(a.s-s)?o:a,null):null;
 if(nr&&Math.abs(nr.s-s)<=300)hqAsk('ここをいつもの昼ナビ開始地点にしますか?',nr.n+' '+nr.i+'回目',[['はい',()=>{c.cfg={...c.cfg,rest:nr.key};saveIdx();fillRest();vis('hq',0);dest()},1],['今回だけ',()=>{vis('hq',0);dest()}]]);
 else dest()}
function hrGo(s,how,n){const c=curC(),sp=hrSpot(c);if(!sp)return;
 if(resting)clearRest();setProg(s);asked=true;saveProg(true);LS.set('cn_hdone',dkey());hrRun=null;hrRunNo=false;hrOffN=0;hrStopAsk=0;
 startRest(s,'rest',true);const u=hpUsual(),e=hrPt(u&&Math.abs(u.s-s)<=300?u.s:s); // いつもの入り方の近く(前後300m)なら、保存してあるいつものルートを使う
 RST.h={ph:'go',dst:sp,e,s,t0:Date.now(),kg:hrK(e,sp),kb:hrK(sp,e),off:false,err:''};LS.set('cn_rest',RST);
 const nm=n||nearName(s);hlog('昼ナビ開始(行き) '+(how==='pass'?'昼ナビ開始地点を通過':how==='pause'?'⏸から':'地図の長押しから')+'・'+nm+' → '+sp.n,pos);
 $('msg').textContent='昼ナビ: '+sp.n+' へ';showRB(false);vis('stc',0);if(sel)closeSel();updPlan();hrPrep(nm);render()}
const nearName=s=>{let b=null;for(const w of WP)if(!b||Math.abs(w.s-s)<Math.abs(b.s-s))b=w;return b&&Math.abs(b.s-s)<300?b.n:(s/1000).toFixed(1)+' km地点'};
/* 行き・戻りのルートを用意(保存してあればすぐ)。ほかの地点から入った日は、その日の定刻の引き直しに使う */
async function hrPrep(nm){const h=RST&&RST.h;if(!h)return;const sp=h.dst,e=h.e;h.err='';
 const g=hrC(h.kg);hlog(g?'行きのルート: 保存済みを使う':'行きのルート: 保存なし → 計算');
 try{await hrGet(e,sp,nm+' → '+sp.n)}catch(x){if(RST&&RST.h===h){h.err=x.message||'計算できませんでした';LS.set('cn_rest',RST)}}
 try{await hrGet(sp,e,sp.n+' → '+nm)}catch(x){}
 const gg=hrC(h.kg),bb=hrC(h.kb),c=curC(),u=RC.find(o=>o.key===$('c_rp').value);
 if(gg&&bb&&c&&(!u||Math.abs(u.s-h.s)>300)){LS.set('cn_hday',{d:dkey(),cid:c.id,s:h.s,g:gg.sec,b:bb.sec,n:nm});hlog('この日の午後の定刻を引き直し(行き帰り '+hrMin(gg.sec+bb.sec)+')')}
 else LS.del('cn_hday');
 updPlan();render()}
async function hrRetry(){const h=RST&&RST.h;if(!h||hrBusy)return;hrBusy=true;$('hrM').textContent='計算しています…';
 const a=h.ph==='back'?h.dst:h.e,b=h.ph==='back'?h.e:h.dst;
 try{await hrGet(a,b,h.ph==='back'?h.dst.n+' → 戻り':'行き',true);h.err=''}catch(x){h.err=x.message||'計算できませんでした'}
 hrBusy=false;LS.set('cn_rest',RST);updPlan();render()}

/* ===== 走っている間 ===== app.js の setPos から(休憩中=昼ナビ中に位置が来るたび) */
function hiruPos(x,y){const h=RST.h,R0=hrC(h.ph==='back'?h.kb:h.kg),B=R0&&h.ph!=='stay'?hrBuild(R0):null,p={x,y};
 if(B){const t=hrTrack(B,x,y);h.ts=t.s;h.td=t.d;
  if(t.d>HR.OFF){if(++hrOffN>=2&&!h.off){h.off=true;h.offT=Date.now();const v=spdV();hlog('ルート外(ルートから'+Math.round(t.d)+'m'+(v!=null?'・'+Math.round(v)+'km/h':'')+')',p)}}
  else{hrOffN=0;if(h.off&&t.d<HR.ON){h.off=false;hlog('ルートに戻った(外れていた時間 '+hrMin((Date.now()-(h.offT||Date.now()))/1000)+')',p)}}}
 if(h.ph==='go'){const d=Math.hypot(x-hrXY(h.dst).x,y-hrXY(h.dst).y);
  if(d<=HR.ARRIVE)hrStay('到着',p);return}
 if(h.ph==='back')hrCourseRun(x,y,p);
 restWatch(x,y);if(!resting){hlog('コースに復帰(入った地点から前後300m以内)',p);hrRun=null;vis('hq',0)}}
function hrStay(why,p){const h=RST.h;h.ph='stay';h.ta=Date.now();h.off=false;hrOffN=0;LS.set('cn_rest',RST);
 const t0=plan0();hlog(why+' → 休憩開始'+(t0!=null?'('+fHM(t0)+'より'+hrDiff(nowS()-t0)+')':''),p||pos);vis('hq',0);render()}
const plan0=()=>PL&&PL.lun?PL.ls:null; // 行きの到着の目標＝昼休憩の始まり
const nowS=()=>{const n=new Date();return n.getHours()*3600+n.getMinutes()*60+n.getSeconds()};
function hrDiff(d){d=((d%86400)+86400+43200)%86400-43200;const m=Math.round(Math.abs(d)/60);return m===0?'ちょうど':m+'分'+(d>0?'遅れ':'早い')}
function hrBack(why){const h=RST&&RST.h;if(!h)return;h.ph='back';h.tb=Date.now();h.off=false;hrOffN=0;hrRun=null;hrRunNo=false;LS.set('cn_rest',RST);
 RST.away=true;LS.set('cn_rest',RST); // 戻りは、入った地点の前後300mのコースに着けば終わる
 hlog('昼ナビ開始(戻り) '+why,pos);vis('hq',0);
 if(!hrC(h.kb))hrRetry();render()}
/* 戻りの途中でコースの上を走ったとき: 数えない。1km以上沿って走り続けたら「ここから再開しますか」 */
function hrCourseRun(x,y,p){const h=RST.h,r=nearest(x,y);
 if(r.m>35){hrRun=null;return}
 if(r.c.some(q=>Math.abs(q.s-h.s)<=REST_BACK))return; // 入った地点の近く(ここで戻り完了になる)
 const q=hrRun?r.c.reduce((a,b)=>Math.abs(b.s-hrRun.last)<Math.abs(a.s-hrRun.last)?b:a):r.c.reduce((a,b)=>b.d<a.d?b:a);
 if(hrRun&&Math.abs(q.s-hrRun.last)<80){hrRun.len+=Math.abs(q.s-hrRun.last);hrRun.last=q.s}else{hrRun={s0:q.s,last:q.s,len:0,lg:false}}
 if(!hrRun.lg&&hrRun.len>=HR.PASS_LOG){hrRun.lg=true;const L=lines[q.li]||{};hlog('コースの上を走行(数えない)・線'+(L.n||q.li)+' '+(CN[L.cl]||'')+'・'+(q.s/1000).toFixed(1)+'km付近',p)}
 if(hrRun.len>=HR.RUN&&!hrRunNo&&$('hq').classList.contains('hide')){hlog('コースに沿って1km → 再開するか聞く',p);
  hqAsk('コースに沿って1km走りました','ここからコースを再開しますか?',[['ここから再開',()=>{const s=hrRun?hrRun.last:q.s;hlog('ここからコースを再開('+(s/1000).toFixed(1)+'km)',pos);clearRest();setProg(s);if(typeof npSetK==='function')npSetK('move');vis('hq',0);render()},1],['このまま戻る',()=>{hrRunNo=true;vis('hq',0)}]])}}
/* 2秒ごと: 行きで5分止まったら「ここで休憩にしますか」 */
setInterval(()=>{const h=RST&&RST.h;if(!h||!resting||sim)return;
 if(h.ph==='go'&&typeof npCur==='function'&&NPD){const c=npCur(),v=spdV();
  if(c&&c.k!=='move'&&!isMark(c)&&(v==null||v<3)&&Date.now()-c.t0>=HR.STOP_MIN*60000&&hrStopAsk!==c.t0&&$('hq').classList.contains('hide')){hrStopAsk=c.t0;hlog('行きの途中で5分停止 → 聞く',pos);
   hqAsk(npHM(c.t0)+'から止まっています','ここで休憩にしますか?',[['ここで休憩',()=>{if(typeof npRest==='function')npRest();hrStay('ここで休憩',pos)},1],['まだ行く',()=>vis('hq',0)]])}}},2000);

/* ===== ⏸ ===== 行き: ここで休憩/昼ナビをやめる 着いた後: 戻りのナビ 戻り: 昼ナビをやめる */
function hiruPause(){const h=RST&&RST.h;if(!h)return;
 if(h.ph==='stay'){hrBack('(⏸)');return}
 const end=()=>{hlog('昼ナビをやめた('+(h.ph==='go'?'行き':'戻り')+'の途中)',pos);vis('hq',0);endRest();if(typeof npSetK==='function')npSetK('move');render()};
 if(h.ph==='go')hqAsk('昼ナビ(行き)','',[['ここで休憩',()=>{if(typeof npRest==='function')npRest();hrStay('ここで休憩(⏸)',pos)},1],['昼ナビをやめる',end],['閉じる',()=>vis('hq',0)]]);
 else hqAsk('昼ナビ(戻り)','やめると、ここからコースに戻ります(入った地点の近くに戻るか、線に沿って150m走るとコース上)',[['昼ナビをやめる',end,1],['閉じる',()=>vis('hq',0)]])}
let hqT='';
function hqAsk(t,p,bs,tag){hqT=tag||'';$('hqT').textContent=t;$('hqP').textContent=p||'';const box=$('hqB');box.innerHTML='';
 for(const[l,f,pri]of bs){const b=document.createElement('button');b.type='button';b.textContent=l;if(pri)b.className='pri';b.onclick=f;box.appendChild(b)}vis('hq',1)}

/* ===== 画面 ===== app.js の render から(昼ナビ中)。表示したら true */
function hiruRender(){const h=RST&&RST.h;if(!h||!isRest())return false;
 vis('onCard',0);vis('offCard',0);vis('restCard',0);vis('hrCard',1);
 const chip=$('chip'),ns=nowS(),G=$('hrG'),RC_=$('hrRc'),BB=$('hrB');
 const lab=h.ph==='go'?'昼ナビ 行き':h.ph==='back'?'昼ナビ 戻り':'休憩中';chip.textContent=lab;chip.style.fontSize=lab.length>4?'14px':'';chip.style.color=h.ph==='stay'?'var(--early)':'#0e9fbf';
 $('hrS').innerHTML=spdH();vis('hrT',0);$('hrM').textContent='';
 if(h.ph==='stay'){const R0=hrC(h.kb),bt=R0?R0.sec:null,dp=depart(h.s);
  $('hrD').textContent='休憩中 '+h.dst.n;$('hrV').textContent=h.ta?npHM(h.ta)+' 着':'';
  $('hrRL').textContent='経過';$('hrR').textContent=fDur((Date.now()-(h.ta||h.t0))/1000);
  $('hrEL').textContent='戻りの出発目安';$('hrE').textContent=dp!=null&&bt!=null?fHM(dp-bt):'--:--';
  $('hrF').textContent=R0?'戻り '+fm(R0.km*1000)+'・約'+hrMin(bt)+(dp!=null?'・コース再開の予定 '+fHM(dp):''):'戻りのルートはまだありません';$('hrF').style.color='';
  vis('hrG',0);vis('hrRc',0);vis('hrB',1);BB.textContent='戻りのナビを始める';
  fsBar('<span style="color:var(--early)">休憩中 '+esc(h.dst.n)+' '+$('hrR').textContent+'</span>','戻りの出発目安 '+$('hrE').textContent);return true}
 const back=h.ph==='back',dst=back?{n:nearName(h.s),...h.e}:h.dst,R0=hrC(back?h.kb:h.kg),B=R0?hrBuild(R0):null;
 $('hrD').textContent='→ '+(back?'コースへ('+dst.n+')':dst.n);$('hrV').textContent=back?h.dst.n+' から':nearName(h.s)+' から';
 let rem=null,rt=null;
 if(B&&pos){const t=hrTrack(B,pos.x,pos.y),q=hrAt(B,t.s);rem=B.L-t.s;rt=B.Tt-q.t;if(t.d>HR.OFF){rem+=t.d;rt+=t.d/(HR.ROAD/3.6)}
  const o=B.turns.find(x=>x.s>t.s+2);if(o&&!h.off){const d=o.s-t.s,v=spdV(),trig=v!=null&&v>=3?Math.max(20,Math.min(250,v/3.6*BIG_SEC)):BIG_M0,p=TI[o.c];
   if(d<=600){vis('hrT',1);$('hrT').classList.toggle('near',d<=trig);$('hrTi').innerHTML='<svg class="'+(o.c!=='u'&&!o.r?'m':'')+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+p[0]+'"/><path d="'+p[1]+'"/></svg>';$('hrTl').textContent=TLAB(o);$('hrTd').textContent=fm(d)}}}
 else if(pos){const D=hrXY(dst);rem=Math.hypot(D.x-pos.x,D.y-pos.y);rt=rem/(HR.ROAD/3.6)}
 $('hrRL').textContent='残り';$('hrR').innerHTML=rem==null?'--':rem<1000?Math.round(rem)+'<small> m</small>':(rem/1000).toFixed(1)+'<small> km</small>';
 $('hrEL').textContent=back?'コース復帰':'到着予想';const eta=rt==null?null:ns+rt;$('hrE').textContent=eta==null?'--:--':fHM(eta);
 const tgt=back?depart(h.s):plan0();let df='';
 if(eta!=null&&tgt!=null){const d=((eta-tgt)%86400+86400+43200)%86400-43200,m=Math.round(Math.abs(d)/60);df=(back?'再開後の予定より ':fHM(tgt)+'より ')+(m===0?'ちょうど':m+'分'+(d>0?'遅れ':'早い'));$('hrF').style.color=m===0?'var(--ok)':d>0?'var(--bad)':'var(--early)'}
 $('hrF').textContent=df;
 vis('hrB',0);vis('hrG',1);G.textContent='Googleマップ';
 const msg=h.off?'ルート外(目的地の向きへ)':!R0?(h.err?'ルートなし: '+h.err:'ルートを用意しています…'):'';$('hrM').textContent=msg;vis('hrRc',!!(h.off||!R0)&&!!hrKey());
 fsBar('<span style="color:#0e9fbf">'+lab+'</span> '+esc(back?'コースへ':dst.n)+' '+$('hrR').textContent+'　'+(eta==null?'':fHM(eta)),esc(df)+(msg?'　'+esc(msg):''));return true}
$('hrG').onclick=()=>{const h=RST&&RST.h;if(!h)return;const d=h.ph==='back'?h.e:h.dst;hlog('Googleマップに渡した('+(h.ph==='back'?'戻り':'行き')+')');window.open('https://www.google.com/maps/dir/?api=1&destination='+d.la+','+d.lo+'&travelmode=driving','_blank','noopener')};
$('hrRc').onclick=hrRetry;$('hrB').onclick=()=>hrBack('(ボタン)');

/* ===== 地図 ===== 昼ナビ中・ルートの下見中は、コースを薄くして昼ナビの線を描く */
const hiruFade=()=>!!(HV||(RST&&RST.h&&isRest()&&RST.h.ph!=='stay'));
function hiruDraw(g,P,inV){let L=[];const h=RST&&RST.h&&isRest()?RST.h:null;
 if(HV)L=[[HV.go,1],[HV.back,0]];else if(h){const go=hrC(h.kg),bk=hrC(h.kb);if(h.ph==='go')L=[[go,1]];else if(h.ph==='back')L=[[bk,1]];else L=[[bk,0]]}
 L=L.filter(x=>x[0]);const dst=HV?HV.spot:h?h.dst:null;if(!L.length&&!dst)return;
 g.lineCap='round';g.lineJoin='round';
 for(const[o,main]of L){const B=hrBuild(o),S=B.P.map(p=>P(p.x,p.y));
  const seg=(gp)=>{g.beginPath();for(let i=1;i<S.length;i++){if(!!B.P[i].g!==gp)continue;g.moveTo(S[i-1][0],S[i-1][1]);g.lineTo(S[i][0],S[i][1])}g.stroke()};
  if(main){g.strokeStyle='#fff';g.lineWidth=13;seg(false);g.strokeStyle='#22b8d8';g.lineWidth=9;seg(false)}
  else{g.setLineDash([12,8]);g.strokeStyle='#fff';g.lineWidth=7;seg(false);g.strokeStyle='#0e7490';g.lineWidth=4;seg(false);g.setLineDash([])}
  g.setLineDash([2,6]);g.strokeStyle='#fff';g.lineWidth=6;seg(true);g.strokeStyle='#0e7490';g.lineWidth=3;seg(true);g.setLineDash([]);
  if(main){g.strokeStyle='#fff';g.lineWidth=2.5;const st=Math.max(60,R/6);for(let s=st/2;s<B.L;s+=st){const a=hrAt(B,s-6),b=hrAt(B,s+6),m=hrAt(B,s);if(!inV(m.x,m.y))continue;
   const A=P(a.x,a.y),Bq=P(b.x,b.y),M=P(m.x,m.y);g.save();g.translate(M[0],M[1]);g.rotate(Math.atan2(Bq[1]-A[1],Bq[0]-A[0]));g.beginPath();g.moveTo(-3,-4);g.lineTo(2,0);g.lineTo(-3,4);g.stroke();g.restore()}}}
 if(dst){const q=hrXY(dst);if(inV(q.x,q.y)){const p=P(q.x,q.y);g.fillStyle='#0e7490';g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.roundRect?g.roundRect(p[0]-11,p[1]-11,22,22,5):g.rect(p[0]-11,p[1]-11,22,22);g.fill();g.stroke();
  g.fillStyle='#fff';g.font='bold 13px sans-serif';g.textAlign='center';g.fillText('昼',p[0],p[1]+5);g.textAlign='left'}}
 const e=HV?HV.entry:h?h.e:null;if(e){const q=hrXY(e);if(inV(q.x,q.y)){const p=P(q.x,q.y);g.fillStyle='#fff';g.strokeStyle='#0e7490';g.lineWidth=3;g.beginPath();g.arc(p[0],p[1],7,0,7);g.fill();g.stroke()}}
 if(L.length){const cv=$('cv'),w=cv.clientWidth;g.font='11px sans-serif';g.textAlign='right';g.lineWidth=3;g.strokeStyle='#fff';g.fillStyle='#333';g.strokeText(ORS_ATTR,w-8,40);g.fillText(ORS_ATTR,w-8,40);g.textAlign='left'}}

/* ===== コースの設定の「昼ナビ」(行き先・ルートの下見・定刻への反映) ===== */
function hpUsual(){const u=RC.find(o=>o.key===$('c_rp').value);return u?{s:u.s,n:u.n+' '+u.i+'回目'}:null}
function hpRender(){const box=$('hrSet');if(!box)return;const c=curC();vis('hrSetW',!!c&&hrOn);if(!c||!hrOn)return;
 const sel=$('hdS'),sp=hrSpot(c),u=hpUsual();sel.innerHTML='';const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;sel.appendChild(o)};
 add('','(未定)');const P0=u?ptAt(u.s):null;for(const o of hrMemoNear(P0))add(o.m.id,o.m.t+(P0?'('+fm(o.d)+')':''));sel.value=sp?sp.id:'';
 $('hdI').textContent=(u?'入る地点: '+u.n:'入る地点: 上の「昼ナビ開始地点」を選んでください')+'。行き先はメモから選びます(地図の長押し →「メモを追加」で増やせます)';
 const g=sp&&u?hrC(hrK(hrPt(u.s),sp)):null,b=sp&&u?hrC(hrK(sp,hrPt(u.s))):null;
 const f=o=>o?(o.km).toFixed(1)+' km '+hrMin(o.sec):'未計算',fd=o=>o&&o.dk>=10?'うち道までのつなぎ '+fm(o.dk):'';
 $('hpG').textContent=f(g);$('hpGd').textContent=fd(g);$('hpB').textContent=f(b);$('hpBd').textContent=fd(b);
 $('hpP').textContent=PL&&PL.mode==='pt'?'定刻への反映: コースを出る '+fHM(PL.dm)+'(昼休憩 '+fHM(PL.ls)+' − 行き '+Math.round(PL.g/60)+'分)・コース再開 '+fHM(PL.ra)+'(昼休憩の終わり '+fHM(PL.le)+' ＋ 戻り '+Math.round(PL.b/60)+'分)'
  :PL&&!PL.lun?'定刻への反映: このダイヤは昼休憩なし':'定刻への反映: 昼ナビ開始地点を選ぶと、昼休憩の時刻に合わせて定刻を計算します';
 $('hpS').innerHTML=g&&b?'<span style="color:var(--ok)">✓ 保存済み '+md(g.d)+' '+npHM(g.t)+'(電波なしでも使える)</span>':'';
 $('hpC').textContent=g&&b?'ルートを計算し直す':'ルートを計算する';
 const usK=new Set(g&&b?[g.k,b.k]:[]),others=Object.values(hrAll()).filter(o=>o.cid===c.id&&!usK.has(o.k)).sort((x,y)=>y.t-x.t);
 $('hpN').textContent='('+others.length+'件)';const L=$('hpL');L.innerHTML='';
 for(const o of others){const d=document.createElement('div');d.className='crow';const nb=document.createElement('b');nb.textContent=o.lab||'(名前なし)';const i=document.createElement('div');i.className='lab';i.textContent=md(o.d)+'・'+o.km.toFixed(1)+' km・'+hrMin(o.sec);
  const cb=document.createElement('div');cb.className='cb';const B=(t,fn)=>{const x=document.createElement('button');x.type='button';x.textContent=t;x.onclick=fn;cb.appendChild(x)};
  B('地図で見る',()=>hvShow(o,null,o.b,o.a));B('消す',()=>{const a=hrAll();delete a[o.k];LS.set('cn_hr',a);HRM.delete(o.k);hpRender();updPlan()});d.append(nb,i,cb);L.appendChild(d)}}
$('hdS').onchange=()=>{const c=curC();if(!c)return;c.cfg={...c.cfg,dm:$('hdS').value};saveIdx();hpRender();updPlan();render()};
$('hpC').onclick=async()=>{const c=curC(),sp=hrSpot(c),u=hpUsual(),m=$('hpM');if(!sp||!u){m.textContent='昼ナビ開始地点と行き先を選んでください';return}if(hrBusy)return;hrBusy=true;m.textContent='計算しています…';
 const e=hrPt(u.s);let ok=0;try{await hrGet(e,sp,u.n+' → '+sp.n,true);ok++;await hrGet(sp,e,sp.n+' → '+u.n,true);ok++;m.textContent='計算して保存しました'}catch(x){m.textContent=(ok?'戻り':'行き')+'を計算できませんでした: '+(x.message||x)}
 hrBusy=false;hpRender();updPlan();render()};
$('hpV').onclick=()=>{const c=curC(),sp=hrSpot(c),u=hpUsual();if(!sp||!u){$('hpM').textContent='昼ナビ開始地点と行き先を選んでください';return}const e=hrPt(u.s),g=hrC(hrK(e,sp)),b=hrC(hrK(sp,e));
 if(!g&&!b){$('hpM').textContent='先に「ルートを計算する」を押してください';return}hvShow(g,b,sp,e)};
/* ルートを大きな地図で見る(下見) */
function hvShow(go,back,spot,entry){HV={go,back,spot,entry};mnClose();let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
 for(const o of[go,back])if(o)for(const p of hrBuild(o).P){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)}
 const cv=$('cv'),w=cv.clientWidth||300,hh=cv.clientHeight||220,m=Math.min(w,hh);R=clampR(Math.max((x1-x0)/2*m/w,(y1-y0)/2*m/hh)*1.15+60);vc={x:(x0+x1)/2,y:(y0+y1)/2};follow=false;hold=true;
 const B=go?hrBuild(go):null,Bb=back?hrBuild(back):null;
 hqAsk('昼ナビのルート(下見)',(B?'行き '+fm(B.L)+' '+hrMin(B.Tt):'')+(Bb?(B?'・':'')+'戻り(破線) '+fm(Bb.L)+' '+hrMin(Bb.Tt):'')+'。点線は道までのつなぎ(20km/h)',[['閉じる',()=>{HV=null;vis('hq',0);hold=false;lastTouch=Date.now();render()},1]],'pv');render()}

/* ===== 設定タブ(スイッチ・キー・記録) ===== */
function hkRender(){const k=hrKey();$('hkS').textContent=k?'保存済み: ●●●●●●'+k.slice(-4):'まだ入っていません';$('hron').checked=hrOn;vis('hkW',hrOn);vis('hlogW',dbg&&hrOn)}
$('hron').onchange=()=>{hrOn=$('hron').checked;LS.set('cn_hron',hrOn);if(!hrOn&&RST&&RST.h){/* 昼ナビ中に切ったら、ふつうの休憩として続ける */delete RST.h;LS.set('cn_rest',RST);vis('hq',0)}HV=null;hkRender();if(typeof diaRender==='function')diaRender();hpRender();updPlan();render()};
$('hkSv').onclick=()=>{const v=$('hkI').value.trim();if(!v){$('hkM').textContent='キーを貼り付けてから保存してください';return}LS.set('cn_orskey',v);$('hkI').value='';$('hkM').textContent='保存しました。「接続テスト」で確かめられます';hkRender()};
$('hkDel').onclick=()=>{if(!hrKey()||!confirm('ルート計算のキーを消しますか?'))return;LS.del('cn_orskey');$('hkM').textContent='消しました';hkRender()};
$('hkT').onclick=async()=>{const m=$('hkM');if(!hrKey()){m.textContent='先にキーを保存してください';return}m.textContent='テストしています…';
 const o=OFF[0]?hrLL(OFF[0]):{la:43.2045,lo:141.7774},b={la:+(o.la+0.004).toFixed(5),lo:+(o.lo+0.004).toFixed(5)}; // 事務所のそば(約500m)で1回だけ計算
 try{const r=await orsRoute(o,b);m.textContent='OK(ルートを計算できました'+(r.rem!=null?'・今日の残り'+r.rem+'回':'')+')';hlog('接続テスト: OK'+(r.rem!=null?'(残り'+r.rem+')':''))}catch(x){m.textContent='だめでした: '+(x.message||x);hlog('接続テスト: だめ('+(x.message||x)+')')}};
function hlRender(){const box=$('hlL');if(!box||!dbg)return;const L=hrLogV==='cur'?LS.get('cn_hlog'):LS.get('cn_hlog_prev');$('hlD').textContent=hrLogV==='cur'?'前の日を見る':'今日を見る';box.innerHTML='';
 const e=L&&L.e||[];$('hlH').textContent='昼ナビの記録 '+(L?md(L.d):'');if(!e.length){box.innerHTML='<div class="lab">記録はまだありません</div>';return}
 for(const r of e){const d=document.createElement('div');d.className='hlr';const t=document.createElement('span');t.className='npt';t.textContent=npHM(r.t);const m=document.createElement('span');m.textContent=r.m;d.append(t,m);
  if(r.la!=null){d.style.cursor='pointer';d.onclick=()=>{mnClose();follow=false;hold=true;vc={x:X(r.lo),y:Y(r.la)};R=Math.min(R,400);sel={n:npHM(r.t)+' '+r.m,t:'pin',x:X(r.lo),y:Y(r.la),la:r.la,lo:r.lo};$('ssN').textContent=sel.n;$('ssD').textContent='';vis('ss',1);vis('ssC',0);render()}}
  box.appendChild(d)}}
$('hlD').onclick=()=>{hrLogV=hrLogV==='cur'?'prev':'cur';hlRender()};
$('hlC').onclick=()=>{const L=hrLogV==='cur'?LS.get('cn_hlog'):LS.get('cn_hlog_prev'),e=L&&L.e||[];
 const t='かわぱと！ '+VER+' 昼ナビの記録 '+(L?L.d:'')+'\n'+e.map(r=>npHM(r.t)+' '+r.m+(r.la!=null?' ['+r.la+','+r.lo+']':'')).join('\n');
 (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>alert('コピーしました'),()=>prompt('コピーしてください',t))};
/* 今日の記録をリセットしたとき */
function hiruReset(){LS.del('cn_hday');LS.del('cn_hdone');HV=null;vis('hq',0);hrRun=null}

/* ===== 起動 ===== */
if(typeof diaRender==='function')diaRender();hkRender();hpRender();updPlan();render();
