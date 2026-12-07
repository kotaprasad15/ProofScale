import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useEffect,type RefObject } from 'react';
gsap.registerPlugin(ScrollTrigger);

/** One pin, one ticker, scoped teardown. All scroll styles are transform/opacity. */
export function useHomeScroll(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!root.current) return;
    const media = gsap.matchMedia();
    let alive = true;
    media.add({ desktop: '(min-width: 1000px) and (hover: hover) and (pointer: fine)', reduced: '(prefers-reduced-motion: reduce)' }, context => {
      const { desktop, reduced } = context.conditions!;
      if (reduced) return;
      let lenis: Lenis | undefined;
      let ticker: ((time: number) => void) | undefined;
      if (desktop && navigator.maxTouchPoints === 0) {
        // Official integration: https://github.com/darkroomengineering/lenis
        root.current!.classList.add('scroll-enhanced');
        lenis = new Lenis({ duration: 1.05, anchors: true });
        lenis.on('scroll', ScrollTrigger.update);
        ticker = time => lenis!.raf(time * 1000);
        gsap.ticker.add(ticker); gsap.ticker.lagSmoothing(0);
        const pin = root.current!.querySelector<HTMLElement>('.story-pin');
        const track = root.current!.querySelector('.story-track');
        const cover = root.current!.querySelector('.plot-cover');
        gsap.set(cover, { xPercent: 0 });
        ScrollTrigger.create({ trigger: pin, start: 'top top', end: () => '+=' + window.innerHeight * 1.6, pin: true, invalidateOnRefresh: true,
          onUpdate: self => { gsap.set(track, { xPercent: -50 * self.progress }); gsap.set(cover, { xPercent: Math.min(100, Math.max(0, (self.progress - .35) / .5 * 100)) }); } });
        const card = root.current!.querySelector('.report-preview');
        gsap.fromTo(card, { rotationX: 16, rotationY: -16, scale: .82, y: 64 }, { rotationX: 0, rotationY: 0, scale: 1, y: 0, ease: 'none', scrollTrigger: { trigger: '.prove-section', start: 'top 85%', end: 'center 48%', scrub: true } });
        const fills = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-score-fill]'));
        const counts = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-count]'));
        ScrollTrigger.create({ trigger: '#score', start: 'top 75%', end: 'bottom 85%', onUpdate: self => {
          fills.forEach(el => gsap.set(el, { xPercent: Number(el.dataset.scoreFill) * self.progress * 100 }));
          counts.forEach(el => { el.textContent = String(Math.round(Number(el.dataset.count) * self.progress)); });
        } });
      } else {
        gsap.set('.plot-cover', { xPercent: 100 });
      }
      root.current!.querySelectorAll('[data-fade]').forEach(el => gsap.from(el, { y: 20, opacity: 0, duration: .6, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } }));
      return () => { if (ticker) gsap.ticker.remove(ticker); lenis?.destroy(); root.current?.classList.remove('scroll-enhanced'); root.current?.querySelectorAll<HTMLElement>('[data-count]').forEach(el => { el.textContent = el.dataset.count || ''; }); };
    }, root);
    const refresh = () => { if (alive) ScrollTrigger.refresh(); };
    document.fonts.ready.then(refresh);
    window.addEventListener('load', refresh, { once: true });
    const images = root.current.querySelectorAll('img');
    images.forEach(img => img.addEventListener('load', refresh, { once: true }));
    return () => { alive = false; media.revert(); window.removeEventListener('load', refresh); images.forEach(img => img.removeEventListener('load', refresh)); };
  }, [root]);
}
