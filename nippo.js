/* ===== 日報(移動・待機・休憩の記録) β0.18 =====
   実際のGPSだけで記録する(試走は記録しない)。記録は端末の中だけ。今日の分と、前の日の分を1日だけ残す。
   ・この速さ以上が少し続いたら「移動」。①巡視は10km/hなので、それより低めの7km/hにしている。歩く速さ(〜6km/h)は移動にしない
   ・移動でない状態が5分続いたら、止まった時刻から「待機」の行を作り、待機か休憩かを聞く。答えなければ待機のまま
   ・距離は移動中だけ足す(止まっている間のGPSのふらつきは入れない)。車のメーターとは少しずれるので目安 */
const NP={MOVE_KMH:7,WIN:30,STOP_MIN:1,ASK_MIN:5,ACC:50,GAP:300,TRK_M:10}; // β0.27: 止まって1分で待機(STOP_MIN)、待機か休憩かを聞くのは5分(ASK_MIN)。TRK_M=軌跡を残す間隔(m) // WIN=速さを見る時間(秒)/ACC=これより精度が悪い位置は使わない(m)/GAP=これ以上GPSが途切れたら空きとして扱う(秒)
const KN={move:'走行',wait:'待機',rest:'休憩',start:'業務開始',end:'業務終了'}; // β0.27: 「移動」は「走行」に(手書きの日報に合わせる)
const isMark=r=>r.k==='start'||r.k==='end'; // 業務開始・終了の行(時間の長さを持たない印)
/* β0.41: 画面用の「走り出した」の判定。10秒で約20m動いたら(2回続けて)走り出しとみなす。日報の記録は今までどおり30秒の動きで決める */
const MVD=20,MVT=10000,MVK=30000;let npMw=[],npMc=0,npMvT=0;
const npMoving=()=>Date.now()-npMvT<MVK;
function npMwFeed(f){npMw.push(f);while(npMw.length>2&&f.t-npMw[1].t>=MVT)npMw.shift();const a=npMw[0],d=Math.hypot(f.x-a.x,f.y-a.y),dt=(f.t-a.t)/1000;
 if(dt>=4&&d>=MVD&&d/dt>=MVD/MVT*1000*.95){if(++npMc>=2){npMvT=f.t;if(resting&&!sim&&rk()==='wait')endRest()}}else npMc=0}
/* ⏸を押したとき: 押す前の動きを数えない(止まってすぐ待機を押しても解除されないように) */
function npFresh(){npFix=[];npMw=[];npMc=0;npMvT=0}
/* β0.41: 昼休み中の走行の印。行は分けずに、走行の行の中の切り替わりを sp に残す(t=時刻 d=そこまでの距離 h=昼休み中)。軌跡は TRK.l に時間帯を残す */
const inLunch=()=>!!(resting&&!sim&&RST&&rk()==='rest');
const secD=t=>{const d=new Date(t);return d.getHours()*3600+d.getMinutes()*60+d.getSeconds()}; // 日報と同じ端末の時刻
function npLunch(v){if(!NPD)return;const t=Date.now(),c=npCur();if(c&&c.k==='move'){const l=c.sp&&c.sp[c.sp.length-1];if((l?l.h:c.h?1:0)!==(v?1:0))(c.sp=c.sp||[]).push({t,d:(c.dist||0)+npPend,h:v?1:0});npSave(true)}
 if(TRK){const L=TRK.l=TRK.l||[],z=L[L.length-1],s=Math.round(t/1000)%86400;if(v){if(!z||z[1]!=null)L.push([s,null])}else if(z&&z[1]==null)z[1]=s;LS.set('cn_trk',TRK)}}
let NPD=null,npFix=[],npLast=null,npAnc=null,npFirst=null,npLastMove=null,npPend=0,npSvT=0,npView='cur',npEd=-1;
/* NPD={d:'YYYY-MM-DD', tl:最後に位置を受けた時刻, e:[{k:'move'|'wait'|'rest', t0:始まり(ミリ秒), pl:場所, dist:移動距離(m), q:未回答}]}
   行の終わりは次の行の始まり(最後の行は今、前の日は最後に位置を受けた時刻) */

