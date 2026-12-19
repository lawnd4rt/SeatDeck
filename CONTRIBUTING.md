# Contributing to SeatDeck

Thanks for helping. SeatDeck is source-available under the PolyForm Strict License, so it works a little
differently from an open-source project:

- **Bug reports and ideas** are the most helpful contributions. Use the issue forms; they ask for the details
  needed to reproduce a problem (SeatDeck version, Stream Deck version, game channel and build).
- **Questions** go in [Discussions](https://github.com/LawnD4rt/seatdeck/discussions).
- **Code changes** come from collaborators only (pull requests from everyone else are switched off). If you'd like
  to contribute code or a theme, open an issue or discussion first and LawnD4rt can add you as a collaborator.

## Contribution terms

By submitting a contribution (code, themes, documentation, images or anything else) to this repository, you agree
that:

1. it is your own original work, or you have the right to submit it;
2. you grant LawnD4rt a perpetual, worldwide, irrevocable, royalty-free licence to use, change, publish and
   relicense your contribution, as part of SeatDeck or otherwise, under any licence LawnD4rt chooses;
3. you won't receive payment for it; and
4. it contains no Cloud Imperium Games artwork, logos or other assets, and nothing extracted from the game.

## Ground rules for changes

SeatDeck follows the Star Citizen Developer Terms. Changes must keep it that way:

- Use only the documented telemetry interface. Never open, read or query the game process or its memory, and never
  read or modify game files beyond the user's own settings file for the telemetry passphrase.
- Game actions only through `TriggerGameAction`, only when the player presses a key or taps a button. No keystroke
  macros, and a display update must never trigger an action.
- Telemetry stays on the player's PC. No uploads, analytics or telemetry sharing.
- Keep every feature free. No ads, paywalls or donor perks.
- Original art only. Fonts must be bundled locally under the SIL Open Font License.
