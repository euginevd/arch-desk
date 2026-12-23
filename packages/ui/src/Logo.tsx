import logoUrl from "../logo.svg";

/** The Doorway, from the one file every app uses: packages/ui/logo.svg. */
export function LogoTile({ size = 34 }: { size?: number }) {
  return <img className="logo-tile" src={logoUrl} width={size} height={size} alt="" />;
}

/** The Doorway and the name beside it. */
export function Logo() {
  return (
    <span className="logo">
      <LogoTile />
      <span className="logo-name">arch-desk</span>
    </span>
  );
}