function npLoad(){const d=dkey(),c=LS.get('cn_nippo');
 if(c&&c.d!==d){if(c.e&&c.e.length){const L=c.e[c.e.length-1];if(c.e.some(r=>r.k==='start')&&L.k!=='end')c.e.push({k:'end',t0:Math.max(c.tl||0,L.t0+1000),pl:'',dist:0}); // 業務終了を押さずに日付が変わった
  LS.set('cn_nippo_prev',c)}NPD={d,e:[],tl:null};LS.set('cn_nippo',NPD)}
 else NPD=c&&c.e?c:{d,e:[],tl:null}}
function npSave(force){const n=Date.now();if(!force&&n-npSvT<15000)return;npSvT=n;LS.set('cn_nippo',NPD);if(TRK)LS.set('cn_trk',TRK)}
/* ===== 実際の軌跡(β0.27) =====
   業務中、TRK_M(m)進むごとに [緯度,経度,秒] を足していく。今日の分と前の日の分を端末に残す。参考の軌跡(app.js)の元になる */
let TRK=null,trkL=null;
function trkDay(){const d=dkey();if(TRK&&TRK.d===d)return;const c=LS.get('cn_trk');
 if(c&&c.d!==d){if(c.c&&c.c.length){LS.set('cn_trk_prev',c);if(typeof tkSave==='function')tkSave(c)}TRK={d,c:[]};LS.set('cn_trk',TRK)}else TRK=c&&c.c?c:{d,c:[]};
 trkL=null;const n=TRK.c.length;if(n>=3)trkL={x:X(TRK.c[n-2]),y:Y(TRK.c[n-3])}}
function trkAdd(la,lo,t,f){if(sim)return;trkDay();if(!TRK.cid&&idx.cur){TRK.cid=idx.cur;const cc=curC();TRK.cn=cc?cc.name:''} // β0.31: どのコースの軌跡か(一覧の名前に使う)
 if(trkL&&Math.hypot(f.x-trkL.x,f.y-trkL.y)<NP.TRK_M)return;
 TRK.c.push(+la.toFixed(6),+lo.toFixed(6),Math.round(t/1000)%86400);trkL={x:f.x,y:f.y}}
function npDay(){trkDay();if(NPD.d===dkey())return;npSave(true);npLoad();npFix=[];npLast=null;npAnc=null;npFirst=null;npLastMove=null;npPend=0;npAsk()}

/* 場所: 一番近い橋・樋門・事務所。300mより遠いときは「〜から約○m」 */
function npPlace(x,y){let b=null,bd=1e9;for(const p of ALLP.concat(OFF)){const d=Math.hypot(p.x-x,p.y-y);if(d<bd){bd=d;b=p}}
 if(!b)return'';return bd<=300?b.n:b.n+' から約'+(bd<1000?Math.round(bd/10)*10+'m':(bd/1000).toFixed(1)+'km')}

const npCur=()=>NPD.e[NPD.e.length-1];
function npStop(t0,p){const k=resting&&!sim&&RST?rk():null;NPD.e.push({k:k||'wait',t0,pl:npPlace(p.x,p.y),dist:0,q:!k});npPend=0;npSave(true);npAsk()} // ⏸ で休憩・待機中に止まったら聞かずにそれで記録
function npMove(t0,d){const c=npCur();if(c)t0=Math.max(t0,c.t0+1000);NPD.e.push({k:'move',t0,pl:'',dist:d||0,...(inLunch()?{h:1}:{})});npPend=0;npAnc=npLast;npSave(true);npAsk()}

