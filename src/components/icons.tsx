/** Hairline SF-ish glyphs. All 1.6px strokes, currentColor, no fills. */

type P = { size?: number };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export const Pencil = ({ size = 11 }: P) => (
  <svg {...base(size)} strokeWidth={2}>
    <path d="M4 20h4L20 8l-4-4L4 16v4Z" />
  </svg>
);

export const Chevron = ({ size = 18 }: P) => (
  <svg {...base(size)} className="chevron">
    <path d="m9 5 7 7-7 7" />
  </svg>
);

export const Caret = ({ size = 16, open }: P & { open?: boolean }) => (
  <svg {...base(size)} className={`caret${open ? ' open' : ''}`}>
    <path d="m9 5 7 7-7 7" />
  </svg>
);

export const Close = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const Plus = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const Home = ({ size = 22 }: P) => (
  <svg {...base(size)}>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1v-8.5Z" />
  </svg>
);

export const List = ({ size = 22 }: P) => (
  <svg {...base(size)}>
    <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
  </svg>
);

export const Doc = ({ size = 22 }: P) => (
  <svg {...base(size)}>
    <path d="M7 3h7l4 4v14H7z" />
    <path d="M14 3v4h4" />
  </svg>
);

export const Receipt = ({ size = 22 }: P) => (
  <svg {...base(size)}>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
    <path d="M9 8h6M9 12h6" />
  </svg>
);

export const Wave = ({ size = 22 }: P) => (
  <svg {...base(size)}>
    <path d="M3 15c2.5 0 2.5-6 5-6s2.5 6 5 6 2.5-6 5-6 2.5 6 3 6" />
  </svg>
);

export const Gear = ({ size = 22 }: P) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8-1.4 1.4m-10 10L5.6 18.4" />
  </svg>
);

export const Check = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </svg>
);

export const Info = ({ size = 14 }: P) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </svg>
);

export const Trash = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
  </svg>
);
