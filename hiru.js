/* ===== 昼ナビ(β0.35 / β0.42で作り直し) =====
   昼休みの場所への行き(コース → 行き先)と、戻り(行き先 → 再開地点)のナビ。
   ・始めた地点からコースの続きを走っている間(h.cf)は通過として数え、コースを離れた所を「再開地点」(h.s)にする。離れたあとは午後のコースを通っても数えない
   ・ルートの元: いつもの道(覚えた道) → openrouteservice(ORS)の計算。戻りは、その日の行きで走った道の逆
   ・ORSに送るのは2点の座標だけ(出発点＝始めた地点か、引き直すときの現在地/行き先か再開地点)。コースの線は送らない
   ・時間は固定の速さ: 50km/h、道までのつなぎ(堤防など)20km/h
   ・昼ナビ中は休憩モードの一種(RST.h)。日報は動けば走行、止まれば休憩
   ・ph: go=行き / stay=着いて休憩中 / back=戻り。none=今日は行き先なし。r=今案内しているルート tr=走った道(緯度,経度の列) */
const HR={ROAD:50,DIKE:20,ARRIVE:50,OFF:40,ON:25,OFF_S:5,GAP:30,MAX:20,KEEP:50,STOP_MIN:5,BRIEF:20,RUN:1000,PASS_LOG:150};
const ORS_URLS=['https://api.openrouteservice.org/v2/directions/driving-car/geojson','https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson'];
const ORS_ATTR='© openrouteservice by HeiGIT | Data from OpenStreetMap';
let hrOn=LS.get('cn_hron')===true,HV=null,hrRun=null,hrRunNo=false,hrBusy=false,hrLogV='cur';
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
function hrAskDest(s,cb,none){const c=curC(),p=s!=null?ptAt(s):pos;const L=hrMemoNear(p).slice(0,8);
 if(!L.length){none();return} // メモがなければ、行き先なしで始める
 hqAsk('どこへ行きますか?','選んだ場所を、このコースの行き先として覚えます',L.map(o=>[o.m.t+(p?'('+fm(o.d)+')':''),()=>{c.cfg={...c.cfg,dm:o.m.id};saveIdx();vis('hq',0);hpRender();cb()}]).concat([['行き先なしで始める',()=>{vis('hq',0);none()}],['やめる',()=>vis('hq',0)]]))}
/* ===== ルートの計算(ORS) ===== */
function hrErr(st,m){const e=new Error(st===401||st===403?'キーが違うか、今日の回数を使い切りました':st===429?'1分あたりの回数を超えました。少し待ってください':/2010|could not find/i.test(m)?'近くに車の通れる道が見つかりません':/2009|route could not be found/i.test(m)?'ルートが見つかりません':'計算できませんでした('+st+(m?' '+m:'')+')');e.http=st;return e}
async function orsRoute(a,b){const key=hrKey();if(!key)throw new Error('ルート計算のキーが入っていません(メニュー → 設定)');
 if(!navigator.onLine)throw new Error('電波がありません');
 const body=JSON.stringify({coordinates:[[a.lo,a.la],[b.lo,b.la]],radiuses:[2000,2000],instructions:true});let last=null;
 for(const u of ORS_URLS){let r;try{r=await fetch(u,{method:'POST',headers:{'Authorization':key,'Content-Type':'application/json','Accept':'application/geo+json, application/json'},body})}catch(e){last=new Error('通信できませんでした');continue}
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok){if(j&&j.error)throw hrErr(r.status,String(j.error.message||j.error.code||j.error));last=hrErr(r.status,'');continue}
  const f=j&&j.features&&j.features[0];if(!f||!f.geometry||!f.geometry.coordinates||f.geometry.coordinates.length<2)throw new Error('ルートが見つかりません');
  const rem=r.headers.get('x-ratelimit-remaining');if(rem!=null&&rem!=='')LS.set('cn_orsrem',{t:Date.now(),n:+rem});
  /* 曲がる交差点: [線の何番目の点か, 種類](0左 1右 2鋭い左 3鋭い右 4斜め左 5斜め右 9Uターン) */
  let st=null;try{const sg=(f.properties&&f.properties.segments)||[];if(sg.length&&sg[0].steps){st=[];for(const g of sg)for(const q of g.steps||[])if([0,1,2,3,4,5,9].includes(q.type)&&q.way_points)st.push([q.way_points[0],q.type])}}catch(e){st=null}
  return{c:f.geometry.coordinates,st,rem}}
 throw last||new Error('通信できませんでした')}
/* 2点のルート(保存してあればそれ、なければ計算して保存)。lab=一覧に出す名前 */
async function hrGet(a,b,lab,force){const k=hrK(a,b);if(!force){const o=hrC(k);if(o)return o}
 try{const r=await orsRoute(a,b),c=[];for(const q of r.c)c.push(+(+q[1]).toFixed(5),+(+q[0]).toFixed(5));
  const o={k,d:dkey(),t:Date.now(),cid:idx.cur,lab,a,b,c,st:r.st};HRM.delete(k);const B=hrBuild(o);o.km=+(B.L/1000).toFixed(2);o.sec=Math.round(B.Tt);o.dk=Math.round(B.dk);
  const all=hrAll();all[k]=o;if(!LS.set('cn_hr',all)){delete all[k];hlog('ルートを保存できませんでした(端末の保存場所がいっぱい)')}HRM.delete(k);
  hlog('ルートを計算: '+lab+' '+fm(B.L)+' '+hrMin(B.Tt)+(r.rem!=null?'(今日の残り'+r.rem+'回)':''));return o}
 catch(e){hlog('ルートを計算できませんでした: '+lab+'('+(e.message||e)+')');throw e}}
/* ルートを点の列にする。最初と最後は、コースの地点・行き先から道までの「つなぎ」(点線・20km/h) */
function hrBuild(o){if(HRM.has(o.k))return HRM.get(o.k);const P=[],push=(p,g)=>{const l=P[P.length-1];if(l){const d=Math.hypot(p.x-l.x,p.y-l.y);p.s=l.s+d;p.t=l.t+d/((g?HR.DIKE:HR.ROAD)/3.6);p.g=g}else{p.s=0;p.t=0;p.g=g}P.push(p)};
 const A=hrXY(o.a),B=hrXY(o.b),R=[];for(let i=0;i+1<o.c.length;i+=2)R.push({x:X(o.c[i+1]),y:Y(o.c[i])});
 push({...A},false);R.forEach((p,i)=>push({...p},i===0&&!o.own));push({...B},!o.own);
 let dk=0;for(let i=1;i<P.length;i++)if(P[i].g)dk+=P[i].s-P[i-1].s;
 const L=P[P.length-1].s,Tt=P[P.length-1].t,out={P,L,Tt,dk,turns:o.st?hrStTurns(P,o.st):hrTurns(P,L)};HRM.set(o.k,out);return out}
