"""Functional discovery, quarantine, history, analytics and settings APIs."""
from collections import defaultdict
from datetime import datetime, timedelta
from hashlib import sha256
from pathlib import Path
import os
import shutil

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from fastapi.responses import StreamingResponse, Response
from config import settings
import csv, io, json
import httpx

from database import get_db
from models import (Scan, ScannedFile, DuplicateGroup, CleanupRecord,
                    QuarantinedFile, StorageReport, UserSetting)

router = APIRouter(prefix="/api/features", tags=["file features"])


def latest_scan(db: Session):
    scan = db.scalars(select(Scan).where(Scan.status == "completed").order_by(Scan.id.desc()).limit(1)).first()
    if not scan:
        raise HTTPException(404, "No completed scan found. Run Smart Scanner first.")
    return scan


def file_json(f):
    return {"id": f.id, "name": f.name, "path": f.path, "extension": f.extension,
            "category": f.category, "size": f.size,
            "modified_at": f.modified_at.isoformat() if f.modified_at else None,
            "sha256": f.sha256, "is_large": f.is_large,
            "is_old_download": f.is_old_download, "is_temp": f.is_temp}


@router.get("/files/{kind}")
def discover_files(kind: str, db: Session = Depends(get_db)):
    scan = latest_scan(db)
    q = select(ScannedFile).where(ScannedFile.scan_id == scan.id)
    if kind == "large":
        q = q.where(ScannedFile.is_large.is_(True)).order_by(ScannedFile.size.desc())
    elif kind in {"old", "old_files", "old_downloads", "downloads"}:
        # The scanner flags old files anywhere inside the selected folder tree.
        q = q.where(ScannedFile.is_old_download.is_(True)).order_by(ScannedFile.modified_at.asc())
    elif kind in {"temporary", "temp", "temporary_files"}:
        q = q.where(ScannedFile.is_temp.is_(True)).order_by(ScannedFile.size.desc())
    elif kind == "cleanup":
        q = q.where((ScannedFile.is_temp.is_(True)) | (ScannedFile.is_old_download.is_(True)) | (ScannedFile.is_large.is_(True))).order_by(ScannedFile.size.desc())
    elif kind in {"images", "videos", "audio", "pdfs", "documents", "archives", "applications", "other"}:
        q = q.where(ScannedFile.category == kind).order_by(ScannedFile.size.desc())
    elif kind == "similar":
        q = q.order_by(ScannedFile.name.asc())
    else:
        raise HTTPException(404, "Unknown file category")
    rows = db.scalars(q.limit(2000)).all()
    if kind == "similar":
        groups = defaultdict(list)
        for f in rows:
            groups[Path(f.name).stem.lower()].append(f)
        rows = [f for group in groups.values() if len(group) > 1 for f in group]
    return {"scan_id": scan.id, "count": len(rows), "files": [file_json(f) for f in rows]}


@router.get("/pdfs/{file_id}/text")
def extract_pdf_text(file_id: int, db: Session = Depends(get_db)):
    """Extract text from a scanned PDF on demand; scanned-image OCR is not included."""
    f = db.get(ScannedFile, file_id)
    if not f or f.category != "pdfs":
        raise HTTPException(404, "Scanned PDF not found")
    try:
        from pypdf import PdfReader
    except ImportError as exc:
        raise HTTPException(503, "Install pypdf to extract PDF text") from exc
    try:
        reader = PdfReader(f.path)
        pages = []
        for index, page in enumerate(reader.pages[:200]):
            pages.append({"page": index + 1, "text": (page.extract_text() or "")[:20000]})
        return {"file_id": f.id, "name": f.name, "page_count": len(reader.pages), "pages": pages,
                "note": "Text extraction does not perform OCR on image-only/scanned pages."}
    except Exception as exc:
        raise HTTPException(422, f"Could not read PDF: {type(exc).__name__}") from exc


@router.post("/duplicates/analyze")
def analyze_duplicates(db: Session = Depends(get_db)):
    scan = latest_scan(db)
    candidates = db.scalars(select(ScannedFile).where(ScannedFile.scan_id == scan.id).order_by(ScannedFile.size)).all()
    by_size = defaultdict(list)
    for f in candidates:
        by_size[f.size].append(f)
    db.query(DuplicateGroup).filter(DuplicateGroup.scan_id == scan.id).delete(synchronize_session=False)
    db.query(ScannedFile).filter(ScannedFile.scan_id == scan.id).update({ScannedFile.group_id: None, ScannedFile.sha256: None}, synchronize_session=False)
    groups_found = 0
    savings_total = 0
    for size, files in by_size.items():
        if len(files) < 2:
            continue
        by_hash = defaultdict(list)
        for f in files:
            try:
                digest = sha256()
                with open(f.path, "rb") as stream:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                        digest.update(chunk)
                f.sha256 = digest.hexdigest()
                by_hash[f.sha256].append(f)
            except OSError:
                continue
        for digest, matches in by_hash.items():
            if len(matches) < 2:
                continue
            group = DuplicateGroup(scan_id=scan.id, sha256=digest, file_size=size,
                                   file_count=len(matches), reclaimable_size=size * (len(matches)-1))
            db.add(group); db.flush()
            savings_total += group.reclaimable_size
            for f in matches:
                f.group_id = group.id
            groups_found += 1
    scan.duplicate_count = groups_found
    scan.potential_savings = savings_total
    db.commit()
    return {"scan_id": scan.id, "groups": groups_found, "potential_savings": scan.potential_savings}


