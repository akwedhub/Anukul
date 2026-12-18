(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const entrance=$('entrance'), invitation=$('invitation'), audio=$('music');
  const params=new URLSearchParams(location.search);
  const clean=name=>String(name||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().replace(/\s+/g,' ').slice(0,70);
  let guest=clean(params.get('guest')), phase='closed', enterTimers=[];
  function setGuest(n){guest=clean(n);document.querySelectorAll('[data-greeting]').forEach(el=>el.textContent=guest?'प्रिय '+guest+',':'प्रिय अतिथि,');}
  setGuest(guest);
  let micToken=0, micStream=null, micCtx=null, micFrame=0, micTimeout=0, listening=false;
  const micText=t=>$('mic-status').textContent=t;
  function stopMic(announce=''){
    micToken++;listening=false;cancelAnimationFrame(micFrame);clearTimeout(micTimeout);
    micStream?.getTracks().forEach(track=>track.stop());micStream=null;
    if(micCtx){micCtx.close().catch(()=>{});micCtx=null;}
    $('blow').disabled=false;$('blow').textContent='फूँक से खोलें ◉';micText(announce);
  }
  async function listenForBlow(){
    if(phase!=='closed')return;
    if(listening){stopMic('');return;}
    if(!navigator.mediaDevices?.getUserMedia){micText('माइक्रोफ़ोन उपलब्ध नहीं है। स्पर्श करके खोलें।');return;}
    const token=++micToken;listening=true;$('blow').textContent='सुनना बंद करें';micText('माइक्रोफ़ोन की अनुमति दें…');
    try{
      const AudioContext=window.AudioContext||window.webkitAudioContext;
      if(!AudioContext)throw Error('Audio unavailable');
      micCtx=new AudioContext();await micCtx.resume();
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
      if(token!==micToken || phase!=='closed'){stream.getTracks().forEach(x=>x.stop());return;}
      micStream=stream;
      const analyser=micCtx.createAnalyser();analyser.fftSize=1024;analyser.smoothingTimeConstant=.2;
      micCtx.createMediaStreamSource(stream).connect(analyser);
      const waveform=new Float32Array(analyser.fftSize), bands=new Uint8Array(analyser.frequencyBinCount);
      const started=performance.now();let baseline=.005, sustained=0,last=started;
      micText('अब स्क्रीन की ओर हल्की फूँक मारें।');
      function sample(t){
        if(token!==micToken || phase!=='closed')return;
        analyser.getFloatTimeDomainData(waveform);analyser.getByteFrequencyData(bands);
        const rms=Math.sqrt(waveform.reduce((s,v)=>s+v*v,0)/waveform.length);
        let lo=0,hi=0;
        for(let i=2;i<12;i++)lo+=bands[i];
        for(let i=12;i<120;i++)hi+=bands[i];
        let dt=Math.min(60,t-last);last=t;
        if(t-started<700)baseline=.9*baseline+.1*rms;
        else if(rms>Math.max(.045,baseline*2.6) && hi/108>lo/10*.32)sustained+=dt;
        else sustained=Math.max(0,sustained-dt*1.5);
        if(sustained>180){openInvitation(true);return;}
        micFrame=requestAnimationFrame(sample);
      }
      micFrame=requestAnimationFrame(sample);
      micTimeout=setTimeout(()=>stopMic('फूँक नहीं मिली। फिर कोशिश करें या स्पर्श करें।'),16000);
    }catch(err){if(token===micToken)stopMic('माइक्रोफ़ोन अनुमति उपलब्ध नहीं है। स्पर्श करके खोलें।');}
  }
  $('blow').addEventListener('click',listenForBlow);
  addEventListener('pagehide',()=>stopMic());
  function musicStatus(){
    const on=!audio.paused;$('sound').setAttribute('aria-pressed',String(on));$('sound').innerHTML=(on?'♫':'♪')+' <span>संगीत</span>';
  }
  function playMusic(){audio.volume=.48;audio.play().catch(()=>{}).finally(musicStatus);}
  ['play','pause','ended'].forEach(event=>audio.addEventListener(event,musicStatus));
  $('sound').addEventListener('click',()=>audio.paused?playMusic():audio.pause());
  function delay(fn,ms){enterTimers.push(setTimeout(fn,ms));}
  function openInvitation(withMusic){
    if(phase!=='closed')return;
    phase='opening';stopMic();if(withMusic)playMusic();
    document.body.classList.remove('closed');
    invitation.removeAttribute('aria-hidden');invitation.inert=false;
    window.scrollTo({top:0,behavior:'instant'});
    entrance.classList.add('opening');
    scatter();
    delay(()=>{entrance.classList.add('parting');document.body.classList.add('revealed');},reduce?0:720);
    delay(()=>{entrance.hidden=true;phase='open';$('hero-title').focus({preventScroll:true});},reduce?30:3200);
  }
  $('open').addEventListener('click',()=>openInvitation(true));
  $('silent').addEventListener('click',()=>openInvitation(false));
  $('replay').addEventListener('click',()=>{
    enterTimers.forEach(clearTimeout);enterTimers=[];phase='closed';stopMic();
    audio.pause();audio.currentTime=0;
    document.body.classList.remove('revealed');document.body.classList.add('closed');
    invitation.inert=true;invitation.setAttribute('aria-hidden','true');
    entrance.hidden=false;entrance.classList.remove('parting','opening');
    resetGlitter();window.scrollTo({top:0,behavior:'instant'});$('open').focus({preventScroll:true});
  });
  document.addEventListener('keydown',e=>{
    if(e.key!=='Tab'||phase!=='closed'||$('maker').open)return;
    let focusables=Array.from(entrance.querySelectorAll('button:not([disabled])'));
    if(e.shiftKey&&document.activeElement===focusables[0]){e.preventDefault();focusables.at(-1).focus();}
    else if(!e.shiftKey&&document.activeElement===focusables.at(-1)){e.preventDefault();focusables[0].focus();}
  });
  // Canvas glitter: cached glow sprite, bounded density for mobile GPUs.
  const canvas=$('glitter'),ctx=canvas.getContext('2d',{alpha:true});
  let W=0,H=0,dpr=1,particles=[],scattered=false,startScatter=0;
  const rand=(a,b)=>a+Math.random()*(b-a);
  function makeSprite(color){
    const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d');const g=x.createRadialGradient(16,16,0,16,16,16);g.addColorStop(0,'#fff9df');g.addColorStop(.14,color);g.addColorStop(.38,color+'80');g.addColorStop(1,color+'00');x.fillStyle=g;x.fillRect(0,0,32,32);return c;
  }
  const sprites=[makeSprite('#ffe9bd'),makeSprite('#e9b567'),makeSprite('#ff948b')];
  function resize(){
    W=innerWidth;H=innerHeight;dpr=Math.min(devicePixelRatio||1,1.6);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
    resetGlitter();
  }
  function resetGlitter(){
    scattered=false;startScatter=0;const n=reduce?420:Math.max(1000,Math.min(2400,Math.round(W*H/240)));
    particles=Array.from({length:n},()=>({x:Math.random()*W,y:Math.random()*H,size:rand(.65,2.7),p:Math.random()*6.28,s:rand(.001,.0035),v:rand(.08,.47),dx:rand(-.1,.1),color:Math.floor(Math.random()*sprites.length),vx:0,vy:0}));
  }
  function scatter(){
    scattered=true;startScatter=performance.now();
    particles.forEach(p=>{let x=p.x-W*.5,y=p.y-H*.58,len=Math.hypot(x,y)||1;const force=rand(7,18);p.vx=x/len*force+rand(-2,2);p.vy=y/len*force+rand(-2,1);});
  }
  function renderGlitter(t){
    requestAnimationFrame(renderGlitter);
    if(entrance.hidden||document.hidden)return;
    ctx.clearRect(0,0,W,H);
    const scatterT=(t-startScatter)/1000;
    for(let i=0;i<particles.length;i++){
      const p=particles[i];
      if(scattered){p.x+=p.vx;p.y+=p.vy;p.vy+=.05;p.vx*=.99;}
      else if(!reduce){p.y-=p.v;p.x+=Math.sin(t*.0005+p.p)*.18+p.dx;if(p.y<-7)p.y=H+5;}
      let a=(.28+.7*(.5+.5*Math.sin(t*p.s+p.p)))*(scattered?Math.max(0,1-scatterT/1.8):1);
      if(a<=.005)continue;
      ctx.globalAlpha=a;
      const s=p.size*(i%19===0?5:2.5);
      ctx.drawImage(sprites[p.color],p.x-s/2,p.y-s/2,s,s);
    }
    ctx.globalAlpha=1;
  }
  resize();addEventListener('resize',resize,{passive:true});requestAnimationFrame(renderGlitter);
  // Soft residual embers on the couple's stage.
  const amb=$('ambience'),ac=amb.getContext('2d');let aw=0,ah=0,embers=[];
  function resizeAmb(){aw=amb.clientWidth;ah=amb.clientHeight;amb.width=aw;amb.height=ah;embers=Array.from({length:reduce?0:110},()=>({x:rand(0,aw),y:rand(0,ah),s:rand(1.1,5),v:rand(.12,.55),p:rand(0,6.28)}));}
  function ambient(t){requestAnimationFrame(ambient);if(phase==='closed'||document.hidden||scrollY>innerHeight)return;ac.clearRect(0,0,aw,ah);embers.forEach(p=>{p.y-=p.v;p.x+=Math.sin(t*.001+p.p)*.2;if(p.y<-6){p.y=ah+5;p.x=rand(0,aw);}ac.globalAlpha=.2+.45*(.5+.5*Math.sin(t*.002+p.p));ac.drawImage(sprites[1],p.x,p.y,p.s,p.s);});ac.globalAlpha=1;}
  resizeAmb();addEventListener('resize',resizeAmb,{passive:true});requestAnimationFrame(ambient);
  // Personalized invitation envelope.
  const envelope=$('envelope'),letterToggle=$('letter-toggle');let letterOpen=false;
  function openLetter(value){letterOpen=value;envelope.classList.toggle('open',value);letterToggle.textContent=value?'पत्र फिर बंद करें':'पत्र खोलें';letterToggle.setAttribute('aria-expanded',String(value));$('letter-paper').setAttribute('aria-hidden',String(!value));}
  openLetter(false);letterToggle.addEventListener('click',()=>openLetter(!letterOpen));
  // Flip-calendar and animated heart finding the wedding date.
  let month=0,year=2027,calTimers=[],flipTimer=0,heartDay=10,heartTimer=0,heartRun=0;
  const monthNames=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const grid=$('calendar-grid');
  function locateHeart(day,settled=false,immediate=false){
    const marker=grid.querySelector('.calendar-heart'),cell=grid.querySelector('[data-day="'+day+'"]');
    if(!marker||!cell)return;
    heartDay=day;
    grid.querySelectorAll('.heart-selected').forEach(d=>d.classList.remove('heart-selected'));
    cell.classList.add('heart-selected');
    const w=cell.offsetWidth,h=cell.offsetHeight;
    marker.classList.toggle('heart-still',immediate);
    marker.classList.toggle('heart-settled',settled);
    marker.style.setProperty('--heart-width',w*1.14+'px');
    marker.style.setProperty('--heart-height',h*1.12+'px');
    marker.style.setProperty('--heart-x',cell.offsetLeft+w/2+'px');
    marker.style.setProperty('--heart-y',cell.offsetTop+h/2+'px');
    marker.classList.add('heart-positioned');
  }
  function stopHeart(){heartRun++;clearTimeout(heartTimer);}
  function animateHeart(){
    stopHeart();
    if(year!==2027||month!==2)return;
    if(reduce){locateHeart(10,true,true);return;}
    const run=heartRun;
    const route=[2,6,19,25,15,8,12,9,10];
    const beats=[260,300,285,330,380,430,510,620,0];
    locateHeart(route[0],false,true);
    let i=0;
    function advance(){
      if(run!==heartRun||year!==2027||month!==2)return;
      i++;locateHeart(route[i],i===route.length-1);
      if(i<route.length-1)heartTimer=setTimeout(advance,beats[i]);
    }
    heartTimer=setTimeout(advance,beats[0]);
  }
  function renderMonth(y,m,search=false){
    stopHeart();year=y;month=m;
    $('month-title').textContent=monthNames[m]+' '+y;
    grid.replaceChildren();
    ['M','T','W','T','F','S','S'].forEach(d=>{const s=document.createElement('span');s.className='week';s.textContent=d;grid.append(s);});
    let first=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();
    for(let i=0;i<42;i++){
      const s=document.createElement('span'),day=i-first+1;
      if(day>0&&day<=days){
        s.textContent=day;s.dataset.day=day;
        if(y===2027&&m===2){
          if(day===8||day===9){s.className='event-day';s.setAttribute('aria-label',day===8?'8 मार्च, हल्दी समारोह':'9 मार्च, विवाह प्रीतिभोज');}
          if(day===10){s.className='wedding-day';s.setAttribute('aria-label','10 मार्च, शुभ विवाह');}
        }
      }
      grid.append(s);
    }
    if(y===2027&&m===2){
      const marker=document.createElement('div');marker.className='calendar-heart';marker.setAttribute('aria-hidden','true');
      marker.append(document.createElement('i'));grid.append(marker);
      if(search&&!reduce){locateHeart(2,false,true);heartTimer=setTimeout(animateHeart,255);}
      else locateHeart(10,true,true);
    }
  }
  function clearCalendar(){calTimers.forEach(clearTimeout);calTimers=[];clearTimeout(flipTimer);stopHeart();}
  function flipTo(y,m,search=false){
    clearTimeout(flipTimer);stopHeart();
    const p=$('calendar-paper');p.classList.remove('flipping');void p.offsetWidth;p.classList.add('flipping');
    if(reduce)renderMonth(y,m);else flipTimer=setTimeout(()=>renderMonth(y,m,search),180);
  }
  function playCalendar(){
    clearCalendar();renderMonth(2027,0);
    if(reduce){renderMonth(2027,2);return;}
    calTimers.push(setTimeout(()=>flipTo(2027,1),750),setTimeout(()=>flipTo(2027,2,true),1550));
  }
  function changeMonth(d){clearCalendar();const date=new Date(year,month+d,1);flipTo(date.getFullYear(),date.getMonth());}
  $('prev-month').addEventListener('click',()=>changeMonth(-1));$('next-month').addEventListener('click',()=>changeMonth(1));$('replay-calendar').addEventListener('click',playCalendar);
  renderMonth(2027,2);
  const repositionHeart=()=>{const marker=grid.querySelector('.calendar-heart');if(marker)locateHeart(heartDay,marker.classList.contains('heart-settled'),true);};
  if('ResizeObserver' in window)new ResizeObserver(repositionHeart).observe(grid);
  else addEventListener('resize',repositionHeart,{passive:true});
  // Wedding countdown is midnight IST on the wedding date, since no exact ceremony time was supplied.
  const weddingDate=new Date('2027-03-10T00:00:00+05:30').getTime();
  function tick(){let n=Math.max(0,Math.floor((weddingDate-Date.now())/1000));const vals=[Math.floor(n/86400),Math.floor(n/3600)%24,Math.floor(n/60)%60,n%60];['days','hours','minutes','seconds'].forEach((id,i)=>$(id).textContent=i===0?String(vals[i]):String(vals[i]).padStart(2,'0'));if(!n)$('count-title').textContent='शुभ विवाह की मंगल तिथि';}
  tick();setInterval(tick,1000);
  // Scroll reveal and event-specific particles.
  if(!reduce)document.querySelectorAll('.event-particles').forEach((el,idx)=>{
    for(let i=0;i<26;i++){let s=document.createElement('span'),size=idx===1?rand(2,5):rand(5,12);s.style.cssText='--x:'+rand(0,100)+'%;--size:'+size+'px;--dur:'+rand(9,17)+'s;--delay:'+(-rand(0,16))+'s;--sway:'+rand(-80,80)+'px';el.append(s);}
  });
  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
      if(e.isIntersecting){e.target.classList.add('visible');if(e.target.id==='letter')openLetter(true);if(e.target.id==='calendar')playCalendar();observer.unobserve(e.target);}
    }),{threshold:.14});
    document.querySelectorAll('.reveal,.event,#letter,#calendar').forEach(e=>observer.observe(e));
  }else{document.querySelectorAll('.reveal,.event').forEach(e=>e.classList.add('visible'));openLetter(true);}
  // Links store no visitor data; personalization is solely a URL parameter.
  const maker=$('maker');
  function guestLink(n){const u=new URL(location.href);u.search='';u.hash='';if(n)u.searchParams.set('guest',n);return u.href;}
  $('personalize').addEventListener('click',()=>{$('guest-name').value=guest;$('maker-result').hidden=true;$('maker-status').textContent='';maker.showModal();});
  $('close-maker').addEventListener('click',()=>maker.close());
  $('guest-form').addEventListener('submit',e=>{e.preventDefault();let n=clean($('guest-name').value);if(!n)return;$('guest-link').value=guestLink(n);$('maker-result').hidden=false;$('maker-status').textContent='';});
  $('guest-name').addEventListener('input',()=>{$('maker-result').hidden=true;});
  async function copyText(text,status,input){
    try{await navigator.clipboard.writeText(text);status.textContent='लिंक कॉपी हो गया।';}
    catch{if(input){input.focus();input.select();status.textContent='चुने हुए लिंक को कॉपी करें।';}else status.textContent='लिंक: '+text;}
  }
  $('copy-link').addEventListener('click',()=>copyText($('guest-link').value,$('maker-status'),$('guest-link')));
  $('preview-link').addEventListener('click',()=>{const u=new URL($('guest-link').value);location.assign(u.href);});
  $('share').addEventListener('click',async()=>{
    const url=guestLink(guest);if(location.protocol==='file:'){$('share-status').textContent='साझा करने के लिए वेबसाइट को ऑनलाइन होस्ट करें।';return;}
    try{if(navigator.share){await navigator.share({title:'कुलदीप एवं अंशिका | शुभ विवाह',text:'आप सपरिवार सादर आमंत्रित हैं।',url});return;}}catch(e){if(e.name==='AbortError')return;}
    await copyText(url,$('share-status'));
  });
})();