/* GPSの位置を1回受けるたびに呼ぶ(app.js の watchPosition から) */
function npFeed(la,lo,acc,t){npDay();if(!(acc<=NP.ACC))return;
 const f={t,x:X(lo),y:Y(la)};let c=npCur();if(c&&c.k==='end')return;
 trkAdd(la,lo,t,f);
 if(c&&c.k==='start'&&!c.pl)c.pl=npPlace(f.x,f.y); // 業務開始の場所は最初の位置で決める
 if(npLast&&t-npLast.t>NP.GAP*1000){ // GPSを止めていた・アプリを閉じていた
  const d=Math.hypot(f.x-npLast.x,f.y-npLast.y);
  if(d<200){if(!c||c.k==='move'||c.k==='start')npStop(npLast.t,npLast)}   // ほぼ同じ場所 → 途切れた所から止まっていた
  else if(c&&c.k==='move')c.dist+=d;else npMove(npLast.t,d); // 離れた場所 → 移動していた(距離は直線で足す)
  npFix=[];npPend=0;npLastMove=null;npFirst=f;npAnc=f;c=npCur()}
 npSp.push(f);while(npSp.length>2&&t-npSp[1].t>=10000)npSp.shift();
 if(!npFirst)npFirst=f;
 if(!npAnc)npAnc=f;else{const d=Math.hypot(f.x-npAnc.x,f.y-npAnc.y);if(d>=25){npPend+=d;npAnc=f}} // 25mごとに足す(GPSの細かいふらつきを入れない)
 npLast=f;NPD.tl=t;
 npMwFeed(f);
 npFix.push(f);while(npFix.length>2&&t-npFix[1].t>=NP.WIN*1000)npFix.shift();
 const a=npFix[0],sp=t-a.t,mv=sp>=NP.WIN*800&&Math.hypot(f.x-a.x,f.y-a.y)/(sp/1000)*3.6>=NP.MOVE_KMH;
 if(mv){if(!c||c.k!=='move'){npMove(a.t,Math.hypot(f.x-a.x,f.y-a.y))}else{c.dist+=npPend;npPend=0}npLastMove=f;if(resting&&!sim&&rk()==='wait')endRest()} // β0.27: 待機は走り出したら自動で終わる(休憩は終わらない) // β0.24: 動き出しても休憩モードは終わらない(休憩場所へ走る分は移動として記録)
 else{const s=npLastMove||npFirst;if((!c||c.k==='move'||c.k==='start')&&t-s.t>=NP.STOP_MIN*60000)npStop(s.t,s)}
 npSave()}

/* 今の速度(km/h)。直近10秒の位置の動きから。15秒以上位置が来ていなければ出さない。3km/h未満はGPSのふらつきとして0 */
let npSp=[];
function npSpeed(){const n=Date.now(),L=npSp[npSp.length-1];if(!L||n-L.t>15000||npSp.length<2)return null;
 const a=npSp[0],dt=(L.t-a.t)/1000;if(dt<2)return null;const v=Math.hypot(L.x-a.x,L.y-a.y)/dt*3.6;return v<3?0:v}
/* 休憩ボタン(app.js の休憩モード)を押したときは、休憩として記録 */
function npRest(){npDay();npFresh();const c=npCur();
 if(c&&(c.k==='wait'||c.k==='rest')){c.k='rest';c.q=false}else NPD.e.push({k:'rest',t0:Date.now(),pl:pos?npPlace(pos.x,pos.y):'',dist:0});
 npSave(true);npAsk();npRender()}

/* 状態の手動切り替え(app.js の上の丸い表示から)。休憩は app.js の startRest → npRest で記録する */
function npSetK(k){npDay();if(k==='wait')npFresh();const c=npCur();if(c&&c.k===k){c.q=false;npSave(true);npAsk();npRender();return}
 if(c&&c.q&&k!=='move'){c.k=k;c.q=false}
 else if(k==='move')npMove(Date.now(),0);
 else NPD.e.push({k,t0:Math.max(Date.now(),c?c.t0+1000:0),pl:pos?npPlace(pos.x,pos.y):'',dist:0});
 npLastMove=npLast;npSave(true);npAsk();npRender()}
