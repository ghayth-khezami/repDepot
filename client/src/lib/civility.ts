/**
 * Respectful way to address a déposant, from the Femme / Homme illustration chosen on his/her file:
 * F → « Madame Ben Ali », M → « Monsieur Ben Ali », not set → « Leila Ben Ali ».
 */
export type GenderCode = 'F' | 'M' | null | undefined;

export function civility(gender: GenderCode): 'Madame' | 'Monsieur' | null {
  return gender === 'F' ? 'Madame' : gender === 'M' ? 'Monsieur' : null;
}

export function salutation(d: { gender?: GenderCode; firstName: string; lastName: string }) {
  const c = civility(d.gender);
  return c ? `${c} ${d.lastName}`.trim() : `${d.firstName} ${d.lastName}`.trim();
}

/** Opening of a WhatsApp / SMS message: « Bonjour Madame Ben Ali, ». */
export function greeting(d: { gender?: GenderCode; firstName: string; lastName: string }) {
  return `Bonjour ${salutation(d)},`;
}
