# Changelog

What's new in each version of studiomio. New entries go under "Unreleased": `release.bat`
assigns them to the version it publishes and the build puts them in the GitHub release.
Sections: Added, Changed, Fixed.

## [Unreleased]

## [0.3.91] - 2026-12-23

### Added
- Analog has two new filter types, LP Ladder and LP Acid: a 24 dB ladder whose resonance saturates
  and growls. LP Acid keeps the lows with the resonance up (the sub even grows), for fat, hollow acid
  lines. A new Drive knob in the Filter section pushes the sound into a saturation before the filter.
- Drive has a seventh curve, Rectify: it adds the octave above, with the fundamental kept clean
  underneath by Clean lows. New preset "Octave".
- A new effect, Multiband Drive: the sound split in three bands, each distorted with its own curve,
  drive and level, so the lows stay round while the mids scream. Presets Acid, Rumble, Kick crunch,
  Fat bass and Scream.

## [0.3.90] - 2026-12-16

### Added
- A meter in the status bar: the PC's free memory, the app's, the renders at work, the clips still
  being prepared and the longest pause of the last second. When the app stands still it says so
  in orange (the list in its tooltip), and pauses of a second or more go in the Blocchi folder too.

### Fixed
- In the DJ view, the clips of the last scenes of a long set started seconds late the first time:
  they weren't prepared in advance for lack of room. Each sample is now kept in memory once instead
  of twice, and the room for the prepared clips doubled: an hour of DJ set is all ready to launch,
  with the app using less memory than before.

## [0.3.89] - 2026-12-16

### Fixed
- In the DJ view, a live loop let go with Slip, released on the downbeat, came back a beat late:
  the drop now lands on the beat nearest to what's heard, or at once (still in phase) if that beat
  has just gone by. The ◀ ▶ jumps follow the same rule instead of waiting for the next beat.

## [0.3.88] - 2026-12-16

### Added
- On the APC40 mkII in the DJ view, each deck has its own effects: in each half's columns 2-4 the
  Clip Stop and Select buttons play macros 1-6 of the deck's second rack, like the master's effects
  (on while held, latched with Shift; Clip Stop blinks while latched).

### Changed
- A chain's "first rack", the one the DJ view shows and the controllers play, is the first in the
  chain's order, not the biggest: adding a second rack after it no longer takes its place.

## [0.3.87] - 2026-12-16

### Changed
- The APC40 mkII in the DJ view is split in two equal halves, deck A on the left and deck B on the
  right, with no need to select a track. Each half has its deck's clips, loop sizes 1/4 to 16 bars,
  ◀ ▶, Slip and ■ on the grid; its four knobs are macros 1-4 of the deck's first rack, its first
  fader the deck's volume and the other three macros 5-7; its first column of buttons is the deck's
  (stop, select, mute, solo, arm, A|B). Holding Shift gives back the session's knobs, faders and grid.
- Each kind of pad of the DJ layout has its own colour, dark when off and full when on: loops yellow
  (white the size ◀ ▶ jump by), ◀ ▶ sky blue, Slip orange, ■ red, the master's effects magenta.

### Added
- The bottom row of the APC40 mkII in the DJ view plays the master rack's macros 1-8: a Button macro
  is on while its pad is held (a beat repeat), a Toggle one switches, a Knob one goes to the top and
  back, a Spring one returns by itself. With Shift a held effect latches, pulsing, until its pad is
  pressed again. Holding an effect isn't an undo step.

## [0.3.86] - 2026-12-15

### Added
- The DJ view (◎ DJ, next to Arrangement and Session): the project's session played as two decks, the
  tracks on side A and side B of the crossfader. Each deck has its scrolling wave and the whole clip,
  where it is in bars and phrases, its clips to launch, volume and the macros of its first rack; in the
  middle the crossfader and the master rack's macros. Each deck loops 1/4 to 16 bars live (with Slip,
  the clip goes back where it would have been) and ◀ ▶ move the loop, or jump without a loop.
- A stopped deck shows its loaded clip, dimmed: the last one played, where it stopped, or one loaded
  with a right click on its button without playing it.
- On the APC40 mkII, while the DJ view is on screen, the grid becomes a DJ layout: columns 1-2 are the
  two decks' clips (scrolled by the arrows), and the right side holds each deck's loop sizes and jumps.

### Changed
- Audio clips in the session slots are prepared in the background as soon as the project opens (and
  after a tempo change), so they play at the first launch instead of starting a few seconds late. A
  clip launched while the others are still being prepared goes first. The memory for prepared audio
  went from 768 MB to 1 GB; in very big projects the clips beyond it are still prepared when launched.
  In the DJ view a clip's button pulses while it's being prepared.
- Entering the DJ view closes the bottom area; opened there, the waves shrink to make room.
- A project with more than two clip tracks (a live set) shows a message in the DJ view instead of the
  decks, and the controllers keep the session. Buses and groups don't count.

## [0.3.85] - 2026-12-14

### Added
- A group's slot in the session has the colours in its menu: the colour goes to all the clips of the
  group's tracks in that row, in one undo step. When the clips of a row share a colour, the group's slot
  shows it, also with the group closed.

### Changed
- Brighter colours: the palette's main hues are more saturated and the pale row became the hues in
  between, just as bright. The session's clips show their colour at full strength, with a dark name,
  instead of darkened. Older projects keep their colours, and their pads on the controllers.

### Fixed
- Renaming a group or a bus in the session showed only "▾ …": the text field was hidden.
- A selected group no longer loses the colour of its slots in the session.

## [0.3.84] - 2026-12-14

### Added
- The crossfader, as in Live: in the session mixer each track (or group, or bus) has A and B buttons to
  put it on a side, and the master has the horizontal crossfader. On the left only the A side plays, on
  the right only B, in the middle both; the tracks on neither side aren't touched. It's saved with the
  project and can be mapped to any MIDI control. On the APC40 mkII the A|B buttons cycle a track's side
  (yellow A, orange B) and the crossfader moves it.

### Changed
- Selecting the arrangement loop (a click on its bar) puts Play's start at the loop's beginning, as in
  Live, and moving it with the arrows takes the start along.

## [0.3.83] - 2026-12-14

### Added
- The arrow keys move the loop, as in Live, in the arrangement and in the clip editors: click the loop
  bar to select it, then ←/→ move it by the grid, ↑/↓ by its own length, Ctrl+←/→ shorten or lengthen
  it, Ctrl+↑/↓ double or halve it. The view follows it; a click elsewhere gives the arrows back.
- A Loop button in the clip editors, and Ctrl+L there, switch the clip's loop on and off.

### Changed
- A click on the orange loop bar no longer switches the loop off: it selects it (lighter, with a white
  border). Ctrl+L or the Loop button switch it.

### Fixed
- Ctrl+D in the arrangement didn't duplicate the clips of a group: a box selection on a group's row now
  takes the clips of its tracks, folded too, and the group's row shows the selected ones in white.

## [0.3.82] - 2026-12-08

### Fixed
- Changing the tempo while the arrangement played could freeze the app for many seconds, with audio
  clips that have a transpose curve: each new render, once ready, rescheduled the track thousands of
  times. Now it does so once.

## [0.3.81] - 2026-12-02

