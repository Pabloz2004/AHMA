// Dashboard: the main menu after login.
import { Link } from 'react-router-dom';
import { useSession } from '../components/session';
import { MSG } from '../messages';

export function DashboardScreen() {
  const { session } = useSession();
  const tiles = [
    { to: '/appliances/new', title: MSG.dashboard.addAppliance, hint: MSG.dashboard.addApplianceHint },
    { to: '/diagnose', title: MSG.dashboard.diagnose, hint: MSG.dashboard.diagnoseHint },
    { to: '/schedule', title: MSG.dashboard.schedule, hint: MSG.dashboard.scheduleHint },
  ];
  return (
    <section aria-labelledby="dashboard-title">
      <h1 id="dashboard-title">{MSG.dashboard.title}</h1>
      <p className="lead">
        {MSG.dashboard.welcome}, {session?.homeowner.fullName}. {MSG.dashboard.intro}
      </p>
      <ul className="tiles">
        {tiles.map((tile) => (
          <li key={tile.to}>
            <Link to={tile.to} className="tile">
              <span className="tile-title">{tile.title}</span>
              <span className="tile-hint">{tile.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
