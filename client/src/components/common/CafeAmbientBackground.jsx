import { useEffect, useRef } from 'react';

const FLOATING_3D_ELEMENTS = [
  { id: 1, type: 'bean3d', left: '3%', top: '16%', size: 46, delay: '0s', duration: '12s', depth: 1.2 },
  { id: 2, type: 'cup3d', left: '90%', top: '18%', size: 58, delay: '-2s', duration: '15s', depth: 1.5 },
  { id: 3, type: 'steam3d', left: '6%', top: '44%', size: 48, delay: '-4s', duration: '11s', depth: 0.9 },
  { id: 4, type: 'bean3d', left: '88%', top: '48%', size: 38, delay: '-1s', duration: '10s', depth: 1.4 },
  { id: 5, type: 'croissant3d', left: '3.5%', top: '72%', size: 54, delay: '-6s', duration: '16s', depth: 1.3 },
  { id: 6, type: 'cup3d', left: '91%', top: '75%', size: 50, delay: '-3.5s', duration: '14s', depth: 1.1 },
  { id: 7, type: 'bean3d', left: '13%', top: '8%', size: 34, delay: '-5s', duration: '13s', depth: 0.8 },
  { id: 8, type: 'steam3d', left: '83%', top: '34%', size: 44, delay: '-7s', duration: '12s', depth: 1.0 },
  { id: 9, type: 'bean3d', left: '81%', top: '88%', size: 40, delay: '-2.5s', duration: '13s', depth: 1.2 },
  { id: 10, type: 'croissant3d', left: '14%', top: '88%', size: 44, delay: '-8s', duration: '15s', depth: 0.9 },
];

const Cafe3DIcon = ({ type, size, uid }) => {
  if (type === 'bean3d') {
    const gradId = `beanGrad-${uid}`;
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
        <defs>
          <radialGradient id={gradId} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#8D6E63" />
            <stop offset="55%" stopColor="#5D4037" />
            <stop offset="100%" stopColor="#2C1810" />
          </radialGradient>
        </defs>
        <ellipse
          cx="32"
          cy="32"
          rx="18"
          ry="24"
          transform="rotate(-24 32 32)"
          fill={`url(#${gradId})`}
        />
        <path
          d="M23 13c7 11 7 27 18 38"
          stroke="#1E0F0A"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <ellipse
          cx="24"
          cy="22"
          rx="4"
          ry="8"
          transform="rotate(-24 24 22)"
          fill="#BCAAA4"
          opacity="0.35"
        />
      </svg>
    );
  }

  if (type === 'cup3d') {
    const cupGrad = `cupGrad-${uid}`;
    const coffeeGrad = `coffeeGrad-${uid}`;
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
        <defs>
          <linearGradient id={cupGrad} x1="12" y1="22" x2="50" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFDF9" />
            <stop offset="60%" stopColor="#E7DDD3" />
            <stop offset="100%" stopColor="#C7B8A8" />
          </linearGradient>
          <radialGradient id={coffeeGrad} cx="45%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#8D6E63" />
            <stop offset="100%" stopColor="#3E2723" />
          </radialGradient>
        </defs>
        {/* Saucer */}
        <ellipse cx="30" cy="54" rx="22" ry="5.5" fill="#D7CCC8" />
        <ellipse cx="30" cy="53" rx="18" ry="4" fill="#EFEBE9" />
        {/* Handle */}
        <path
          d="M46 30h4.5a5.5 5.5 0 0 1 0 11H46"
          stroke="#C7B8A8"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {/* Cup body */}
        <path
          d="M14 25h32v14c0 8.8-7.2 15-16 15s-16-6.2-16-15V25z"
          fill={`url(#${cupGrad})`}
          stroke="#BCAAA4"
          strokeWidth="1.2"
        />
        {/* Coffee surface */}
        <ellipse cx="30" cy="25" rx="16" ry="4.5" fill={`url(#${coffeeGrad})`} />
        {/* Animated Steam */}
        <path
          className="cafe-steam-line"
          d="M23 18c-2-3.5 2.5-6.5 0-10"
          stroke="#8D6E63"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          className="cafe-steam-line-delayed"
          d="M33 17c-2-3.5 2.5-6.5 0-10"
          stroke="#8D6E63"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (type === 'steam3d') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
        <path
          className="cafe-steam-line"
          d="M22 54c-6-9 7-16 0-25s7-15 1-22"
          stroke="#8D6E63"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          className="cafe-steam-line-delayed"
          d="M38 54c-6-9 7-16 0-25s7-15 1-22"
          stroke="#A1887F"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // croissant3d
  const croissGrad = `croissGrad-${uid}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient id={croissGrad} x1="10" y1="18" x2="54" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="55%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>
      </defs>
      <path
        d="M10 39c4-13 13-19 22-19s18 6 22 19c-4 4-10 4-14 0-5-4-11-4-16 0-4 4-10 4-14 0z"
        fill={`url(#${croissGrad})`}
        stroke="#78350F"
        strokeWidth="1.2"
      />
      <path d="M23 22l-2 15" stroke="#78350F" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
      <path d="M41 22l2 15" stroke="#78350F" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
    </svg>
  );
};

export const CafeAmbientBackground = () => {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let rafId = null;
    const handleMouseMove = (e) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const x = (e.clientX / window.innerWidth - 0.5) * 24;
        const y = (e.clientY / window.innerHeight - 0.5) * 24;
        el.style.setProperty('--mx', `${x.toFixed(1)}px`);
        el.style.setProperty('--my', `${y.toFixed(1)}px`);
      });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="cafe-3d-stage pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Warm ambient glow */}
      <div className="cafe-ambient-orb-1 absolute -top-24 -right-24 h-96 w-96 rounded-full bg-amber-300/35 blur-3xl" />
      <div className="cafe-ambient-orb-2 absolute top-1/2 -left-24 h-80 w-80 rounded-full bg-orange-200/40 blur-3xl" />

      {/* 3D Floating Cafe Elements with Mouse Parallax */}
      {FLOATING_3D_ELEMENTS.map((item) => (
        <div
          key={item.id}
          className="cafe-3d-parallax-wrap absolute"
          style={{
            left: item.left,
            top: item.top,
            transform: `translate3d(calc(var(--mx, 0px) * ${item.depth}), calc(var(--my, 0px) * ${item.depth}), 0)`,
          }}
        >
          <div
            className="cafe-3d-float opacity-30 sm:opacity-35"
            style={{
              animationDelay: item.delay,
              animationDuration: item.duration,
            }}
          >
            <Cafe3DIcon type={item.type} size={item.size} uid={item.id} />
          </div>
        </div>
      ))}
    </div>
  );
};
