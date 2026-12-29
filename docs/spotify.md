# Spotify

What the documentation and our own tests have taught us, checked in December 2026. Look things up again in the linked pages when a change depends on them.

## Handling answers

The [terms](https://developer.spotify.com/terms) let AI tools read Spotify's documentation but no other Spotify content. Work with invented data only: never ask for or read real answers, or screenshots that show tracks, playlists or accounts.

## Login

- Authorization Code with [PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow), without a client secret. The redirect address `knuten://spotify` works in Expo Go on the iPad.
- An access token lasts one hour. Keep it in memory only.
- A login [ends six months after the person logged in](https://developer.spotify.com/blog/2026-06-18-refresh-token-expiration), even if it has been renewed. Knuten counts 180 days.
- Renewing may return a new refresh token, which replaces the old one. Share one renewal between callers, since two at once could make Spotify reject one of them.
- An account can be disconnected or replaced while a request is under way. Check that the answer still belongs to the current account before showing or saving it.

## Errors

| Answer                      | Meaning                                                                                                                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400 invalid_client`        | Spotify does not recognise the app ID                                                                                                                                                              |
| `400 invalid_grant`         | The login has ended, or a one-time code was refused                                                                                                                                                |
| `403` from `/me`            | The account is missing from the app's [user list](https://developer.spotify.com/documentation/web-api/concepts/user-management). Logging in still works then                                       |
| `403` from a player command | The command was refused. `reason` can be `PREMIUM_REQUIRED` or `DEVICE_NOT_CONTROLLABLE`. Pressing play twice gave `UNKNOWN` once, perhaps because music was already playing. Read the state again |
| `404` from a player command | No playback device is active, usually with the reason `NO_ACTIVE_DEVICE`                                                                                                                           |
| `429`                       | [Too many requests](https://developer.spotify.com/documentation/web-api/concepts/rate-limits). Wait for `Retry-After`                                                                              |
| `429` with `QUOTA_EXCEEDED` | The quota is used up. Ask nothing more until `Retry-After` has passed, which can take much longer                                                                                                  |

Spotify does not publish how many requests are allowed. Knuten asks what is playing every 10 seconds while music plays, when a track ends, and every 30 seconds otherwise. It only asks while the player is mini or large, so nothing is fetched when it is hidden, another page is open or the app is in the background. A `Retry-After` holds for everything Knuten asks with the same app ID, whatever is shown or pressed. It is forgotten when the app is closed.

## Accounts and devices

- The owner of the app ID needs Premium and can add five other accounts by hand, so Knuten connects at most six. An account is recognised by the `id` in `/me`, and logging in to it again replaces the old login.
- Every request belongs to one account. Changing the active one only changes which requests are made, so its music goes on.
- The preferred playback device belongs to the panel. All accounts share it, and it is deleted with the account it was chosen for. Controlling playback also requires Premium.
- [The device list](https://developer.spotify.com/documentation/web-api/reference/get-a-users-available-devices) can miss devices that the Spotify app shows. Devices with `is_restricted` cannot be controlled, and device IDs can change. A phone or tablet is only listed while Spotify is awake on it, so Knuten fetches the list again every 30 seconds while it is shown.
- The home soundbar (`Speaker`) and a computer (`Computer`) can be controlled from the iPad. The [test report](https://github.com/Visegue/knuten/issues/3#issuecomment-8130123456) lists what was tested, and #12 what remains.

## The access code

- [The policy](https://developer.spotify.com/policy) says that people known to be children must be blocked. Knuten asks the family once an account is connected, and shows a question instead of the player until somebody has answered. It cannot check the answer, and Spotify has not approved the solution, so never claim that it has.
- The code is saved with the accounts in the Keychain and is removed with the last one. Views only learn whether there is a code, never what it is.
- A locked player asks Spotify nothing. `playerSize` from `useSpotify()` is then hidden, whatever was chosen. The settings show no account names while there is a code, and ask for it at every visit, but only once for all of their pages. Wrap a new page about the accounts in `SpotifyPage`, which does that.
- The player locks when nobody has touched it for ten minutes, also counted in the background, and when the app restarts.
- From the third wrong code in a row, each one doubles the wait, from 1 minute to at most 16. The count is saved before anybody is told that a code was wrong, so a restart does not help.
- Anybody can start over by disconnecting every account. That gives no access to Spotify, since connecting again takes a login.

## What is playing

- [`/me/player`](https://developer.spotify.com/documentation/web-api/reference/get-information-about-the-users-current-playback) answers `204` when nothing is playing. Without `additional_types=episode` it says nothing about podcasts.
- An ad has no `item`, only `currently_playing_type`. Local files have no artwork and no address in Spotify.
- `401` means that the access token has ended early. Renew it and try once more.

## Controlling the music

- [Play](https://developer.spotify.com/documentation/web-api/reference/start-a-users-playback), pause, next and previous go to the active playback device and answer `204`. The documentation no longer lists the reasons for refusing them, so treat an unknown reason like a missing one.
- Spotify does not promise to keep the order of commands sent together. Knuten sends one at a time, and only the last of several quick presses on play and pause. Presses that have not been sent when the player is closed, locked or shows another account are dropped.
- Never send next or previous again after an error, since [they can run twice](https://developer.spotify.com/documentation/web-api/concepts/api-calls). `401` is the exception, because the command was never carried out.
- Previous always goes to the track before, so Knuten [seeks](https://developer.spotify.com/documentation/web-api/reference/seek-to-position-in-currently-playing-track) to the start instead when more than three seconds have been played. It counts the time between answers itself, also for the time shown in the player. Seeking past the end starts the next track, so the slider goes to a second before it at most.
- [Moving the music](https://developer.spotify.com/documentation/web-api/reference/transfer-a-users-playback) without `play` keeps paused music paused. Naming a `device_id` when playing starts the music there. Knuten only does that when Spotify answers that no device is active, or when somebody picks a device while nothing plays.
- The preferred playback device is found by its ID, or by name and kind if the ID has changed.
- Volume is in percent and only for devices with `supports_volume`. A device may round it, so Knuten shows what the device says after the last of the answers below. If a small step was rounded away, the next one within ten seconds goes on from what was asked for, but a press never changes the volume shown by more than 10 percent. The request names the device, since the music may be on its way to another one.
- The state can be outdated for a moment after a command. Knuten shows what the command should lead to and asks again after 0.3, 1 and 2.5 seconds until the answer agrees. A playlist that has not started by then gets one more try 4 seconds later, before Knuten says that it did not start. These delays are our guesses. After a refused command it asks at once and again 1.5 seconds later.
- `actions.disallows` lists what is not possible right now. We read `true` as not allowed, which the documentation does not spell out.

## Playlists

- [`/me/playlists`](https://developer.spotify.com/documentation/web-api/reference/get-a-list-of-current-users-playlists) gives the ones the account has made or saved. Knuten shows one page at a time, since more than 20 may not be shown together. The first page has 19 of them, because the liked songs come first. Collaborative playlists need the scope `playlist-read-collaborative`, which only logins made from this version have.
- Playing with a `context_uri` starts the playlist where the account plays. Spotify answers `404` both when no device is active and when the playlist is gone. Knuten then looks for an active device to tell which it was, and never moves music that plays. When a device was named, Knuten blames the device, since the playlist has already been looked for and a device can be listed although it is asleep.
- [`/playlists/{id}/items`](https://developer.spotify.com/documentation/web-api/reference/get-playlists-items) gives the tracks, with the scopes that Knuten already has. Knuten shows 20 at a time and forgets them when the list is closed. Each entry holds the track in `item`, earlier `track`, which is `null` when it is not available. Spotify's own editorial lists answer `404`. Knuten treats `403` in the same way, although the documentation does not explain it.
- Spotify only tells what [can be played](https://developer.spotify.com/documentation/web-api/concepts/track-relinking) when the request names a `market`, so Knuten sends `from_token`. `is_playable: false` or a reason in `restrictions` then marks a track that cannot be played. Spotify may also replace a track with another copy, which has a link of its own. Knuten therefore recognises the one that plays by its title and artists, and marks every copy of it in the list.
- `offset` starts a playlist from a certain track. Knuten names its place in the whole list, also counting entries that are not shown, since the same track can be there twice. If somebody changes the list while it is open, another track can start. Knuten never changes the shuffling.
- Spotify can also accept a playlist that is gone, and then the music stops. Knuten therefore looks for the playlist in `/me/playlists` before starting it, first where it was last seen. If that fails or takes more than three seconds, it starts the playlist anyway.

## Liked songs

Spotify does not count them as a playlist, so they are missing from `/me/playlists`.

- `context_uri` with `spotify:user:<account id>:collection` starts them, also without the scope below. `offset` works as for playlists, also on the soundbar. `spotify:collection` and `spotify:collection:tracks` answered `403`. This was tested on an iPad on 29 December 2026.
- **Risk:** that address is not documented and can stop working. The owner has accepted that. A refusal is then explained, and the rest of the player goes on working. The address holds the account's ID, so never log it.
- While they play, Spotify names a playlist as the source, not the address that was sent. Knuten remembers that source, in memory only, when it has seen the liked songs start, and then marks their row as playing. After several quick presses it can be unsure, and then learns it at the next start. Until then nothing is marked, but no error is shown for the difference. The source is forgotten when the app restarts, when the account changes and when the player is hidden or locked.
- [`/me/tracks`](https://developer.spotify.com/documentation/web-api/reference/get-users-saved-tracks) gives the tracks and needs the scope `user-library-read`. Knuten asks for it since December 2026, and scopes are only given when somebody logs in. Knuten takes a `403` as a login without it and offers a new one. Everything else works without the scope.
- The link to them in Spotify, `https://open.spotify.com/collection/tracks`, is not documented either.

## Showing content

From the [design guidelines](https://developer.spotify.com/documentation/design) and the [policy](https://developer.spotify.com/policy). This is our reading, not legal advice.

- Show artwork whole and unaltered, with nothing on top, blurred or animated. Round the corners by 4 px on small and medium devices and 8 px on large ones.
- Show the full Spotify logo, at least 70 px wide, or the icon at 21 px or more where the logo does not fit.
- Use the green logo only on black or white. On other backgrounds, use the black logo on light colours and the white one on dark. The files in `assets/` come from the [design guidelines](https://developer.spotify.com/documentation/design) and are Spotify's property. Keep half the height of the icon free around it.
- Link metadata and artwork back to Spotify. The large player does so with a button of its own, one press away from the mini player. It opens the playlist or album, never the track: on the iPad, a link to a track started it over and went on with its album.
- Show titles as Spotify provides them. They may be truncated if the whole text can still be reached. A podcast needs both episode and podcast name.
- Show at most 20 items in a set, and end it with a link to Spotify.
- Keep Spotify content apart from other services' content.
- Voice control and alarms are not allowed, and people known to be children must be blocked from the Spotify part.

## Storing content

- Tracks and artwork may only be stored temporarily, as far as showing them requires.
- Everything about an account must be deleted within five days of disconnecting. Knuten promises to do it at once.
- Show artwork with `expo-image` and `cachePolicy="none"`. It then writes nothing to its own cache, and the library underneath, SDWebImage, [refuses the system's disk cache](https://github.com/SDWebImage/SDWebImage/blob/5.21.0/SDWebImage/Core/SDWebImageDownloaderOperation.m#L588-L601). React Native's own `Image` uses the disk cache on iOS, so never use it for artwork.
- **Open question:** Expo's `fetch` on iOS uses a shared disk cache and ignores the `cache` option, and no JavaScript setting turns that off. Requests for personal data send `Cache-Control: no-store`, but it is not verified that iOS obeys it or what Spotify's answers allow. Apple's [open source version](https://github.com/swiftlang/swift-corelibs-foundation/blob/main/Sources/FoundationNetworking/URLSession/HTTP/HTTPURLProtocol.swift) never saves answers to requests with an `Authorization` header, but iOS uses another, closed one.
