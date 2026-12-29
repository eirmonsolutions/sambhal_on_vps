import { Check } from './ui';

export const DESK = 'Sees and responds to every family’s emergencies.';
export const ADMIN = 'Full use of this panel, including every family’s health and money records.';

export const AccessChecks = ({ desk, admin, onDesk, onAdmin, self }: { desk: boolean; admin: boolean; onDesk: (v: boolean) => void; onAdmin: (v: boolean) => void; self?: boolean }) => (
  <>
    <p className="soft wide">Anyone on staff can be assigned to families as their coordinator.</p>
    <Check label="24/7 desk" hint={DESK} checked={desk} onCheck={onDesk} />
    <Check label="Admin" hint={self ? 'You cannot remove your own admin access.' : ADMIN} checked={admin} onCheck={onAdmin} disabled={self} />
  </>
);
