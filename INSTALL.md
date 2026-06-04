# LO Organizer — Install Guide

Download the file for your computer, then follow the steps. Takes under a minute.

---

## 🪟 Windows

1. Download **`LO.Organizer_0.1.0_x64-setup.exe`**.
2. Double-click it.
3. **If a blue box says "Windows protected your PC":**
   this is normal for new apps. Click **"More info"** → then **"Run anyway"**.
4. Click through the installer (Next → Install → Finish).
5. Open **LO Organizer** from the Start menu (or the desktop shortcut).

That's it. The app installs WebView2 automatically if your PC doesn't have it.

---

## 🍎 Mac

1. Download **`LO.Organizer_0.1.0_universal.dmg`** (one file — works on both
   Apple Silicon M1–M4 and older Intel Macs).
2. Double-click the `.dmg`, then **drag the LO Organizer icon onto the
   Applications folder**.
3. Open **Applications** and double-click **LO Organizer**.
4. macOS will say *"LO Organizer cannot be opened because Apple cannot check
   it for malicious software"* — click **Done** (or Cancel).
5. Open the Apple menu  → **System Settings** → **Privacy & Security**.
6. Scroll down. You'll see a message: *"LO Organizer was blocked…"* with an
   **Open Anyway** button next to it. Click **Open Anyway**.
7. Confirm with your Mac password / Touch ID if asked.
8. A final dialog asks *"Are you sure you want to open it?"* — click **Open**.

After the first time, it opens normally by double-clicking.

> **Older macOS (Monterey / Ventura)?** Instead of steps 5–8, just **right-click**
> LO Organizer in Applications → **Open** → confirm **Open**.

---

## Why the warnings?

The app isn't code-signed with a paid certificate, so Windows and macOS show a
one-time "are you sure?" prompt. It is safe to allow. To remove these prompts
entirely for everyone, the app would need:

- **Windows:** an OV/EV code-signing certificate (~$200–400/year)
- **Mac:** an Apple Developer account ($99/year) + notarization

With those, downloads install with zero warnings.