@router.get("/duplicates")
def duplicates(db: Session = Depends(get_db)):
    scan = latest_scan(db)
    groups = db.scalars(select(DuplicateGroup).where(DuplicateGroup.scan_id == scan.id).order_by(DuplicateGroup.reclaimable_size.desc())).all()
    result = []
    for g in groups:
        files = db.scalars(select(ScannedFile).where(ScannedFile.group_id == g.id)).all()
        result.append({"id": g.id, "sha256": g.sha256, "file_count": g.file_count,
                       "file_size": g.file_size, "reclaimable_size": g.reclaimable_size,
                       "files": [file_json(f) for f in files]})
    return {"scan_id": scan.id, "count": len(result), "groups": result}


class FileAction(BaseModel):
    file_id: int
    reason: str = Field(default="manual", max_length=64)


def safe_quarantine(file: ScannedFile, scan: Scan, db: Session, reason="manual"):
    source = Path(file.path).resolve(strict=True)
    roots = [Path(p).resolve() for p in (scan.root_paths or [])]
    if not any(os.path.commonpath([str(root), str(source)]) == str(root) for root in roots):
        raise HTTPException(400, "File is outside the scanned folder")
    if not source.is_file():
        raise HTTPException(400, "File no longer exists")
    if not roots:
        raise HTTPException(400, "The scan has no trusted root folder; run a new scan first")
    root = None
    for candidate in roots:
        try:
            if os.path.commonpath([str(candidate), str(source)]) == str(candidate):
                root = candidate
                break
        except ValueError:
            continue
    if root is None:
        raise HTTPException(400, "File is outside the scanned folder")
    quarantine_dir = root / ".smart-clutter-quarantine"
    quarantine_dir.mkdir(exist_ok=True)
    target = quarantine_dir / f"{datetime.now().strftime('%Y%m%d%H%M%S%f')}_{source.name}"
    size = source.stat().st_size
    digest = file.sha256
    shutil.move(str(source), str(target))
    q = QuarantinedFile(original_path=str(source), quarantine_path=str(target), size=size, sha256=digest, reason=reason)
    db.add(q)
    db.add(CleanupRecord(scan_id=scan.id, action="quarantine", category=reason, original_path=str(source), size=size, success=True))
    return q


@router.post("/quarantine")
def quarantine_file(payload: FileAction, db: Session = Depends(get_db)):
    f = db.get(ScannedFile, payload.file_id)
    if not f:
        raise HTTPException(404, "Scanned file not found")
    scan = db.get(Scan, f.scan_id)
    try:
        q = safe_quarantine(f, scan, db, payload.reason)
        db.delete(f)  # Remove the stale scan entry after the file is safely moved.
        db.commit()
        return {"id": q.id, "status": q.status, "original_path": q.original_path}
    except Exception:
        db.rollback(); raise


@router.get("/quarantine")
def list_quarantine(db: Session = Depends(get_db)):
    rows = db.scalars(select(QuarantinedFile).order_by(QuarantinedFile.quarantined_at.desc())).all()
    return [{"id": q.id, "name": Path(q.original_path).name, "original_path": q.original_path,
             "quarantine_path": q.quarantine_path, "size": q.size, "status": q.status,
             "reason": q.reason, "quarantined_at": q.quarantined_at.isoformat() if q.quarantined_at else None} for q in rows]


@router.post("/quarantine/{qid}/restore")
def restore_quarantine(qid: int, db: Session = Depends(get_db)):
    q = db.get(QuarantinedFile, qid)
    if not q or q.status != "quarantined":
        raise HTTPException(404, "Active quarantined file not found")
    source, target = Path(q.quarantine_path), Path(q.original_path)
    if not source.is_file():
        raise HTTPException(404, "Quarantined file is missing")
    if target.exists():
        raise HTTPException(409, "Original path already exists; move or rename it before restoring")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(source), str(target))
    q.status = "restored"; q.resolved_at = datetime.now()
    db.add(CleanupRecord(action="restore", category=q.reason, original_path=q.original_path, size=q.size, success=True))
    db.commit()
    return {"status": "restored", "path": str(target)}


