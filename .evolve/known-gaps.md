# Known gaps

Limitations the project documents itself, copied at setup from `README.md` at commit `4c3d37f`. Finders do not report
these again; a gap that turns out worse than written here is a new finding. Lanes keep this file in step with the code.

1. Phone notifications on an iPhone work only once the app is added to the home screen (iOS 16.4 or later).
2. Changing the login email sends a confirmation link that opens another app's page, because sign-in is shared with
   other apps; the change still applies.
3. Signing out signs out this device only.
4. Results that only mirror sources agree on settle tickets provisionally; a draw is verified only when two sources
   agree and one of them is a web source.
5. Players never see where a result came from or its verification status; a conflict shows as "đang kiểm tra".
6. A ticket can be bought or undone only before sale closes; afterwards only the amount won and the note change.
7. Draws are not in the backups; they are rebuilt from the online sources.
8. Restoring an older backup skips the files that backup does not have.
9. The shared-wins feed shows nothing until someone has shared a win.
10. The hosting provider has silently skipped deploying a merge before; a deploy check reports it by email rather than
    preventing it.
11. The browser tests read the live public data, so their result can change without a code change.
12. In development, the server may keep serving an old version of a file after an edit until it is restarted.
