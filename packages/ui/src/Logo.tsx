import logoUrl from "../logo.svg";

/** The Doorway, from the one file every app uses: packages/ui/logo.svg. */
export function LogoTile({ size = 34 }: { size?: number }) {
  return <img className="logo-tile" src={logoUrl} width={size} height={size} alt="" />;
}

/** The Doorway, with the name and what it's for beside it. */
export function Logo() {
  return (
    <span className="logo">
      <LogoTile />
      <span className="logo-words">
        <span className="logo-name">arch-desk</span>
        <small>Architecture governance</small>
      </span>
    </span>
  );
}
