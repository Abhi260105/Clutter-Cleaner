# ClutterCleaner Backend Update

This folder replaces the project's existing `backend` folder.

## Changes
- Kept the existing FastAPI routes and database models to preserve compatibility with the current MySQL schema.
- Added aliases for large-file, old-download, and temporary-file discovery feature names.
- Added a confirmed OS Recycle Bin endpoint: `POST /api/features/recycle-bin` with JSON `{ "file_id": 123, "confirm": true }`.
- Recycle Bin action validates that the file is inside the scanned root, uses `send2trash`, records the action, and removes the stale scan row. It does not permanently unlink the file.
- Kept quarantine and restore endpoints.

## Installation
1. Back up the existing backend folder.
2. Replace it with this backend folder.
3. Copy your existing `.env` into the new backend folder. Do not overwrite it with `.env.example`.
4. From the backend folder run:

```powershell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

## Important behavior
- Large files use `large_file_threshold_mb` (default 500 MB).
- Old Downloads means files inside a directory named `Downloads` older than `old_download_days` (default 90 days).
- Feature discovery reads the latest completed scan. Run a new scan before opening a feature page.
- Similar Files currently groups matching filename stems; it is not byte/content similarity.
- This update does not perform permanent deletion.
