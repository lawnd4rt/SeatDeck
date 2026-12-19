/**
 * SeatDeck's FleetYards.net app registration (Sign in with FleetYards, read-only access to the user's own profile, hangar and fleets).
 * A public client: the ID is not a secret. SeatDeck never uses or stores a client secret.
 */
export const FLEETYARDS_CLIENT_ID = "mbIHpnPKBfJ6INIbFR3s2bo6pm6HZMUAT9fQkQr7afg";
export const FLEETYARDS_SCOPES = ["public", "profile:read", "hangar:read", "fleet:read"];
