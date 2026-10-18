/* ============================================================
   Asian Elite Hotel School — site behaviour
   Reveals are CSS scroll-driven (see style.css §18); no observers here.
   ============================================================ */

/* ---------- Header + navigation ---------- */
(function navigation(){
  const header = document.querySelector('.site-header');
  const toggle = document.querySelector('.nav-toggle');
  const panel  = document.querySelector('.nav-links');
  const scrim  = document.querySelector('.nav-scrim');

  if (header) {
    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  if (!toggle || !panel) return;

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    panel.toggleAttribute('data-open', open);
    scrim?.toggleAttribute('data-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) panel.querySelector('a')?.focus();
  };

  toggle.addEventListener('click', () =>
    setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  scrim?.addEventListener('click', () => { setOpen(false); toggle.focus(); });
  panel.querySelectorAll('a').forEach(a =>
    a.addEventListener('click', () => setOpen(false)));

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false); toggle.focus();
    }
  });

  // Close the panel if the viewport grows past the mobile breakpoint
  matchMedia('(min-width: 761px)').addEventListener('change', (e) => {
    if (e.matches) setOpen(false);
  });
})();

/* ---------- Counters ---------- */
(function counters(){
  const els = document.querySelectorAll('[data-count]');
  if (!els.length) return;

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const render = (el, v) => {
    el.textContent = (el.dataset.prefix || '') + v + (el.dataset.suffix || '');
  };

  if (still || !('IntersectionObserver' in window)) {
    els.forEach(el => render(el, +el.dataset.count));
    return;
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      io.unobserve(el);
      const target = +el.dataset.count;
      const started = performance.now();
      const dur = 1100;
      const frame = (now) => {
        const p = Math.min(1, (now - started) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        render(el, Math.round(target * eased));
        if (p < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }, { threshold: 0.4 });

  els.forEach(el => { render(el, 0); io.observe(el); });
})();

/* ---------- Shared form helpers ---------- */
const AE = {
  emailOk: (v) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v),
  // Sri Lankan mobile/land line, tolerant of spaces, dashes and +94
  phoneOk: (v) => {
    const d = v.replace(/[\s\-()]/g, '');
    return /^(?:\+94|0)\d{9}$/.test(d);
  },

  setError(field, message) {
    const input = field.querySelector('input, select, textarea');
    const slot  = field.querySelector('.field-error');
    if (!input) return;
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      if (slot) { slot.textContent = message; input.setAttribute('aria-describedby', slot.id); }
    } else {
      input.removeAttribute('aria-invalid');
      if (slot) slot.textContent = '';
    }
  },

  validate(scope) {
    let firstBad = null;
    scope.querySelectorAll('.field').forEach(field => {
      const input = field.querySelector('input, select, textarea');
      if (!input || input.type === 'hidden') return;

      const value = (input.value || '').trim();
      let message = '';

      if (input.required && !value) {
        message = 'This field is required.';
      } else if (value && input.type === 'email' && !AE.emailOk(value)) {
        message = 'Enter a valid email address.';
      } else if (value && input.type === 'tel' && !AE.phoneOk(value)) {
        message = 'Enter a valid Sri Lankan number, e.g. 077 730 5244.';
      }

      AE.setError(field, message);
      if (message && !firstBad) firstBad = input;
    });

    // Required checkboxes live outside .field
    scope.querySelectorAll('input[type=checkbox][required]').forEach(box => {
      if (!box.checked && !firstBad) firstBad = box;
    });

    if (firstBad) {
      firstBad.focus({ preventScroll: true });
      firstBad.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    return !firstBad;
  },

  status(el, tone, message) {
    if (!el) return;
    el.dataset.tone = tone;
    el.textContent = message;
  },

  async post(endpoint, payload) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON error page */ }
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Submission failed (${res.status}).`);
    }
    return data;
  },

  // WhatsApp fallback so an enquiry is never lost if the API is unreachable
  whatsappHandoff(text) {
    return 'https://wa.me/94777305244?text=' + encodeURIComponent(text);
  }
};

/* ---------- Contact form ---------- */
(function contactForm(){
  const form = document.getElementById('contactForm');
  if (!form) return;

  const statusEl = form.querySelector('.form-status');
  const submit   = form.querySelector('[type=submit]');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!AE.validate(form)) {
      AE.status(statusEl, 'error', 'Please correct the highlighted fields.');
      return;
    }

    const payload = Object.fromEntries(new FormData(form).entries());
    submit.setAttribute('aria-busy', 'true');
    AE.status(statusEl, 'busy', 'Sending your message…');

    try {
      const data = await AE.post('/api/enquiry', payload);
      form.hidden = true;
      const done = document.getElementById('contactDone');
      if (done) {
        done.setAttribute('data-visible', '');
        const ref = done.querySelector('[data-ref]');
        if (ref) ref.textContent = data.ref;
        done.focus();
      }
    } catch (err) {
      const text =
        `Enquiry from ${payload.name || 'a visitor'}\n` +
        `Phone: ${payload.phone || '-'}\n` +
        `Course: ${payload.course || '-'}\n\n${payload.message || ''}`;
      AE.status(statusEl, 'error',
        'We could not send that just now. Please call 077 730 5244, or ');
      const link = document.createElement('a');
      link.href = AE.whatsappHandoff(text);
      link.className = 'link-rule';
      link.textContent = 'send it on WhatsApp';
      link.rel = 'noopener';
      link.target = '_blank';
      statusEl.appendChild(link);
      console.error(err);
    } finally {
      submit.removeAttribute('aria-busy');
    }
  });
})();

/* ---------- Registration form (multi-step) ---------- */
(function registerForm(){
  const form = document.getElementById('regForm');
  if (!form) return;

  const steps    = [...form.querySelectorAll('.fstep')];
  const markers  = [...document.querySelectorAll('.step')];
  const statusEl = form.querySelector('.form-status');
  const submit   = form.querySelector('[type=submit]');
  let index = 0;

  const show = (next, moveFocus) => {
    index = Math.max(0, Math.min(next, steps.length - 1));
    steps.forEach((s, i) => s.toggleAttribute('data-active', i === index));
    markers.forEach((m, i) => {
      m.dataset.state = i === index ? 'active' : (i < index ? 'done' : 'todo');
      m.setAttribute('aria-current', i === index ? 'step' : 'false');
    });
    if (moveFocus) {
      const heading = steps[index].querySelector('h3');
      heading?.setAttribute('tabindex', '-1');
      heading?.focus({ preventScroll: true });
      form.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  form.querySelectorAll('[data-next]').forEach(btn =>
    btn.addEventListener('click', () => {
      if (AE.validate(steps[index])) { AE.status(statusEl, '', ''); show(index + 1, true); }
      else AE.status(statusEl, 'error', 'Please correct the highlighted fields.');
    }));

  form.querySelectorAll('[data-prev]').forEach(btn =>
    btn.addEventListener('click', () => show(index - 1, true)));

  // Clear an error as soon as the visitor starts fixing it
  form.addEventListener('input', (e) => {
    const field = e.target.closest('.field');
    if (field) AE.setError(field, '');
  });

  // Keep the review panel honest
  const courseOut = document.getElementById('reviewCourse');
  form.querySelectorAll('input[name=course]').forEach(radio =>
    radio.addEventListener('change', () => {
      if (courseOut) courseOut.textContent = radio.value;
    }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!AE.validate(steps[index])) {
      AE.status(statusEl, 'error', 'Please complete the highlighted fields and confirm the declaration.');
      return;
    }

    const payload = Object.fromEntries(new FormData(form).entries());
    submit.setAttribute('aria-busy', 'true');
    AE.status(statusEl, 'busy', 'Submitting your application…');

    try {
      const data = await AE.post('/api/register', payload);
      document.querySelector('.form-panel').hidden = true;
      const done = document.querySelector('.form-success');
      done.setAttribute('data-visible', '');
      const ref = done.querySelector('[data-ref]');
      if (ref) ref.textContent = data.ref;
      done.setAttribute('tabindex', '-1');
      done.focus({ preventScroll: true });
      done.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (err) {
      const text =
        `Registration — ${payload.course || 'course not set'}\n` +
        `Name: ${payload.name || '-'}\nPhone: ${payload.phone || '-'}\n` +
        `NIC: ${payload.nic || '-'}`;
      AE.status(statusEl, 'error',
        'We could not submit that just now. Please call 077 730 5244, or ');
      const link = document.createElement('a');
      link.href = AE.whatsappHandoff(text);
      link.className = 'link-rule';
      link.textContent = 'send it on WhatsApp';
      link.rel = 'noopener';
      link.target = '_blank';
      statusEl.appendChild(link);
      console.error(err);
    } finally {
      submit.removeAttribute('aria-busy');
    }
  });

  show(0, false);
})();
