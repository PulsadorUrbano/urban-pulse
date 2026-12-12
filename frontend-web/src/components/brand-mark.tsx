interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
}

const CONTAINER_SIZES: Record<NonNullable<BrandMarkProps['size']>, string> = {
  sm: 'h-8 w-8 rounded-md',
  md: 'h-9 w-9 rounded-md',
  lg: 'h-11 w-11 rounded-lg',
};

const ICON_SIZES: Record<NonNullable<BrandMarkProps['size']>, string> = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
};

// Isotipo municipal de Pulsador Urbano: marcador urbano, núcleo y línea de horizonte.
export function BrandMark({ size = 'md' }: BrandMarkProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-zinc-900 text-white ring-1 ring-inset ring-white/10 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-black/10 ${CONTAINER_SIZES[size]}`}
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={ICON_SIZES[size]}>
        <path
          d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.6 6.5 10.5 6.5 10.5s6.5-5.9 6.5-10.5A6.5 6.5 0 0 0 12 2.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="9" r="2.25" fill="currentColor" />
        <path d="M6.5 21.5h11" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    </span>
  );
}
