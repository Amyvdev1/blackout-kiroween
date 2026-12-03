/* Decorative interaction only. No recovery inputs, decisions, receipts or downloads are changed. */
(() => {
  'use strict';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const heading = document.getElementById('hero-title');
  const art = document.querySelector('.hero-art');
  const cards = [...document.querySelectorAll('.story-card')];
  let frame = 0;
  let observer;

  const heroLines = heading && [
    [...heading.childNodes].find(node => node.nodeType === Node.TEXT_NODE)?.textContent.trim() || '',
    heading.querySelector('em')?.textContent.trim() || ''
  ];
  function animateHeading() {
    if (!heading || reducedMotion.matches || heading.dataset.kinetic) return;
    heading.dataset.kinetic = 'true';
    // Preserve the full accessible heading; decorative letter spans are ignored by assistive technology.
    const [firstLine, accent] = heroLines.map(value => window.BlackoutLanguage?.translate(value) ?? value);
    heading.setAttribute('aria-label', firstLine + ' ' + accent);
    const fragment = document.createDocumentFragment();
    let index = 0;
    for (const [lineIndex,text] of [firstLine,accent].entries()) {
      const line = document.createElement(lineIndex ? 'em' : 'span');
      line.className = 'kinetic-line';
      line.setAttribute('aria-hidden','true');
      for (const word of text.split(' ')) {
        const container = document.createElement('span');
        container.className = 'kinetic-word';
        for (const [wordIndex,letter] of [...word].entries()) {
          const span = document.createElement('span');
          span.className = 'kinetic-letter';
          span.style.setProperty('--letter-index',String(index++));
          span.style.setProperty('--word-index',String(wordIndex));
          span.textContent = letter;
          container.append(span);
        }
        container.addEventListener('pointerenter',() => {
          if (reducedMotion.matches || container.classList.contains('is-waving')) return;
          container.classList.add('is-waving');
          window.setTimeout(() => container.classList.remove('is-waving'),650 + [...word].length * 25);
        });
        line.append(container,document.createTextNode(' '));
      }
      fragment.append(line);
    }
    heading.replaceChildren(fragment);
  }

  function revealCards() {
    observer?.disconnect();
    if (reducedMotion.matches || !('IntersectionObserver' in window)) {
      document.documentElement.classList.remove('motion-enabled');
      cards.forEach(card=>card.classList.add('is-revealed'));
      return;
    }
    document.documentElement.classList.add('motion-enabled');
    observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    },{threshold:0.12});
    cards.forEach(card=>observer.observe(card));
  }

  if (art) {
    art.addEventListener('pointermove',event => {
      if (reducedMotion.matches || event.pointerType === 'touch') return;
      const box = art.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        art.style.setProperty('--art-x',(x * 10).toFixed(2)+'px');
        art.style.setProperty('--art-y',(y * 8).toFixed(2)+'px');
        art.style.setProperty('--art-turn',(x * 5).toFixed(2)+'deg');
      });
    },{passive:true});
    art.addEventListener('pointerleave',() => {
      cancelAnimationFrame(frame);
      art.style.removeProperty('--art-x');
      art.style.removeProperty('--art-y');
      art.style.removeProperty('--art-turn');
    });
  }
  window.addEventListener('blackoutlanguagechange', () => {
    if (!heading?.dataset.kinetic) return;
    delete heading.dataset.kinetic;
    if (reducedMotion.matches) {
      const accent = document.createElement('em');
      accent.textContent = window.BlackoutLanguage.translate(heroLines[1]);
      heading.replaceChildren(document.createTextNode(window.BlackoutLanguage.translate(heroLines[0])), accent);
      heading.removeAttribute('aria-label');
    } else animateHeading();
  });
  animateHeading();
  revealCards();
  reducedMotion.addEventListener('change',() => {
    if (reducedMotion.matches) {
      cancelAnimationFrame(frame);
      art?.removeAttribute('style');
    }
    animateHeading();
    revealCards();
  });
})();