@router.get("/history")
def history(db: Session = Depends(get_db)):
    scans = db.scalars(select(Scan).order_by(Scan.id.desc()).limit(100)).all()
    actions = db.scalars(select(CleanupRecord).order_by(CleanupRecord.id.desc()).limit(100)).all()
    return {"scans": [{"id": s.id, "status": s.status, "roots": s.root_paths, "files": s.total_files,
                        "size": s.total_size, "duplicates": s.duplicate_count,
                        "started_at": s.started_at.isoformat() if s.started_at else None} for s in scans],
            "actions": [{"id": a.id, "action": a.action, "path": a.original_path, "size": a.size,
                         "success": a.success, "created_at": a.created_at.isoformat() if a.created_at else None} for a in actions]}


@router.get("/analytics")
def analytics(db: Session = Depends(get_db)):
    scan = latest_scan(db)
    report = db.scalars(select(StorageReport).where(StorageReport.scan_id == scan.id).order_by(StorageReport.id.desc()).limit(1)).first()
    rows = db.execute(select(ScannedFile.category, func.count(ScannedFile.id), func.sum(ScannedFile.size))
                       .where(ScannedFile.scan_id == scan.id).group_by(ScannedFile.category)).all()
    return {"scan_id": scan.id, "total_files": scan.total_files, "total_size": scan.total_size,
            "categories": [{"category": r[0], "count": r[1], "size": r[2] or 0} for r in rows],
            "folders": [{"path": k, "size": v} for k, v in (report.by_folder or {}).items()] if report else [],
            "large_files": scan.large_count, "duplicates": scan.duplicate_count, "duplicate_groups": scan.duplicate_count,
            "potential_savings": scan.potential_savings}


@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    return {row.key: row.value for row in db.scalars(select(UserSetting)).all()}


@router.put("/settings")
def update_settings(payload: dict, db: Session = Depends(get_db)):
    allowed = {"large_file_threshold_mb", "old_download_days", "theme", "ai_enabled", "ai_model", "cleanup_mode", "confirm_before_cleanup", "scan_locations"}
    for key, value in payload.items():
        if key not in allowed:
            continue
        row = db.get(UserSetting, key)
        if row: row.value = value
        else: db.add(UserSetting(key=key, value=value))
    db.commit()
    return get_settings(db)


@router.get("/ai-categorize")
def ai_categorize(db: Session = Depends(get_db)):
    """Rule-based local suggestions; no external AI or file upload is performed."""
    scan = latest_scan(db)
    rows = db.scalars(select(ScannedFile).where(ScannedFile.scan_id == scan.id).order_by(ScannedFile.size.desc()).limit(500)).all()
    suggestions = [{"name": f.name, "path": f.path, "category": f.category,
                    "suggested_folder": f.category.title(), "size": f.size} for f in rows]
    return {"mode": "local_rules", "note": "Extension-based suggestions, not an AI model prediction.", "suggestions": suggestions}


class RecycleBinAction(BaseModel):
    file_id: int
    confirm: bool = False


@router.post("/recycle-bin")
def move_file_to_recycle_bin(payload: RecycleBinAction, db: Session = Depends(get_db)):
    """Move a scanned file to the OS recycle bin; never permanently unlink it."""
    if not payload.confirm:
        raise HTTPException(status_code=400, detail="Explicit confirmation is required")
    file = db.get(ScannedFile, payload.file_id)
    if not file:
        raise HTTPException(status_code=404, detail="Scanned file not found")
    scan = db.get(Scan, file.scan_id)
    if not scan:
        raise HTTPException(status_code=404, detail="Scan record not found")
    source = Path(file.path)
    try:
        resolved = source.resolve(strict=True)
        roots = [Path(root).resolve(strict=True) for root in (scan.root_paths or [])]
        try:
            is_inside = any(os.path.commonpath([str(root), str(resolved)]) == str(root) for root in roots)
        except ValueError:
            is_inside = False
        if not is_inside:
            raise HTTPException(status_code=400, detail="File is outside the scanned folder")
        if not resolved.is_file():
            raise HTTPException(status_code=400, detail="Path is not a regular file")
        size = resolved.stat().st_size
        try:
            from send2trash import send2trash
            send2trash(str(resolved))
        except ImportError as exc:
            raise HTTPException(status_code=503, detail="Install send2trash to use the Recycle Bin action") from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Could not move file to Recycle Bin: {exc}") from exc
        db.add(CleanupRecord(scan_id=scan.id, action="recycle_bin", category="manual",
                             original_path=str(resolved), size=size, success=True))
        db.delete(file)
        db.commit()
        return {"status": "recycled", "path": str(resolved), "size": size}
    except HTTPException:
        db.rollback()
        raise
    except (OSError, ValueError) as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Cannot access file: {exc}") from exc