/* 今日の記録をリセット(確認用)。前の日の日報は残す */
function npReset(){NPD={d:dkey(),e:[],tl:null};LS.set('cn_nippo',NPD);TRK={d:dkey(),c:[]};LS.set('cn_trk',TRK);trkL=null;npFix=[];npSp=[];npFresh();npLast=null;npAnc=null;npFirst=null;npLastMove=null;npPend=0;npEd=-1;npWq(false);npAsk();npRender()}
/* 業務開始・業務終了の行(app.js から呼ぶ) */
function npWork(k){npDay();const c=npCur();if(c&&c.q)c.q=false;
 NPD.e.push({k,t0:Math.max(Date.now(),c?c.t0+1000:0),pl:k==='end'&&npLast?npPlace(npLast.x,npLast.y):'',dist:0});
 if(k==='start'){npFix=[];npSp=[];npLast=null;npAnc=null;npFirst=null;npLastMove=null;npPend=0}
 npSave(true);npAsk();npWq(false);npRender()}

/* ===== 自動の業務終了 =====
   コースの終わり(残り300m以内)まで進み、事務所から100m以内で5分止まったら「業務を終わりますか」と聞く。答えなければ5分後に終了。
   試走中は聞かない(試走を終えてから聞く) */
let wqT=null;
function npWq(v){$('wq').classList.toggle('hide',!v);if(!v)wqT=null}
function npWorkCheck(){if(!working()||sim){npWq(false);return}
 const c=npCur(),ok=c&&(c.k==='wait'||c.k==='rest')&&!c.ne&&Date.now()-c.t0>=NP.ASK_MIN*60000&&lastS!=null&&T-lastS<=300&&npLast&&OFF.some(o=>Math.hypot(o.x-npLast.x,o.y-npLast.y)<=100);
 if(!ok){npWq(false);return}
 if(!wqT)wqT=Date.now()+5*60000;
 $('wq').classList.remove('hide');npAsk();$('wqT').textContent='答えなければ '+npHM(wqT)+' に自動で終了します';
 if(Date.now()>=wqT){npWq(false);workEnd(true)}}
$('wqY').onclick=()=>{npWq(false);workEnd()};
$('wqN').onclick=()=>{const c=npCur();if(c)c.ne=true;npSave(true);npWq(false);npAsk()}; // この停車ではもう聞かない(動き出したら次の停車でまた判定)
setInterval(()=>{npWorkCheck();npAsk()},2000);

/* ===== 5分止まったときの問いかけ ===== */
const npHM=t=>{const d=new Date(t);return f2(d.getHours())+':'+f2(d.getMinutes())};
function npAsk(){const c=npCur(),v=!!(c&&c.q&&c.k==='wait'&&!sim&&Date.now()-c.t0>=NP.ASK_MIN*60000&&$('wq').classList.contains('hide')); // 待機は1分で記録、聞くのは止まって5分から$('stq').classList.toggle('hide',!v);
 if(v){$('stqT').textContent=npHM(c.t0)+'から止まっています';$('stqP').textContent=c.pl?c.pl+' 付近':''}}
function npAns(k){const c=npCur();if(!c||!c.q)return;c.k=k;c.q=false;npSave(true);npAsk();if(k==='rest'&&!resting&&!sim&&lines.length)startRest();npRender()} // 休憩と答えたら休憩モードに入る
$('stqW').onclick=()=>npAns('wait');$('stqR').onclick=()=>npAns('rest');

