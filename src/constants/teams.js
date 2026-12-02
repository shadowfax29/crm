export const TEAMS = [
  { key: 'Root', label: 'Leadership' },
  { key: 'SD', label: 'Sales Development' },
  { key: 'AM', label: 'Account Management' },
  { key: 'POC', label: 'POC' },
  { key: 'Outreach', label: 'Outreach' },
  { key: 'Calling', label: 'Calling' },
]

export const TEAM_LABELS = Object.fromEntries(TEAMS.map((t) => [t.key, t.label]))

/** BD can see every Lead / Contact / Meeting. SD and AM see created + assigned only. */
export const TEAM_WIDE_MODULES = {
  BD: ['Lead', 'Contact', 'Meeting'],
}

export const assignableTeamsFor = (user) => {
  if (!user) return []
  if (user.isRoot) return ['SD', 'AM']
  if (user.team === 'BD') return ['SD', 'AM']
  if (user.team === 'SD') return ['AM']
  if (user.team === 'AM') return ['AM']
  return []
}
