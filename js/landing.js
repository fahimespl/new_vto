/* landing.js — Scroll reveal + nav scroll shadow */

document.addEventListener('DOMContentLoaded', () => {

  // ── Nav scroll shadow
  const nav = document.querySelector('.nav');
  window.addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', window.scrollY > 20);
  }, { passive: true });

  // ── Scroll reveal (IntersectionObserver)
  const observer = new IntersectionObserver(
    (entries) => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('visible'); observer.unobserve(e.target); }
    }),
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));

  // ── Category cards → navigate to tryon.html with pre-selected category
  document.querySelectorAll('[data-tryon-cat]').forEach(card => {
    card.addEventListener('click', () => {
      const cat = card.dataset.tryonCat;
      window.location.href = `tryon.html?cat=${cat}`;
    });
  });

});