function hrAt(B,s){const P=B.P;let lo=0,hi=P.length-1;if(s<=0)return P[0];if(s>=B.L)return P[hi];while(hi-lo>1){const m=(lo+hi)>>1;if(P[m].s<=s)lo=m;else hi=m}
 const a=P[lo],b=P[hi],u=b.s>a.s?(s-a.s)/(b.s-a.s):0;return{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,s,t:a.t+(b.t-a.t)*u}}
/* ルート計算サービスの「ここで曲がる」から作る */
function hrStTurns(P,st){const M={0:[90,0],1:[90,1],2:[135,0],3:[135,1],4:[45,0],5:[45,1],9:['u',1]},O=[];for(const[i,ty]of st){const p=P[i+1],m=M[ty];if(p&&m)O.push({s:p.s,c:m[0],r:!!m[1],t:(m[1]?1:-1)*(m[0]==='u'?180:m[0])})}return O.sort((a,b)=>a.s-b.s)}
/* 線をなめらかにする(tol m より小さいガタつきを取る) */
function hrDP(Q,tol){if(Q.length<3)return Q.slice();const K=new Uint8Array(Q.length);K[0]=K[Q.length-1]=1;const st=[[0,Q.length-1]];
 while(st.length){const[a,b]=st.pop();let m=0,mi=-1;const A=Q[a],B=Q[b],dx=B.x-A.x,dy=B.y-A.y,L2=dx*dx+dy*dy;for(let i=a+1;i<b;i++){const p=Q[i];let u=L2?((p.x-A.x)*dx+(p.y-A.y)*dy)/L2:0;u=Math.max(0,Math.min(1,u));const d=Math.hypot(p.x-A.x-u*dx,p.y-A.y-u*dy);if(d>m){m=d;mi=i}}if(m>tol){K[mi]=1;st.push([a,mi],[mi,b])}}
 return Q.filter((q,i)=>K[i])}
/* 線の形から曲がりを探す(覚えた道・走ってきた道・前の版で保存したルート)。
   角を点に直し、同じ向きに続く小さな角は1つの丸い角としてまとめる。60°以上の角が続くとき(クランクなど)は別々に出す */
function hrTurns(P,L){if(L<30)return[];const Q=hrDP(P,6),V=[];const hd=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y);
 for(let i=1;i+1<Q.length;i++){const d=((hd(Q[i],Q[i+1])-hd(Q[i-1],Q[i]))*180/Math.PI+540)%360-180;if(Math.abs(d)>=6)V.push({s:Q[i].s,t:d})}
 const O=[];for(let i=0;i<V.length;){let k=i+1,sum=V[i].t,w=Math.abs(V[i].t),ws=V[i].s*w;
  while(k<V.length&&V[k].s-V[k-1].s<=55&&Math.sign(V[k].t)===Math.sign(sum)&&!(Math.abs(V[k].t)>=60&&Math.abs(V[k-1].t)>=60)&&Math.abs(sum+V[k].t)<=200){const a=Math.abs(V[k].t);sum+=V[k].t;w+=a;ws+=V[k].s*a;k++}
  if(Math.abs(sum)>=38)O.push({s:ws/w,t:sum});i=k}
 O.forEach(o=>{const a=Math.abs(o.t);o.c=a>=155?'u':a>=113?135:a>=68?90:45;o.r=o.t>0});return O}
/* 案内中の当てはめ: 直前の位置(pv)の続きと、進んでいる向き(hd)に合う所を優先する(行って戻る道や、角の手前に貼り付くのを防ぐ) */
function hrFollow(B,x,y,hd,pv){let m=null;const P=B.P;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],dx=b.x-a.x,dy=b.y-a.y,L2=dx*dx+dy*dy;if(!L2)continue;let u=((x-a.x)*dx+(y-a.y)*dy)/L2;u=Math.max(0,Math.min(1,u));
 const d=Math.hypot(x-a.x-u*dx,y-a.y-u*dy);if(m&&d>m.c)continue;const s=a.s+u*(b.s-a.s);let h=0;if(hd!=null){h=Math.abs(Math.atan2(dx,dy)*180/Math.PI-hd)%360;if(h>180)h=360-h}
 const c=d+(h>100?40:h>60?15:0)+(pv==null?0:s<pv-60?30:s>pv+500?20:0);if(!m||c<m.c)m={d,s,c,h,g:!!b.g}}return m||{d:1e9,s:0,h:0,g:false}}
/* ===== いつもの道(β0.42) =====
   行きで走った道を、コースと行き先の組ごとに覚える。聞かずに自動: 初めては、そのまま覚える/違う道は何もしない/同じ「違う道」を2回続けて走ったら入れ替える。
   cn_hroad = {'コースID|メモID':{c:[緯度,経度,…] コースを離れた所→行き先, s:離れた所のコース上の位置, d:日付, w:候補}} */
const hrRoads=()=>LS.get('cn_hroad')||{};
const hrRK=()=>{const c=curC();return c&&c.cfg&&c.cfg.dm?c.id+'|'+c.cfg.dm:null};
const hrRoad=()=>{const k=hrRK();return k?hrRoads()[k]||null:null};
const hrXYs=c=>{const o=[];for(let i=0;i+1<c.length;i+=2)o.push({x:X(c[i+1]),y:Y(c[i])});return o};
const hrLLs=Q=>Q.flatMap(q=>[+(q.y/KY+43.22).toFixed(5),+(q.x/KX+141.78).toFixed(5)]);
const hrLen=Q=>{let s=0;for(let i=1;i<Q.length;i++)s+=Math.hypot(Q[i].x-Q[i-1].x,Q[i].y-Q[i-1].y);return s};
/* 脇にそれて同じ所に戻った分(コンビニなど、3kmまで)を切り取り、間引く */
function hrTrim(Q){const D=[0];for(let i=1;i<Q.length;i++)D.push(D[i-1]+Math.hypot(Q[i].x-Q[i-1].x,Q[i].y-Q[i-1].y));const O=[];
 for(let i=0;i<Q.length;i++){O.push(Q[i]);for(let j=Q.length-1;j>i+1;j--){const l=D[j]-D[i];if(l>3000)continue;if(l<60)break;if(Math.hypot(Q[j].x-Q[i].x,Q[j].y-Q[i].y)<18){i=j-1;break}}}
 return O.length>2?hrDP(O,4):O}