### Changed
- Where Play starts from in the arrangement, as in Live: a click on a clip puts it at the clip's beginning
  (inside a selected range, at the range's), a click on the grid puts it there (snapped), a box
  selection at its beginning. Not only from the ruler any more. While playing the playback goes on: the
  thin line shows the new start, and Stop goes back to it.

## [0.3.80] - 2026-12-02

### Added
- Spectrum, an analyser like Live's: the spectrum of the sound passing through it on a 20 Hz – 20 kHz
  scale. With the mouse over the graph it says the frequency, the nearest note with the cents off and
  the level there. Range, tilt, average and a peak line (double click clears it).
- Tuner: the note playing, a needle on a ±50 cents scale (green when in tune) and the frequency, with
  the reference A from 410 to 480 Hz. One note at a time: chords and drums show nothing.
- Both let the sound through unchanged and cost nothing to the audio: they're in Audio effects.

## [0.3.79] - 2026-12-01

### Fixed
- Editing an audio clip's transpose curve while playing could freeze the app and bring the audio down:
  every change scheduled again all the semitone pieces up to the end of the clip, and thousands piled up.
  Now each piece is scheduled only when it comes near.

## [0.3.78] - 2026-12-01

### Added
- Delete (or Backspace) after a click on a track's header deletes the chosen tracks, as in Live: in the
  arrangement and in the session, in a single undo step. After a click on a clip, a lane or a slot it
  deletes clips as before.

### Fixed
- Import from project: the clips come too (the "Also the clips" box is now checked), and session clips
  in scenes this project doesn't have are no longer lost: the missing scenes are added, with their
  names and colours.
- Deleting with several tracks chosen deleted only the one clicked: the track menu now deletes them all
  ("Delete the 3 tracks").

## [0.3.77] - 2026-11-28

### Changed
- Session: launching a clip with its ▶ also chooses it, and launching a scene moves the chosen slot onto
  its row (in the same column, so the chosen track doesn't change). With the editor open, the editor
  follows: ▶ and the arrows bring it to the chosen clip (an empty slot leaves it where it is). Launching
  from the APC40 or a Launchpad still changes nothing: the controller stays on its instrument.
- Session: the clip open in the editor has an orange mark on its left edge.
- The BPM field moves by whole beats per minute with the arrows and the wheel (it moved by 0.01); a
  tempo with decimals can still be typed.

## [0.3.76] - 2026-11-28

### Fixed
- Recording in the arrangement (● Rec): each note goes into the clip as soon as you release it, so you see
  it at once and, with the loop, hear it from the next round, instead of only after stopping.
- Audio clips crackled ("farted") while dragging a fade, or changing a clip in any way, during playback: the
  stretches cut by one change came back with the next, and piled up. Also gone: a one-sample click when
  an audio stretch starts (playback, loop rounds, changes).

## [0.3.75] - 2026-11-28

### Added
- MIDI recording in the arrangement, as Live's Arrangement Record: ● Rec in the top bar (F9, or REC on the
  APC40). Stopped, it plays from the cursor; playing, it starts where the playhead is. What you play on the
  armed MIDI tracks (⌨ or a MIDI keyboard) becomes a clip on the timeline, in place of what was there; the
  take grows in red while recording. With the loop on, the notes of every round add up; ● Rec again or Stop
  ends it. Input quantization and latency compensation apply as for the session. With "Record them"
  on (Options › Recording › Movements) what you move on an armed track (instrument, effects, macros,
  volume, pan: on screen or from a controller) becomes the new clip's curves, and the controls go back
  where they were; a track where you only moved controls keeps the notes it had there, with the
  movements over them. With the loop the last round's movement wins.
- Export the tracks as WAV (File menu): one file per track in the mix, with its effects, volume, pan, groups
  and sends (not the master's effects), all as long as the mix, 32-bit float, in a new folder.
- Render to audio track (right click on a track header, or Edit › Render all tracks to audio tracks), as
  Live's Freeze and Flatten: the track with its instrument and effects becomes a new audio track right below,
  with the same volume, pan, sends and group; the original stays, muted.

### Changed
- Opening a project loads up to four of its samples together, instead of one at a time.

## [0.3.74] - 2026-11-24

### Changed
- Prisma: when the matrix is full, the red flash of its tab is darker, so the text on it stays readable.

## [0.3.73] - 2026-11-24

### Fixed
- Recording movements in overdub, as Live's latch with a controller: a control you touch now records up to
  the end of the loop, also where you hold it still (the old curve is replaced by its value, it no longer
  comes back); moved over the loop's end it goes on to the end of the next. Turning overdub off ends it before.

## [0.3.72] - 2026-11-24

### Changed
- A recording started from a controller (APC40, Launchpad) or from the screen chooses its slot and brings
  it into view; when the clip is made it opens in the editor, unless you chose another slot meanwhile.

### Fixed
- The first note of a take, played right on the start (or moved before it by the latency compensation),
  was recorded shorter: it now lasts as long as it was held.

## [0.3.71] - 2026-11-24

### Added
- Input quantization, as Live's Record Quantization (Options › Recording, or the right click on ● in the
  top bar): grid (1/4 … 1/32, triplets), strength (100 %: right on the grid, less: part of the way) and the
  note ends too. For new clips and overdub; saved in the project.
- Latency compensation (same window): what you play is recorded where you heard it, not where the engine's
  clock was. The audio device's delay is read by itself, plus a hand correction in ms (remembered on this
  computer).
- Recording the movements, as Live's Automation Arm (same window): while recording (● or overdub), what you
  move on the track (instrument and effect parameters, effects on/off, rack macros, volume, pan; on screen,
  from a controller or a mapped key) becomes the clip's curve, and the control goes back where it was. In
  overdub a movement replaces the curve only where you moved. A curve can only lower the volume: the fader
  goes to the highest point you reached and the curve brings it down.

## [0.3.70] - 2026-11-24

### Added
- Overdub, as Live's Session Record: ● in the top bar (Session on the APC40 mkII, Record on the
  Launchpad Pro) turns it on. What you play on an armed MIDI track goes into its playing clip, where it
  falls in the loop, next to the notes already there; you hear it at the next turn. A note held over
  the loop's end stops there. From turning it on to turning it off is one undo step. The clip being
  overdubbed has a red border in the session and blinks red on the controllers.

## [0.3.69] - 2026-11-24

### Added
- Recording from the APC40 mkII: its Record Arm buttons arm the MIDI tracks (like ⌨, lit while armed),
  and on an armed track an empty slot's pad starts recording, as ● in the session; the same pad
  ends the take. The empty slots of an armed track are dark red, the one recording blinks red. The
  Launchpads' pads record the same way.

## [0.3.68] - 2026-11-24

### Fixed
- Shift+wheel scrolls the audio clip editor again (on Windows it did nothing).

### Changed
- Internal rework of the piano roll, the browser, the audio clip editor, the rack panel and the
  Sampler's waveform and zone editors: their rules now live in separate tested modules. Nothing
  changes in use.

## [0.3.67] - 2026-11-24

### Changed
- Internal rework of the session, device, timeline views and of the app: their rules now live in
  separate tested modules. Nothing changes in use.

## [0.3.66] - 2026-11-23

### Fixed
- The release build no longer fails on GitHub's slower machines: the speed tests run only locally.
  Same app as 0.3.65 (whose build didn't come out), with MIDI recording in the session.

## [0.3.65] - 2026-11-23

### Added
- MIDI recording into the session, as in Live: on a MIDI track armed with ⌨ the empty slots show
  ●. A click records from the next launch boundary (with the transport stopped it starts it); ●
  again ends the take at the next boundary, where the new clip starts looping. "Record here" in a
  slot's menu also records over a clip (the take replaces it). Stopping the transport ends the take
  at the beat after the last note. The whole take is one undo step.
- MIDI keyboards play the armed tracks too (any port that isn't an APC40 or a Launchpad, any channel,
  with velocity), and are recorded. A note mapped to a macro or parameter stays a mapping.

## [0.3.64] - 2026-11-23

### Fixed
- Ripristinato l'avvio dell'app dopo che gli await agli entrypoint impedivano la creazione della finestra.

## [0.3.63] - 2026-11-23

### Fixed
- Risolte segnalazioni SonarCloud sui metodi vuoti documentando i no-op intenzionali.

## [0.3.62] - 2026-11-23

### Changed
- Removed the scripts that built the old example lives from code (and their tests); the demo
  project opened from the app stays.

## [0.3.61] - 2026-11-23

### Changed
- Code quality clean-up (SonarCloud): long functions of instruments, effects, time-stretch,
  controllers and editors split into smaller pieces. The sound is unchanged: every preset of
  every instrument and effect renders bit for bit as before.
- The app starts its devices, recent projects and racks after the window is created, no longer
  inside constructors.
- Release builds: GitHub Actions with the least permissions, and dependencies installed without
  running their install scripts.

## [0.3.60] - 2026-11-23

### Added
- Piano roll: every key shows its note name (when the rows are tall enough to read it); the C
  that marks the octave stays darker, the sharps are written on the black keys.
- EQ: a 96 dB/octave slope for the low and high cuts, a near-vertical "wall" past the frequency.
- Timeline navigation as in Live, with no middle button needed (laptops, touchpads): drag up or
  down on the bar numbers to zoom out or in around that point, sideways to scroll; a click there
  moves the playhead. The ruler now has three bands: numbers, loop, and the scrub area.
- Ctrl+Alt+drag moves the timeline view (Live's hand), like the middle button.
- Z zooms to the selection (the time range, otherwise the selected clips), W shows the whole
  piece, X goes back to the view before. Also in the View menu.
- Clip editors: dragging up or down on the ruler zooms too, as on the timeline.
- Grid, as in Live: Grid in the control bar chooses Adaptive (it follows the zoom) or a fixed value
  from 1/32 to 8 bars, the same in the timeline, piano roll, audio editor and curves; "3" turns
  on triplets. Ctrl+1 and Ctrl+2 make it narrower or wider (an adaptive grid gets denser or
  sparser), Ctrl+3 toggles triplets; also in Options.
- Automation of an effect's on/off (Live's "Device On"), for effects without dry/wet such as
  Beat Repeat: every effect has On/Off first in the curve menus of clips and of the master
  automation. The curve goes in steps: on or off while the clip plays; outside it the effect's
  button decides again.
- Spectral Resonator: a new effect that makes any sound ring at a chosen note, in the spirit of
  Live's. The sound's spectrum rings only near the partials of the Note (with Fine) and of its
  Chord (octave, fifth, power, major, minor, sus4, 7ths, phrygian), for the Decay; Damping darkens
  the high partials, Stretch and Shift pull them off the harmonic series (bells, metal), Unison
  doubles the note detuned and spread in stereo, Mod moves the partials (Chorus, Wander) or chops
  them into grains (Granular). Resolution trades precision on low notes against delay: the
  resonance comes 21, 43 or 85 ms after the dry sound. Presets: Tuned drums, Dark choir, Phrygian
  drone, Metal bells, Broken radio, Glass grains, Wide pad, Sub resonance.

### Changed
- Draw mode (B) is one for the whole app, as in Live: it turns on note drawing in the piano roll
  and step drawing in the modulation lanes and the master automation together. B works from
  anywhere, and Options › Draw mode shows it.
- Clip editors: dragging the loop bar whole carries the start marker with it, so the clip still
  starts in the same place in the loop. Dragging an edge leaves it where it is.

### Fixed
- A drop-down menu (the warp algorithm, presets, modulation targets…) no longer traps the
  keyboard: after a choice with the mouse it gives the focus back, and while it has focus it keeps
  only the arrows and Enter, so Space, B and the other shortcuts keep working.

## [0.3.59] - 2026-11-22

### Added
- Linux version: an AppImage that updates itself and a .deb for Debian/Ubuntu, published with
  every release next to the Windows installer. Download links in the README.

## [0.3.58] - 2026-11-22

### Added
- Kick: a Crush section, the distortion of hard kicks. Body and tail go through a hard curve
  (Amount, with Asymmetry for even harmonics), oversampled, then through a resonant low-pass that
  gives the distortion its tone; the snap stays clean on top. Off by default: existing kicks sound
  the same.
- Kick: Bend in the Tail section glides the whole kick down onto its note, slower than the body's
  fall: the tonal "doom" of hardtek and frenchcore kicks. New presets: Hardtek, Frenchcore,
  Warehouse.
- Transient: a new effect that shapes hits without a threshold. Attack raises or softens the first
  milliseconds of every hit, Sustain what follows; Speed, Length, Output, Clip and Mix. Presets for
  kick punch, tight kick, snare crack, clicky percussion and more room.
- File › Import from project…: brings tracks, groups, buses and the master's effects and racks from
  another project folder into the open one, with their instruments, devices, racks, macros, mixer
  and sends, and optionally their clips. A group brings all its tracks; sidechains and sends towards
  what stays behind are closed. The audio files they use are copied into this project's folder. One
  undo step.
- Open a project from Windows: a double click on its file, or "Open in studiomio" in the right-click
  menu of its folder (also of the empty space inside it). If studiomio is already open, the project
  opens in that window. Project folders show the studiomio icon once the app opens or saves them.

### Changed
- The project file is now `progetto.studiomio` instead of `progetto.json` (same content), so that
  Windows knows it opens with studiomio. Older projects open as before and are converted the first
  time they're saved; ZIPs made by older versions open too. Older versions of the app can't open
  the converted projects: update them.
- In the desktop app, Open, Save as and Import from project choose the folder with the Windows
  dialog.

### Fixed
- Pitch Shifter: the Glide knob was drawn broken and couldn't be turned or mapped to a macro; it now
  goes from 1 ms to 2 s.

## [0.3.57] - 2026-11-10

### Changed
- More code cleanup from the code-quality analysis: unused internal code removed, with no change in
  how anything works or sounds.

## [0.3.56] - 2026-11-09

### Changed
- Internal cleanup after a code-quality analysis: simpler, more readable code in the engine, the
  devices, the controllers and the interface, with no change in how anything works or sounds. The
  release build now uses fixed, verified versions of its tools.

## [0.3.55] - 2026-11-09

### Added
- Master automation on/off: the "On" button in the master's automation lane (or the master's right-click
  menu) switches all its curves off without deleting them; the knobs take over until you switch them
  back on. It's saved with the project and can be undone.

