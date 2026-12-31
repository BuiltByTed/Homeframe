# Homeframe 0.1.24

On iPhone Duo, the reported screen dimensions can stay at the cover size
when an installed app opens on the inside display or in Split View. This
could stretch the launch image and leave the logo off center during startup.

Homeframe now checks the window dimensions when selecting Apple startup
images on Duo. The HTML and React splash screens center the artwork in
the current window and preserve its proportions when the user folds,
unfolds or rotates the phone. An unrecognized window size skips mismatched
Duo artwork.

Update the package and rebuild the app to regenerate its launch metadata
and images. Deploy the HTML, generated assets and service worker together.
Keep the existing app identity, scope, worker URL and status bar settings.
The scaffolder also pins this version for new projects.