const hrPD=(Q,p)=>{let m=1e9;for(let i=1;i<Q.length;i++){const a=Q[i-1],dx=Q[i].x-a.x,dy=Q[i].y-a.y,L2=dx*dx+dy*dy;let u=L2?((p.x-a.x)*dx+(p.y-a.y)*dy)/L2:0;u=Math.max(0,Math.min(1,u));m=Math.min(m,Math.hypot(p.x-a.x-u*dx,p.y-a.y-u*dy))}return m};
const hrEvery=(Q,st)=>{const o=[];for(let i=1;i<Q.length;i++){const a=Q[i-1],b=Q[i],l=Math.hypot(b.x-a.x,b.y-a.y),n=Math.max(1,Math.ceil(l/st));for(let j=0;j<n;j++)o.push({x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n})}if(Q.length)o.push(Q[Q.length-1]);return o};
/* 同じ道か: 途中から合流したあとの9割以上が40m以内で、合流してからの長さが十分あること */
function hrSame(a,b){const E=hrEvery(a,30);let i=E.findIndex(p=>hrPD(b,p)<=40);if(i<0)return false;const R=E.slice(i),n=R.filter(p=>hrPD(b,p)<=40).length;return n/R.length>=.9&&R.length*30>=Math.min(hrLen(a),hrLen(b))*.6}
function hrLearn(h){const k=hrRK();if(!k||h.none||!h.dst||k.split('|')[1]!==h.dst.id||!h.tr||h.tr.length<6)return;const Q=hrTrim(hrXYs(h.tr));if(hrLen(Q)<200)return;
 const A=hrRoads(),o=A[k],n={c:hrLLs(Q),s:h.s,d:dkey()};
 if(!o){A[k]=n;hlog('いつもの道を覚えた('+fm(hrLen(Q))+')')}
 else if(hrSame(Q,hrXYs(o.c)))delete o.w;
 else if(o.w&&hrSame(Q,hrXYs(o.w.c))){A[k]=n;hlog('同じ別の道を2回続けて走ったので、いつもの道を入れ替えた')}
 else{o.w=n;hlog('いつもと違う道(次も同じなら入れ替える)')}
 LS.set('cn_hroad',A)}
/* ルートの形のデータを作る(保存一覧には入れない、その場かぎりのもの)。own=実際に走った線・コースの線(つなぎの点線なし) */
const hrMk=(c,src)=>({k:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),c,a:{la:c[0],lo:c[1]},b:{la:c[c.length-2],lo:c[c.length-1]},own:1,src});
/* いつもの道での案内: コースの続き(今の位置→いつも離れる所)＋覚えた道。もう過ぎているときは null */
function hrUsual(s){const o=hrRoad();if(!o)return null;const g=o.s-s;if(g<-60||g>15000)return null;const Q=[];if(g>30){Q.push(ptAt(s));for(const f of flat)if(f.s>s&&f.s<o.s)Q.push(f)}
 return hrMk(hrLLs(Q).concat(o.c),'u')}
/* その地点から行き先まで、いつもの道で何秒か(昼休憩目安用) */
function hrRoadSec(s){const o=hrRoad();if(!o)return null;const g=o.s-s;return g<-60||g>15000?null:(Math.max(0,g)+hrLen(hrXYs(o.c)))/(HR.ROAD/3.6)}
/* ===== 定刻への反映(案ア) =====
   いつもの入り方(コース設定の昼ナビ地点)の行き・戻りのルートが保存してあれば、その時間を昼の休憩に足す(毎日同じ表)。
   ほかの地点から昼ナビに入った日は、その日のルートの時間で午後の定刻だけ引き直す(倍率kは変えない) */
function hiruPlan(rs){const c=curC();if(!c)return{g:0,b:0,ov:null};const sp=hrOn?hrSpot(c):null;let g=0,b=0;
 if(sp&&rs!=null){const e=hrPt(rs),G=hrC(hrK(e,sp)),B=hrC(hrK(sp,e));if(G&&B){g=G.sec;b=B.sec}
  const u=hrRoadSec(rs);if(u!=null){g=u;b=hrLen(hrXYs(hrRoad().c))/(HR.ROAD/3.6)}} // いつもの道を覚えていれば、その距離で
 const o=LS.get('cn_hday'),ov=o&&o.d===dkey()&&o.cid===c.id&&(rs==null||Math.abs(o.s-rs)>300)?o:null;return{g,b,ov}}

/* ===== 昼ナビを始める ===== how: pass=昼ナビ地点を通った / pause=⏸ / press=地図の長押し */
function hiruStart(s,how,n){if(sim)return;if(s==null){$('msg').textContent='コース上の位置がまだ分かりません(コースに乗ってから、または地図の長押しで地点を選んで)';return}
 const c=curC();if(!c)return;
 const dest=()=>{if(hrSpot(c))hrGo(s,how,n);else hrAskDest(s,()=>hrGo(s,how,n),()=>hrGo(s,how,n,true))};
 /* 昼ナビ開始地点が未定なら、近くの橋・樋門の通過を「いつもの昼ナビ開始地点」にするか聞く */
 const nr=!c.cfg.rest?RC.reduce((a,o)=>!a||Math.abs(o.s-s)<Math.abs(a.s-s)?o:a,null):null;
 if(nr&&Math.abs(nr.s-s)<=300)hqAsk('ここをいつもの昼ナビ開始地点にしますか?',nr.n+' '+nr.i+'回目',[['はい',()=>{c.cfg={...c.cfg,rest:nr.key};saveIdx();fillRest();vis('hq',0);dest()},1],['今回だけ',()=>{vis('hq',0);dest()}]]);
 else dest()}
