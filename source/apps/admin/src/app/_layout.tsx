import { DataProvider, SessionProvider, SignIn, useGet, useSession } from '@sambhal/app-core';
import { Slot, usePathname } from 'expo-router';
import '../admin.css';
import type { Overview } from '../data';
import { A } from '../ui';

const logo = require('../../assets/logo.png');

export default function Root() {
  return <SessionProvider app="admin"><DataProvider><Gate /></DataProvider></SessionProvider>;
}

function Gate() {
  const { ready, profile, signOut } = useSession();
  if (!ready) return null;
  if (!profile) {
    return <div className="gate"><div><SignIn logo={logo} heading="Sambhal admin" defaultCode="+91" intro="Sign in with your office mobile number." helpline={false} /></div></div>;
  }
  if (!profile.user.is_admin) {
    return (
      <div className="adm"><div className="page">
        <h1>This panel is for Sambhal admins</h1>
        <p>You are signed in as {profile.user.full_name}. Ask an admin to give your account access, then sign in again.</p>
        <div><button className="btn" onClick={() => { void signOut(); }}>Sign out</button></div>
      </div></div>
    );
  }
  return <Shell name={profile.user.full_name} signOut={() => { void signOut(); }} />;
}

const NAV: [string, string][] = [['/', 'Overview'], ['/families', 'Families'], ['/staff', 'Staff'], ['/requests', 'Requests'], ['/emergencies', 'Emergencies'], ['/activity', 'Activity log']];

function Shell({ name, signOut }: { name: string; signOut: () => void }) {
  const path = usePathname();
  const live = useGet<Overview>('/admin/overview', { every: 15_000 }).data?.counts.live_incidents ?? 0;
  return (
    <div className="adm">
      <div className="side">
        <img src={typeof logo === 'string' ? logo : logo.uri ?? logo.default} alt="Sambhal" />
        <nav aria-label="Main">
          {NAV.map(([to, label]) => (
            <A key={to} to={to} current={to === '/' ? path === '/' : path.startsWith(to)}>
              {label}{to === '/emergencies' && live ? <span className="count" aria-label={`${live} live`}>{live}</span> : null}
            </A>
          ))}
        </nav>
        <div className="who"><span className="small">{name}</span><button className="link small" onClick={signOut}>Sign out</button></div>
      </div>
      <main className="main"><Slot /></main>
    </div>
  );
}
