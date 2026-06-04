# LO Organizer

Desktop app (Windows + macOS) for reorganizing syllabus Learning Objectives.
Upload a subject JSON, drag/edit/move LOs between nodes, export the edited JSON.
Built with React + Vite + Tauri.

## 📥 Download (for users)

Get the installer for your computer from the **[Releases page](../../releases/latest)**:

- **Windows** — `LO Organizer_*_x64-setup.exe`
- **macOS** — `LO Organizer_*_aarch64.dmg` (Apple Silicon) or `*_x64.dmg` (Intel)

See **[INSTALL.md](INSTALL.md)** for step-by-step setup (and how to get past the
first-launch security prompt on unsigned apps).

## 🛠 Development

```bash
npm install
cargo tauri dev      # run in a desktop window with hot reload
cargo tauri build    # build installers for the current OS
```

Frontend only: `npm run dev` (browser at http://localhost:5173).

## 🚀 Releasing

Push a version tag — GitHub Actions builds Windows + macOS installers and
publishes them to a Release automatically:

```bash
git tag v0.1.0
git push origin v0.1.0
```