/* ===== 日報の画面 ===== */
const npDur=ms=>{const m=Math.max(0,Math.round(ms/60000));return m<60?m+'分':Math.floor(m/60)+'時間'+f2(m%60)+'分'};
const npKm=m=>(m/1000).toFixed(1)+' km';
function npData(){return npView==='cur'?NPD:LS.get('cn_nippo_prev')}
function npEnd(D,i){const e=D.e;if(i<e.length-1)return e[i+1].t0;return D===NPD&&D.d===dkey()?Math.max(Date.now(),D.tl||0):(D.tl||e[i].t0)}
/* β0.27: 業務開始のすぐ後ろの行は、業務開始の時刻から始まる扱い(業務開始〜業務終了の合計がぴったり合う) */
const npS0=(D,i)=>{const r=D.e[i],p=D.e[i-1];return!isMark(r)&&p&&p.k==='start'?p.t0:r.t0};
/* 走行の行を、昼休み中とそれ以外に分けて見せる(昼ナビを使うときだけ。記録は1行のまま) */
function npSegs(r,s0,t1){if(r.k!=='move'||!hrOnF()||!(r.h||(r.sp&&r.sp.length)))return null;
 const S=[{t:s0,d0:0,h:r.h?1:0}];for(const q of r.sp||[])if(q.t>s0&&q.t<t1)S.push({t:q.t,d0:Math.min(q.d,r.dist||0),h:q.h});
 const O=S.map((q,i)=>({t:q.t,e:i<S.length-1?S[i+1].t:t1,d:Math.max(0,(i<S.length-1?S[i+1].d0:(r.dist||0))-q.d0),h:q.h})).filter((q,i,a)=>a.length===1||q.e-q.t>=30000||q.d>=100);
 return O.length?O:null}
/* ===== 車のメーター(β0.41) =====
   業務の開始と終了に聞いて日報に出す(紙の日報の参考)。NPD.o={s:開始,e:終了}。GPSの距離とは比べない。前回の数字は引き継がない(車が家に帰る・代わることがあるため) */
const odoF=v=>v==null?'--':Number(v).toLocaleString('ja-JP');
let odoK='s',odoD=null;
function odoAsk(k,D){npDay();odoD=D||NPD;const o=odoD.o||{};if(k==='s'&&!D&&o.s!=null)return; // 同じ日に入れ直したときは、開始の数字はそのまま
 odoK=k;$('odH').textContent=k==='s'?'開始メーター':'終了メーター';$('odS').textContent=k==='e'?'今日の開始: '+(o.s!=null?odoF(o.s)+' km':'未入力'):'';const v=k==='s'?o.s:o.e;$('odI').value=v==null?'':v;$('odE').textContent='';vis('odo',1);setTimeout(()=>$('odI').focus(),80)}
function odoRender(D){const o=D&&D.o||{};$('npO').innerHTML='<div class="lab">メーター</div><div class="odl"><button type="button" data-o="s">開始 <b>'+odoF(o.s)+'</b></button><span>→</span><button type="button" data-o="e">終了 <b>'+odoF(o.e)+'</b></button></div><div>走行 <b>'+(o.s!=null&&o.e!=null?odoF(Math.round((o.e-o.s)*10)/10)+' km':'--')+'</b></div>'}
$('odOk').onclick=()=>{const t=$('odI').value.normalize('NFKC').replace(/[,\s]|km/gi,'');if(t!==''&&!/^\d{1,7}(\.\d)?$/.test(t)){$('odE').textContent='数字で入れてください';return}
 const v=t===''?null:+t,o={...(odoD.o||{})};o[odoK]=v;
 if(v!=null&&o.s!=null&&o.e!=null){const d=o.e-o.s;if((d<0||d>=300)&&!confirm((d<0?'終了が開始より小さい数字です。':'差が '+odoF(d)+' km あります。')+'合っていますか?'))return}
 odoD.o=o;if(odoD===NPD)npSave(true);else LS.set('cn_nippo_prev',odoD);vis('odo',0);npRender()};
