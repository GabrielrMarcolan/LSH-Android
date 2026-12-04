// User-facing texts for every failure the phone can show. Exact wording is part of the contract.
export const messages = {
  unreachable: "Can't reach the GM's PC. Is Tailscale on here, and is the GM's PC on?",
  pinMismatch: "This game's security key changed. Ask the GM for a new phone invite.",
  badLogin: 'Wrong username or password.',
  rateLimited: 'Too many tries. Wait 5 minutes.',
  gameOffline: "The GM's PC is on, but the game isn't answering yet. Try again in a minute.",
  systemUnsupported: "This game's system isn't on the phone yet: only Motus Ultimatum games work on the phone for now.",
  refused: "This game can't be opened from this LSH build.",
  appTooOld: 'Update LSH on this phone (MAIS > CHECK FOR UPDATES).',
  serviceTooOld: 'The GM must update LSH on their PC.',
  damaged: 'This phone invite is damaged or incomplete. Ask the GM to send it again.',
  pcCode: "That's an invite code for the PC app. Ask the GM for a PHONE invite (CHOOSE DATABASE > PHONES...).",
  unknownGame: "The GM's PC doesn't have this game for phones any more. Ask the GM for a new phone invite.",
  unauthorized: 'Your session ended. Sign in again.',
  forbiddenNetwork: "The GM's PC doesn't accept connections from this network.",
  badRequest: 'The GM\'s PC did not understand the request. Update LSH on both devices.',
  unknown: 'Something went wrong talking to the GM\'s PC.',
} as const;