## [0.3.54] - 2026-11-09

### Changed
- studiomio is now in English: menus, messages, devices and their parameters, presets, factory
  racks and the shortcuts help. Projects, presets and racks saved before keep working and sound
  the same; a preset chosen in an earlier version keeps its old name in the project. The folders
  under Documents\studiomio keep their names.

## [0.3.53] - 2026-11-07

### Fixed
- With the ⌨ button on, the keys that play notes now always play, even in a project where they are
  mapped to macros or parameters: they used to move the macros instead of playing. Turn ⌨ off and
  the mappings work again; keys outside the note layout stay mapped all the time.
- An Analog or Neuro with its step sequencer on stayed silent when played by hand with the
  transport stopped. Now a held note runs the sequencer on its own clock, from the first step, and
  the transport takes back the grid when it starts.

## [0.3.52] - 2026-11-07

### Added
- Play MIDI tracks from the computer keyboard. Turn on the ⌨ button of a track, in the Arrangement
  or in the Session mixer: A to L are the white keys, W E T Y U O P the black keys, Z X change the
  octave and C V the velocity, as in Live. Notes last as long as the key is held, with the
  transport stopped or running; more tracks can listen at once. On a Drum Machine A starts from
  the first pad. Keys mapped to macros come first, and Ctrl shortcuts and text fields keep working.
- Arpeggiator, a new device for MIDI tracks. It takes the notes of the clips and the ones played
  by hand, on the beat grid while the transport runs and from the first note when it is stopped.
  Styles: up, down, up and down, down and up, inward, pedal, as played, random, chord. Also octaves,
  repeat, division, gate, swing, chance, Hold, and 12 presets. Random and chance repeat the same
  way on every loop of a clip.
- Salsiccia, the master rack of the Cripta live, among the factory Audio Effect Racks: compression,
  tape, OTT, EQ and clipper, with one macro per idea.

### Changed
- ⊕ Map on LFO and Envelope can be clicked instead of dragged. The mappable controls light up,
  then scroll the chain and change tabs calmly and click as many as you want; Esc or another click
  ends it. Dragging still works, and now the chain scrolls by itself near its edges.
- The mouse wheel scrolls the device chain sideways, except over a control that uses the wheel.
- Zooming the piano roll vertically is easy to find: Ctrl+wheel over the piano keys, or
  Ctrl+Shift+wheel anywhere. Before it was only Alt+wheel, which still works.

### Fixed
- The mouse wheel also scrolls the track column of the Arrangement, not only the timeline.

## [0.3.51] - 2026-11-05

### Fixed
- Copied devices can really be pasted onto another track. Ctrl+V only worked while the keyboard
  was on the device view: after clicking another track in the Arrangement, a slot in Session or
  the piano roll it said the clipboard was empty. Now it pastes on the selected track and shows
  its chain. "Paste devices" is also in the right-click menu of a track, and "Paste" in
  the empty part of a chain, even one with no effects.

## [0.3.50] - 2026-11-05

### Added
- Session: several clips can be selected together. Shift+drag draws a rectangle from any slot,
  even on a full grid (from an empty slot, no Shift needed); Shift+click or Shift+arrows extend it,
  Ctrl+click adds or removes one clip, Ctrl+A takes them all. They launch, move (Ctrl copies),
  duplicate, cut, copy, paste, recolour and delete together, in one undo step. Pasted, they keep their shape; on the timeline the scenes go one
  after the other.
- Noise Gate: a real gate with a threshold (the old Gate, the one with the step pattern, is now
  called Trance Gate). Hysteresis, attack, hold, release, floor, invert, detector filters and
  sidechain.
- Compressor and Noise Gate have a graph: the curve, a dot showing where the sound is right now,
  the gain reduction, and a threshold you can drag.
- Instruments, effects and whole racks can be copied, cut, pasted and duplicated, also onto
  another track: Ctrl+C/X/V/D on the device chosen by clicking its name, or from its right-click
  menu. A modulator keeps the targets copied with it.
- "Show automation" in the right-click menu of knobs, macros, volume and pan: it opens the
  curve of that control in a clip of the track, or on the timeline for the master.
- Modulation curves can be copied and pasted, onto another parameter or into another clip:
  Shift+drag picks a stretch of the curve, which can then be dragged as a whole, copied, cut or
  deleted; with nothing picked the whole curve is copied.
- Ready-made modulation shapes (the ∿ button, or F on the lane): sine, triangle, ramps, square,
  pump and two random ones. They fill the picked stretch, or the whole clip, with a cycle from
  8 bars down to 1/32, or a single one over the whole stretch ("All"); depth and invert too. Change
  the cycle or the depth afterwards and the shape is redrawn in the same place.
- Drawing modulation: B turns drawing on and off, Alt draws freehand instead of steps on the
  grid. The lane is taller and its top edge changes its height.

### Fixed
- The sidechain menu no longer grows with the names of the tracks.
- The Compressor did not reach the reduction it promised in Peak mode: asked for 9 dB it gave
  between 5.5 and 8.7, depending on attack and release, so moving the attack changed how much it
  compressed. Now it follows the curve at any setting. Sets using it in Peak mode compress up to
  3.5 dB more than before on sustained sounds: check their balance.

## [0.3.49] - 2026-11-01

### Added
- Unsaved changes are no longer lost if the app freezes or is closed badly. Every 30
  seconds, if something changed, a project saved in a folder writes a recovery copy next to
  it (`progetto.recupero.json`; the saved project is never touched). Reopening the folder
  asks whether to restore those changes or throw them away. Saving removes the copy.
- When the window stops responding or closes by itself, the app notes where it was stuck in
  `Documents\studiomio\Blocchi`: send that file along to get the cause fixed.

## [0.3.48] - 2026-11-01

### Fixed
- The whole set could suddenly go silent while playing (after changing a Prisma preset or
  launching a scene whose clip changes the sound) until the project was opened again. A
  Prisma oscillator switched off during a note kept sliding its wavetable position out of the
  table; switched back on, it produced an invalid sample that jammed every filter and
  compressor after it, up to the master. Now the position stays put.
- Every instrument and effect now checks its own sound: if it produces an invalid sample or
  an error, that piece is dropped and only that device is restarted, so the rest of the set
  keeps playing. The status bar says which device it was.

## [0.3.47] - 2026-10-31

### Added
- Prisma has 69 new presets (111 in all): basses (Boom, Dirty reese, Industrial bass,
  Macro growl, Squared acid, Octave bass…), leads (Hoover, Trance lead, Shrill lead,
  Chiptune lead…), pads and drones (Dark pad, Dark choir, Opening pad, Fifths drone…),
  keys and plucks (Electric piano, Trance pluck, Kalimba, Iron stab, House organ…),
  sequences living inside the sound (Phrygian arpeggio, Acid sequence, Trance gate, Step
  filter) and effects (Rising noise, Dub siren, Laser burst, Impact, Helicopter, Electronic
  tom, Synthetic snare…). Each sits at the same level as the existing ones.