$('odNo').onclick=()=>vis('odo',0);
$('odI').onkeydown=e=>{if(e.key==='Enter')$('odOk').click()};
$('npO').onclick=e=>{const b=e.target.closest('button');if(b)odoAsk(b.dataset.o,npData()||NPD)};
function npRender(){if($('nippo').classList.contains('hide'))return;const D=npData(),ok=D&&D.e&&D.e.length;
 const pv=LS.get('cn_nippo_prev');$('npSw').classList.toggle('hide',!pv&&npView==='cur');$('npSw').textContent=npView==='cur'?'前の日':'今日';
 if(D){const p=D.d.split('-'),w='日月火水木金土'[new Date(+p[0],p[1]-1,+p[2]).getDay()];$('npDate').textContent=D.d+'('+w+')'}else $('npDate').textContent='';
 odoRender(D);
 if(!ok){$('npKm').textContent='0.0 km';['npTm','npTw','npTr'].forEach(k=>$(k).textContent='0分');
  $('npL').innerHTML='<div class="lab" style="padding:12px 0">'+(npView==='cur'?'まだ記録がありません。GPSを始めると記録します(試走は記録しません)':'前の日の記録はありません')+'</div>';return}
 const sum={move:0,wait:0,rest:0};let km=0;
 const rows=D.e.map((r,i)=>{const s0=npS0(D,i),t1=npEnd(D,i),du=t1-s0,mk=isMark(r);if(!mk)sum[r.k]+=du;if(r.k==='move')km+=r.dist||0;
  const live=!mk&&i===D.e.length-1&&D===NPD&&D.d===dkey();
  const sg=npSegs(r,s0,t1);
  let h=sg?sg.map((g,j)=>'<div class="npr'+(j?' npr2':'')+'" data-i="'+i+'"><span class="npt">'+npHM(g.t)+'</span><span class="npb move'+(g.h?' lun':'')+'">'+KN.move+'</span><span class="npp">'+(j?'':esc(r.pl||''))+'</span><span class="npd">'+npKm(g.d)+'<br>'+(live&&j===sg.length-1?'続いている':npDur(g.e-g.t))+'</span></div>').join(''):'<div class="npr" data-i="'+i+'"><span class="npt">'+npHM(s0)+'</span><span class="npb '+r.k+'">'+KN[r.k]+'</span><span class="npp">'+esc(r.pl||'')+(r.q?' <span class="lab">(自動)</span>':'')+'</span><span class="npd">'+(mk?'':(r.k==='move'?npKm(r.dist||0)+'<br>':'')+(live?'続いている':npDur(du)))+'</span></div>';
  if(i===npEd&&npView==='cur'){const fix=s0!==r.t0,hasE=!mk&&i<D.e.length-1,pm=k=>'<button type="button" class="pm" data-f="'+k+'">'; 
   h+='<div class="npe"><div class="cb'+(mk?' hide':'')+'">'+['move','wait','rest'].map(k=>'<button type="button" data-k="'+k+'" class="'+(k===r.k?'pri':'')+'">'+KN[k]+'</button>').join('')+'</div>'+
   '<div class="npt2"><span class="lab">始まり</span>'+(fix?'<b>'+npHM(s0)+'</b><span class="lab">(業務開始から)</span>':pm('t')+'−5分</button><input type="time" id="npE_t" value="'+npHM(r.t0)+'">'+pm('t')+'＋5分</button>')+'</div>'+
   (hasE?'<div class="npt2"><span class="lab">終わり</span>'+pm('e')+'−5分</button><input type="time" id="npE_e" value="'+npHM(D.e[i+1].t0)+'">'+pm('e')+'＋5分</button></div>':'')+
   (mk?'':'<div class="lab" id="npE_l"></div>')+
   '<label>場所<input type="text" id="npE_p" value="'+esc(r.pl||'')+'" style="width:100%;margin:4px 0 0"></label>'+
   '<div class="warn" id="npE_m"></div><div class="cb"><button class="pri" type="button" id="npE_s">保存</button><button type="button" id="npE_x">やめる</button><button type="button" id="npE_d">行を消す</button></div></div>'}
  return h});
 $('npKm').textContent=npKm(km);$('npTm').textContent=npDur(sum.move);$('npTw').textContent=npDur(sum.wait);$('npTr').textContent=npDur(sum.rest);
 $('npL').innerHTML=rows.join('')+(npView==='cur'?'<div class="lab" style="padding:8px 0">行をタップすると直せます</div>':'');npLen()}

/* 直している行の時刻(入力欄の値 → ミリ秒)。変えていなければ秒まで元のまま */
function npVal(id,orig){const el=$(id);if(!el)return orig;const v=el.value,m=/^(\d\d):(\d\d)$/.exec(v);if(!m)return NaN;if(npHM(orig)===v)return orig;
 const p=NPD.d.split('-'),o=new Date(orig);return new Date(+p[0],p[1]-1,+p[2],+m[1],+m[2],o.getSeconds(),o.getMilliseconds()).getTime()} // 秒は元のまま(±5分がぴったり5分になる)
