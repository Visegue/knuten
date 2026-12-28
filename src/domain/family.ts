export type FamilyMember = {
  id: string;
  name: string;
  /** Thread colour. Must be readable as text on the app background. */
  color: string;
};

/** Hermes lacks Intl.ListFormat. */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} och ${names.at(-1)}`;
}

export function describeMembers(
  memberIds: readonly string[],
  family: readonly FamilyMember[],
): string {
  const names = family
    .filter((member) => memberIds.includes(member.id))
    .map((member) => member.name);
  if (family.length > 1 && names.length === family.length) return "Alla";
  return joinNames(names);
}
