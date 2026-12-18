export const OTHER_RELATIONSHIP = "__other__";
export const UNSPECIFIED_RELATIONSHIP = "Other household member";
export const RELATIONSHIP_MAX_LENGTH = 80;
export const RELATIONSHIP_REQUIRED_MESSAGE = "Specify the relationship.";
const namedRelationships = [
  "Spouse / Partner",
  "Child",
  "Parent",
  "Sibling",
  "Grandchild",
  "Grandparent",
  "Relative",
  "Boarder / Tenant",
];

export const HOUSEHOLD_RELATIONSHIP_OPTIONS = [
  ...namedRelationships.map((relationship) => ({ value: relationship, label: relationship })),
  { value: OTHER_RELATIONSHIP, label: "Others" },
];

export function householdRelationshipDraft(saved) {
  const relationship = saved?.trim() || UNSPECIFIED_RELATIONSHIP;
  if (namedRelationships.includes(relationship) || [UNSPECIFIED_RELATIONSHIP, "Household head"].includes(relationship)) {
    return { relationshipChoice: relationship, relationshipDetail: "" };
  }
  return { relationshipChoice: OTHER_RELATIONSHIP, relationshipDetail: relationship };
}

export function householdRelationshipLabel(choice, detail) {
  return (choice === OTHER_RELATIONSHIP ? detail : choice)?.trim() || "";
}
