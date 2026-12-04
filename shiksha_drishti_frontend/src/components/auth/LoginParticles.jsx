// tsparticles layers for the sign-in page (@tsparticles/react v4 + slim).
// v4 needs a <ParticlesProvider> whose `init` stays the same function for the
// whole app, so it lives at module level; options are module constants too,
// because <Particles> reloads whenever the options object changes.
import { ParticlesProvider, Particles } from '@tsparticles/react';
import { loadSlim } from '@tsparticles/slim';

const initEngine = async (engine) => { await loadSlim(engine); };

const reducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

const BASE = {
  fullScreen: { enable: false },
  background: { color: { value: 'transparent' } },
  fpsLimit: 60,
  detectRetina: true,
  pauseOnBlur: true,            // stop when the tab is hidden
  pauseOnOutsideViewport: true,
};

// Brand side: a glowing network; hovering pulls nearby dots to the pointer.
const NETWORK = {
  ...BASE,
  particles: {
    number: { value: 85, density: { enable: true } },
    paint: { fill: { enable: true, color: { value: ['#ffffff', '#a5b4fc', '#fde68a'] } } },
    shape: { type: 'circle' },
    opacity: { value: { min: 0.25, max: 0.85 }, animation: { enable: true, speed: 0.7, sync: false } },
    size: { value: { min: 1, max: 2.6 } },
    links: { enable: true, distance: 140, color: '#ffffff', opacity: 0.22, width: 1 },
    move: { enable: true, speed: 0.55, direction: 'none', random: true, outModes: { default: 'out' } },
  },
  interactivity: {
    detectsOn: 'window',
    events: { onHover: { enable: true, mode: 'grab' }, onClick: { enable: false } },
    modes: { grab: { distance: 170, links: { opacity: 0.55, color: '#c7d2fe' } } },
  },
};

// Form side: a few soft bubbles drifting upward, no links.
const BUBBLES = {
  ...BASE,
  particles: {
    number: { value: 18, density: { enable: true } },
    paint: { fill: { enable: true, color: { value: ['#818cf8', '#38bdf8', '#fbbf24'] } } },
    shape: { type: 'circle' },
    opacity: { value: { min: 0.06, max: 0.18 } },
    size: { value: { min: 4, max: 14 } },
    move: { enable: true, speed: 0.35, direction: 'top', random: true, straight: false, outModes: { default: 'out' } },
  },
};

export default function LoginParticles({ variant = 'network', className }) {
  if (typeof window === 'undefined' || reducedMotion()) return null;
  return (
    <ParticlesProvider init={initEngine}>
      <Particles
        id={variant === 'network' ? 'sd-particles-network' : 'sd-particles-bubbles'}
        className={className}
        options={variant === 'network' ? NETWORK : BUBBLES}
      />
    </ParticlesProvider>
  );
}