function hrGo(s,how,n,none){const sp=hrSpot();if(!sp&&!none)return;
 if(resting)clearRest();setProg(s);asked=true;saveProg(true);LS.set('cn_hdone',dkey());hrRun=null;hrRunNo=false;
 startRest(s,'rest',true);const u=hpUsual(),e=hrPt(u&&Math.abs(u.s-s)<=300?u.s:s); // いつもの入り方の近く(前後300m)なら、保存してあるいつものルートを使う
 RST.h={ph:'go',dst:none?null:sp,none:!!none,e,s,s0:s,cf:true,t0:Date.now(),kg:none?'':hrK(e,sp),kb:none?'':hrK(sp,e),r:null,rn:0,rt:0,tr:hrLLs([ptAt(s)]),off:false,err:''};LS.set('cn_rest',RST);
 const nm=n||nearName(s);hlog('昼ナビ開始(行き) '+(how==='pass'?'昼ナビ開始地点を通過':how==='pause'?'⏸から':'地図の長押しから')+'・'+nm+(none?'・行き先なし':' → '+sp.n),pos);
 $('msg').textContent=none?'昼ナビ: 行き先なし(走った道を記録します)':'昼ナビ: '+sp.n+' へ';showRB(false);vis('stc',0);if(sel)closeSel();hrDay();if(!none)hrPrep(nm);render()}
const nearName=s=>{let b=null;for(const w of WP)if(!b||Math.abs(w.s-s)<Math.abs(b.s-s))b=w;return b&&Math.abs(b.s-s)<300?b.n:(s/1000).toFixed(1)+' km地点'};
/* 今の案内のルート(その場のルートがあればそれ、なければ保存してある計算ルート) */
const hrCur=h=>!h||h.ph==='stay'||(h.none&&h.ph==='go')?null:h.r||hrC(h.ph==='back'?h.kb:h.kg);
/* 行きのルートを用意: いつもの道 → 保存してある計算ルート → 計算 */
async function hrPrep(nm){const h=RST&&RST.h;if(!h||h.none)return;const sp=h.dst;h.err='';
 const u=hrUsual(h.s);if(u){h.r=u;LS.set('cn_rest',RST);hlog('行きのルート: いつもの道');hrDay();render();return}
 hlog(hrC(h.kg)?'行きのルート: 保存済みを使う':'行きのルート: 保存なし → 計算');
 try{await hrGet(h.e,sp,nm+' → '+sp.n)}catch(x){if(RST&&RST.h===h){h.err=x.message||'計算できませんでした';LS.set('cn_rest',RST)}}
 hrDay();render()}
/* この日の午後の定刻: 再開地点がいつもの昼の地点から300m以上違えば、再開地点から引き直す(帰りの時間は、走った道の長さか行きのルートから) */
function hrDay(){const h=RST&&RST.h;if(!h)return;const c=curC(),u=RC.find(o=>o.key===$('c_rp').value);
 if(!c||(u&&Math.abs(u.s-h.s)<=300)){LS.del('cn_hday');updPlan();return}
 let b=0;const R0=h.ph==='go'?hrCur(h):null;if(h.ph!=='go'||h.none){const Q=hrTrim(hrXYs(h.tr||[]));b=hrLen(Q)/(HR.ROAD/3.6)}else if(R0)b=hrBuild(R0).Tt;else if(pos&&h.dst){const D=hrXY(h.dst),p=ptAt(h.s);b=Math.hypot(D.x-p.x,D.y-p.y)*1.3/(HR.ROAD/3.6)}
 LS.set('cn_hday',{d:dkey(),cid:c.id,s:h.s,g:0,b:Math.round(b),n:nearName(h.s)});updPlan()}
/* ===== リルート =====
   道を外れたら、現在地から行き先(戻りは再開地点)まで計算し直す。続けて計算しないよう間をあける(コースの続きを走っている間は 30→60→120→240秒)。
   1回の昼ナビで自動は20回まで。サービスの残り回数が少ないときも自動はやめて、ボタンだけにする */
const hrTo=h=>h.ph==='back'?h.e:h.dst;
const hrLow=()=>{const q=LS.get('cn_orsrem');return!!(q&&Date.now()-q.t<864e5&&q.n<HR.KEEP)};
async function hrReroute(man){const h=RST&&RST.h;if(!h||h.ph==='stay'||hrBusy||!pos||!hrTo(h))return;
 if(!man&&(h.rn>=HR.MAX||hrLow()||!hrKey()))return;
 if(!navigator.onLine){h.wait=true;h.err='';if(man)render();return}
 const gap=HR.GAP*(h.ph==='go'&&h.cf?Math.min(8,2**(h.rn||0)):1)*1000;if(!man&&Date.now()-(h.rt||0)<gap)return;
 hrBusy=true;h.wait=false;h.rt=Date.now();if(!man)h.rn=(h.rn||0)+1;const ph=h.ph,to=hrTo(h),a=hrLL(pos);render();
 try{const r=await orsRoute(a,to),c=[];for(const q of r.c)c.push(+(+q[1]).toFixed(5),+(+q[0]).toFixed(5));
  if(RST&&RST.h===h&&h.ph===ph&&(ph==='back'||!h.none)){h.r={k:'x'+Date.now().toString(36),a,b:to,c,st:r.st,src:'o'};h.ts=null;h.off=false;h.oa=0;h.err='';hlog('リルート('+(man?'ボタン':h.rn+'回目')+') '+fm(hrBuild(h.r).L)+(r.rem!=null?'・今日の残り'+r.rem+'回':''),pos)}}
 catch(x){if(RST&&RST.h===h){h.err=x.message||'計算できませんでした';hlog('リルートできませんでした: '+h.err,pos)}}
 hrBusy=false;if(RST&&RST.h===h)LS.set('cn_rest',RST);render()}

