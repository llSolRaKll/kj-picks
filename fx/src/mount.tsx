// Puente entre la web (JavaScript sin framework) y los componentes de React Bits.
//
//  · window.StatZoneFX.mountWaves(el, props)  → fondo GradientWaves de la portada
//  · Auto-mejora: cualquier elemento con data-fx se convierte en su componente al aparecer en la página
//    y se desmonta solo cuando desaparece (MutationObserver):
//      data-fx="countup"   data-to="35.7" data-decimals="1" data-prefix="" data-suffix="%"
//      data-fx="blur"      data-text="Título"
//      data-fx="shiny"     data-text="Texto"
//      data-fx="gradient"  data-text="Texto"
//      data-fx="spotlight" (capa vacía dentro de una tarjeta: foco de luz que sigue al ratón)
import './index.css';
import type { ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import GradientWaves, { type GradientWavesProps } from '@/components/GradientWaves';
import CountUp from '@/components/CountUp';
import BlurText from '@/components/BlurText';
import GradientText from '@/components/GradientText';
import ShinyText from '@/components/ShinyText';
import SpotlightCard from '@/components/SpotlightCard';

const roots = new Map<Element, Root>();
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const isLight = () => document.documentElement.dataset.theme === 'light';
const cssVar = (name: string) => getComputedStyle(document.body).getPropertyValue(name).trim();

function render(el: Element, node: ReactElement) {
  let root = roots.get(el);
  if (!root) { root = createRoot(el); roots.set(el, root); }
  root.render(node);
}
function unmount(el: Element) {
  roots.get(el)?.unmount();
  roots.delete(el);
}

/* ---------- Fondo de olas ---------- */
function mountWaves(el: Element, props: GradientWavesProps = {}) {
  render(el, <GradientWaves {...props} />);
  return () => unmount(el);
}

/* ---------- Auto-mejora por atributos data-fx ---------- */
function build(el: HTMLElement): ReactElement | null {
  const d = el.dataset;
  const text = d.text ?? el.textContent ?? '';
  switch (d.fx) {
    case 'countup': {
      const to = parseFloat(d.to ?? '');
      if (!isFinite(to)) return null;
      const decimals = d.decimals ? +d.decimals : 0;
      return <CountUp to={to} from={0} decimals={decimals} duration={reducedMotion() ? 0 : 1.1}
        separator="." decimalSeparator="," prefix={d.prefix ?? ''} suffix={d.suffix ?? ''} />;
    }
    case 'blur':
      return reducedMotion() ? <>{text}</> : <BlurText text={text} delay={70} animateBy="words" direction="top" className="fx-blur-inner" />;
    case 'shiny': {
      const color = getComputedStyle(el).color;
      return <ShinyText text={text} color={color} shineColor={isLight() ? '#1b1b1b' : '#fff7ea'} speed={3} disabled={reducedMotion()} />;
    }
    case 'gradient':
      return <GradientText colors={['#36c46f', '#a8f0c4', '#1e7a45', '#36c46f']} animationSpeed={6} pauseOnHover={false}>{text}</GradientText>;
    case 'spotlight': {
      const light = isLight();
      return <SpotlightCard theme={light ? 'light' : 'dark'} spotlightColor={cssVar('--accent') || '#36c46f'}
        intensity={light ? 0.12 : 0.18} spotlightSize={280} borderGlow={0.8} proximity={60}
        className="fx-spotlight-inner" style={{ ['--spotlight-card-surface' as string]: 'transparent', ['--spotlight-card-shadow' as string]: 'none' }} />;
    }
  }
  return null;
}

function scan() {
  // 1) desmontar lo que ya no está en la página
  for (const el of [...roots.keys()]) if (!el.isConnected) unmount(el);
  // 2) montar lo nuevo
  document.querySelectorAll<HTMLElement>('[data-fx]:not([data-fx-on])').forEach((el) => {
    const node = build(el);
    if (!node) return;
    el.dataset.fxOn = '1';
    render(el, node);
  });
}

let queued = false;
const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; scan(); }); } };
new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });

// Al cambiar de tema, se vuelven a montar los efectos que dependen de los colores
new MutationObserver(() => {
  document.querySelectorAll<HTMLElement>('[data-fx="spotlight"][data-fx-on], [data-fx="shiny"][data-fx-on]').forEach((el) => {
    const node = build(el);
    if (node) render(el, node);
  });
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

declare global { interface Window { StatZoneFX: { mountWaves: typeof mountWaves; scan: typeof scan } } }
window.StatZoneFX = { mountWaves, scan };
scan();
window.dispatchEvent(new Event('statzone-fx-ready'));