@router.get("/analytics/export.csv")
def export_analytics_csv(db: Session = Depends(get_db)):
    scan = latest_scan(db)
    rows = db.scalars(select(ScannedFile).where(ScannedFile.scan_id == scan.id).order_by(ScannedFile.size.desc())).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["name", "path", "category", "extension", "size_bytes", "modified_at", "large", "old_download", "temporary"])
    for f in rows:
        writer.writerow([f.name, f.path, f.category, f.extension, f.size, f.modified_at.isoformat() if f.modified_at else "", f.is_large, f.is_old_download, f.is_temp])
    return Response(content=buffer.getvalue(), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename=clutter-cleaner-scan-{scan.id}.csv"})


@router.get("/analytics/export.pdf")
def export_analytics_pdf(db: Session = Depends(get_db)):
    scan = latest_scan(db)
    rows = db.execute(select(ScannedFile.category, func.count(ScannedFile.id), func.sum(ScannedFile.size)).where(ScannedFile.scan_id == scan.id).group_by(ScannedFile.category)).all()
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.pdfgen import canvas
        buffer = io.BytesIO()
        pdf = canvas.Canvas(buffer, pagesize=A4)
        width, height = A4
        y = height - 55
        pdf.setFont("Helvetica-Bold", 18); pdf.drawString(45, y, "ClutterCleaner Storage Report"); y -= 35
        pdf.setFont("Helvetica", 10)
        for line in [f"Scan ID: {scan.id}", f"Files scanned: {scan.total_files}", f"Total size: {scan.total_size:,} bytes", f"Large files: {scan.large_count}", f"Duplicate groups: {scan.duplicate_count}", f"Potential duplicate savings: {scan.potential_savings:,} bytes", "", "Storage by category:"]:
            pdf.drawString(45, y, line); y -= 18
        for category, count, size in rows:
            if y < 60: pdf.showPage(); y = height - 55; pdf.setFont("Helvetica", 10)
            pdf.drawString(60, y, f"{category}: {count} files, {int(size or 0):,} bytes"); y -= 17
        pdf.save(); buffer.seek(0)
        return Response(content=buffer.getvalue(), media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename=clutter-cleaner-report-{scan.id}.pdf"})
    except ImportError as exc:
        raise HTTPException(503, "Install reportlab to export PDF reports") from exc


class AIRequest(BaseModel):
    question: str = Field(default="Summarize the scan and suggest safe cleanup priorities.", max_length=2000)


@router.post("/ai/analyze")
def ai_analyze(payload: AIRequest, db: Session = Depends(get_db)):
    scan = latest_scan(db)
    rows = db.execute(select(ScannedFile.category, func.count(ScannedFile.id), func.sum(ScannedFile.size)).where(ScannedFile.scan_id == scan.id).group_by(ScannedFile.category)).all()
    summary = {"scan_id": scan.id, "total_files": scan.total_files, "total_size_bytes": scan.total_size,
               "large_files": scan.large_count, "duplicate_groups": scan.duplicate_count,
               "potential_duplicate_savings_bytes": scan.potential_savings,
               "categories": [{"category": r[0], "count": r[1], "size_bytes": int(r[2] or 0)} for r in rows]}
    prompt = "You are a cautious local file-cleanup assistant. Never recommend deleting system files. Recommend review/quarantine before deletion. Use only this scan summary.\nSCAN SUMMARY: " + json.dumps(summary) + "\nUSER QUESTION: " + payload.question
    try:
        response = httpx.post(f"{settings.ollama_url.rstrip('/')}/api/generate", json={"model": settings.ollama_model, "prompt": prompt, "stream": False}, timeout=90)
        response.raise_for_status()
        data = response.json()
        return {"mode": "ollama", "model": settings.ollama_model, "summary": summary, "answer": data.get("response", "No response from model.")}
    except (httpx.HTTPError, ValueError) as exc:
        # Deterministic fallback remains useful if Ollama is not installed/running.
        largest = db.scalars(select(ScannedFile).where(ScannedFile.scan_id == scan.id).order_by(ScannedFile.size.desc()).limit(5)).all()
        lines = [f"Scanned {scan.total_files} files ({scan.total_size:,} bytes).", f"Large files flagged: {scan.large_count}.", f"Duplicate groups analyzed: {scan.duplicate_count}.", f"Potential duplicate savings: {scan.potential_savings:,} bytes.", "Largest files to review:"]
        lines.extend([f"- {f.name}: {f.size:,} bytes ({f.category})" for f in largest])
        lines.append("Ollama is unavailable. This is a rule-based summary, not an AI-generated answer. Review files and quarantine rather than permanently deleting them.")
        return {"mode": "local_fallback", "model": settings.ollama_model, "summary": summary, "answer": "\n".join(lines), "ollama_error": str(exc.__class__.__name__)}
