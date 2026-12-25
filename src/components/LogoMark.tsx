/**
 * Mingloo logo mark. Renders the brand image (white rounded tile with the
 * purple "m" and pink heart) so it stays legible on dark app surfaces and
 * matches the favicon / app icon.
 */
export default function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <img
      src="/logo.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
}