## [0.3.46] - 2026-10-30

### Added
- A MIDI clip can carry its own sound, like a program change: in the piano roll, "Use the
  current sound" stores the instrument's current settings (preset and knobs) in the clip, and
  when the clip starts the track's instrument switches to that sound, right on the clip's
  first beat. It is applied once per launch, not on every loop, so knob tweaks while the clip
  plays stay; starting playback in the middle of the clip also gives its sound. The
  instrument keeps the last sound after the clip stops. Clips without a sound leave the
  instrument as it is; a sound saved for another instrument type is ignored. "×" removes it.

## [0.3.45] - 2026-10-30

### Added
- Recent projects in the File menu: the last eight project folders you opened or saved with
  "Save as…" are listed under "Open project from ZIP…", most recent first; click one to
  open it. After a restart the browser may ask again for permission to use the folder. A
  folder that has been moved or deleted drops out of the list, and "Clear the recent
  list" empties it.

## [0.3.44] - 2026-10-29

### Added
- Copy to the session, the reverse of "Copy to the arrangement": select clips in the arrangement
  (or a stretch of time), right-click › "Copy to session" (also in the Edit menu). A new
  scene appears at the bottom of the session, named after its bars, with one looping clip per
  track covering the whole stretch, so the tracks stay in time with each other. A clip that
  just repeats its own loop stays as it is; the rest is joined as with Consolidate (MIDI notes
  laid out, audio rendered into a new file).
- A bigger colour palette for tracks, clips and scenes: 26 colours in two rows by hue, strong
  colours on top (red, orange, yellow, lime, green, emerald, cyan, blue, violet, magenta, pink,
  brown, white) and the softer ones underneath. New tracks now start with the strong colours.

### Changed
- On the APC40 and the Launchpads every palette colour has its own pad colour, picked by hand
  as Live does, so the strong and soft versions of a hue stay apart on the grid. Before, two
  colours could end up on the same pad colour, and the soft red showed up as pink.

## [0.3.43] - 2026-10-29

### Added
- Dragging the edge of a selected clip in the arrangement now resizes every selected clip, as in
  Live: the same edge of each clip moves by the same amount, even across tracks, and each clip
  stops at its own limits. One undo step brings them all back.

## [0.3.42] - 2026-10-29

### Added
- Six new Instrument Racks built around LFO and Envelope, already connected and moving on
  their own while the transport plays: Wobble (a tempo LFO opening the Neuro's cutoff, fold and
  vowel, with macros for rate and shape), Pompa (a pad that ducks on every beat like a
  sidechain, drifting in cutoff and pan), Cancello (a supersaw trance gate in sixteenths,
  scattered left and right), Acido vivo (a 303 whose cutoff sweeps by itself, with random
  sixteenth-note jitter), Sirena (the rave siren, plus a two-tone alarm) and Colpo (a neuro stab
  with a per-note filter and FM bite and a delayed vibrato). Their macros control how much and
  how fast the modulators move.

## [0.3.41] - 2026-10-29

### Added
- Two new devices for any chain, LFO and Envelope. They leave the sound alone and
  move up to 8 parameters each: any knob of the instrument or of the effects, rack macros, and
  the track's volume and pan. They work like Prisma's LFOs and envelopes: the LFO has the same
  shapes and the same drawable shape with curved segments, a tempo or Hz rate, phase, delay and
  rise, and it can run free (locked to the bar), restart on every note, or play once per note.
  The envelope has attack, hold, decay, sustain and release with curves, and starts on the
  track's notes or on every beat division (with a gate length), so −100 % on the volume pumps
  like a sidechain.
- To connect one, drag its "⊕ Map" chip onto any knob in the chain, or pick volume, pan or a
  macro from a destination's menu. Each destination has its own amount (−100 … +100 % of the
  knob's travel) that can itself be mapped to a macro or moved by a clip curve. Knobs moved by a
  modulator are marked with ∿ and follow it while playing; right-click one to remove it.
- Modulators add up with clip curves and with each other instead of replacing them. One
  modulator can also move another one's knobs (an envelope opening an LFO's depth).
- Presets for both (Wobble, Pompa 1/4, Swell, Vibrato…). Saved racks keep their modulators'
  destinations inside the rack.

## [0.3.40] - 2026-10-29

### Added
- A Drum Machine pad can now play a whole instrument, like a Drum Rack pad in Live: choose Kick,
  Snare or Hat e Piatti in the pad's sound menu (under Strumenti). The instrument's own panel
  opens next to the pad, with its presets, and works as it does on its own, samples included. A
  Hat e Piatti pad plays the piece you choose in its panel. The pad keeps its level, pan and
  choke group, so a closed and an open hi-hat on two pads choke each other. Dragging a pad onto
  another moves or copies its instrument with it. The instrument's knobs can be mapped to macros
  and get modulation curves like any other parameter.
- New Drum Machine kits built with the instruments, on the General MIDI notes (kick, side stick,
  snares, closed, pedal and open hats choking each other, second kick, crash, ride): Strumenti,
  Rave (rumble kick in E, snare with room, dry hats), Industriale (everything driven, ring-mod
  metals), 808 instruments, Acoustic and Lo-fi. They are also in the browser under Drums.
- New presets: Acustica for the Kick, Industriale for the Snare, Lo-fi for Hat e Piatti.
- More Drum Machine kits made with the instruments: House, Dub techno, Breakbeat, Trap, Minimal,
  Electro.
