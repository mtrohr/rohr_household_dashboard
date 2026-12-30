import type { Member } from '@hub/shared';

/** A person's color always travels with their initial or photo. */
export function Mark({ member, large = false }: { member: Member; large?: boolean }) {
  const className = large ? 'mark mark-large' : 'mark';
  if (member.hasPhoto) return <img className={className} src={`/api/members/${member.id}/photo`} alt="" />;
  return (
    <span className={className} style={{ background: member.color }} aria-hidden="true">
      {member.initial}
    </span>
  );
}
