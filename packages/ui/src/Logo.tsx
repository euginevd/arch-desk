import logoUrl from "../logo.svg";

/** The Doorway, from the one file every app uses: packages/ui/logo.svg. */
export function LogoTile({ size = 34 }: { size?: number }) {
  return <img className="logo-tile" src={logoUrl} width={size} height={size} alt="" />;
}

/** The company this install belongs to. */
export interface Brand {
  name: string;
  /** Where its logo is, or null when it has none. */
  logo: string | null;
}

/** The company's logo. With none, its first letter. With no company yet, the Doorway. */
export function BrandMark({ brand }: { brand?: Brand | undefined }) {
  if (!brand) return <LogoTile />;
  return brand.logo ? (
    <img className="brand-logo" src={brand.logo} alt="" />
  ) : (
    <span className="brand-letter" aria-hidden="true">
      {brand.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

interface LogoProps {
  line?: string;
  brand?: Brand | undefined;
}

/** Whose it is, with the name beside the logo, and under that what it's for or which part this is. */
export function Logo({ line = "Architecture governance", brand }: LogoProps) {
  return (
    <span className="logo">
      <BrandMark brand={brand} />
      <span className="logo-words">
        <span className="logo-name">{brand?.name ?? "arch-desk"}</span>
        <small>{line}</small>
      </span>
    </span>
  );
}