- Drum racks among the factory Instrument Racks: Rave drums, Dub drums, Broken drums,
  Industrial drums (Drum Machine kits with effects, whose macros reach into the instruments
  on the pads: the kick's tail and rumble, the snare's room, the hi-hats' decay and brightness),
  plus Kick, Snare and Moving hats to build a kick, a snare or moving hi-hats from eight
  knobs.
- Many new synth presets. Analog: Sub, Pulsing bass, Offbeat bass and Frantic acid (with
  the step sequencer on), Funk bass, Analog reese, Rave stab, Dub chord, Analog strings,
  Analog brass, Dark pad, Fifth lead, Portamento lead, Analog organ, Little bell,
  Mosquito, Dub pluck. Neuro: Pumping reese, Neuro wobble, Talkbox, Phrygian bass (sequencer),
  Slow growl, Industrial, Sub with bite, Dark reese, Neuro stab, Glitch S&H, Fall.
  Wavetable: Rave siren, Digital stab, Pulsar pad, Metallic bass, Additive lead, Octave
  arpeggio, Spectral wind, 1/16 growl bass. Prisma: Siren, Rave stab, Vowel pad, Comb
  bass, Metal harp, Dub chord. Kick: House, Trance, Dub techno, Hardgroove, Electro,
  Minimal, Breakbeat. Snare: Breakbeat, Trap, Dubstep, Brushes, Electric. Hats and Cymbals: 909,
  Trap, Dub, Gong, Minimal.

## [0.3.39] - 2026-10-29

### Added
- Snare, a new instrument for building snares in layers, like the Kick. Colpo: the stick (a click,
  filtered noise or a sample). Skin: the drum's tone, the two modes of the head tuned to the note
  with a small pitch drop (amount, time, overtone, shape), or a sample. Snares: the snare wires,
  filtered noise that starts after a short delay, with Grain to make it crunchy like an old
  sampler. Room: a short stereo room. The head is tuned to a note (A1 to A3, or following the
  notes played from D1), and soft hits are quieter and, with Vel → tone, darker, as on a real
  snare. Drop an audio file or a browser sample on the Hit or Skin card to use it. Presets:
  909, 808, Techno, Rimshot, Lo-fi, Large room, Acoustic.
- Hat e Piatti, a new instrument just for hi-hats and cymbals. Six pieces on the General MIDI
  notes, so drum parts written elsewhere play right: closed hat (F#1), pedal hat (G#1), open hat
  (A#1), crash (C#2), ride (D#2) and ride bell (F2). Closed and pedal choke the open hat, like a
  real hi-hat. Each piece is a synth (six detuned squares, noise and bell partials, filtered) or
  a sample, with tuning, decay, brightness, noise, bell, level and pan. For all pieces: three
  kinds of metal (808, Rough, Ring), variation from hit to hit, stereo width, drive. The panel
  shows the pieces as pads (click to play, drop an audio file or a browser sample on a pad to use
  it) and draws the hit of the chosen piece. Presets: 808, Dry techno, Industrial, Acoustic.

## [0.3.38] - 2026-10-29

### Added
- Racks inside racks, as in Live. Ctrl+G on devices that are already in a rack makes a new rack
  inside it; Ctrl+G on a whole rack (click its name) wraps it in a new one. ◂ ▸ move a device or a
  rack out of the rack it's in, and into the rack next to it; right-click a rack's header to put
  it into the rack before or after. A macro can map any parameter inside its rack, however deep,
  and the macros of the racks inside it: with Map on, choose a macro and click a macro of an inner
  rack (or use its right-click menu). An inner macro moved by an outer one shows its badge and
  can't be turned by hand. Clip curves on an outer macro reach the inner racks' parameters.
  Nested racks are saved in projects and in saved racks (★).
- Kick, a new instrument for building kicks in layers. Snap: a click, filtered noise or a sample.
  Body: a sine dropping from above to the note (amount, time, curve, shape) or a kick sample, with
  attack, hold and decay. Tail: the sub that stays on the note. Rumble: the dark, driven techno
  tail that swells between hits. The kick is tuned to a note (C0 to C2, or following the notes
  played), and the output has soft, hard or folding saturation and a low cut. The panel draws the
  hit as it sounds, with the pitch drop; drop an audio file or a browser sample on the Snap or
  Body card to use it. Presets: Techno, 909, Long 808, Rumble, Industrial, Deep, Dry.

## [0.3.37] - 2026-10-28

### Added
- Fades on audio clips in the arrangement, as in Live: hover a clip (or select it) and drag the
  small handles in its top corners to set the fade in and the fade out. The faded part is shaded
  with the volume line drawn over it. Fades don't follow the grid, and you hear them while
  dragging. They are saved with the project, a split keeps only the fades of the original edges,
  and Consolidate bakes them into the new file.
- Audio clips can modulate their own transpose, like Live's Transposition envelope: in the clip
  editor's Modulations choose Clip › Transpose and draw a curve (−48 to +48 semitones, added to
  the clip's transpose). The clip plays the nearest semitone, keeping its timing with every warp
  mode. Each semitone the curve reaches is rendered once, so the first play of a new value can
  take a moment.

## [0.3.36] - 2026-10-28

### Added
- Consolidate (Ctrl+J, in the Edit menu and in the clip menu), as in Live: on each track, the
  selected clips from the first to the last become a single clip that sounds the same. Clips in
  between are included, and loops become real notes or audio. With a time selection only that
  stretch is consolidated. MIDI clips merge their notes and clip modulations. Audio clips are
  rendered without the track's effects into a new file in the project folder, and their clip
  modulations stay on the new clip. A single undo restores the original clips.

## [0.3.35] - 2026-10-28

### Added
- Time selection in the arrangement, as in Live: a box that only covers part of a clip now
  selects just that stretch of time, and its edges follow the grid. Dragging the highlighted
  stretch splits the clip at its edges and moves only that part (Ctrl copies it). Delete removes
  only the stretch, and Ctrl+E splits the clip at both edges. A single undo puts the clip back
  together.

## [0.3.34] - 2026-10-28

### Added
- Rack macros have a new mode, Spring: a knob that goes back on its own. While you move it the
  mapped parameters follow, and when you let go it glides back to its rest position. Both are
  set under the knob: drag ↺ up or down for the rest position, and click the return time to
  choose it in note values (1/16 to 4 bars, following the tempo) or milliseconds (50 ms to
  5 s), or type your own (for example 300 ms, 3/16 or 2 bars). It works from everything that
  moves macros: the mouse, mapped computer keys, MIDI-mapped controllers, the APC40 mkII and the
  Launchpads. A key or a MIDI note pulls the spring all the way while held. Knobs and faders
  can't say when you let go, so the spring waits until they stop moving for a moment.
  Moving a spring doesn't fill the undo history, and the project and saved racks always store
  it at rest.

## [0.3.33] - 2026-10-27

### Added
- Scenes can be dragged to change their order: grab a scene in the session and drop it where
  the line shows. Its clips move with it, and the move can be undone.

## [0.3.32] - 2026-10-27

### Changed
- A scene is now highlighted as soon as one of its clips is playing: launching a clip from
  another scene highlights both scenes.
- On the APC40 mkII the playing scene is steady green, like the playing clips, instead of
  pulsing. Scenes that have clips but no colour are white instead of green, so they don't
  look like they are playing.

## [0.3.31] - 2026-10-27

### Added
- The scene that is playing is now highlighted, like in Live: a scene plays when all of its
  clips are playing. In the session its ▶ turns green with a green outline (and blinks while
  the scene waits to start). On the APC40 mkII and the Launchpads its launch button pulses
  green.

## [0.3.30] - 2026-10-27

### Added
- A Pitch Shifter effect: it moves the pitch up or down by up to two octaves (Semitones and
  Fine) without changing the tempo. Window sets the grain: short sounds metallic and robotic,
  long sounds smoother. Stereo detunes the left channel down and the right up, to double a
  voice; Feedback sends the shifted sound back in, so it spirals up or down; Glide makes
  changes of Semitones slide, for dives on a macro. Presets include octave down and up, a
  demon voice, doubling, a fifth, a spiral and a robot.

## [0.3.29] - 2026-10-26

### Added
- Tracks can be dragged to change their order: grab a track header in the arrangement (or a
  column head in the session) and drop it where the line shows. A group moves with its tracks.
  Dropping a track among the tracks of an open group puts it in that group, and dropping it
  below all the tracks takes it out. Buses can be dragged too, among the other buses.
- Buses can be collapsed in the session with ▾ on their head (or from their menu). A collapsed
  bus keeps playing but its column is narrow: its name runs down the column, and its mixer
  shows only mute and solo. Click ▸ or the column to open it again. Collapsed buses stay that
  way when the project is saved.
- Clicking the master opens its effect chain, like clicking a track does: its header in the
  arrangement (anywhere except its buttons and volume) and its head in the session.

### Changed
- The master row in the arrangement no longer lists its effects: with many effects the list
  ran off the right edge, and clicking the master now opens the whole chain. The row is empty,
  like a track lane, and a click on it opens the chain too.

## [0.3.28] - 2026-10-25

### Added
- The knobs of instruments and effects now follow the automation while it plays: when a clip
  curve or a master curve moves a parameter, its pointer and number show the value you hear (in
  red, with an arc from where the knob is set), then go back when the curve ends or playback
  stops. It works through rack macros too (the macro and the parameters it moves), and choices
  show the option the curve picks.
- The APC40 mkII follows the automation too: the LED rings of the 8 Device Control knobs show
  the value you hear while a curve plays (the Launchpad Pro MK3's device faders do the same).
  Turning a knob starts from that value, without jumps, and sets the parameter so you hear
  where the knob is.

### Fixed
- On the APC40 mkII the LED rings of the Device Control knobs could stay dark after choosing a
  track (only a knob whose value kept changing lit up) until you moved to another device and
  back. A moment after a device, bank or track is chosen, all 8 rings are now sent again.

## [0.3.27] - 2026-10-25

### Added
- The device view (instruments and effects) can be made taller by dragging its top edge, like
  the piano roll; the height is remembered and a double click brings back the starting one.
  Dragging it further down once it is at its smallest folds it: the view slides down until only
  its title bar is left (let go earlier and it comes back up). Drag the edge up again to bring
  it back.

### Fixed
- The timeline no longer goes black for a moment while the area below it is resized.

## [0.3.26] - 2026-10-24

### Fixed
- With Windows display scaling above 100% (125%, 150%…) the drawings of the devices grew wider
  at every redraw, without end: Prisma's wavetables, envelopes and LFOs stretched forever and
  the Sampler's waveform turned into a white box. They now keep their size at any scaling.

## [0.3.25] - 2026-10-24

### Added
- The master automation can now be drawn and seen: the "A" button in the master row (or
  right-click › "Show the automation") opens a row under it. On the left pick the effect (or
  rack) and the parameter (or macro), on the right draw the curve on the timeline, with its zoom
  and scrolling: click adds a point, drag moves it, double-click deletes it, ✎ paints steps on
  the grid, × clears the curve. The "A" button has a dot when the master has curves, and effects
  with a curve show a ● in the master row and in the menus.

### Fixed
- Modulation editor: deleting the effect whose curve is shown closes the lane instead of leaving
  it on a parameter that no longer exists.

## [0.3.24] - 2026-10-24

### Added
- Master automation on the timeline: curves in timeline beats on the master's effect parameters
  and on the macros of its racks (Macchina, Tornado…), like clip envelopes but for the whole mix.
  They move the knob from where it is, play live and in "Export the mix as WAV…", restart with
  each pass of the timeline loop, flip switch and button macros past halfway as if pressed, and
  go back to neutral when the transport stops. They're saved with the project.

## [0.3.23] - 2026-10-22

### Added
- MIDI mapping for any controller, like Live's MIDI Map: turn on MIDI in the control bar (Ctrl+M,
  or Options › Map MIDI), click a control, then move the knob or fader or hit the pad that
  will move it (Del removes it, Esc turns MIDI off). It maps rack macros, instrument and effect
  parameters, and the mixer: track volume, pan, sends, mute and solo, master volume and mute.
  A CC sets the control to its position (volume follows Live's fader, 0 dB at about 85%; pan
  centres at 64; mute, solo, switches and buttons are on from 64 up). A note works like a KEY
  press: switches and menus step, knobs jump end to end, button macros stay on while the note is
  held, mute and solo flip, volume goes between 0 dB and −∞. Controls are told apart by channel
  and number, whichever port they come from. One control can move several targets. Mappings are
  saved with the project, and a fader move is a single undo step. The APC40 mkII and Launchpads
  keep their own mapping; the other MIDI inputs are opened only while MIDI is on or the project
  has mappings (on Windows an open port can't be used by other programs).

## [0.3.22] - 2026-10-22

### Added
- File › Collect and save as ZIP…: puts the whole project in one file you can pass to another
  user. The ZIP holds the project and all the audio it uses (and only that: unused files and the
  backup stay out). If the project is already on disk it's saved first. A missing audio file
  stops it and names the file.
- File › Open project from ZIP… (or drop the ZIP on the window) opens a project received this
  way, with no need to unzip it. It opens as an unsaved project: Save asks for the folder to put
  it in. ZIPs made by hand also work (compressed by Windows Explorer, 7-Zip or the Finder, with or
  without the project folder inside). Unzipped, the ZIP is an ordinary project folder.

## [0.3.21] - 2026-10-22

### Fixed
- Browser, User presets: the Instrument Rack and Audio Effect Rack folders no longer get mixed up
  (they opened and highlighted together and both showed the same racks).

## [0.3.20] - 2026-10-22

### Added
- Analog and Neuro have a step sequencer, like a 303 that writes its own lines (new Sequencer
  section, off by default: existing projects sound as before). Turned on, the synth doesn't play
  the notes it receives: while a note is held it plays a pattern of steps locked to the bar,
  transposed to that note, so a clip only has to hold the root (or the chords of a progression).
  Pattern picks one of 128 patterns (a new one starts at the top of the loop, as on a 303);
  Density adds notes without moving the others (eighth-note offbeats first, the gaps between the
  kicks), Height widens the scale in order (Scale: Phrygian, Phrygian and tritone, Minor, Octaves,
  Fifths), Accents and Slide set how many of each, plus Steps (1–32), Rate (1/8, 1/16,
  1/16T, 1/32), Octave, Gate and Downbeat › "Leave to the kick" (no steps on the beat). Map
  Pattern and Density to rack macros and the line changes while you turn them. A clip can switch
  the sequencer on with its own modulation.
- Factory racks from the "Rave illegale" live:
  - Offbeat (Instrument Rack): Neuro offbeat bass with Cutoff, Bite, Tail, Sub, Growl,
    Distortion, Vocal and Rumble; its sequencer is set up (off) to leave the downbeat to the kick.
  - 303 (Instrument Rack): Analog in Legato with Cutoff, Resonance, Env Mod, Decay, Accent,
    Glide, and Pattern and Follia for the step sequencer (turn it on in the Sequencer section).
  - Acid FX (Audio Effect Rack): Distortion, Cut (step gate), Phaser, Echo, Space and a
    Ripeti button.
  - Macchina (Audio Effect Rack): Ripeti 1/8, 1/16 and 1/32, Al contrario and Stop nastro
    buttons, then Sottrazione (high-pass), Muro (low-pass) and Lo-fi. All at 0, the sound passes
    unchanged.

## [0.3.19] - 2026-10-21

### Changed
- Sampler: every zone can now have its own pitch (Transpose, Detune, Key track, Env pitch),
  filter, all three envelopes and LFO, besides loop and Reverse. As before, a zone follows zone 1
  until you change one of these with the zone selected. The card titles say which zone you are
  editing. Only the mode, the voice (Poly/Mono/Legato with Glide: one voice serves every zone)
  and the output stay shared; they are in the new "Voice and output" card. Existing projects sound
  as before.
- Sampler: the Zone card no longer has Tune and Fine, which did the same as the zone's Transpose
  and Detune. Projects and saved racks convert them when they open, so every zone keeps its pitch.
  Projects saved from this version on can't be opened by older versions.

### Fixed
- Sampler: the Zone card shows the zone's Pan again, and the "Voice and output" card shows the
  Sampler's own Pan (before, the zone's Pan ended up there and the overall Pan was missing).

## [0.3.18] - 2026-10-21

### Added
- Five new factory Audio Effect Racks in Audio effects › Audio Effect Rack. With every macro at
  0 the sound passes untouched:
  - Fade to Grey: a transition like Live's. Turn Fade and the sound narrows into a grey wash:
    the filters close in from both sides, echo and reverb grow, the stereo image shrinks and
    the level drops. Echo, Echo time, Tail, Dark and Resonance shape the wash.
  - Dub: a King Tubby send delay with Throw (feedback that runs away on its own), Tempo, Dark,
    a sweeping high-pass, Spring (spring-like reverb) and Tape.
  - French Touch: the resonant filter-house sweep, with Pompa (quarter-note sidechain pump),
    Phaser, Dirty and Glue.
  - Cassette: a worn tape with Wow, Tape, Bit, Dull, Narrow and a Stop button that brakes it.
  - Wall: a shoegaze wall of sound with Fuzz, Lever (vibrato arm), Suck (reverse swell), Echo,
    an endless reverb and Width.
- Four new factory Instrument Racks in Strumenti › Instrument Rack:
  - New wave: a new-wave polysynth (Analog) with ensemble chorus, ping-pong echo and hall.
  - Oxygen: Oxygène-style string machine (Wavetable) through a slow phaser.
  - Hoover: the rave hoover (Wavetable) with Swoop, Glide, PWM, Width and Octave down.
  - Jump: 80s polysynth brass (Analog) with Bite, Swell (brass swell), Thickness and Glue.

### Fixed
- Sampler: the bottom row of controls was cut off at the bottom of the device panel. The panel
  now fits its height, and the envelope knobs sit beside the drawing, which is about twice as
  tall as before.

## [0.3.17] - 2026-10-21

### Added
- Sampler: each zone can have its own loop (mode, crossfade, release), Reverse and volume
  envelope, so a kit can have a short hi-hat and a long crash in one Sampler. A zone follows
  zone 1 until you change one of these controls with it selected; then it keeps its own. The
  "Like zone 1" button next to the zone menu shows which is which and links the zone back.
  Existing projects and presets sound as before.

### Changed
- Sampler: the envelope drawing is taller and zooms to the envelope, filling the width instead
  of squeezing short times into the left corner. The zoom holds still while you drag a handle.

### Fixed
- Browser › Drums lists only the Drum Machine kits, not the Sampler presets.

## [0.3.16] - 2026-10-21

### Changed
- Devices in the chain use the whole height of the panel: their sections wrap onto as many rows
  as fit, in reading order, so an effect like Beat Repeat is about half as wide instead of one
  long row with empty space below. Big instruments (Analog, Neuro) read left to right and then
  down, instead of column by column.

## [0.3.15] - 2026-10-21

### Added
- Tornado, a factory Audio Effect Rack to play live like Turnado: eight effects in a row, one
  macro each (Stutter, Reverse, Gate, Lo-fi, Filter, Flanger, Pan, Stop). With a macro at 0
  its effect is out and the sound passes untouched; turning it brings the effect in harder.
  Stop is a button: hold it to brake the tape, let go and it spins back up. Find it in Audio
  audio › Audio Effect Rack; on the APC40 the 8 Device Control knobs play the macros.
- Three factory Instrument Racks in Strumenti › Instrument Rack, each an instrument preset with
  effects and 8 macros that move both:
  - Acid: Analog's Acid with the 303 knobs (Cutoff, Resonance, Env Mod, Decay, Accent, Glide),
    plus Dirty (saturation) and Echo (ping-pong delay and plate).
  - Fog: Wavetable's Breathing pad with Open, Morph, Breath, Width, Slowness, a trance
    Gate, Echo and Space.
  - Growl: Neuro's Neuro growl bass with Cutoff, Growl, Vocal, a tempo-synced Wobble and
    its Rate, Distortion, Phaser and OTT, with the lows kept mono.

## [0.3.14] - 2026-10-21

### Added
- Computer keyboard mapping, like Live's Key Map: turn on KEY in the control bar (Ctrl+K, or
  Options › Map the computer keyboard), click a rack macro or a parameter of an instrument
  or effect, then press the key that will move it (Del removes it, Esc turns KEY off). Mapped
  keys show on their controls. With KEY off, a key flips a switch macro, holds a button macro on
  while it stays down, jumps a knob macro or a parameter between its two ends and steps a menu
  to its next choice. One key can move several controls. The mappings are saved with the
  project and every press can be undone (except holding a button). Keys that are already
  shortcuts (Space, Tab, Enter, Del, +, −, Esc, arrows) can't be mapped; a mapped key takes
  over the piano roll's Q, B and F.
- Beat Repeat: the Solo Repeat switch turns off the repeats in time, so the effect repeats only
  while Repeat is on; with Repeat off the sound passes untouched, as if the effect were off,
  even in Gate mode (which then lets the sound through like Insert). Map Repeat to a key or
  to a rack's button macro to play it live.
- Saved racks, to reuse them in every project: ★ in a rack's header (or right-click the header ›
  Save the rack…) saves its devices, their settings and the 8 macros with their mappings under
  the name you type. They show up in the browser, like Live's rack presets: Instrument Racks in
  Instruments › Instrument Rack, Audio Effect Racks in Audio effects › Audio Effect Rack, both in
  User presets. Double-click or drag one onto a track: an Instrument Rack replaces the
  instrument of a MIDI track (or goes on a new one), an Audio Effect Rack goes at the end of the
  chain, also on the Master. Right-click the header to update or delete the saved rack. In the
  desktop app every rack is a file in Documents\studiomio\Rack, so it can be copied to another
  computer. Loaded samples and sidechains belong to the project and aren't saved with the rack.

## [0.3.13] - 2026-10-21

### Added
- Beat Repeat, a new effect like Live's Beat Repeat: in time with the song, every Interval
  (shifted by Offset sixteenths) and with a given Chance, it captures a slice as long as the
  Grid and repeats it for the length of the Gate, for stutters, rolls and fills. Variation
  makes the slices randomly shorter, the repeats can drop in pitch (Pitch, and Descent every
  repeat), fade (Decay) and go through a band-pass filter, and they add to the sound
  (Mix), replace it while they play (Insert) or play alone (Gate). The Repeat switch repeats
  right away, from the next grid line, for as long as it stays on: map it to a controller
  button to play it live. With the transport stopped only Repeat repeats.
- Auto Filter, a new effect like Live's Auto Filter: a resonant low-pass, high-pass, band-pass
  or notch filter (12 or 24 dB, with drive) whose cutoff moves by itself. Its LFO (sine,
  triangle, saws, square and two random shapes) runs in time and is locked to the bar: a 1/4
  cycle always starts on the beat, even after a jump, on every loop lap and in the export, and
  the right channel can be offset for stereo movement. The envelope opens (or closes) the
  filter with the loudness of the sound, or of another track through the sidechain: the kick
  that opens the bass.
- Gate, a new effect: the trance gate. A pattern of up to 32 steps, in time and locked to the
  bar, opens and closes the sound; each step has its own level, and Gate, attack and release
  shape how long and how softly it opens. Swing delays the odd steps, Depth lets some of
  the sound through when closed (a stepped tremolo). Click a step to open or close it, drag up
  and down to set its level (across several steps too); right-click for all open, all closed,
  invert, random and shift.
- Tape Stop, a new effect: turn Stop on and the sound slows down to a halt like a tape or a
  turntable switched off, over a time in beats or milliseconds and with a linear, smooth or
  fast curve; turn it off and it comes back, at once or speeding up from standstill
  (Restart). With the transport running the brake can wait for the next grid line, so it
  lands in time.
- Reverse, a new effect: the sound backwards in slices locked to the bar (1/16 to 1 bar):
  during each slice you hear the previous one from its end to its start, the classic suck
  before a drop. Switch it on and off on the fly; Dry/Wet blends in the forward sound.

- Chorus, a new effect: slightly delayed copies of the sound with a gently swaying delay, to
  widen and thicken it. Chorus (two voices), Ensemble (three, denser: the strings of '80s
  synths) or Vibrato (one voice, pitch only); Width offsets the right channel for stereo,
  feedback pushes it toward a flanger, and the movement can run in time with the song.
- Auto Pan, a new effect like Live's Auto Pan: the same LFO shapes as the Auto Filter, locked
  to the bar, move the sound from side to side (Stereo 180°) or turn it into a tremolo (0°),
  at constant power so it doesn't dip in the middle.
- Redux, a new lo-fi effect: lowers the sample rate (each sample holds until the next, for
  stepped waves and folded-back frequencies) and the bit depth (in fractional steps, so it
  sweeps smoothly). Jitter makes the sample clock uneven; the filter can remove what would fold
  back (Before) or smooth the steps (After).
- Rack macros can be switches and buttons, not only knobs (something Live's racks don't have):
  right-click a macro and choose Knob, Toggle (a click turns it on, another off) or
  Button (on only while you hold it down). Switches and buttons move every mapped parameter
  from one end of its range to the other, so one button can turn on Stop, close a filter and
  raise a reverb at once. Mapping an on/off parameter such as Stop or Repeat to an empty macro
  makes it a switch by itself. Holding a button doesn't fill the undo history, and a clip
  modulation on a switch or button flips it at halfway, like pressing it.

### Changed
- Clip modulations can now move switches and menus too, not just knobs: draw a curve on
  Stop, Repeat or Reverse to switch them on and off in time, or on a menu such as Division
  to step through its options. A switch flips when the curve moves it past halfway; the lane
  shows with a dashed line what is actually heard, and the value under the pointer names the
  option ("On · +60 %").

## [0.3.12] - 2026-10-20

### Added
- Zones in the Sampler, like Live's Sampler: load up to 32 samples and put each on its own key
  or on a range of keys (and velocities), with its own root note, tune, volume, pan, start/end
  and loop. A note plays every zone that contains it, so zones can be layered or split by
  velocity. The new "Zone" tab shows the keyboard with one row per zone: drag a bar to move it,
  drag an edge to resize it, click a key to hear it. Drop several audio files at once and they
  become new zones: one key each from the key under the pointer (a drum kit), or, when every file
  name has a note in it ("Piano C3.wav"), spread across the keyboard around those notes (a
  multisampled instrument). Zones on a single key name their notes in the piano roll, and
  picking a preset no longer resets the key map.
- A scroll bar under the arrangement: drag it to move along the timeline, or click it to jump
  there. You can also drag the timeline with the middle mouse button (the pressed wheel), in
  any direction.

### Fixed
- Shift + mouse wheel didn't scroll the arrangement sideways on Windows.

## [0.3.11] - 2026-10-20

### Added
- Follow, like Live's: "↦ Follow" in the control bar (Ctrl+Shift+F, Options › Follow the playhead).
  While playing, the arrangement scrolls to keep the playhead in view. Scrolling sideways,
  zooming or editing the timeline pauses it (the button shows an outline), so you can move
  around while the song plays; it comes back when you click the ruler, press Play again or click
  the button.
- Duplicate Loop (Ctrl+Shift+D). In the piano roll, like Live's "Dupl. Loop": the clip's loop
  doubles and its notes and modulations repeat in the second half (button next to :2 and ×2, or
  the right-click menu); an arrangement clip that ended with the loop grows with it. In the
  arrangement (Edit › Duplicate loop, right-click on the ruler or on an empty lane): the stretch
  under the loop region is copied right after it on every track, and the loop moves onto the
  copy, so pressing it again lengthens the song one loop at a time.

### Changed
- In the piano roll, Ctrl+D places the copy after the end of the selection box, as in Live: a
  short note selected with a box one bar long repeats in the next bar. The box stays visible as
  a light band and moves onto the copy, so Ctrl+D again keeps going; Ctrl+A selects the whole
  loop, so Ctrl+A then Ctrl+D repeats the clip. Clicking a single note still copies it right
  after itself.

## [0.3.10] - 2026-10-20

### Added
- The Sampler, a new instrument like Live's Simpler and Sampler: it plays an audio file across
  the keyboard. Three modes: Classic (pitched from a root note, with a forward loop with
  crossfade or a ping-pong loop that holds the note; on release the loop keeps going or the
  sample plays on to its end), One-Shot (start to end on every hit; Trigger ignores the note
  length, Gate stops with it) and Slice (one slice per key from C1, cut at the transients, with
  a sensitivity, or on a grid of 4 to 64 equal parts). Reverse, transpose, detune, key tracking,
  poly/mono/legato with glide, the 13 filter types of Prisma, three envelopes with curves
  (volume, filter, pitch) and an LFO to pitch, cutoff, volume and pan. The panel shows the
  waveform: drag the start, end and loop markers (Shift for fine moves) or the whole loop, wheel
  to zoom, click a slice to hear it, double-click to add or remove a slice; a cursor follows
  every voice that plays. Drop an audio file or a browser sample on the panel to load it; a
  sample dropped on a MIDI track's device chain loads into a Sampler there.
- Copy a scene to the arrangement: right-click the scene › "Copy to the arrangement". Every track
  gets a copy of its clip at the cursor, as long as the scene needs for its loops to come round
  (what was underneath is trimmed, as when pasting); then the cursor moves to its end, so the
  next scene lines up after it.

## [0.3.9] - 2026-10-20

### Added
- The browser, on the left like Live's (◧ Browser at the top, View › Browser or Ctrl+Alt+B;
  drag its right edge to resize it). It holds only what studiomio has: Instruments and Audio
  Effects (a folder per device, with its user and factory presets), Drums (the Drum Machine
  kits), Current Project (the project's samples), User Presets, and sample folders from disk
  that you add with "+ Folder…" (remembered between sessions). Ctrl+F searches every source,
  starting from the selected one. Double-click or Enter loads an item where you're working: a
  device into the open chain or onto the selected track (an instrument on a non-MIDI track gets
  a new MIDI track), a sample into the selected session slot or at the cursor on the timeline.
  Or drag it onto a timeline lane, a track header, a session slot or column, the open device
  chain or the master. Selecting a sample shows its waveform and, with 🎧 on, plays it.

## [0.3.8] - 2026-10-19

### Fixed
- In the session the buses sat right after the tracks: they now stay next to the master, on the
  right edge, like Live's return tracks, and keep their place while the tracks scroll sideways.
- With many buses the send knobs piled up in the mixer and covered the scenes: they are now
  smaller, three per row and at most two rows (scroll inside for more). Under each knob is the
  bus name; the value shows while you turn it.

## [0.3.7] - 2026-10-19

### Added
- Buses, like Live's return tracks: a bus has no clips, it receives what the tracks send it,
  runs it through its own effects (a shared reverb or delay, say) and goes to the master. Each
  mixer strip in the session gets a send knob per bus, from −∞ (closed) to 0 dB, post-fader;
  double-click closes it. Add buses with "+ Bus" in the session or Create › New bus; click a
  bus's header to open its effects, right-click to rename, recolor or delete it. Soloing a track
  keeps the buses open, so you hear it with its reverb; muting a track closes its sends too.
  Projects saved earlier open as they were, without buses.

### Changed
- A new project starts with a MIDI track, an audio track and two buses (A Bus, B Bus).

## [0.3.6] - 2026-10-19

### Changed
- A standard menu bar (File, Edit, Create, View, Options, Help) replaces the row of buttons at
  the top: open, save, import, export, undo, zoom, grid snap and MIDI controllers now live in
  the menus, with their shortcuts shown next to each entry. The control bar keeps only what you
  need while playing: transport, position, tempo, loop, metronome and the Arrangement/Session
  switch. Alt plus a menu's initial opens it; ← and → move between menus.

- Prisma's page tabs and modulation sources moved into the device's title bar, so the
  instrument fits the device view and the chain no longer scrolls vertically: it only scrolls
  sideways, like in Live.

- The ✕ button on every track header is gone (it was easy to hit by mistake and took room from
  the track name): delete a track from its right-click menu.
- The • next to the project name now means exactly "there are unsaved changes": an empty new
  project or the demo just loaded no longer shows it.

### Added
- Unsaved changes are no longer lost without warning: New project, Open, Load demo and closing
  the window ask whether to save first (Save / Don't save / Cancel).
- Ctrl+N: new project.
- Clip colors: right-click a clip (on the timeline or in a session slot) and pick a color from
  the swatches; on the timeline it colors every selected clip at once, in one undo step. The
  crossed swatch gives the clips their track's color back. Pads on the APC40 and Launchpad
  follow the new color.
- Track colors: right-click a track header (in the arrangement or the session) and pick a
  color. The track's clips that still had the track color follow it; clips given a color of
  their own keep it. One undo step brings back both.
- Help › Keyboard shortcuts lists every shortcut; Help › About shows the version.
- Ctrl+Shift+S: Save As.

## [0.3.5] - 2026-10-19

### Added
- Novation Launchpad support (Launchpad X, Mini MK3, Pro MK3 and MK2), plug and play like in
  Live: the 8×8 grid launches the clips of an 8-track × 8-scene box of the session (playing clips
  pulse green, queued ones blink), the right-hand buttons launch scenes, the arrows move the box
  and the Session button opens the overview of the whole session. Each model also gets its
  mixer as in Live: volume and pan faders drawn on the grid, stop, mute and solo buttons; on the
  Pro MK3, faders for the parameters of the selected device too. The Launchpad support was
  written from Live's own scripts without the hardware: please report anything that doesn't
  behave as described.

## [0.3.4] - 2026-10-19

### Added
- Crop for audio clips, as in Live: the "Crop" button in the clip editor (or right-click on
  the waveform) keeps only the loop, or the region when the loop is off. That part of the sample
  becomes a new audio file in the project and the clip plays only that, sounding as before.
  The original file stays in the project folder, and Undo brings the old clip back.
- Export a scene as audio: right-click a scene and choose "Export audio…" to get a WAV of
  what plays when you launch it. The length is automatic: long enough for all the scene's loops
  to come back to the start together (a 4-bar and a 3-bar loop give 12 bars), and at least as
  long as the longest clip that doesn't loop. When the scene loops, reverb and delay tails
  wrap around to the start of the file, so it loops without a gap.

## [0.3.3] - 2026-10-18

### Added
- Your own presets: the ★ button in the header of every instrument and effect saves its
  current settings as a preset, available in every project under "My presets" at the top of
  the preset menu. Right-click the header to update or delete the preset you're using, or to
  open the presets folder. Each preset is a file in Documents\studiomio\Preset, so presets
  survive uninstalling the app and can be copied to another computer or shared. Drum Machine
  samples aren't part of a preset.

## [0.3.2] - 2026-10-18

### Fixed
- Drum Machine: the pad editor no longer spills out of the device panel; the panel widens to
  fit it.

## [0.3.1] - 2026-10-18

### Added
- Prisma: 11 new presets built around movement: envelopes that speed up LFOs, a step
  sequence drawn in an LFO, polyrhythmic LFOs, sample & hold that changes the speed of other
  LFOs, one-shot LFOs used as multi-stage envelopes, and macros that set LFO depth through aux.

### Fixed
- Prisma: the first note played on each voice no longer skips the attack of envelopes 2–4.

## [0.3.0] - 2026-10-18

### Added
- Prisma: a big wavetable synth in the style of Serum (without effects). Two wavetable
  oscillators with warp modes (sync with anti-aliased resets, soft sync, bend, PWM, asymmetry,
  mirror, flip, quantize, FM/AM/RM from the other oscillator, FM from the sub) and up to 16
  unison voices each (detune, blend, stereo width, spread across the table, phase and random
  phase); a sub oscillator; a noise oscillator (white, pink, brown, digital, crackle); two
  stereo filters (LP 12/24, ladder, HP, BP, notch, peak, comb +/−, formant, phaser) with drive
  and mix, in series or in parallel, and every source picks its filter or goes direct; four
  envelopes with hold and curves (the first is the amp); four LFOs you can draw, with grid,
  curved segments, tempo sync, retrigger/free/one-shot, delay, rise and smoothing; four macros;
  poly, mono and legato with glide.
- Prisma's modulation matrix: 16 slots, each with a source (envelopes, LFOs, velocity, note,
  random, gate, macros), an amount in fraction of the target knob's travel, uni/bipolar, a curve
  and an aux source that scales it. Drag a source onto almost any knob to modulate it; click a
  source and Alt+drag on a knob to set its amount; rings around the knobs show where each
  modulation reaches; right-click a knob to remove its modulations. Slot amounts can be mapped
  to rack macros and automated from clips.
- Prisma can use any WAV file as an oscillator's wavetable (Serum-style files with one 2048-sample
  cycle per frame, a single cycle, or any sound sliced into frames): drop it on the table or use
  "Import…". It comes with 25 presets (basses, leads, pads, plucks, keys, rhythmic and FX).
