# Alibe mascot

Every pose of the Alibe bag, exported from the app's own drawing
(`src/components/Mascot.tsx`), so these match the app exactly. The original
hand-drawn sources for the first four poses are in `../mascot-*.svg`.

## Files

`svg/` (any size) and `png/512/`, `png/1024/` (transparent background), named

    mascot-<pose>-<colour>[-crown|-party].svg / .png
    mascot-<pose>-tile[-crown|-party].svg / .png

- **Poses:** wave, search, phone, bag, delivery, celebrate, sleep, oops,
  love, camera, safe, paid
- **Colours:** `orange` (#FF6A00, on light backgrounds), `white` (on orange,
  dark or photo backgrounds), `dark` (#1A1A1A, for print and one-colour use)
- **crown:** the Premium look (gold crown, #F2C46B)
- **party:** the New Year look (party hat, and a sparkler when waving)
- **tile:** white mascot on a rounded orange square (social posts, stickers)

## Where each pose is used

| Pose | Moment |
| --- | --- |
| wave | Hello: sign-in, empty chats, Home |
| search | A search that found nothing |
| phone | Chatting, staying in touch |
| bag | Shopping, saved and listed things |
| delivery | An order on its way (on a dhoni) |
| celebrate | A first post, a finished sale |
| sleep | A seller away, very late at night |
| oops | Something went wrong |
| love | Saved things (new, not used in the app yet) |
| camera | Taking photos to sell (new) |
| safe | Alibe Pay, staying safe (new) |
| paid | Money in after a sale (new) |

To export again after changing the drawing, render each pose at size 276
(the drawing's own units) and merge its layers into one SVG with the
viewBox `-22 22 276 282`.