/* ===== 走っている間 ===== app.js の setPos から(休憩中=昼ナビ中に位置が来るたび) */
const HU=60; // コースの続きとみなす、進み具合の戻りの許し(m)
function hiruPos(x,y){const h=RST.h,p={x,y};let v=spdV();const mvg=v!=null&&v>=7,hdg=mvg?heading:null;
 if(h.ph!=='back'){hrTrail(h,p);if(h.ph==='go'&&h.cf)hrCont(h,x,y,hdg)}
 /* 5分止まって休憩中になったあと、20分未満で走り出したら行きに戻す(トイレなど) */
 if(h.ph==='stay'&&h.auto&&typeof npMoving==='function'&&npMoving()&&Date.now()-h.ta<HR.BRIEF*60000){h.ph='go';h.ta0=h.ta;h.auto=false;h.ts=null;h.off=false;hlog('20分たたずに走り出した → 行きに戻す',p);LS.set('cn_rest',RST)}
 const R0=hrCur(h),B=R0?hrBuild(R0):null;
 if(B){const t=hrFollow(B,x,y,hdg,h.ts);if(!h.off)h.ts=t.s;h.td=t.d;
  const near=hrTo(h)&&Math.hypot(x-hrXY(hrTo(h)).x,y-hrXY(hrTo(h)).y)<150,bad=mvg&&!near&&(t.d>(t.g?100:HR.OFF)||(!t.g&&t.h>60&&t.d>15));
  if(bad){if(!h.oa)h.oa=Date.now();else if(Date.now()-h.oa>=HR.OFF_S*1000&&!h.off){h.off=true;h.offT=Date.now();hlog('道を外れた(ルートから'+Math.round(t.d)+'m・'+Math.round(v)+'km/h)',p)}}
  else if(t.d<=HR.ON&&t.h<=60||!h.off&&mvg)h.oa=0;
  if(h.off&&t.d<=HR.ON&&t.h<=60){h.off=false;h.oa=0;h.ts=t.s;h.wait=false;hlog('ルートに戻った',p)}
  if(h.off)hrReroute()}
 /* 計算したルートで走っているとき、いつもの道に合流したら切り替える */
 if(h.ph==='go'&&!h.none&&(!R0||R0.src!=='u')){const o=hrRoad();if(o&&mvg){const Q=hrMk(o.c,'u');Q.k='ux'+o.d+o.c.length;const t=hrFollow(hrBuild(Q),x,y,heading,null);if(t.d<=25&&t.h<=40){if(++hrJoin>=4){hrJoin=0;h.r=Q;h.ts=t.s;h.off=false;h.oa=0;hlog('いつもの道に合流',p);LS.set('cn_rest',RST)}}else hrJoin=0}}
 if(h.ph==='go'){if(h.dst&&Math.hypot(x-hrXY(h.dst).x,y-hrXY(h.dst).y)<=HR.ARRIVE)hrStay('到着',p);return}
 if(h.ph==='back'&&h.off)hrCourseRun(x,y,p);
 restWatch(x,y);if(!resting){hlog('コースに復帰(再開地点から前後300m以内)',p);hrRun=null;vis('hq',0)}}
let hrJoin=0,hrTrT=0;
/* 走った道を10mごとに残す(戻りの案内と、いつもの道に使う) */
function hrTrail(h,p){const T=h.tr=h.tr||[],n=T.length;if(n>=2&&Math.hypot(X(T[n-1])-p.x,Y(T[n-2])-p.y)<10)return;T.push(+(p.y/KY+43.22).toFixed(5),+(p.x/KX+141.78).toFixed(5));if(T.length>8000)T.splice(2,2);if(Date.now()-hrTrT>10000){hrTrT=Date.now();LS.set('cn_rest',RST)}}
/* コースの続きを走っているか。続いている間は通過として進め、50mより離れる(3回続く)か逆向きに走り出したら、そこを再開地点にする */
function hrCont(h,x,y,hdg){const r=nearest(x,y);let q=null;for(const c of r.a){if(c.d>50||c.s<h.s-HU||c.s>h.s+JUMP)continue;if(hdg!=null){let a=Math.abs(c.hd-hdg)%360;if(a>180)a=360-a;if(a>110)continue}if(!q||c.d+Math.abs(c.s-h.s)*.05<q.d+Math.abs(q.s-h.s)*.05)q=c}
 if(q){h.miss=0;if(q.s>h.s){h.s=RST.s=lastS=q.s;lastOn=ptAt(q.s);h.tr=hrLLs([ptAt(q.s)]);h.mv=true;saveProg()}return}
 if((h.miss=(h.miss||0)+1)<3)return;
 h.cf=false;h.e=hrPt(h.s);if(h.dst)h.kb=hrK(h.dst,h.e);h.rt=0;lastS=h.s;lastOn=ptAt(h.s);saveProg(true);hrDay();LS.set('cn_rest',RST);
 hlog('コースを離れた → 再開地点 '+nearName(h.s)+'('+(h.s/1000).toFixed(1)+' km)'+(h.s-h.s0>100?'・コースの続きを '+fm(h.s-h.s0)+' 走行':''),{x,y})}
function hrStay(why,p,ta){const h=RST.h;h.ph='stay';h.auto=!!ta;h.ta=h.none&&h.ta0?h.ta0:ta||Date.now();h.off=false;h.oa=0;h.wait=false;
 if(h.cf){h.cf=false;h.e=hrPt(h.s);lastS=h.s;lastOn=ptAt(h.s);saveProg(true)}
 if(!ta&&why==='到着')hrLearn(h);hrDay();LS.set('cn_rest',RST);
 const t0=plan0();hlog(why+' → 休憩開始'+(t0!=null?'('+fHM(t0)+'より'+hrDiff(nowS()-t0)+')':''),p||pos);vis('hq',0);render()}
const plan0=()=>PL&&PL.lun?PL.ls:null; // 行きの到着の目標＝昼休憩の始まり
const nowS=()=>{const n=new Date();return n.getHours()*3600+n.getMinutes()*60+n.getSeconds()};
function hrDiff(d){d=((d%86400)+86400+43200)%86400-43200;const m=Math.round(Math.abs(d)/60);return m===0?'ちょうど':m+'分'+(d>0?'遅れ':'早い')}
/* 戻り: その日の行きで走った道を逆にたどる(休憩中に動いた分も含め、今いる所から。行って戻った分は省く) */
function hrBack(why){const h=RST&&RST.h;if(!h)return;const Q=hrTrim(hrXYs(h.tr||[]).concat(pos?[pos]:[])).reverse();
 h.ph='back';h.auto=false;h.tb=Date.now();h.off=false;h.oa=0;h.wait=false;h.ts=null;h.rn=0;h.rt=0;h.err='';hrRun=null;hrRunNo=false;h.r=Q.length>1&&hrLen(Q)>=50?hrMk(hrLLs(Q),'t'):null;
 RST.s=h.s;RST.away=true;LS.set('cn_rest',RST); // 戻りは、再開地点の前後300mのコースに着けば終わる
 hlog('昼ナビ開始(戻り) '+why+(h.r?'・来た道の逆 '+fm(hrLen(Q)):''),pos);vis('hq',0);
 if(!hrCur(h))hrReroute(true);render()}
