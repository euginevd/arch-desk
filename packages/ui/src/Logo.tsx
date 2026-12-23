import logoUrl from "../logo.svg";

/** The Doorway, from the one file every app uses: packages/ui/logo.svg. */
export function LogoTile({ size = 34 }: { size?: number }) {
  return <img className="logo-tile" src={logoUrl} width={size} height={size} alt="" />;
}

/** The Doorway, with the name beside it, and under that what it's for or which part of it this is. */
export function Logo({ line = "Architecture governance" }: { line?: string }) {
  return (
    <span className="logo">
      <LogoTile />
      <span className="logo-words">
        <span className="logo-name">arch-desk</span>
        <small>{line}</small>
      </span>
    </span>
  );
}
