# iOS Simulator regression harness

The standalone tests launch the installed kitchen-sink PWA from SpringBoard.
Serve the production build at the test URL, open it in Simulator Safari, choose
Add to Home Screen, and leave Open as Web App enabled. Keep the name Homeframe.

The default Safari-tab URL is `http://127.0.0.1:4180/`; set
`HOMEFRAME_TEST_URL` in `tests/ios/project.yml` or in the generated test scheme
when the exact build is served elsewhere. Generate the Xcode project with
XcodeGen, and run:

```bash
xcodebuild test \
  -project HomeframeSimulatorTests.xcodeproj \
  -scheme HomeframeSimulatorTests \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' \
  CODE_SIGNING_ALLOWED=NO
```

The tests check the actual installed Home Screen web app for full-edge painting,
stationary document scroll, persistent header geometry, dock/composer tracking,
input switching, keyboard close restoration, focus-scale stability, and managed
Back/Forward gestures. They also launch Mobile Safari through the test host and
verify that app-owned interactive controls remain clear of Safari's browser
chrome. The configured URL must be reachable and its certificate trusted by the
simulator.

## iPhone Duo

Use a fresh installation with the default expanded sidebar. Target an iPhone
Duo simulator and pass
`-only-testing:HomeframeSimulatorUITests/HomeframeSimulatorUITests/testStandaloneLayout`.
Run once closed, once open and once with the open display rotated. The check
uses the system window and actual link frames. The rest of the suite targets
the regular iPhone in the command above.

For the live transition, launch from the Home Screen while closed. Tap Keyboard
on the right, enter a draft in the persistent composer and unfold without
dismissing the keyboard. Verify that the draft and route survive, that the
sidebar is docked in both open orientations and that closing restores the
right rail. Rotate through both sides of landscape and check the camera area,
then try a Back and Forward gesture beside a rail link.

Complete the physical-device matrix in `SPEC.md` before a stable release.
