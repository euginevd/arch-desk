/** The company's logo, or its first letter. Its name is always written out beside it. */
export function WorkspaceTile({ name, logo }: { name: string; logo: string | null }) {
  return (
    <span className="workspace-tile" aria-hidden="true">
      {logo ? <img src={logo} alt="" /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}