- Eight new wavetables, also available in Wavetable: Formants, Spectral, Additive, Pulsar,
  Growl, Metal, Warm sine, Octaves.

### Fixed
- ◂ next to an Instrument Rack that holds only the instrument now moves the effect into the
  rack, as it does with any other rack; outside a rack an effect still cannot go before the
  instrument.

## [0.2.3] - 2026-10-18

### Fixed
- Device controls no longer spill out of their panel, in the chain or inside a rack (the EQ
  band row, the Analog oscillators, the Drive). Choices with three or four buttons now take two
  columns, so they are never taller than a knob; the EQ and Drive graphs take the height that is
  left above their controls. If a device ever needs more room, the panel grows and the chain
  scrolls instead.

## [0.2.2] - 2026-10-18

### Added
- Compressor sidechain: the new Sidechain card picks a track for the detector to listen to
  instead of the sound going through, like the kick that makes the bass pump. The detector
  hears that track after its effects and before its volume, so a muted kick still works as a
  trigger; the Detector high-pass filters it. Only tracks that would not loop back are offered
  (not the track itself, nor the group it is in). Deleting the track it listens to brings the
  compressor back to listening to itself. Existing projects sound exactly as before; projects
  saved with this version cannot be opened by older ones.

## [0.2.1] - 2026-10-18