/* 戻りの途中でコースの上を走ったとき: 数えない。1km以上沿って走り続けたら「ここから再開しますか」 */
function hrCourseRun(x,y,p){const h=RST.h,r=nearest(x,y);
 if(r.m>35){hrRun=null;return}
 if(r.c.some(q=>Math.abs(q.s-h.s)<=REST_BACK))return; // 入った地点の近く(ここで戻り完了になる)
 const q=hrRun?r.c.reduce((a,b)=>Math.abs(b.s-hrRun.last)<Math.abs(a.s-hrRun.last)?b:a):r.c.reduce((a,b)=>b.d<a.d?b:a);
 if(hrRun&&Math.abs(q.s-hrRun.last)<80){hrRun.len+=Math.abs(q.s-hrRun.last);hrRun.last=q.s}else{hrRun={s0:q.s,last:q.s,len:0,lg:false}}
 if(!hrRun.lg&&hrRun.len>=HR.PASS_LOG){hrRun.lg=true;const L=lines[q.li]||{};hlog('コースの上を走行(数えない)・線'+(L.n||q.li)+' '+(CN[L.cl]||'')+'・'+(q.s/1000).toFixed(1)+'km付近',p)}
 if(hrRun.len>=HR.RUN&&!hrRunNo&&$('hq').classList.contains('hide')){hlog('コースに沿って1km → 再開するか聞く',p);
  hqAsk('コースに沿って1km走りました','ここからコースを再開しますか?',[['ここから再開',()=>{const s=hrRun?hrRun.last:q.s;hlog('ここからコースを再開('+(s/1000).toFixed(1)+'km)',pos);clearRest();setProg(s);if(typeof npSetK==='function')npSetK('move');vis('hq',0);render()},1],['このまま戻る',()=>{hrRunNo=true;vis('hq',0)}]])}}
/* 2秒ごと: 行きで5分止まったら、聞かずに休憩中にする(経過は止まった時刻から)。電波待ちのリルートもここで試す */
setInterval(()=>{const h=RST&&RST.h;if(!h||!resting||sim)return;
 if(h.ph==='go'&&typeof npCur==='function'&&NPD){const c=npCur(),v=spdV();if(c&&c.k!=='move'&&!isMark(c)&&(v==null||v<3)&&Date.now()-Math.max(c.t0,h.t0)>=HR.STOP_MIN*60000)hrStay('5分停止',pos,Math.max(c.t0,h.t0))}
 if(h.off&&h.wait&&navigator.onLine)hrReroute()},2000);
/* 行き先名のタップ: 今日は行き先なし(その場で決めた所で休むとき。場所も道も覚えない) */
$('hrD').onclick=()=>{const h=RST&&RST.h;if(!h||h.ph!=='go')return;const set=v=>{h.none=v;h.dst=v?null:hrSpot();h.r=null;h.ts=null;h.off=false;h.oa=0;h.wait=false;h.err='';if(!v){h.kg=hrK(h.e,h.dst);h.kb=hrK(h.dst,h.e)}LS.set('cn_rest',RST);vis('hq',0);hlog(v?'今日は行き先なし':'行き先を '+h.dst.n+' に戻した',pos);hrDay();if(!v){if(h.cf)hrPrep(nearName(h.s));else hrReroute(true)}render()};
 if(!h.none)hqAsk('昼ナビの行き先','行き先なしにすると案内を止め、走った道だけ記録します。休憩場所で5分止まると休憩中になり、戻りは来た道を案内します(今日だけ。場所も道も覚えません)',[['今日は行き先なし',()=>set(true),1],['閉じる',()=>vis('hq',0)]]);
 else if(hrSpot())hqAsk('昼ナビの行き先','',[['いつもの行き先('+hrSpot().n+')に戻す',()=>set(false),1],['閉じる',()=>vis('hq',0)]])};

/* ===== ⏸ ===== 行き: ここで休憩/昼ナビをやめる 着いた後: 戻りのナビ 戻り: 昼ナビをやめる */
function hiruPause(){const h=RST&&RST.h;if(!h)return;
 if(h.ph==='stay'){hrBack('(⏸)');return}
 const end=()=>{hlog('昼ナビをやめた('+(h.ph==='go'?'行き':'戻り')+'の途中)',pos);vis('hq',0);endRest();if(typeof npSetK==='function')npSetK('move');render()};
 if(h.ph==='go')hqAsk('昼ナビ(行き)','',[['ここで休憩',()=>{if(typeof npRest==='function')npRest();hrStay('ここで休憩(⏸)',pos)},1],['昼ナビをやめる',end],['閉じる',()=>vis('hq',0)]]);
 else hqAsk('昼ナビ(戻り)','やめると、ここからコースに戻ります(再開地点の近くに戻るか、線に沿って150m走るとコース上)',[['昼ナビをやめる',end,1],['閉じる',()=>vis('hq',0)]])}
let hqT='';
function hqAsk(t,p,bs,tag){hqT=tag||'';$('hqT').textContent=t;$('hqP').textContent=p||'';const box=$('hqB');box.innerHTML='';
 for(const[l,f,pri]of bs){const b=document.createElement('button');b.type='button';b.textContent=l;if(pri)b.className='pri';b.onclick=f;box.appendChild(b)}vis('hq',1)}

