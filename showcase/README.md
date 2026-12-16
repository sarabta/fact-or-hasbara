# Communicating Palestine: an online exhibition

Live at https://yplus.ps/showcase/ once this folder is deployed (`.github/workflows/deploy.yml`, on every push to main).

A 3D exhibition hall the visitor walks around in, standing in for the in-person showcase. It is a quiet stone gallery: limestone walls, a slab floor with a band of patterned tiles, timber beams, arched windows onto terraced hills, and nothing in the room but the work. The visitor moves in first person (drag to look, click or tap the floor to walk, or use the arrow keys), and the arrow at the bottom walks them from one work to the next along a fixed path. The four screens stand in the room, each playing a short loop of its piece; stepping up to one opens it. A short note from Y+ appears at the top when the visitor reaches a screen.

Browsers without 3D support, visitors who ask their device for reduced motion, and `?view=2d` get the flat side-scrolling hall instead, with the same content:

- **Entrance**: the visitor takes a ticket and walks in (swipe, scroll, arrow keys, or the buttons on the floor). Doors close and open onto the hall, and the music starts.
- **The corridor** between rooms has arched windows whose view moves from morning to night as the visitor walks, other visitors strolling and sitting, and a cross-stitch frieze along the wall.
- **Four rooms**, each with a kiosk screen that holds a 20-second playable taste of the piece, built from the piece's own content:
  1. Fact or Hasbara? (`/FactorHasbara/`): judge two real statements.
  2. Silenced Online (`/silenced-online/`): publish a starter post and watch its simulated reach.
  3. Who Gets the Road? (`/road-access/`): start the drive and meet the flying checkpoint at km 14.
  4. One Love, Two IDs (`/TwoIDs/`, repo `sarabta/yplus-website`): choose an ID and travel the 15 km to Nour.
- **Play the full piece** opens the real interactive inside the hall, with a "Back to the hall" bar.
- **Exit**: the ticket with what the visitor did, share, tell your story, follow.
- **The walls of the 3D hall** carry Y+'s own Instagram posts, as if the team had printed them on an office printer and pasted them up. Three portraits from the Friday series and one drawing are blown up in one ink over A3 sheets; the visitor pastes the last strip of each (the name, or the first line of the caption). Other posts hang as colour prints held with tape, with lines from their captions in large type. A printer by the exit lets the visitor print one sentence of their own, which stays in their browser. To change the posts, edit `stories` in `data.js` and put the cover pictures in `assets/ig/` (about 480 px wide); where each one hangs is set by its id in `hall3d.js`.

## Files

- `index.html`: the hall.
- `data.js`: all exhibition text in EN / AR / FR / IT, the room list, links, the opening notice and the credits. Edit content here.
- `tastes.js`: the content of the four tastes. **Generated**, do not edit by hand.
- `build_tastes.py`: rebuilds `tastes.js` from the interactives' own JSON files. Run it after changing those files: `python3 showcase/build_tastes.py path/to/yplus-website`.
- `hall3d.js`: the 3D room, the guides, the attendees and the walking controls. It uses three.js, kept in `vendor/three.min.js` (MIT licence), so nothing is loaded from another site.
- `sound.js`: the ambient music and sound effects. Everything is generated in the browser (a slow piece in maqam Bayati with plucked notes, plus footsteps, the stamp, the door and so on), so there are no audio files. Visitors can switch it off with the speaker button. To use a recorded track instead, set `music` in `data.js`.
- `bar.js`: a "Exhibition / Next room" bar for visitors who open a room in its own tab from the exhibition (`?from=showcase`). Each interactive loads it with `<script src="../showcase/bar.js" defer></script>`. It does nothing for direct visits or inside the hall.
- `assets/og.png`: the image shown when the link is shared.

## How it fits with the rooms

- Each room already saves its completion in the browser under `cp_toolkit_witnessed`. The hall reads that key to stamp the ticket. Tastes the visitor tried are kept under `cp_showcase_visit`. Nothing is sent anywhere.
- The language chosen here is passed to each room with `?lang=`.
- Analytics use the same GA4 property as the rooms, with the `showcase_` prefix: `view`, `enter_hall`, `bay_view`, `taste_done`, `full_open`, `full_complete`, `language_selected`, `share`, plus `bar_back`, `bar_next`, `room_complete`, `done_next` from the bar.

## URL parameters

`?lang=en|ar|fr|it`, `?view=2d` (the flat hall), `?mode=kiosk` (shared screen: hides outside links, opens the rooms in their kiosk mode, and starts over for the next visitor after two idle minutes).

## Things to fill in `data.js`

- `credits`: funder logos, credit line and disclaimer, shown at the exit. Hidden while empty. Put logo files in `assets/`.
- `opening`: date and registration link for a live opening, then the recording link afterwards. Hidden while empty.
