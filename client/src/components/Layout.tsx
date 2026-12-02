// The page frame: header with the application name, the navigation bar (with Log Out and the
// account menu), the mobile menu, and the footer credit.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { MSG } from '../messages';
import { useSession } from './session';

const PUBLIC_PATHS = ['/login', '/register', '/password-recovery'];

export function Layout({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const signedIn = session !== null && !PUBLIC_PATHS.includes(location.pathname);
  const from = location.pathname + location.search;

  useEffect(() => setMenuOpen(false), [location.key]);

  const links = (
    <>
      <NavLink to="/dashboard">{MSG.nav.dashboard}</NavLink>
      <NavLink to="/appliances/new">{MSG.nav.addAppliance}</NavLink>
      <NavLink to="/diagnose">{MSG.nav.diagnose}</NavLink>
      <NavLink to="/schedule" end={false}>{MSG.nav.schedule}</NavLink>
    </>
  );

  return (
    <div className="page">
      <a className="skip-link" href="#main">{MSG.nav.skipToContent}</a>
      <header className="app-header">
        <div className="header-inner">
          <Link to={signedIn ? '/dashboard' : '/login'} className="brand">
            <svg aria-hidden="true" viewBox="0 0 32 32" width="28" height="28"><rect width="32" height="32" rx="6" fill="#ffffff" /><path d="M6 16 16 7l10 9v9H19v-6h-6v6H6z" fill="#1e3a8a" /></svg>
            <span className="brand-name">{MSG.app.name}</span>
          </Link>
          {signedIn && (
            <>
              <nav className="main-nav" aria-label="Main">
                {links}
                <Link to="/account" state={{ from }} className="nav-account" aria-label={`${MSG.logout.accountMenu}: ${session.homeowner.fullName}`}>
                  {MSG.logout.accountMenu}
                </Link>
                <Link to="/logout" state={{ from }} className="nav-logout">{MSG.nav.logOut}</Link>
              </nav>
              <button
                type="button"
                className="menu-toggle"
                aria-expanded={menuOpen}
                aria-controls="mobile-menu"
                onClick={() => setMenuOpen((open) => !open)}
              >
                {menuOpen ? MSG.nav.closeMenu : MSG.dashboard.menu}
              </button>
            </>
          )}
        </div>
        {signedIn && menuOpen && (
          <nav id="mobile-menu" className="mobile-menu" aria-label="Mobile">
            {links}
            <Link to="/account" state={{ from }}>{MSG.logout.accountMenu}</Link>
            <Link to="/logout" state={{ from }} className="nav-logout">{MSG.nav.logOut}</Link>
          </nav>
        )}
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="app-footer">{MSG.footer.credit}</footer>
    </div>
  );
}