/* 休憩中に出す戻りの距離(走ってきた道の長さ) */
let HBL={n:-1,k:'',v:0};
function hrBackLen(h){const n=(h.tr||[]).length,k=h.t0+'';if(HBL.n!==n||HBL.k!==k)HBL={n,k,v:hrLen(hrTrim(hrXYs(h.tr||[])))};return HBL.v}
/* ===== 画面 ===== app.js の render から(昼ナビ中)。表示したら true */
function hiruRender(){const h=RST&&RST.h;if(!h||!isRest())return false;
 vis('onCard',0);vis('offCard',0);vis('restCard',0);vis('hrCard',1);
 const chip=$('chip'),ns=nowS(),G=$('hrG'),RC_=$('hrRc'),BB=$('hrB');
 const lab=h.ph==='stay'?'休憩中':'昼ナビ';chip.textContent=lab;chip.style.color=h.ph==='stay'?'var(--ok)':'#0e9fbf';
 $('hrS').innerHTML=spdH();vis('hrT',0);$('hrM').textContent='';
 $('hrV').style.color='';$('hrD').classList.toggle('tap',h.ph==='go');if(h.ph==='stay'){const bl=hrBackLen(h),bt=bl/(HR.ROAD/3.6),dp=depart(h.s),n=h.dst&&!h.auto?h.dst.n:'';
  $('hrD').textContent='休憩中'+(n?' '+n:'');$('hrV').textContent=h.ta?npHM(h.ta)+' 着':'';
  $('hrRL').textContent='経過';$('hrR').innerHTML=fElH((Date.now()-(h.ta||h.t0))/1000);
  $('hrEL').textContent='戻りの出発目安';$('hrE').textContent=dp!=null?fHM(dp-bt):'--:--';
  $('hrF').innerHTML='戻り '+fm(bl)+'・約'+hrMin(bt)+(dp!=null?'<br>再開 '+fHM(dp):'');vis('hrF',1);
  vis('hrG',0);vis('hrRc',0);vis('hrB',1);BB.textContent='戻りのナビを始める';
  fsBar('<span style="color:var(--ok)">休憩中 '+esc(n)+' '+$('hrR').textContent+'</span>','戻りの出発目安 '+$('hrE').textContent);return true}
 const back=h.ph==='back',dst=back?{n:nearName(h.s),...h.e}:h.dst,R0=hrCur(h),B=R0?hrBuild(R0):null;
 $('hrD').textContent=dst?'→ '+(back?'コースへ('+dst.n+')':dst.n):'行き先なし';$('hrV').textContent='';vis('hrF',0);
 let rem=null,rt=null;
 if(B&&pos){const v0=spdV(),t=hrFollow(B,pos.x,pos.y,v0!=null&&v0>=7?heading:null,h.ts),q=hrAt(B,t.s);rem=B.L-t.s;rt=B.Tt-q.t;if(t.d>HR.OFF){rem+=t.d;rt+=t.d/(HR.ROAD/3.6)}
  const o=B.turns.find(x=>x.s>t.s+2);if(o&&!h.off&&!(t.d>25&&t.h>45)&&t.d<=HR.OFF){ // 違う道に入ったら、前の角の案内はすぐ消す
   const d=o.s-t.s,v=spdV(),trig=v!=null&&v>=3?Math.max(20,Math.min(250,v/3.6*BIG_SEC)):BIG_M0,p=TI[o.c];
   if(d<=600){vis('hrT',1);$('hrT').classList.toggle('near',d<=trig);$('hrTi').innerHTML='<svg class="'+(!o.r?'m':'')+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+p[0]+'"/><path d="'+p[1]+'"/></svg>';$('hrT').setAttribute('aria-label',TLAB(o));$('hrTd').textContent=fm(d)}}}
 else if(pos&&dst){const D=hrXY(dst);rem=Math.hypot(D.x-pos.x,D.y-pos.y);rt=rem/(HR.ROAD/3.6)}
 $('hrRL').textContent='残り';$('hrR').innerHTML=rem==null?'--':rem<1000?Math.round(rem)+'<small> m</small>':(rem/1000).toFixed(1)+'<small> km</small>';
 $('hrEL').textContent=back?'コース復帰':'到着予想';const eta=rt==null?null:ns+rt;vis('hrG',!!dst);$('hrE').textContent=eta==null?'--:--':fHM(eta);
 const tgt=back?depart(h.s):plan0();let df='';
 if(eta!=null&&tgt!=null){const d=((eta-tgt)%86400+86400+43200)%86400-43200,m=Math.round(Math.abs(d)/60);df=m===0?'定刻通り':m+'分'+(d>0?'遅れ':'早い');$('hrV').style.color=m===0?'var(--ok)':d>0?'var(--bad)':'var(--early)'}
 $('hrV').textContent=df;
 vis('hrB',0);G.textContent='Google';
 const msg=!dst?'走った道を記録中':hrBusy?'リルート中…':h.off?(h.wait&&!navigator.onLine?'電波待ち':h.cf?'コースの続き':h.err?h.err:'リルート待ち'):!R0?(h.err?'ルートなし: '+h.err:'ルートを用意しています…'):'';$('hrM').textContent=msg;vis('hrRc',!!(dst&&(h.off||!R0)&&hrKey()&&!hrBusy));
 fsBar('<span style="color:#0e9fbf">'+lab+'</span> '+esc(back?'コースへ':dst?dst.n:'行き先なし')+' '+$('hrR').textContent+'　'+(eta==null?'':fHM(eta)),esc(df)+(msg?'　'+esc(msg):''));return true}
$('hrG').onclick=()=>{const h=RST&&RST.h;if(!h)return;const d=h.ph==='back'?h.e:h.dst;hlog('Googleマップに渡した('+(h.ph==='back'?'戻り':'行き')+')');window.open('https://www.google.com/maps/dir/?api=1&destination='+d.la+','+d.lo+'&travelmode=driving','_blank','noopener')};
$('hrRc').onclick=()=>hrReroute(true);$('hrB').onclick=()=>hrBack('(ボタン)');