function npEdT(){const i=npEd,r=NPD.e[i],n=NPD.e[i+1];return{s:npS0(NPD,i)!==r.t0?npS0(NPD,i):npVal('npE_t',r.t0),e:n?npVal('npE_e',n.t0):Math.max(Date.now(),NPD.tl||0)}}
function npLen(){const l=$('npE_l');if(!l||npEd<0)return;const D=NPD,i=npEd,o=npEnd(D,i)-npS0(D,i),t=npEdT(),nw=t.e-t.s;
 l.textContent=isNaN(nw)?'':'長さ '+npDur(o)+(Math.round(nw/60000)!==Math.round(o/60000)?' → '+npDur(nw):'')}
let npK=null;
$('npL').oninput=()=>npLen();
$('npL').onclick=e=>{if(npView!=='cur')return;const b=e.target.closest('button');
 if(b&&b.dataset.k){npK=b.dataset.k;b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('pri',x===b));return}
 if(b&&b.dataset.f){const el=$(b.dataset.f==='t'?'npE_t':'npE_e'),m=/^(\d\d):(\d\d)$/.exec(el.value);if(!m)return; // ±5分
  let v=+m[1]*60+ +m[2]+(b.textContent.startsWith('＋')?5:-5);v=Math.max(0,Math.min(1439,v));el.value=f2(Math.floor(v/60))+':'+f2(v%60);npLen();return}
 if(b&&b.id==='npE_x'){npEd=-1;npRender();return}
 if(b&&b.id==='npE_d'){const r=NPD.e[npEd];if(!confirm(npHM(r.t0)+'の「'+KN[r.k]+'」の行を消しますか?(その時間は前の行に入ります)'))return;
  const p=NPD.e[npEd-1];if(p&&p.k==='move'&&r.k==='move')p.dist=(p.dist||0)+(r.dist||0);NPD.e.splice(npEd,1);npEd=-1;npSave(true);npAsk();npRender();return}
 if(b&&b.id==='npE_s'){const D=NPD,i=npEd,r=D.e[i],n=D.e[i+1],t=npEdT(),msg=x=>$('npE_m').textContent=x;
  if(isNaN(t.s)||isNaN(t.e)){msg('時刻を入れてください');return}
  const pr=D.e[i-1];
  if(pr&&t.s<=npS0(D,i-1)&&npS0(D,i)===r.t0){msg('前の行('+npHM(npS0(D,i-1))+')より後の時刻にしてください');return}
  if(n){const nn=D.e[i+2],lim=nn?nn.t0:Math.max(Date.now(),D.tl||0);
   if(t.e<=t.s){msg('終わりは始まりより後にしてください');return}
   if(t.e>=lim){msg('次の行の終わり('+npHM(lim)+')より前にしてください');return}}
  else if(t.s>Date.now()){msg('今より後の時刻にはできません');return}
  if(npS0(D,i)===r.t0)r.t0=t.s;if(n)n.t0=t.e;
  r.pl=$('npE_p').value.trim();if(npK){r.k=npK;r.q=false}npEd=-1;npSave(true);npAsk();npRender();return}
 if(e.target.closest('.npe'))return;
 const row=e.target.closest('.npr');if(!row)return;const i=+row.dataset.i;npEd=npEd===i?-1:i;npK=null;npRender()};
$('nip').onclick=()=>{npDay();npView='cur';npEd=-1;$('nippo').classList.remove('hide');npRender()};
$('npX').onclick=()=>{$('nippo').classList.add('hide');npEd=-1};
$('npSw').onclick=()=>{npView=npView==='cur'?'prev':'cur';npEd=-1;npRender()};
setInterval(()=>{if(npEd<0)npRender()},10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&NPD)npSave(true)});

trkDay();npLoad();npAsk();
