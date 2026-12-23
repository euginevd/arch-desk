import { ArrowUp } from "lucide-react";
import { LogoTile } from "./Logo";

const SITE = "https://arcvault.com.au";
const LINKEDIN =
  "M4.98 3.5A2.5 2.5 0 1 1 0 3.5a2.5 2.5 0 0 1 4.98 0ZM.25 8.25h4.5V24h-4.5V8.25ZM8.5 8.25h4.31v2.15h.06c.6-1.14 2.07-2.34 4.26-2.34 4.56 0 5.4 3 5.4 6.9V24h-4.5v-6.93c0-1.65-.03-3.78-2.3-3.78-2.3 0-2.66 1.8-2.66 3.66V24H8.5V8.25Z";
const GITHUB =
  "M12 .5C5.37.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5.99.11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.17 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.25 2.87.12 3.17.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.62-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.83.58A12.01 12.01 0 0 0 24 12.5C24 5.87 18.63.5 12 .5Z";

function Round({ href, name, path }: { href: string; name: string; path: string }) {
  return (
    <a className="foot-round" href={href} aria-label={name}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={path} />
      </svg>
    </a>
  );
}

/** One dark row, as on arcvault.com.au: who makes arch-desk, and where to find them. */
export function Footer({
  top = true,
}: {
  /** The way back up, on a page that scrolls. */ top?: boolean;
}) {
  return (
    <footer className="foot">
      <div className="foot-in">
        <span className="foot-id">
          <span className="foot-brand">
            <LogoTile size={26} />
            <b>arch-desk</b>
          </span>
          <span className="foot-co">
            © {new Date().getFullYear()} ArcVault AI Pty Ltd · <span>ABN 11 696 486 987</span> ·
            Australia
          </span>
        </span>
        <nav className="foot-nav" aria-label="Footer">
          <a href={`${SITE}/privacy/`}>Privacy</a>
          <a href={`${SITE}/terms/`}>Terms</a>
          <Round href="https://www.linkedin.com/in/euginevd" name="LinkedIn" path={LINKEDIN} />
          <Round href="https://github.com/euginevd" name="GitHub" path={GITHUB} />
          {top && (
            <button
              type="button"
              onClick={() => {
                window.scrollTo({ top: 0 });
              }}
            >
              Top
              <ArrowUp size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
        </nav>
      </div>
    </footer>
  );
}
