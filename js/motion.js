/**
 * Lightweight native micro-interaction & motion engine for Japan Daily Reader.
 * Zero external dependencies; respects prefers-reduced-motion automatically.
 */

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Refined Japanese-editorial confetti burst on achievements (marking read, finishing SRS review).
 */
export function triggerCelebrationBurst(originEl = null) {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;

  const palette = ['#075361', '#E77959', '#84A8B4', '#D49233', '#2C7A5B'];
  const layer = document.createElement('div');
  layer.className = 'confetti-layer no-print';
  layer.setAttribute('aria-hidden', 'true');

  let cx = window.innerWidth / 2;
  let cy = window.innerHeight * 0.35;
  if (originEl && typeof originEl.getBoundingClientRect === 'function') {
    const r = originEl.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
  }

  const count = 24;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'confetti-piece';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 52 + Math.random() * 76;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 28;
    const rot = Math.round((Math.random() - 0.5) * 360);
    const size = 6 + Math.round(Math.random() * 5);

    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.width = `${size}px`;
    p.style.height = `${Math.round(size * 0.65)}px`;
    p.style.background = palette[i % palette.length];
    p.style.setProperty('--dx', `${dx.toFixed(1)}px`);
    p.style.setProperty('--dy', `${dy.toFixed(1)}px`);
    p.style.setProperty('--rot', `${rot}deg`);
    p.style.animationDelay = `${Math.round(Math.random() * 80)}ms`;
    layer.appendChild(p);
  }

  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 950);
}

/**
 * Smoothly counts up numeric KPI elements decorated with data-count-to="N".
 */
export function animateCountUps(container) {
  if (!container) return;
  const nodes = container.querySelectorAll('[data-count-to]');
  if (!nodes.length) return;

  if (prefersReducedMotion()) {
    nodes.forEach((el) => {
      el.textContent = el.dataset.countTo;
    });
    return;
  }

  const duration = 560;
  const start = performance.now();

  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    nodes.forEach((el) => {
      const target = Number(el.dataset.countTo) || 0;
      const suffix = el.dataset.countSuffix || '';
      el.textContent = `${Math.round(target * eased)}${suffix}`;
    });
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Smoothly reveals .reveal-item elements with subtle staggered lift as they enter viewport.
 */
export function initScrollReveals(container) {
  if (!container) return;
  const items = [...container.querySelectorAll('.reveal-item')];
  if (!items.length) return;

  if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    items.forEach((el) => el.classList.add('is-revealed'));
    return;
  }

  items.forEach((el, i) => {
    el.style.setProperty('--stagger-delay', `${Math.min(i, 7) * 45}ms`);
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.04, rootMargin: '0px 0px 40px 0px' },
  );

  items.forEach((el) => observer.observe(el));

  // Safety fallback so nothing ever stays hidden on short or synthetic scroll viewports
  setTimeout(() => {
    items.forEach((el) => el.classList.add('is-revealed'));
  }, 650);
}

/**
 * Updates the gliding indicator pill behind the active desktop navigation item.
 */
export function updateNavIndicator(navEl) {
  if (!navEl) return;
  const pill = navEl.querySelector('.nav-sliding-pill');
  const active = navEl.querySelector('.nav-link.is-active');
  if (!pill || !active) return;

  // Hide sliding pill in stacked mobile drawer
  if (window.innerWidth <= 980) {
    pill.style.opacity = '0';
    return;
  }

  const navRect = navEl.getBoundingClientRect();
  const actRect = active.getBoundingClientRect();
  pill.style.width = `${actRect.width}px`;
  pill.style.height = `${actRect.height}px`;
  pill.style.transform = `translate3d(${actRect.left - navRect.left}px, ${actRect.top - navRect.top}px, 0)`;
  pill.style.opacity = '1';
}

/**
 * Binds requestAnimationFrame scroll progress for top progress ribbon & floating back-to-top ring.
 */
export function bindScrollProgressUI() {
  if (typeof window === 'undefined') return;
  let ticking = false;

  const update = () => {
    ticking = false;
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));

    const topBar = document.querySelector('#reading-progress-fill');
    if (topBar) {
      topBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }

    const dock = document.querySelector('#floating-dock');
    if (dock) {
      dock.classList.toggle('is-visible', window.scrollY > 220);
    }

    const ring = document.querySelector('#back-top-ring-circle');
    if (ring) {
      const circumference = 2 * Math.PI * 16; // r=16
      ring.style.strokeDasharray = `${circumference}`;
      ring.style.strokeDashoffset = `${(circumference * (1 - ratio)).toFixed(2)}`;
    }
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();
}
