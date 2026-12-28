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

| Answer                      | Meaning                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `400 invalid_client`        | Spotify does not recognise the app ID                                                                                                                        |
| `400 invalid_grant`         | The login has ended, or a one-time code was refused                                                                                                          |
| `403` from `/me`            | The account is missing from the app's [user list](https://developer.spotify.com/documentation/web-api/concepts/user-management). Logging in still works then |
| `403` from a player command | The command was refused. Pressing play twice gave this once, perhaps because music was already playing. Read the state again                                 |
| `429`                       | [Too many requests](https://developer.spotify.com/documentation/web-api/concepts/rate-limits). Wait for `Retry-After`                                        |
| `429` with `QUOTA_EXCEEDED` | The quota is used up. Do not retry automatically. `Retry-After` can be much longer                                                                           |

Spotify does not publish how many requests are allowed.

## Accounts and devices

- The owner of the app ID needs Premium and can add five other accounts by hand. Controlling playback also requires Premium.
- [The device list](https://developer.spotify.com/documentation/web-api/reference/get-a-users-available-devices) can miss devices that the Spotify app shows. Devices with `is_restricted` cannot be controlled, and device IDs can change.
- The home soundbar (`Speaker`) and a computer (`Computer`) can be controlled from the iPad. The [test report](https://github.com/Visegue/knuten/issues/3#issuecomment-8130123456) lists what was tested, and #12 what remains.

## Showing content

From the [design guidelines](https://developer.spotify.com/documentation/design) and the [policy](https://developer.spotify.com/policy). This is our reading, not legal advice.

- Show artwork whole and unaltered, with nothing on top, blurred or animated. Round the corners by 4 px on small and medium devices and 8 px on large ones.
- Show the full Spotify logo, at least 70 px wide, or the icon at 21 px or more where the logo does not fit.
- Link metadata and artwork back to the content in Spotify.
- Show titles as Spotify provides them. They may be truncated if the whole text can still be reached. A podcast needs both episode and podcast name.
- Show at most 20 items in a set, and end it with a link to Spotify.
- Keep Spotify content apart from other services' content.
- Voice control and alarms are not allowed, and people known to be children must be blocked from the Spotify part.

## Storing content

- Tracks and artwork may only be stored temporarily, as far as showing them requires.
- Everything about an account must be deleted within five days of disconnecting. Knuten promises to do it at once.
- **Open question:** Expo's `fetch` on iOS uses a shared disk cache and ignores the `cache` option. Requests for personal data send `Cache-Control: no-store`, but it is not verified that iOS obeys it or what Spotify's answers allow.