/* ===== 地図 ===== 昼ナビ中・ルートの下見中は、コースを薄くして昼ナビの線を描く */
const hiruFade=()=>!!(HV||(RST&&RST.h&&isRest()&&RST.h.ph!=='stay'));
let HDS=null;
function hiruDraw(g,P,inV){let L=[];const h=RST&&RST.h&&isRest()?RST.h:null;
 if(HV)L=[[HV.go,1],[HV.back,0]];else if(h){if(h.ph!=='stay')L=[[hrCur(h),1]];else if(h.tr&&h.tr.length>3){const n=h.tr.length;if(!HDS||HDS.n!==n||HDS.t!==h.t0)HDS={n,t:h.t0,r:hrMk(hrLLs(hrTrim(hrXYs(h.tr)).reverse()),'t')};L=[[HDS.r,0]]}
  /* 再開地点(コースを離れた所) */
  if(!h.cf){const q=ptAt(h.s);if(q&&inV(q.x,q.y)){const p=P(q.x,q.y);g.fillStyle='#0e7490';g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(p[0],p[1],11,0,7);g.fill();g.stroke();g.fillStyle='#fff';g.font='bold 12px sans-serif';g.textAlign='center';g.fillText('再',p[0],p[1]+4);g.textAlign='left'}}}
 L=L.filter(x=>x[0]);if(!L.length)return; // β0.37: 行き先は青い旗(メモ)で出すので、四角の印はやめた
 g.lineCap='round';g.lineJoin='round';
 for(const[o,main]of L){const B=hrBuild(o),S=B.P.map(p=>P(p.x,p.y));
  const seg=(gp)=>{g.beginPath();for(let i=1;i<S.length;i++){if(!!B.P[i].g!==gp)continue;g.moveTo(S[i-1][0],S[i-1][1]);g.lineTo(S[i][0],S[i][1])}g.stroke()};
  if(main){g.strokeStyle='#fff';g.lineWidth=13;seg(false);g.strokeStyle='#22b8d8';g.lineWidth=9;seg(false)}
  else{g.setLineDash([12,8]);g.strokeStyle='#fff';g.lineWidth=7;seg(false);g.strokeStyle='#0e7490';g.lineWidth=4;seg(false);g.setLineDash([])}
  g.setLineDash([2,6]);g.strokeStyle='#fff';g.lineWidth=6;seg(true);g.strokeStyle='#0e7490';g.lineWidth=3;seg(true);g.setLineDash([]);
  if(main){g.strokeStyle='#fff';g.lineWidth=2.5;const st=Math.max(60,R/6);for(let s=st/2;s<B.L;s+=st){const a=hrAt(B,s-6),b=hrAt(B,s+6),m=hrAt(B,s);if(!inV(m.x,m.y))continue;
   const A=P(a.x,a.y),Bq=P(b.x,b.y),M=P(m.x,m.y);g.save();g.translate(M[0],M[1]);g.rotate(Math.atan2(Bq[1]-A[1],Bq[0]-A[0]));g.beginPath();g.moveTo(-3,-4);g.lineTo(2,0);g.lineTo(-3,4);g.stroke();g.restore()}}}
 const e=HV?HV.entry:null;if(e){const q=hrXY(e);if(inV(q.x,q.y)){const p=P(q.x,q.y);g.fillStyle='#fff';g.strokeStyle='#0e7490';g.lineWidth=3;g.beginPath();g.arc(p[0],p[1],7,0,7);g.fill();g.stroke()}}
 if(L.some(x=>!x[0].own)){const cv=$('cv'),w=cv.clientWidth;g.font='11px sans-serif';g.textAlign='right';g.lineWidth=3;g.strokeStyle='#fff';g.fillStyle='#333';g.strokeText(ORS_ATTR,w-8,40);g.fillText(ORS_ATTR,w-8,40);g.textAlign='left'}}

/* ===== コースの設定の「昼ナビ」(行き先・ルートの下見・定刻への反映) ===== */
function hpUsual(){const u=RC.find(o=>o.key===$('c_rp').value);return u?{s:u.s,n:u.n+' '+u.i+'回目'}:null}
function hpRender(){const box=$('hrSet');if(!box)return;const c=curC();vis('hrSetW',!!c&&hrOn);if(!c||!hrOn)return;
 const sel=$('hdS'),sp=hrSpot(c),u=hpUsual();sel.innerHTML='';const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;sel.appendChild(o)};
 add('','(未定)');const P0=u?ptAt(u.s):null;for(const o of hrMemoNear(P0))add(o.m.id,o.m.t+(P0?'('+fm(o.d)+')':''));sel.value=sp?sp.id:'';
 $('hdI').textContent=(u?'入る地点: '+u.n:'入る地点: 上の「昼ナビ開始地点」を選んでください')+'。行き先はメモから選びます(地図の長押し →「メモを追加」で増やせます)';
 const g=sp&&u?hrC(hrK(hrPt(u.s),sp)):null,b=sp&&u?hrC(hrK(sp,hrPt(u.s))):null;
 const f=o=>o?(o.km).toFixed(1)+' km '+hrMin(o.sec):'未計算',fd=o=>o&&o.dk>=10?'うち道までのつなぎ '+fm(o.dk):'';
 $('hpG').textContent=f(g);$('hpGd').textContent=fd(g);$('hpB').textContent=f(b);$('hpBd').textContent=fd(b);
 $('hpP').textContent=PL&&PL.mode==='pt'&&!(g&&b)&&!hrRoad()?'定刻への反映: ルートを計算すると、行き帰りの時間が入ります(今はコースを出る '+fHM(PL.dm)+'・コース再開 '+fHM(PL.ra)+')':PL&&PL.mode==='pt'?'定刻への反映: コースを出る '+fHM(PL.dm)+'(昼休憩 '+fHM(PL.ls)+' − 行き '+Math.round(PL.g/60)+'分)・コース再開 '+fHM(PL.ra)+'(昼休憩の終わり '+fHM(PL.le)+' ＋ 戻り '+Math.round(PL.b/60)+'分)'
  :PL&&!PL.lun?'定刻への反映: このダイヤは昼休憩なし':'定刻への反映: 昼ナビ開始地点を選ぶと、昼休憩の時刻に合わせて定刻を計算します';
 $('hpS').innerHTML=g&&b?'<span style="color:var(--ok)">✓ 保存済み '+md(g.d)+' '+npHM(g.t)+'(電波なしでも使える)</span>':'';
 {const o=hrRoad(),l=o?hrLen(hrXYs(o.c)):0;vis('hpU',!!o);if(o)$('hpUt').textContent='いつもの道: '+(l/1000).toFixed(1)+' km 約'+hrMin(l/(HR.ROAD/3.6))+'('+md(o.d)+' に覚えた)。計算したルートより優先して案内します'}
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
$('hpV').onclick=()=>{const c=curC(),sp=hrSpot(c),u=hpUsual();if(!sp||!u){$('hpM').textContent='昼ナビ開始地点と行き先を選んでください';return}const e=hrPt(u.s),o=hrRoad(),g=o?hrMk(o.c,'u'):hrC(hrK(e,sp)),b=o?null:hrC(hrK(sp,e));
 if(!g&&!b){$('hpM').textContent='先に「ルートを計算する」を押してください';return}hvShow(g,b,sp,e)};
$('hpUx').onclick=()=>{if(!confirm('いつもの道を忘れますか?(次に走った道を新しく覚えます)'))return;const A=hrRoads();delete A[hrRK()];LS.set('cn_hroad',A);hpRender();updPlan();render()};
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
/* 前の版で始めた昼ナビの途中で更新したとき、足りない項目を補う */
if(RST&&RST.h){const h=RST.h;if(h.s0==null)h.s0=h.s;if(!h.tr)h.tr=hrLLs([ptAt(h.s)]);if(h.cf==null)h.cf=false}
/* 今日の記録をリセットしたとき */
function hiruReset(){LS.del('cn_hday');LS.del('cn_hdone');HV=null;vis('hq',0);hrRun=null}

/* ===== 起動 ===== */
if(typeof diaRender==='function')diaRender();hkRender();hpRender();updPlan();render();
