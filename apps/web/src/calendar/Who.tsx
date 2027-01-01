import type { Member } from '@hub/shared';
import { Users } from 'lucide-react';
import { Mark } from '../components/Mark';

/** A person's mark, or the group mark for events that are for everyone. */
export function Who({ member }: { member: Member | undefined }) {
  if (member) return <Mark member={member} />;
  return (
    <span className="mark everyone" aria-hidden="true">
      <Users />
    </span>
  );
}
