// ===== Asian Elite Hotel School — Site JS =====
(function(){
  const header = document.querySelector('.site-header');
  const toggle = document.querySelector('.nav-toggle');
  const links  = document.querySelector('.nav-links');

  // Sticky header state
  const onScroll = ()=>{
    if(window.scrollY > 40) header.classList.add('scrolled');
    else header.classList.remove('scrolled');
  };
  window.addEventListener('scroll', onScroll, {passive:true});
  onScroll();

  // Mobile nav
  if(toggle){
    toggle.addEventListener('click', ()=>{
      links.classList.toggle('open');
      toggle.classList.toggle('open');
    });
    links.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{
      links.classList.remove('open'); toggle.classList.remove('open');
    }));
  }

  // Scroll reveal
  const io = new IntersectionObserver((entries)=>{
    entries.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } });
  },{threshold:.12});
  document.querySelectorAll('.reveal').forEach(el=>io.observe(el));

  // Animated counters
  const counters = document.querySelectorAll('[data-count]');
  if(counters.length){
    const cio = new IntersectionObserver((entries)=>{
      entries.forEach(e=>{
        if(!e.isIntersecting) return;
        const el = e.target, target = +el.dataset.count, suffix = el.dataset.suffix||'';
        let n=0; const step = Math.max(1, target/60);
        const tick=()=>{ n+=step; if(n>=target){el.textContent=target+suffix;} else {el.textContent=Math.floor(n)+suffix; requestAnimationFrame(tick);} };
        tick(); cio.unobserve(el);
      });
    },{threshold:.5});
    counters.forEach(c=>cio.observe(c));
  }
})();

// ===== Registration form =====
function initRegForm(){
  const form = document.getElementById('regForm');
  if(!form) return;
  const steps = Array.from(form.querySelectorAll('.fstep'));
  const dots  = Array.from(document.querySelectorAll('.step-dot'));
  const bar   = document.querySelector('.prog-fill');
  let cur = 0;

  const show = (i, scroll)=>{
    steps.forEach((s,idx)=>s.classList.toggle('active', idx===i));
    dots.forEach((d,idx)=>{
      d.classList.toggle('active', idx===i);
      d.classList.toggle('done', idx<i);
    });
    if(bar) bar.style.width = ((i)/(steps.length-1))*100 + '%';
    cur = i;
    if(scroll){
      const top = form.getBoundingClientRect().top + window.scrollY - 110;
      window.scrollTo({top, behavior:'smooth'});
    }
  };

  const validateStep = (i)=>{
    let ok = true;
    steps[i].querySelectorAll('input,select,textarea').forEach(f=>{
      const isMissing = f.type==='checkbox' ? !f.checked : !f.value.trim();
      if(f.hasAttribute('required') && isMissing){
        f.classList.add('err'); ok=false;
      } else if(f.type==='email' && f.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.value)){
        f.classList.add('err'); ok=false;
      } else { f.classList.remove('err'); }
    });
    return ok;
  };

  form.querySelectorAll('[data-next]').forEach(b=>b.addEventListener('click',()=>{
    if(validateStep(cur)) show(Math.min(cur+1, steps.length-1), true);
  }));
  form.querySelectorAll('[data-prev]').forEach(b=>b.addEventListener('click',()=>show(Math.max(cur-1,0), true)));
  form.querySelectorAll('input,select,textarea').forEach(f=>f.addEventListener('input',()=>f.classList.remove('err')));

  // Course card selection -> radio
  document.querySelectorAll('.pick-course').forEach(card=>{
    card.addEventListener('click',()=>{
      document.querySelectorAll('.pick-course').forEach(c=>c.classList.remove('sel'));
      card.classList.add('sel');
      const r = card.querySelector('input[type=radio]'); if(r) r.checked=true;
    });
  });

  form.addEventListener('submit',(e)=>{
    e.preventDefault();
    if(!validateStep(cur)) return;
    document.querySelector('.form-wrap').style.display='none';
    document.querySelector('.form-success').style.display='block';
    window.scrollTo({top: document.querySelector('.form-success').offsetTop-120, behavior:'smooth'});
  });

  show(0, false);
}
document.addEventListener('DOMContentLoaded', initRegForm);
