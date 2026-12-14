# Communicating Palestine: an online exhibition

Live at https://yplus.ps/showcase/ once this folder is deployed (`.github/workflows/deploy.yml`, on every push to main).

One page that presents the four interactives as four rooms, in visiting order:

1. Fact or Hasbara? (`/FactorHasbara/`)
2. Silenced Online (`/silenced-online/`)
3. Who Gets the Road? (`/road-access/`)
4. One Love, Two IDs (`/TwoIDs/`, repo `sarabta/yplus-website`)

## Files

- `index.html`: the exhibition page.
- `data.js`: all text in EN / AR / FR / IT, the room list, links, the opening banner and the credits. Edit content here.
- `bar.js`: the "Exhibition / Next room" bar. Each interactive loads it with `<script src="../showcase/bar.js" defer></script>`. It only appears for visitors who arrive with `?from=showcase`, so direct links to a room are unchanged.
- `assets/og.png`: the image shown when the link is shared.

## How it fits with the rooms

- Each room already saves its completion in the browser under `cp_toolkit_witnessed`. The exhibition reads that key to show the stamps in "Your visit". Nothing is sent anywhere.
- The language chosen here is passed to each room with `?lang=`.
- Analytics use the same GA4 property as the rooms, with the `showcase_` prefix: `view`, `room_enter`, `language_selected`, `share`, `complete`, `bar_back`, `bar_next`, `room_complete`, `done_next`.

## URL parameters

`?lang=en|ar|fr|it`, `?mode=kiosk` (shared screen: hides outside links and the visit stamps, and opens the rooms in their kiosk mode).

## Things to fill in `data.js`

- `credits`: funder logos, credit line and disclaimer. The block is hidden while it is empty. Put logo files in `assets/`.
- `opening`: date and registration link for a live opening, then the recording link afterwards. Hidden while empty.
