import avatarData from '../../../../data/table/avatars.json';

export interface AvatarLook {
  skin: string;
  hairColour: string;
  hair: 'short' | 'long' | 'bun' | 'curly' | 'side' | 'buzz';
  extra: 'none' | 'glasses' | 'cap' | 'earrings';
  shirt: string;
}

const LOOKS = avatarData.avatars as Record<string, AvatarLook>;
const FALLBACK: AvatarLook = {
  skin: '#e9b98f',
  hairColour: '#3b2a20',
  hair: 'short',
  extra: 'none',
  shirt: '#64748b',
};

/** The look for a bot name, from `data/table/avatars.json` (a plain default for unknown names). */
export function lookFor(name: string | undefined): AvatarLook {
  return (name && LOOKS[name]) || FALLBACK;
}

/** Whether this name has a portrait of its own (the bots do; people in private rooms do not). */
export function hasLook(name: string | undefined): boolean {
  return name !== undefined && Object.hasOwn(LOOKS, name);
}