### Added
- Piano roll: Fold (F, or the Fold button), like Live's: only the rows of the pitches that have
  notes are shown. The rows follow the notes as you edit them.
- The clip editors (piano roll and audio) can be made taller or shorter by dragging their top
  edge; double click resets the height. The height is remembered.
- Scene colors: right click a scene and pick a color from the row of swatches (the last one
  removes it). The scene is tinted in the session, duplicates keep the color, and on the APC40
  the scene launch buttons light up in the scene's color.

### Changed
- Clearer grid in the clip editors, like Live's: bars, beats and half beats have lines of
  different strength, every other beat (or bar, zoomed out) is shaded, and the ruler has
  longer ticks on the beats.

### Fixed
- Editing while the song plays no longer makes the sound drop out for a moment. Only the edited
  track is rescheduled, the others are not touched, notes already playing go on and audio clips
  crossfade. When the tempo changes, warped audio keeps playing in time while it is recomputed.

## [0.2.0] - 2026-10-18

### Added
- Wavetable: a new wavetable synth, like Live's. Two oscillators each read a table (Basic, PWM,
  Harmonics, Sync, Fold, FM, Vocal, Organ, Digital) at a position you can sweep with the
  modulation envelope and two LFOs; sub, unison with position spread, filter, poly/mono/legato
  with glide, 28 presets with matched loudness. High notes stay free of aliasing. The panel draws
  both tables and you drag them to move the position.
