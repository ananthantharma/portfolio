import {CONTACT_DEPARTMENTS, CONTACT_POSITIONS, type IContactBase} from '@/lib/contact-constants';

/** A saved contact, as the server sends it. */
export type Contact = Omit<IContactBase, 'createdAt' | 'updatedAt'> & {createdAt?: string; updatedAt?: string};

/** What the form holds. Empty means "not set". */
export interface ContactDraft {
  company: string;
  department: string;
  email: string;
  /** The company's website (for its logo) or a saved picture of the logo */
  image: string;
  name: string;
  notes: string;
  phone: string;
  /** Headshot as a JPEG data URL; null removes it */
  photo: string | null;
  position: string;
  type: 'External' | 'Internal';
}
export const draftOf = (c: Partial<Contact> = {}): ContactDraft => ({
  company: c.company || '',
  department: c.department || '',
  email: c.email || '',
  image: c.image || '',
  name: c.name || '',
  notes: c.notes || '',
  phone: c.phone || '',
  photo: c.photo || null,
  position: c.position || '',
  type: c.type || 'External',
});

export const companyKey = (name?: string) => (name || '').trim().toLowerCase();
export const isAddress = (value: string) => /^(https?:|data:image\/)/.test(value);

export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map(word => word.charAt(0))
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';

const HUES = [148, 200, 262, 28, 330, 96, 178, 48];
/** A soft colour that stays with a name, so people are easy to tell apart in a long list. */
export function hueOf(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return HUES[Math.abs(hash) % HUES.length];
}

/** Square-crop any picture to a small JPEG headshot (keeps contacts light to load). */
export function toHeadshot(file: Blob, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx || !side) return reject(new Error('That picture can’t be read.'));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      // Centred, leaning towards the top, where faces usually are
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) * 0.2, side, side, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file isn’t a picture that can be read.'));
    };
    img.src = url;
  });
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const oneOf = (value: unknown, list: string[]) => list.find(each => each.toLowerCase() === text(value).toLowerCase()) || '';

/** What the AI is asked to find in a signature, a message or a screenshot. */
export const contactPrompt = (from: string, hasPicture: boolean) =>
  `Extract contact information from ${hasPicture ? (from ? 'the attached picture and the following text' : 'the attached picture') : 'the following text'} and return ONLY a JSON object with these fields (use empty string if not found): name, company, phone, email, notes, position (MUST be one of: ${CONTACT_POSITIONS.join(', ')}), department (MUST be one of: ${CONTACT_DEPARTMENTS.join(', ')}), type ("Internal" or "External"). Pick the closest matching position and department from those lists. Do NOT wrap in markdown code blocks. Return ONLY the raw JSON object, nothing else.${from ? `\n\nText:\n${from}` : ''}`;

/** Only what a contact can hold, whatever else the answer says. */
export function readFound(found: Record<string, unknown>): Partial<Contact> {
  return {
    company: text(found.company),
    department: oneOf(found.department, CONTACT_DEPARTMENTS),
    email: text(found.email),
    name: text(found.name),
    notes: text(found.notes),
    phone: text(found.phone),
    position: oneOf(found.position, CONTACT_POSITIONS),
    ...(text(found.type) ? {type: oneOf(found.type, ['Internal', 'External']) === 'Internal' ? 'Internal' : 'External'} : {}),
  };
}
