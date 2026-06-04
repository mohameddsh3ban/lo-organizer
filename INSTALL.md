# LO Organizer — Install Guide

Download the file for your computer, then follow the steps. Takes under a minute.

---

## 🪟 Windows

1. Download **`LO Organizer_0.1.0_x64-setup.exe`**.
2. Double-click it.
3. **If a blue box says "Windows protected your PC":**
   this is normal for new apps. Click **"More info"** → then **"Run anyway"**.
4. Click through the installer (Next → Install → Finish).
5. Open **LO Organizer** from the Start menu (or the desktop shortcut).

That's it. The app installs WebView2 automatically if your PC doesn't have it.

---

## 🍎 Mac

1. Download **`LO Organizer_0.1.0_aarch64.dmg`** (Apple Silicon / M1–M4)
   or **`LO Organizer_0.1.0_x64.dmg`** (older Intel Mac). If unsure, pick the
   universal `.dmg`.
2. Double-click the `.dmg`, then **drag the LO Organizer icon onto the
   Applications folder**.
3. Open **Applications**, then **right-click** LO Organizer → **Open**
   (do NOT just double-click the first time).
4. A box says "macOS cannot verify the developer." Click **Open**.

After the first time, it opens normally by double-clicking.

> **If Mac says the app "is damaged and can't be opened":** that's macOS being
> strict about apps from outside the App Store. Open the **Terminal** app and
> paste this one line, then press Enter:
> ```
> xattr -dr com.apple.quarantine "/Applications/LO Organizer.app"
> ```
> Then open the app normally.

---

## Why the warnings?

The app isn't code-signed with a paid certificate, so Windows and macOS show a
one-time "are you sure?" prompt. It is safe to allow. To remove these prompts
entirely for everyone, the app would need:

- **Windows:** an OV/EV code-signing certificate (~$200–400/year)
- **Mac:** an Apple Developer account ($99/year) + notarization

With those, downloads install with zero warnings.
