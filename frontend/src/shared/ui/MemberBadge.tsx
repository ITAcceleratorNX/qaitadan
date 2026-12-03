function initials(name: string) {
  const [first, second] = name.trim().split(/\s+/).filter(Boolean);
  if (!first) return '?';
  if (!second) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
}

function toneFromName(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 5;
  }
  return `tone-${hash}`;
}

/** Кружок с инициалами; цвет постоянен для одного имени. */
export function MemberAvatar({ fullName }: { fullName: string }) {
  return (
    <span
      className={`member-avatar ${toneFromName(fullName)}`}
      aria-hidden="true"
    >
      {initials(fullName)}
    </span>
  );
}

export function employeeRoleLabel(person: {
  position?: string | null;
  category?: string | null;
}): string {
  if (person.position?.trim()) return person.position.trim();
  if (person.category === 'STAFF') return 'Штатный';
  if (person.category === 'FREELANCER') return 'Фрилансер';
  return '';
}

export function MemberBadge({
  fullName,
  subtitle,
  role,
}: {
  fullName: string;
  subtitle?: string | null;
  role?: string | null;
}) {
  const roleText = role?.trim() || subtitle?.trim() || '';
  const title = roleText ? `${fullName} · ${roleText}` : fullName;

  return (
    <div className="member-badge" title={title}>
      <MemberAvatar fullName={fullName} />
      <span className="member-meta">
        <strong>{fullName}</strong>
      </span>
      {roleText && <span className="member-role-chip">{roleText}</span>}
    </div>
  );
}

export function MemberStack({
  members,
}: {
  members: {
    id: string;
    fullName: string;
    role?: string | null;
    position?: string | null;
    category?: string | null;
  }[];
}) {
  const [primary] = members;
  if (!primary) return <span className="member-empty">Не назначен</span>;

  const role =
    primary.role?.trim() ||
    employeeRoleLabel({
      position: primary.position,
      category: primary.category,
    });

  return (
    <div className="member-stack">
      {members.map((m) => {
        const memberRole =
          m.role?.trim() ||
          employeeRoleLabel({ position: m.position, category: m.category });
        return (
          <span
            key={m.id}
            className={`member-avatar ${toneFromName(m.fullName)}`}
            title={memberRole ? `${m.fullName} · ${memberRole}` : m.fullName}
          >
            {initials(m.fullName)}
          </span>
        );
      })}
      <span className="member-stack-text">
        <span className="member-stack-name">{primary.fullName}</span>
        {role && <span className="member-role-chip">{role}</span>}
      </span>
    </div>
  );
}
