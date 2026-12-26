# Patches

220 patches for `com.discord`.

| Patch | Default | Discord | Description |
| --- | --- | --- | --- |
| 1-tap edit last message | Off | 359.24 - Stable | Quickly jumps to editing your most recent sent message in the current channel. |
| AI DM draft reply | On | 359.24 - Stable | On-device Gemini Nano, local LLM, and BYOK draft-only AI tools for replies, rewrites, chat summaries, and smart settings search. |
| Account & server creation dates | On | 359.24 - Stable | Shows exact creation dates and ages decoded from Discord Snowflakes on user profiles and server menus. |
| Account switcher | On | 359.24 - Stable | Switch between multiple Discord accounts from the You tab, your profile bar or Settings. |
| Alert when you're removed | On | 359.24 - Stable | Get a heads-up when a friend unfriends you, or a server kicks or bans you. Based on RemovedConnectionAlerts by iyu46. |
| Always Super Reactions UX | Off | 359.24 - Stable | Skips the First Send action sheet (#5243) and suppresses local out-of-super-reactions prompts (#11541). Server quota still applies. |
| Always expand profile bios | On | 359.24 - Stable | Removes line clamping on user profile bios so full About Me text is readable without tapping View Full Bio. |
| Always online keeper (Risk) | Off | 359.24 - Stable | Account Risk: opt-in anti-idle presence keeper for testing (pairs with Custom idle). |
| Always open links externally | Off | 359.24 - Stable | Opens all web links directly in your default browser instead of Discord's in-app browser. |
| Always trust links and files | Off | 359.24 - Stable | Opens links and files without Discord's "Are you sure?" warnings. Based on AlwaysTrust by zt and Trwy. |
| Animation speed & smoothness | On | 359.24 - Stable | Scales Reanimated 4 UI-thread worklets (sheets, drawers, modals, springs), CSS transitions, RN Animated, and screen/FormSheet transitions (0x, 0.25x, 0.5x, 0.75x, 1.25x, 1.5x) live with no restart. |
| Anonymous file names | On | 359.24 - Stable | Files you send get a random name instead of the one on your phone. Based on Anonymous File Names by k1ng_op. |
| App biometric lock (Beta) | Off | 359.24 - Stable | Locks Discord behind fingerprint or device credential via native BettercordLock.kt after a chosen timeout. |
| Auto-mute / deafen on voice join | Off | 359.24 - Stable | Automatically mute your mic or deafen when joining a voice channel without fighting manual unmuting. |
| Auto-mute new servers | On | 359.24 - Stable | Automatically mutes and suppresses @everyone/@here/role pings on newly joined servers without touching existing ones. |
| Auto-retry failed sends | Off | 359.24 - Stable | Automatically queues failed outgoing messages (offline, 429, 5xx) and retries with backoff. |
| Auto-spoiler media uploads | Off | 359.24 - Stable | Automatically marks outgoing photos, videos, or all file uploads as spoilers across all chats, servers, or NSFW channels. |
| Banners in Do Not Disturb | On | 359.24 - Stable | New messages still pop up at the top while you're on Do Not Disturb, without a sound. |
| Better channel menu | Off | 359.24 - Stable | Collapses Bettercord's channel long-press actions into a single Bettercord Channel Tools sheet while keeping top pinned actions inline. |
| Better chat composer | Off | 359.24 - Stable | Adds a collapsible Bettercord Quick Bar above the chat input with 1-tap Timestamp, Quick Reply, @silent, /shorten, and Char Count tools. |
| Better device sessions | Off | 359.24 - Stable | Adds local custom labels for your signed-in Discord devices (#16849/#17048). |
| Better media viewer | Off | 359.24 - Stable | Adds a native Edit (pencil) button and Better Media Tools menu (HD save, copy URL, reverse search, info) directly to Discord's media viewer. |
| Better message forwards | Off | 359.24 - Stable | Unlocks client-side Forward checks (#12093) and enhances forward metadata. |
| Better message menu | Off | 359.24 - Stable | Collapses Bettercord's message long-press actions into a single categorized Bettercord Tools sheet with optional pinned shortcuts. |
| Better poll details | Off | 359.24 - Stable | Cleaner poll leader indicators, totals, and countdown display (#8455/#12127). |
| Better server menu | Off | 359.24 - Stable | Groups overflow Bettercord server hold-menu tools cleanly into a Bettercord Server Tools sheet without cluttering Discord's stock menu. |
| Better settings quick jump | Off | 359.24 - Stable | Adds a 1-tap Bettercord Quick Jump launcher button to the YouBar & Settings so any patch, studio, or log opens effortlessly. |
| Better user profile card | Off | 359.24 - Stable | Injects a compact Better Profile card showing Snowflake creation date, account age, local timezone, local nickname, and quick ID/avatar actions. |
| Better voice control bar | Off | 359.24 - Stable | Adds a live voice quick strip in calls with 1-tap Fake Deafen, Sleep Timer, Volume Boost cap, and Call Timer controls. |
| Bettercord Phoenix Runtime & Hub (Lab) | Off | 359.24 - Stable | Universal 4-ABI QuickJS-NG runtime, 3-tab Bettercord Phoenix Hub v2, and 32 starter plugins (BC Hub pill shows strictly in MainPhoenix). |
| Bettercord button on profile bar | On | 359.24 - Stable | A shortcut to Bettercord settings, next to the notifications bell. |
| Bettercord settings | On | 359.24 - Stable | Adds Bettercord to Discord's settings, where you turn each feature on or off, in your language. Needed by every feature. |
| Bring back Tenor GIFs | On | 359.24 - Stable | Tenor GIFs show in Discord's GIF picker again, mixed with Discord's own or on their own. Inspired by BringBackTenor by Livie. |
| Browse & save server emojis | On | 359.24 - Stable | Adds Browse emojis & stickers to any server hold menu with search, CDN link copy, and gallery download. |
| Built-in image editor | On | 359.24 - Stable | Telegram-style native editor with pinch-to-zoom, crop, rotate, shapes, mosaic blur, stickers, text, warmth/vignette/presets, and pre-upload attach. |
| Built-in link shortener | Off | 359.24 - Stable | Shorten URLs in chat using /shorten: <url> via TinyURL or is.gd without leaving Discord. |
| Bulk delete messages | Off | 359.24 - Stable | Select multiple messages and delete them all at once, in one chat or across channels, servers and DMs. |
| Bypass NSFW and spoiler gates | Off | 359.24 - Stable | Auto-reveals blurred spoilers and bypasses client-side NSFW channel and sensitive media gates. |
| Bypass client slowmode lock | Off | 359.24 - Stable | Unlocks the message composer during slowmode and auto-queues early messages to send the instant slowmode ends. |
| Call connect & join vibration | On | 359.24 - Stable | Crisp haptic pulse when a voice call connects, disconnects, or when someone joins your empty voice channel. |
| Channel Summaries (Unlock) | Off | 359.24 - Stable | Unlocks Discord's built-in hidden Channel Summaries experiment on mobile (#11708). |
| Chat & channel exporter | On | 359.24 - Stable | Export cached messages from any channel or DM to a clean TXT or HTML transcript directly from the channel hold menu. |
| Clean channel names | Off | 359.24 - Stable | Removes emoji and symbols from channel names, and can show spaces instead of dashes. |
| Clean chat input buttons | Off | 359.24 - Stable | Individually hide the Gift Nitro, Apps/Commands, or Voice Message buttons from the message composer bar. |
| Clean tracking links | On | 359.24 - Stable | Strips tracking parameters like utm_*, fbclid, igsh and YouTube/Spotify si tokens when sending, copying or opening links. |
| Clean username display | On | 359.24 - Stable | Hide noisy server tags, clan badges, and decorative username flair across chat rows and user profiles. |
| Client switcher | On | 359.24 - Stable, 359.1 - Alpha | Adds "Switch client" to Bettercord's settings in both clients, and to the menu when Discord's icon is held: it picks between Bettercord (classic Discord) and Sunbird (Discord's Phoenix client). The two can't run at the same time, and share one set of Bettercord settings. Always applied with Sunbird. |
| Clone emojis and stickers | On | 359.24 - Stable | Tap a custom emoji or sticker in chat to add it to one of your servers. Based on ExpressionCloner by Ven. |
| Collapse long messages | Off | 359.24 - Stable | Folds giant walls of text behind a clean Read more / Show less toggle. |
| Complete Quests automatically | Off | 359.24 - Stable | Account risk: Finishes Video Quests on mobile and includes an isolated Web Quest Runner for Play, Stream & Activity Quests without logging out. Discord may pause Quests or restrict accounts. |
| Complete badges automatically | Off | 359.24 - Stable | Account risk: Sends simulated desktop PC game heartbeats toward Hours Played and Unique Games badges. Violates Discord ToS. |
| Compress big files | On | 359.24 - Stable | Photos, videos and audio over Discord's file size limit are made smaller to fit as you send them, instead of being refused. |
| Confirm before calling | Off | 359.24 - Stable | Asks before starting voice or video calls so you never dial by accident, or skips Discord's call prompt. |
| Confirm before joining servers | Off | 359.24 - Stable | Ask for confirmation before accepting a server invite link or embed. |
| Confirm before reacting | Off | 359.24 - Stable | Asks before adding reactions on older messages or tap-reactions so scrolling never adds accidental reactions. |
| Confirm before sending stickers | Off | 359.24 - Stable | Ask for confirmation before sending a sticker to prevent accidental taps in the picker. |
| Confirm leaving group DMs | On | 359.24 - Stable | Always show Discord's confirmation alert before leaving a group DM, even if you previously dismissed it. |
| Copy Spotify track & cover art | On | 359.24 - Stable | One-tap menu on user profiles to copy the song/artist, track URL, open in Spotify, or download 640px album cover art. |
| Copy bot & webhook embeds | On | 359.24 - Stable | Adds a Copy Embed action to message hold menus to copy formatted embed titles, fields, descriptions, and links. |
| Copy code blocks | On | 359.24 - Stable | Adds a Copy code block row to message hold menus to copy fenced code blocks cleanly without surrounding text. |
| Copy profile bios | On | 359.24 - Stable | Hold a bio to select and copy it. |
| Copy profile info & connections | On | 359.24 - Stable | One-tap copy sheet on user profiles for bio, display name, pronouns, status, and linked platform accounts. |
| Custom & local add-ons | On | 359.24 - Stable | In-app toggle starts OFF: Safe-Mode-guarded loader to import and run local .js add-ons inside Discord's runtime with error isolation. |
| Custom Rich Presence | On | 359.24 - Stable | Rich Presence Studio: custom Playing/Streaming/Listening/Watching/Competing status with images, 2 clickable buttons, party size, timers, and saved profiles. |
| Custom branding | Off | 359.24 - Stable | Optional: Install side-by-side next to stock Discord, or pick a custom app name, icon color, and icon picture. Leave OFF to keep the normal Discord name and package. |
| Custom idle time | On | 359.24 - Stable | Choose how long Discord waits before setting you to Idle, or never. Discord's own time is 10 minutes. |
| Custom in-app branding | On | 359.24 - Stable | Customize Bettercord's Settings title, Hub wordmark, and optional chat input placeholder live inside Discord. |
| Custom status presets | On | 359.24 - Stable | Save unlimited Discord custom statuses (emoji, text, expiry, and online/idle/DND presence) and switch in one tap. |
| Custom themes | On | 359.24 - Stable | Install color themes from a link and switch between them. Works with Revenge and Vendetta themes. |
| Custom wallpapers | On | 359.24 - Stable | Upload a custom wallpaper from your device or URL with live preview, scaling, position, blur, brightness, and per-channel or full-UI scope. |
| Delete without a trace | Off | 359.24 - Stable | Account risk: Blanks your message before deleting it, creating extra rapid API calls per delete. |
| Detailed message reactors | On | 359.24 - Stable | Adds a View all reactors sheet to message hold menus that auto-loads reactors with one-tap ID copying. |
| Direct friend invite links | On | 359.24 - Stable | Create, share, and revoke direct discord.gg friend invite links straight from Bettercord settings. |
| Disable Play Store updates | On | 359.24 - Stable | Raises AndroidManifest versionCode to 2147483647 so Google Play Store treats stock-package (com.discord) installs as up to date and stops prompting or queuing updates. Keep enabled across future Morphe updates. |
| Disable advertising identifiers | On | 359.24 - Stable | Stops advertising ID reading. Always on once patched. |
| Disable analytics | On | 359.24 - Stable | Stops usage tracking and analytics. Always on once patched. |
| Disable auto-emoji conversion | Off | 359.24 - Stable | Stop Discord from automatically converting typed emoticons like :) into emojis. |
| Disable crash reporting | On | 359.24 - Stable | Stops crash reports going to Sentry. Always on once patched. |
| Disable install attribution | On | 359.24 - Stable | Stops install tracking. Pre-install invite links may break. |
| Disable swipe-to-reply | Off | 359.24 - Stable | Disable Discord's swipe-to-reply gesture on chat messages. |
| Disable telemetry and touch logging | On | 359.24 - Stable | Stops performance and tap tracking. Always on once patched. |
| Discord Achievements | On | 359.24 - Stable | Client-side Discord achievements inspired by ilickft's Revenge Achievements plugin — earn trophies as you chat, react, join calls, and customize Bettercord. |
| Discord timestamp builder | On | 359.24 - Stable | Build and copy or insert <t:unix:style> Discord dynamic timestamps with live preview and quick date presets. |
| Double-tap to reply | On | 359.24 - Stable | Double-tap a message to reply, or your own to edit it. Triple-tap your own to delete it. Based on Geastures+ by kmmiio99o. |
| Download voice messages | On | 359.24 - Stable | A Download button under each voice message saves it to your phone. Based on VoiceDownload by puv. |
| Dynamic status pill (Beta) | Off | 359.24 - Stable | Shows a compact edge-to-edge status pill for active call timer, voice speed, and Undo Send countdown. |
| Edit messages on this phone | Off | 359.24 - Stable | Hold any message and change how it reads to you. Only you see the change. |
| Edit servers locally | On | 359.24 - Stable | Give any server your own name and icon. Only you see them. Based on EditServers by mwittrien. |
| Edit without "(edited)" | Off | 359.24 - Stable | Account risk: Edit a message without the "(edited)" tag by re-sending and deleting the old one (extra API calls; latest message only). |
| Enhanced Developer Mode | On | 359.24 - Stable | Keeps Developer Mode enabled everywhere and adds quick Copy Mention and Copy Link + ID actions to hold menus. |
| Exact message timestamps | On | 359.24 - Stable | Shows seconds in message timestamps and exact edit times next to edited messages. |
| Expand the message bar | On | 359.24 - Stable | Adds a button to the top right of the message bar that opens it up tall, so you can see much more of what you're typing. |
| Fake deafen | Off | 359.24 - Stable | Look deafened in a call while you can still hear. Choose whether your mic stays muted. |
| Fast delete channels | Off | 359.24 - Stable | Account risk: Delete a channel without confirmation or from its hold menu. Needs Manage Channels. Permanent, no undo. |
| Favourite any image or video | On | 359.24 - Stable | Star any image or video to keep it in your GIF favourites. |
| Fix link previews | On | 359.24 - Stable | Links to X, Instagram, TikTok, Tumblr and more show the post. Links you send go through an embed service like FxTwitter, without tracking, and X and Bluesky posts can be translated. Inspired by FixEmbed by the ShiggyCord team. |
| Fix unknown mentions | On | 359.24 - Stable | @unknown-user mentions are looked up and show the person's name. Based on ValidUser by fshin, o.oer and kmmiio99o. |
| Force Krisp fullband noise cancellation | Off | 359.24 - Stable | Client-only: Unlocks Discord's Krisp fullband voice noise cancellation option locally on Android devices. |
| Force mobile notifications | Off | 359.24 - Stable | Forces local Android alerts for chosen accounts and devices while connected, keeping device lists strictly local and private. |
| Freeze animated stickers | Off | 359.24 - Stable | Stops looping animated stickers in chat until you tap them, saving battery and reducing visual clutter. |
| Full typing usernames | On | 359.24 - Stable | Shows full usernames and exact counts in the typing indicator bar instead of "Several people are typing...". |
| Full-screen chat in landscape | On | 359.24 - Stable | Chat fills the screen sideways. Swipe from the left for servers and channels. |
| Hide Nitro and Shop upsells | On | 359.24 - Stable | Hides pop-up Nitro prompts, Shop banners, Super Reaction sheets and emoji search upsells. |
| Hide blocked or ignored messages | Off | 359.24 - Stable | Removes the "blocked messages" and "ignored messages" rows from chat, and can hide replies to them too. From Rain. |
| Hide profile cosmetics | Off | 359.24 - Stable | Hide avatar decorations, profile effects, nameplates, and server clan tags across chat and profiles. |
| Hide system messages | Off | 359.24 - Stable | Filters noisy join, boost, pin, thread creation, and poll result system notices from chat. |
| Hide typing indicator | On | 359.24 - Stable | Others won't see when you're typing. You still see when they are. |
| HypeSquad house | On | 359.24 - Stable | Join or leave a HypeSquad house (Bravery, Brilliance or Balance) from Bettercord settings. Discord limits how often you can change house. |
| Icon packs | On | 359.24 - Stable | Replace Discord's icons with community icon packs or a custom icon pack link. Works with Themes+ icon packs. |
| Invite link inspector | On | 359.24 - Stable | Inspect any discord.gg or discord.com/invite link from a message's hold menu to view server name, member count, and verification level before joining. |
| Jump to first message | On | 359.24 - Stable | A button to go straight to the start of a chat, channel or thread. |
| Keep Bluetooth audio clear in calls | Off | 359.24 - Stable | Headphones stay in music quality in calls. Your phone's mic picks up your voice. |
| Keep deleted messages | On | 359.24 - Stable | Deleted messages stay in chat, outlined in red, and edited messages show what they said before. Can be kept after restarting. |
| Keep media playing | On | 359.24 - Stable | Voice messages and audio keep playing when you leave Discord or turn off the screen, and videos pop out into a small window. |
| Keep screen awake in calls | On | 359.24 - Stable | Holds Android's native screen wake lock while you are in a voice/video call or stream, and releases it automatically when you leave. |
| Leave group DMs silently | Off | 359.24 - Stable | Leave group DMs without the "left the group" message. Based on SilentLeave by coder.gg. |
| Listen along | Off | 359.24 - Stable | Play what a friend is listening to on Spotify, from their profile. Needs Spotify Premium. |
| Live character counter | On | 359.24 - Stable | Shows a live character count and limit badge (2000/4000) in the chat composer while typing. |
| Live voice call timer | On | 359.24 - Stable | Shows an always-visible live elapsed call duration timer in voice channels and call headers. |
| Load full-quality images | On | 359.24 - Stable | Pictures in chat and full screen load as uploaded, not as Discord's smaller, compressed copy, and profile pictures stay sharp. Based on Uncompressed Discord Images by Knewest and HighResProfileImages by Kawtious. |
| Local friend nicknames | On | 359.24 - Stable | Set private local nicknames for anyone on your device—visible in chat messages and profile menus without changing server nicknames. |
| Local keyword highlights | On | 359.24 - Stable | Highlights messages matching custom keywords or phrases locally in chat and notifies you without needing an @mention. |
| Local message bookmarks | On | 359.24 - Stable | Save unlimited messages on this phone from any message menu, search them and jump back later with no Nitro required. |
| Lossless image upload V2 | Off | 359.24 - Stable | Enables Discord's built-in mobile lossless image upload pipeline experiment (#6609). |
| Material You colors | Off | 359.24 - Stable | Colors Discord to match your wallpaper, in light and dark. Wallpaper colors need Android 12 or newer. |
| Media & Voice experiments | Off | 359.24 - Stable | Unlocks hidden mobile experiments: Voice in Threads, Media Viewer Video Perf, AV1 bitrate, and Stage Video. |
| Message highlights | Off | 359.24 - Stable | Pick bar width and colors for replies, mentions and deleted messages. |
| Message reminders | On | 359.24 - Stable | Schedule local reminders on any message from the hold menu and jump straight back to it when it's due. |
| Mutual group DMs | On | 359.24 - Stable | Profiles show the group DMs you share with that person. |
| Offline chat micro-tools | Off | 359.24 - Stable | Built-in calculator, dice roller, Base64/Hex/ROT13 encoder, and unit converter right in Bettercord. |
| Open Spotify links in app | Off | 359.24 - Stable | Routes open.spotify.com links directly into the native Spotify Android app via spotify: URIs. |
| Pastel name colors | Off | 359.24 - Stable | Names without a role color get a soft pastel one. |
| Pause invites | On | 359.24 - Stable | Hold a server's icon to pause its invites until you resume them, to stop a raid. Needs Manage Server. |
| Performance & Speed Booster | On | 359.24 - Stable | Stops scroll-time impression/telemetry trackers, pauses idle animated media, trims image cache, and suppresses nag surveys. |
| Permissions viewer | On | 359.24 - Stable | Hold any server, channel, or user profile to inspect all resolved Discord permissions and role sources. |
| Persistent message drafts | On | 359.24 - Stable | Saves unsent message drafts locally on your phone so they survive Discord restarts and restores them automatically. |
| Personal note badges | On | 359.24 - Stable | Shows a subtle indicator on messages from people you've saved a personal Discord note on, with quick note viewing from hold menus. |
| Pin DMs to top | On | 359.24 - Stable | Pin favorite direct messages and group DMs to the top of your Direct Messages list. |
| Pinned favorite channels | On | 359.24 - Stable | Star any text or voice channel from its hold menu into a 1-tap Favorite Channels list. |
| Pitch-black AMOLED theme | On | 359.24 - Stable | Built-in pure #000000 OLED dark theme across React Native and native chat surfaces without needing an external theme URL. |
| Platform & device spoof | Off | 359.24 - Stable | Account risk: Spoofs Gateway IDENTIFY and REST X-Super-Properties as Galaxy S24, Pixel, iOS, Desktop, Web, Console or custom JSON. Violates Discord ToS; use at your own risk. |
| Pre-send secret & token guard | Off | 359.24 - Stable | Warns before accidentally sending a Discord token, API key, JWT, or private key. |
| Prevent AFK voice disconnect | On | 359.24 - Stable | Keep your voice call connected instead of automatically disconnecting after prolonged idle or bandwidth timeouts. |
| Prevent voice note cancel | On | 359.24 - Stable | Stops accidental gesture slips or switching apps from cancelling a voice message recording. |
| Preview Discord message links | On | 359.24 - Stable | Hold any message containing a discord.com/channels/... link to inspect the linked message or jump straight to it. |
| Preview servers without joining | Off | 359.24 - Stable | Open a server from its ID or invite link and read it without joining. Based on GuildLurk by fshin. |
| Quest rewards claim badge | On | 359.24 - Stable | Display a live badge counter for ready-to-claim Quest rewards and Orbs on Bettercord Hub without opening the Quests page. |
| Quick privacy toggles | On | 359.24 - Stable | One-tap controls in Bettercord Hub & settings for Online/Idle/DND/Invisible status, Activity Sharing, Hide Typing, and Stealth mode. |
| Quick reply snippets | On | 359.24 - Stable | Save reusable reply templates and send or insert them from any message's hold menu in one tap. |
| Quick text macros & timestamps | On | 359.24 - Stable | Expand /shrug, /tableflip, /lenny, dynamic /ts Discord timestamps and your own custom chat macros without touching code blocks. |
| Quick text transforms | On | 359.24 - Stable | Transform messages or drafts into mock case, letter spoilers, l33tspeak, uppercase, or code blocks. |
| Quote & forward anywhere | Off | 359.24 - Stable | Forward any message (text, attachments, embeds, and attribution) to any DM or channel, bypassing forward restrictions. |
| Read all button | On | 359.24 - Stable | A button under Direct Messages that marks servers, DMs or both as read. |
| Recent channels & DMs switcher | On | 359.24 - Stable | Tracks your last 20 visited channels, threads, and DMs with a searchable quick-jump list and one-tap Jump to Previous Chat. |
| Reduce chat animations | Off | 359.24 - Stable | Disables heavy super reaction burst animations and custom animated typing indicators. |
| Remove anything | Off | 359.24 - Stable | Tap a button you never use to remove it, right where it is: turn on removal mode, then tap the red X on the voice message, attach, gift, call, video, search, Quests, Shop or Nitro buttons, the Quests banner, attach menu items, message menu rows and quick reactions, profile menu items, Settings rows and more. Bring them back any time in Bettercord. |
| Reply without pinging | On | 359.24 - Stable | Replies start with the ping off, so nobody gets pinged unless you turn it on. |
| Request Inspector | Off | 359.24 - Stable | Dedicated page showing redacted HTTP request counts, 4xx/5xx error counts, Copy JSON, and Clear controls. |
| Reveal masked links | On | 359.24 - Stable | Appends the real destination domain next to disguised Markdown links in chat to prevent phishing and rickrolls. |
| Reverse image search | Off | 359.24 - Stable | Hold any image, sticker, or profile avatar to search it instantly in Google Lens, SauceNAO, TinEye, IQDB, or Yandex. |
| Role info and member viewer | On | 359.24 - Stable | Tap any role on a profile to view its color hex, ID, mention, and cached server members with that role. |
| Rule-based auto-react (Risk) | Off | 359.24 - Stable | Account Risk: single-emoji auto-reaction for chosen test channels with a hard 3s+ cooldown. |
| Save avatars and server icons | On | 359.24 - Stable | Download or copy high-resolution user avatars, banners, and server icons from profile and server menus. |
| Save emojis & stickers | On | 359.24 - Stable | Download custom emojis and stickers to your gallery or copy their full-resolution CDN links straight from tap sheets. |
| Scam & phishing link warnings | Off | 359.24 - Stable | Offline lookalike host detector (dlscord, discrod, punycode, suspicious .gift) that warns before opening or sending. |
| Scheduled quiet hours | On | 359.24 - Stable | Automatically silences in-app message banners and sounds during a daily schedule without changing your online status. |
| Selective copy and quote | On | 359.24 - Stable | Select and copy part of any message, or quote it into your draft or clipboard from its hold menu. |
| Send Nitro stickers and emojis as links | On | 359.24 - Stable | Client-only: Sends Nitro emojis and stickers as image links instead of real server-entitled Nitro reactions. |
| Send audio as voice messages | Off | 359.24 - Stable | Audio files are sent as voice messages. Android 10 or newer. |
| Send long messages | On | 359.24 - Stable | Type past the character limit. Long messages are sent in parts, split between lines or words. Based on SplitLargeMessages by sunnie. |
| Send silent messages | Off | 359.24 - Stable | Sends messages silently without push notifications (@silent), with a quick toggle option. |
| Server info | On | 359.24 - Stable | Hold a server's icon to see its details, boosts and friends there. Based on ServerInfo by fshin. |
| Server member & online count | On | 359.24 - Stable | Displays live online and total member counts in server menus and headers using GuildMemberCountStore. |
| Share message as quote | On | 359.24 - Stable | Adds a Share as quote action to message hold menus to send a formatted quote to any Android app via the system share sheet. |
| Show device indicators | On | 359.24 - Stable | Desktop, mobile, web, console or VR icons next to names, colored by status. |
| Show file sizes when attaching | On | 359.24 - Stable | Photos and videos in the picker show their size. |
| Show hidden channels | On | 359.24 - Stable | Channels you can't open appear with a lock. Only their name and dates show, not messages. |
| Show me your name | On | 359.24 - Stable | Displays @username next to display names and server nicknames in chat messages. |
| Show owner and mod tags | On | 359.24 - Stable | Shows an Owner, Admin, Manager or Mod tag next to people's names in chat. Based on StaffTag by mwittrien. |
| Show pronouns helper | Off | 359.24 - Stable | Surfaces Discord's pronoun formatter cleanly (#5952/#14837). |
| Show timeout duration | On | 359.24 - Stable | A tag next to timed-out people says how long until they can talk again. Based on ShowTimeoutDuration by Ven. |
| Skip block/ignore confirmation | Off | 359.24 - Stable | Skips Discord's multi-step confirmation sheets for instant one-tap blocking and ignoring. |
| Skip delete confirmation | Off | 359.24 - Stable | Messages and link previews are removed right away, with no "Are you sure?". It can't be undone. |
| Skip pin confirmation | Off | 359.24 - Stable | Pins and unpins messages without asking first. Based on NoConfirmPin by Skamt. |
| Skip server onboarding | Off | 359.24 - Stable | Automatically dismisses mandatory multi-page server onboarding quizzes when opening Community servers. |
| Soundmoji & soundpacks | Off | 359.24 - Stable | Unlocks hidden Soundmoji rendering (#6743) and local notification soundpacks (#6748). |
| Spoiler & spam word filter | On | 359.24 - Stable | Automatically hides or spoiler-blurs incoming messages matching your custom spoiler, keyword, or spam filter list. |
| Startup & memory profiler | On | 359.24 - Stable | Surfaces measured Discord cold-start phase timings, live Hermes JS heap stats, and one-tap cache trimming. |
| Stay on classic Discord | Off | 359.24 - Stable | Blocks Discord from switching the classic React Native client into Phoenix on restart, so Bettercord's classic settings and features remain available without clearing app storage. Opt-in (off by default) so it never silently blocks 'Bettercord Phoenix Runtime & Hub (Lab)'. Standalone classic-client lock (no Bettercord settings dependency). |
| Storage Manager | Off | 359.24 - Stable | Dedicated page showing Bettercord's local storage and buffer footprint with 1-tap Clear controls. |
| Strip JPEG EXIF metadata | Off | 359.24 - Stable | Removes GPS, camera, XMP, and IPTC metadata segments from JPEG images before upload. |
| Strip hidden zero-width chars | Off | 359.24 - Stable | Removes invisible zero-width Unicode characters and bidi overrides from outgoing messages. |
| Sunbird | On | 359.24 - Stable, 359.1 - Alpha | Loads Sunbird into Discord by replacing the host's liblog.so dependency. |
| Tap mentions to open profiles | On | 359.24 - Stable | Tap an @mention in the message bar to see who it is. Based on ClickableMentions by mwittrien. |
| Tone indicators helper | Off | 359.24 - Stable | Quick reference and picker for /s, /j, /hj, /gen, /srs, /lh, /pos, /neg, and /nm tags. |
| Translate messages | On | 359.24 - Stable | Messages in other languages show in yours. Their text is sent to Google Translate, without your account. |
| Translate outgoing messages | On | 359.24 - Stable | Translate messages you send via /tr <lang> or auto-translate mode using Google Translate while keeping mentions, emojis, and code intact. |
| Typing indicator spoofer (Risk) | Off | 359.24 - Stable | Account Risk: keeps the typing indicator active for testing with a mandatory auto-stop timer. |
| Undo Send delay | Off | 359.24 - Stable | Holds outgoing messages for 3, 5, or 10 seconds so you can cancel before they are sent. |
| Unfriend & request guard | Off | 359.24 - Stable | Configure extra confirmation before removing friends or enable one-tap friend request cleanup. |
| Unlock 1080p/60fps streaming | On | 359.24 - Stable | Client-only: Unlocks client stream quality controls (up to 1080p/60fps) and applies the Android 14-17 screenshare ForegroundService fix. Server-side Nitro caps may still apply. |
| Unlock Discord experiments | On | 359.24 - Stable | Adds Dev Tools to Settings, to try features Discord is still testing. Only on this phone. Based on Experiments by maisy. |
| Unlock Nitro themes | On | 359.24 - Stable | Client-only: Use Discord's gradient themes in Settings > Appearance without Nitro. Only this phone sees them. |
| Unlock Spotify free features | Off | 359.24 - Stable | Client-only: Bypasses Spotify Premium checks inside Discord and falls back to launching tracks directly in your Spotify app. |
| Unlock app icons | On | 359.24 - Stable | Client-only: Use any Discord app icon in Settings on this device without Nitro. |
| Unlock soundboard sounds | On | 359.24 - Stable | Client-only: Unlocks cross-server soundboard buttons & previews with local audio download/send fallback when Nitro is required. |
| Unread & mentions inbox | On | 359.24 - Stable | Browse all servers, channels, and DMs with unread mentions or messages in one inbox and jump straight to any chat. |
| Use your phone's emojis | Off | 359.24 - Stable | In chat, reactions and the emoji picker, or from an emoji font you import. |
| Use your phone's font | Off | 359.24 - Stable | Replaces Discord's font everywhere with your phone's or one you import. Android 9 or newer. |
| User activity notifications | On | 359.24 - Stable | Shows a notice when chosen friends or users change status, start typing or send a message. Based on UserNotif by cywrx and coder.gg. |
| User and server reviews | Off | 359.24 - Stable | Read and write reviews on profiles and servers, from the community ReviewDB service (manti.vendicated.dev). |
| User local timezones | On | 359.24 - Stable | Save a contact's timezone locally and see their current local time right beside their name in chat. |
| View raw data | On | 359.24 - Stable | Hold a message, channel, server, person or role to read its raw data as JSON and copy it. Email and phone number are left out. |
| Voice call sleep timer | On | 359.24 - Stable | Set a 15-120 minute countdown that automatically disconnects you from voice calls with a 1-minute warning. |
| Voice changer preset (Beta) | Off | 359.24 - Stable | Configures Beta voice preset & AudioEffect EQ/BassBoost profiles via BettercordVoiceDsp.kt. Live mic PCM shifting requires a native ADM hook. |
| Voice channel join & leave alerts | On | 359.24 - Stable | Shows an in-app toast when someone joins or leaves your current voice call and keeps a recent activity log. |
| Voice channel options | On | 359.24 - Stable | Choose the volume, audio output and sounds for voice channels. |
| Voice channel status editor | On | 359.24 - Stable | View, edit, or clear Voice Channel Status text from mobile voice panels and channel hold menus. |
| Voice volume boost (up to 400%) | On | 359.24 - Stable | Raises per-user and stream voice volume sliders above Discord's 200% cap up to 300%, 400%, or 500%. |
| Voice-message speed pill | Off | 359.24 - Stable | Choose your default voice-message playback speed (1.0x / 1.25x / 1.5x / 2.0x) right from Features. |