- Piano roll: :2 and ×2 buttons, like on audio clips, halve or double the whole MIDI clip (notes,
  loop and clip envelopes); on the timeline the clip gets shorter or longer from its start.

## [0.1.9] - 2026-10-17

### Changed
- Release notes are now written in English.

## [0.1.8] - 2026-10-17

### Added
- Devices in the chain can be folded into a vertical strip showing their name (▾/▸ or double
  click on the header), like in Live.
- The update dialog shows what's new, including the versions you skipped.

## [0.1.7] - 2026-10-17

### Added
- Reverse for audio clips: sound, waveform and transients are flipped together, in the mix export
  too.

## [0.1.6] - 2026-10-17

### Fixed
- Automatic updates work again: release 0.1.5 had been published without the file that announces
  them.

## [0.1.5] - 2026-10-17

### Fixed
- Fixes to the release build, no changes to the app.

## [0.1.4] - 2026-10-17

### Added
- Import audio straight into empty session slots: double click or "Import audio…" on the slot;
  with the session open, the Import button uses the selected slot.

## [0.1.3] - 2026-10-17

### Added
- The app version is shown in the status bar.

## [0.1.2] - 2026-10-17

### Added
- Rack macros can be mapped to EQ controls too.

## [0.1.1] - 2026-10-17

First installable release for Windows, with automatic updates from the GitHub releases.

### Added
- Arrangement view and session view like in Live: clips and scenes launched in time, mixer, master
  with its own effects, level meters.
- Audio clip warping with an editor (warp markers, transients, Auto-Warp, loop) and a piano roll
  for MIDI clips; volume, pan and parameter modulations inside clips.
- Instruments: Analog (with unison and 303-style Legato mode), Neuro for basses, Drum Machine with
  synthesized or sampled pads.
- Effects: 8-band EQ, Delay, Drive, Compressor, Limiter, Reverb, Multiband (OTT), Phaser/Flanger,
  Stereo; track grouping; APC40 control.
- Projects saved in a folder, with undo/redo and mix export.
